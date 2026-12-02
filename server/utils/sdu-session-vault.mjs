import crypto from 'node:crypto';

const VAULT_PREFIX = 'v1';
const VAULT_SALT = 'zeme-sdu-session-vault-v1';
const INTERNAL_KEY_PREFIX = '__';
export const SDU_AUTH_VAULT_KEY = '__auth';
export const SDU_BRIDGE_TOKEN_KEY = '__bridge';

let cachedDerivedKey = null;
let cachedSecretSource = null;

function resolveSecretMaterial() {
  return (
    process.env.SESSION_SECRET ||
    process.env.DATABASE_URL ||
    process.env.DATABASE_POSTGRES_URL ||
    'zeme-local-dev-session-vault-secret'
  );
}

function getDerivedKey() {
  const source = resolveSecretMaterial();
  if (cachedDerivedKey && cachedSecretSource === source) {
    return cachedDerivedKey;
  }
  cachedSecretSource = source;
  cachedDerivedKey = crypto.scryptSync(source, VAULT_SALT, 32);
  return cachedDerivedKey;
}

/**
 * Encrypts ephemeral SDU portal credentials using AES-256-GCM so serverless
 * containers on different outbound NAT IPs can transparently re-establish
 * PHPSESSID without ever storing plaintext passwords or exposing credentials.
 */
export function encryptSduCredentials({ username, password, canSilentRelogin = true }) {
  if (!username || !password) return null;
  try {
    const key = getDerivedKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const payload = JSON.stringify({
      u: String(username),
      p: String(password),
      s: Boolean(canSilentRelogin),
    });
    const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${VAULT_PREFIX}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  } catch {
    return null;
  }
}

/**
 * Decrypts ephemeral SDU portal credentials from the session vault.
 * Returns null safely on malformed/expired tokens or key rotation.
 */
export function decryptSduCredentials(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split(':');
  if (parts.length !== 4 || parts[0] !== VAULT_PREFIX) return null;

  try {
    const [, ivHex, tagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;

    const key = getDerivedKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const jsonStr = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed.u !== 'string' || typeof parsed.p !== 'string') {
      return null;
    }
    return {
      username: parsed.u,
      password: parsed.p,
      canSilentRelogin: parsed.s !== false,
    };
  } catch {
    return null;
  }
}

/**
 * Splits a persisted `sessions.sdu_jar` JSONB object into public HTTP cookies
 * and the internal encrypted vault entry (`__auth`).
 */
export function splitPersistedSduJar(rawJar) {
  const cookies = {};
  let encryptedAuth = null;
  let bridgeToken = null;

  if (rawJar && typeof rawJar === 'object') {
    for (const [k, v] of Object.entries(rawJar)) {
      if (k === SDU_AUTH_VAULT_KEY && typeof v === 'string') {
        encryptedAuth = v;
      } else if (k === SDU_BRIDGE_TOKEN_KEY && typeof v === 'string') {
        bridgeToken = v;
      } else if (!k.startsWith(INTERNAL_KEY_PREFIX) && typeof v === 'string') {
        cookies[k] = v;
      }
    }
  }

  return { cookies, encryptedAuth, bridgeToken };
}

/**
 * Merges a Map or plain object of SDU HTTP cookies with the internal `__auth`
 * and `__bridge` vault tokens for persistence in `sessions.sdu_jar`.
 */
export function buildPersistedSduJar(jarOrObj, encryptedAuth = null, bridgeToken = undefined) {
  const out = {};
  let existingBridge = null;
  const entries =
    jarOrObj instanceof Map
      ? jarOrObj.entries()
      : jarOrObj && typeof jarOrObj === 'object'
      ? Object.entries(jarOrObj)
      : [];

  for (const [k, v] of entries) {
    if (k === SDU_BRIDGE_TOKEN_KEY && typeof v === 'string') {
      existingBridge = v;
    } else if (!String(k).startsWith(INTERNAL_KEY_PREFIX) && typeof v === 'string') {
      out[k] = v;
    }
  }

  if (encryptedAuth && typeof encryptedAuth === 'string') {
    out[SDU_AUTH_VAULT_KEY] = encryptedAuth;
  }

  const resolvedBridge = bridgeToken !== undefined ? bridgeToken : existingBridge;
  if (resolvedBridge && typeof resolvedBridge === 'string') {
    out[SDU_BRIDGE_TOKEN_KEY] = resolvedBridge;
  }

  return out;
}
