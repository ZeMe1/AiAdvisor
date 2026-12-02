import crypto from 'node:crypto';
import { HttpError } from '../errors/http-error.mjs';

export const SDU_BRIDGE_URL = 'https://sdu-bridge.aiadvisor-sdu.workers.dev';

/**
 * Public ECDSA P-256 verification key paired with the private signing key stored
 * exclusively inside Cloudflare Worker Secrets on sdu-bridge.aiadvisor-sdu.workers.dev.
 */
export const DEFAULT_BRIDGE_PUBLIC_JWK = {
  kty: 'EC',
  crv: 'P-256',
  x: 'Dl5zBjcRGfucjaa1n8cYmzFtzJ6kjGkeImdfen9riig',
  y: 'ts52qKc8rDmy8yjbHvoDv63GIdtgqQZrasrZaqV1Vtc',
};

const MAX_CLOCK_SKEW_MS = 30_000;
const MAX_NONCE_CACHE = 4_000;
const seenNonces = new Map(); // nonce -> exp timestamp

let cachedCryptoKey = null;
let cachedKeyFingerprint = null;

function pruneSeenNonces(now) {
  if (seenNonces.size < MAX_NONCE_CACHE) return;
  for (const [nonce, exp] of seenNonces.entries()) {
    if (exp < now) seenNonces.delete(nonce);
  }
  if (seenNonces.size >= MAX_NONCE_CACHE) {
    const oldestKey = seenNonces.keys().next().value;
    if (oldestKey) seenNonces.delete(oldestKey);
  }
}

function base64UrlToBuffer(b64url) {
  const normalized = String(b64url || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function resolveVerificationKey(publicJwkOverride = null) {
  const jwk =
    publicJwkOverride ||
    (process.env.SDU_BRIDGE_PUBLIC_JWK
      ? JSON.parse(process.env.SDU_BRIDGE_PUBLIC_JWK)
      : DEFAULT_BRIDGE_PUBLIC_JWK);

  const fingerprint = `${jwk.x}:${jwk.y}`;
  if (cachedCryptoKey && cachedKeyFingerprint === fingerprint) {
    return cachedCryptoKey;
  }

  const imported = await crypto.webcrypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );

  cachedCryptoKey = imported;
  cachedKeyFingerprint = fingerprint;
  return imported;
}

/**
 * Cryptographically verifies a signed SDU bridge payload using ECDSA P-256 (SHA-256),
 * enforces expiration & anti-replay nonces, and checks expected action and username.
 */
export async function verifySduBridgeEnvelope({
  bridgePayload,
  bridgeSignature,
  expectedAction,
  expectedUsername,
  publicJwkOverride = null,
}) {
  if (!bridgePayload || typeof bridgePayload !== 'string' || !bridgeSignature || typeof bridgeSignature !== 'string') {
    throw HttpError.badRequest('Missing SDU bridge payload or cryptographic signature');
  }

  let verifyKey;
  let sigBytes;
  try {
    verifyKey = await resolveVerificationKey(publicJwkOverride);
    sigBytes = base64UrlToBuffer(bridgeSignature);
  } catch {
    throw HttpError.unauthorized('Malformed SDU bridge signature');
  }

  const isValid = await crypto.webcrypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    verifyKey,
    sigBytes,
    Buffer.from(bridgePayload, 'utf8')
  );

  if (!isValid) {
    throw HttpError.unauthorized('Invalid SDU bridge cryptographic signature');
  }

  let envelope;
  try {
    envelope = JSON.parse(bridgePayload);
  } catch {
    throw HttpError.badRequest('Malformed SDU bridge payload JSON');
  }

  if (!envelope || envelope.v !== 1 || typeof envelope.action !== 'string') {
    throw HttpError.badRequest('Unsupported SDU bridge envelope version');
  }

  const now = Date.now();
  if (
    typeof envelope.iat !== 'number' ||
    typeof envelope.exp !== 'number' ||
    envelope.iat > now + MAX_CLOCK_SKEW_MS ||
    now > envelope.exp + MAX_CLOCK_SKEW_MS
  ) {
    throw HttpError.unauthorized('Expired SDU bridge token — please retry');
  }

  if (!envelope.nonce || typeof envelope.nonce !== 'string') {
    throw HttpError.badRequest('Missing SDU bridge nonce');
  }

  pruneSeenNonces(now);
  const existingExp = seenNonces.get(envelope.nonce);
  if (existingExp && existingExp >= now) {
    throw HttpError.unauthorized('Replayed SDU bridge token rejected');
  }
  seenNonces.set(envelope.nonce, envelope.exp + MAX_CLOCK_SKEW_MS);

  if (expectedAction) {
    const allowed = Array.isArray(expectedAction) ? expectedAction : [expectedAction];
    if (!allowed.includes(envelope.action)) {
      throw HttpError.badRequest(`Unexpected SDU bridge action: ${envelope.action}`);
    }
  }

  if (expectedUsername) {
    if (String(envelope.username || '').trim().toLowerCase() !== String(expectedUsername).trim().toLowerCase()) {
      throw HttpError.forbidden('SDU bridge envelope username mismatch');
    }
  }

  return envelope;
}
