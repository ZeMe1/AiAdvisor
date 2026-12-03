/**
 * AiAdvisor — Cloudflare Edge SDU Bridge Worker (executes in colo: ALA, Almaty KZ).
 *
 * Uses direct raw TLSv1.3 sockets (`cloudflare:sockets`) to https://my.sdu.edu.kz:443
 * so requests arrive at Apache/2.4.66 from a clean Kazakhstan IPv4 address without
 * Cloudflare CDN subrequest headers (`CF-Worker`, `CF-EW-Via`, or IPv6 `CF-Connecting-IP`).
 * Encrypts SDU session state with AES-256-GCM and signs all responses with ECDSA P-256.
 */

import { connect } from 'cloudflare:sockets';

const SDU_HOST = 'my.sdu.edu.kz';
const SDU_PORT = 443;
const SDU_BASE = `https://${SDU_HOST}`;
const SDU_UA = 'ZeMe/1.0 (SDU schedule planner)';
const ENVELOPE_TTL_MS = 120_000;
const CONNECT_TIMEOUT_MS = 3_800;
const READ_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024; // 4 MB safety cap
const KZ_COLOS = new Set(['ALA', 'NQZ', 'AKX']);

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/ai-advisor[a-z0-9-]*\.vercel\.app$/i,
  /^http:\/\/localhost:\d+$/i,
  /^http:\/\/127\.0\.0\.1:\d+$/i,
];

function resolveCorsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin))
    ? origin
    : 'https://ai-advisor-olive.vercel.app';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (!hex || hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function importVaultKey(secretHex) {
  const raw = hexToBytes(secretHex);
  if (raw.length !== 32) {
    throw new Error('BRIDGE_VAULT_SECRET must be a 64-char hex string');
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptVaultToken(env, payloadObj) {
  const key = await importVaultKey(env.BRIDGE_VAULT_SECRET);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payloadObj));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded));
  return `v1:${bytesToHex(iv)}:${bytesToHex(encrypted)}`;
}

async function decryptVaultToken(env, token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const key = await importVaultKey(env.BRIDGE_VAULT_SECRET);
    const iv = hexToBytes(parts[1]);
    const cipherBytes = hexToBytes(parts[2]);
    if (iv.length !== 12 || cipherBytes.length < 17) return null;
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  } catch {
    return null;
  }
}

async function signEnvelope(env, { action, username, colo, data }) {
  const privateJwk = JSON.parse(env.BRIDGE_PRIVATE_JWK);
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const now = Date.now();
  const envelope = {
    v: 1,
    action,
    username: String(username || ''),
    colo: colo || null,
    iat: now,
    exp: now + ENVELOPE_TTL_MS,
    nonce: crypto.randomUUID(),
    data,
  };

  const bridgePayload = JSON.stringify(envelope);
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    new TextEncoder().encode(bridgePayload)
  );

  return {
    bridgePayload,
    bridgeSignature: bytesToBase64Url(new Uint8Array(sigBuf)),
  };
}

function findHeaderSeparator(buf) {
  for (let i = 0; i <= buf.byteLength - 4; i++) {
    if (buf[i] === 13 && buf[i + 1] === 10 && buf[i + 2] === 13 && buf[i + 3] === 10) {
      return i;
    }
  }
  return -1;
}

function decodeChunkedBytes(buf) {
  const parts = [];
  let pos = 0;
  const len = buf.byteLength;
  const asciiDecoder = new TextDecoder('latin1');

  while (pos < len) {
    let lineEnd = -1;
    for (let i = pos; i < len - 1; i++) {
      if (buf[i] === 13 && buf[i + 1] === 10) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd === -1) break;

    const sizeHex = asciiDecoder.decode(buf.subarray(pos, lineEnd)).split(';')[0].trim();
    const chunkSize = parseInt(sizeHex, 16);
    if (!Number.isFinite(chunkSize) || chunkSize < 0) break;

    pos = lineEnd + 2;
    if (chunkSize === 0) break;

    const end = Math.min(pos + chunkSize, len);
    parts.push(buf.subarray(pos, end));
    pos = end;

    if (pos + 1 < len && buf[pos] === 13 && buf[pos + 1] === 10) {
      pos += 2;
    }
  }

  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

function withTimeout(promise, ms, message) {
  let timeoutId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
}

async function rawTlsSduRequest(method, targetPath, { headers = {}, bodyStr = '', timeoutMs = READ_TIMEOUT_MS } = {}) {
  const sock = connect({ hostname: SDU_HOST, port: SDU_PORT }, { secureTransport: 'on' });

  const ioPromise = (async () => {
    // Fail fast when the SDU Geo-IP firewall drops the TCP SYN (non-KZ colo)
    await withTimeout(sock.opened, CONNECT_TIMEOUT_MS, 'TLS connect timeout');

    const encoder = new TextEncoder();
    const bodyBytes = bodyStr ? encoder.encode(bodyStr) : new Uint8Array(0);

    const reqLines = [
      `${method} ${targetPath} HTTP/1.1`,
      `Host: ${SDU_HOST}`,
      `User-Agent: ${SDU_UA}`,
      'Accept: text/html,application/json,*/*',
      'Accept-Encoding: identity',
    ];

    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && v !== null && v !== '') {
        reqLines.push(`${k}: ${v}`);
      }
    }

    if (method === 'POST' || bodyBytes.byteLength > 0) {
      reqLines.push(`Content-Length: ${bodyBytes.byteLength}`);
    }
    reqLines.push('Connection: close');
    reqLines.push('', '');

    const headBytes = encoder.encode(reqLines.join('\r\n'));
    const fullReq = new Uint8Array(headBytes.byteLength + bodyBytes.byteLength);
    fullReq.set(headBytes, 0);
    if (bodyBytes.byteLength > 0) {
      fullReq.set(bodyBytes, headBytes.byteLength);
    }

    const writer = sock.writable.getWriter();
    await writer.write(fullReq);
    writer.releaseLock();

    const reader = sock.readable.getReader();
    const chunks = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          throw new Error('SDU response exceeded maximum buffer size');
        }
      }
    }
    reader.releaseLock();

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }

    const sepIdx = findHeaderSeparator(merged);
    if (sepIdx === -1) {
      throw new Error('Malformed HTTP response from SDU portal');
    }

    const rawHeaderText = new TextDecoder('utf-8').decode(merged.subarray(0, sepIdx));
    const headerLines = rawHeaderText.split('\r\n');
    const statusLine = headerLines[0] || '';
    const status = Number(statusLine.split(/\s+/)[1]) || 0;

    const respHeaders = {};
    const setCookies = [];
    for (let i = 1; i < headerLines.length; i++) {
      const line = headerLines[i];
      const colon = line.indexOf(':');
      if (colon > 0) {
        const key = line.slice(0, colon).trim().toLowerCase();
        const val = line.slice(colon + 1).trim();
        if (key === 'set-cookie') {
          setCookies.push(val);
        } else {
          respHeaders[key] = val;
        }
      }
    }

    let bodySlice = merged.subarray(sepIdx + 4);
    if (/chunked/i.test(respHeaders['transfer-encoding'] || '')) {
      bodySlice = decodeChunkedBytes(bodySlice);
    } else if (respHeaders['content-length']) {
      const expectedLen = Number(respHeaders['content-length']);
      if (Number.isFinite(expectedLen) && expectedLen >= 0 && expectedLen <= bodySlice.byteLength) {
        bodySlice = bodySlice.subarray(0, expectedLen);
      }
    }

    if (/gzip/i.test(respHeaders['content-encoding'] || '') && bodySlice.byteLength > 0) {
      const ds = new Response(bodySlice).body.pipeThrough(new DecompressionStream('gzip'));
      const decompressedBuf = await new Response(ds).arrayBuffer();
      bodySlice = new Uint8Array(decompressedBuf);
    }

    const text = new TextDecoder('utf-8').decode(bodySlice);
    return {
      status,
      location: respHeaders.location || null,
      setCookies,
      text,
    };
  })();

  try {
    return await withTimeout(ioPromise, CONNECT_TIMEOUT_MS + timeoutMs, 'TLS socket timeout');
  } finally {
    await sock.close().catch(() => {});
  }
}

function normalizeSduPath(pathOrUrl) {
  if (!pathOrUrl) return '/';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    const u = new URL(pathOrUrl);
    return `${u.pathname}${u.search}`;
  }
  return pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
}

class SduEdgeClient {
  constructor(initialState = {}) {
    this.jar = new Map(Object.entries(initialState.jar || {}));
    this.username = initialState.u || '';
    this.password = initialState.p || '';
    this.canSilentRelogin = initialState.s !== false;
  }

  jarObject() {
    const out = {};
    for (const [k, v] of this.jar.entries()) {
      if (!String(k).startsWith('__') && typeof v === 'string') {
        out[k] = v;
      }
    }
    return out;
  }

  toVaultState() {
    return {
      u: this.username,
      p: this.password,
      jar: this.jarObject(),
      s: Boolean(this.canSilentRelogin),
    };
  }

  #cookieHeader() {
    return [...this.jar.entries()]
      .filter(([k]) => !String(k).startsWith('__'))
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  #absorbSetCookies(setCookies) {
    for (const raw of setCookies || []) {
      const pair = raw.split(';')[0];
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        this.jar.set(k, v);
      }
    }
  }

  async req(method, path, { form, referer, xhr, isAuthFlow = false, timeoutMs = READ_TIMEOUT_MS } = {}) {
    const targetPath = normalizeSduPath(path);
    const headers = {};
    const cookieStr = this.#cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;
    if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (referer) headers.Referer = referer;
    if (xhr) headers['X-Requested-With'] = 'XMLHttpRequest';
    const bodyStr = form ? new URLSearchParams(form).toString() : '';

    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await rawTlsSduRequest(method, targetPath, {
          headers,
          bodyStr,
          timeoutMs,
        });

        const isUnauthRejection =
          !isAuthFlow &&
          (res.status === 302 ||
            /loginAuth\.php|verification\.php/i.test(res.location || '') ||
            res.text.includes('#!3%6$#@458') ||
            /name="password"|<title>\s*Login/i.test(res.text));

        if (!isUnauthRejection) {
          this.#absorbSetCookies(res.setCookies);
        }

        return {
          status: res.status,
          location: res.location,
          text: res.text,
        };
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    }

    const netErr = new Error(
      `Unable to reach SDU portal (${lastErr?.message || 'timeout'}). Please check network connectivity and try again`
    );
    netErr.sduUnavailable = true;
    throw netErr;
  }

  async login(username, password) {
    this.username = String(username);
    this.password = String(password);

    await this.req('GET', '/', { isAuthFlow: true });
    const r = await this.req('POST', '/loginAuth.php', {
      form: { username: this.username, password: this.password, modstring: '', LogIn: ' Log in ' },
      referer: `${SDU_BASE}/`,
      isAuthFlow: true,
    });

    if (r.status !== 302) {
      return { ok: false };
    }

    if (/verification/i.test(r.location || '')) {
      await this.req('GET', '/verification.php', {
        referer: `${SDU_BASE}/loginAuth.php`,
        isAuthFlow: true,
      });
      this.canSilentRelogin = false;
      return { ok: true, needs2fa: true };
    }

    await this.req('GET', r.location || '/index.php', {
      referer: `${SDU_BASE}/loginAuth.php`,
      isAuthFlow: true,
    });
    this.canSilentRelogin = true;
    return { ok: true, needs2fa: false };
  }

  async submit2fa(code) {
    const r = await this.req('POST', '/verification.php', {
      form: { code: String(code) },
      referer: `${SDU_BASE}/verification.php`,
      isAuthFlow: true,
    });
    if (r.status !== 302) {
      return { ok: false };
    }
    await this.req('GET', r.location || '/loginAuth.php?verified=1', { isAuthFlow: true });
    await this.req('GET', '/index.php', {
      referer: `${SDU_BASE}/loginAuth.php`,
      isAuthFlow: true,
    });
    if (this.jar.has('uname')) {
      this.canSilentRelogin = true;
    }
    return { ok: true };
  }

  async trySilentRelogin() {
    if (!this.username || !this.password || !this.canSilentRelogin) {
      return false;
    }
    const fresh = new SduEdgeClient({
      u: this.username,
      p: this.password,
      jar: this.jar.has('uname') ? { uname: this.jar.get('uname') } : {},
      s: true,
    });
    const r = await fresh.login(this.username, this.password);
    if (!r.ok || r.needs2fa) {
      this.canSilentRelogin = false;
      return false;
    }
    this.jar = fresh.jar;
    return true;
  }

  async ajx(action, params, retried = false) {
    const form = { ajx: '1', mod: 'course_reg', action, ...params };
    form[String(Date.now())] = '';
    const r = await this.req('POST', '/index.php', {
      form,
      xhr: true,
      referer: `${SDU_BASE}/index.php?mod=course_reg`,
    });

    if (r.status === 302 || /loginAuth\.php|verification\.php/i.test(r.location || '')) {
      if (!retried && (await this.trySilentRelogin())) {
        return this.ajx(action, params, true);
      }
      const err = new Error('Portal session expired — please log in again');
      err.sessionExpired = true;
      throw err;
    }

    if (r.status !== 200) {
      throw new Error(`SDU ajx ${action}: HTTP ${r.status}`);
    }

    try {
      return JSON.parse(r.text);
    } catch {
      if (
        r.text.includes('#!3%6$#@458') ||
        /name="password"|loginAuth\.php|verification\.php|<title>\s*Login/i.test(r.text)
      ) {
        if (!retried && (await this.trySilentRelogin())) {
          return this.ajx(action, params, true);
        }
        const err = new Error('Portal session expired — please log in again');
        err.sessionExpired = true;
        throw err;
      }
      throw new Error(`SDU ajx ${action}: unexpected portal response`);
    }
  }

  async fetchCourseRegHtml(retried = false) {
    const r = await this.req('GET', '/index.php?mod=course_reg', {
      referer: `${SDU_BASE}/index.php`,
    });
    const unauthed =
      r.status === 302 ||
      /loginAuth\.php|verification\.php/i.test(r.location || '') ||
      /name="password"|<title>\s*Login/i.test(r.text || '');

    if (unauthed) {
      if (!retried && (await this.trySilentRelogin())) {
        return this.fetchCourseRegHtml(true);
      }
      const err = new Error('Portal session expired — please log in again');
      err.sessionExpired = true;
      throw err;
    }
    return r.text;
  }

  async fetchWarmBundle() {
    const courseRegHtml = await this.fetchCourseRegHtml();

    const selectMatch = courseRegHtml.match(
      /id=["']selectTrack["'][^>]*>[\s\S]*?<option[^>]*value=["']([^"']+)["']/i
    );
    const trackId = selectMatch ? selectMatch[1].trim() : null;

    let curriculumJson = null;
    let defaultParams = null;

    if (trackId) {
      try {
        const cj = await this.ajx('ShowSearchTypesChanged', { mtype: 'by_prog', id: trackId });
        if (String(cj?.CODE) === '1' && typeof cj.DATA === 'string') {
          curriculumJson = cj;
          const fnMatch = cj.DATA.match(/ShowAvailableAllSections\(\s*\{([\s\S]*?)\}\s*\)/);
          if (fnMatch) {
            const body = fnMatch[1];
            const readArg = (k) => {
              const m = body.match(new RegExp(`${k}\\s*:\\s*(?:'([^']*)'|"([^"]*)"|(-?\\d+))`));
              return m ? m[1] ?? m[2] ?? Number(m[3]) : null;
            };
            defaultParams = {
              pc: readArg('progCode'),
              py: readArg('progYear'),
              track: readArg('progTrack') || 'TRACK0',
            };
          }
        }
      } catch {
        // Non-fatal if user is Advisor/Admin without student curriculum track
      }
    }

    const approvedSections = {};
    if (defaultParams?.pc) {
      const codeMatches = [
        ...courseRegHtml.matchAll(/<td[^>]*>\s*([A-Z]{2,4}\s?\d{3}[A-Z]?)\s*<\/td>/gi),
      ];
      const uniqueCodes = [...new Set(codeMatches.map((m) => m[1].replace(/\s+/g, ' ').trim()))].slice(
        0,
        8
      );

      await Promise.allSettled(
        uniqueCodes.map(async (dk) => {
          const res = await this.fetchSectionsRaw({
            dk,
            pc: defaultParams.pc,
            py: defaultParams.py,
            track: defaultParams.track,
          });
          if (res?.sectionsJson) {
            approvedSections[dk.toUpperCase()] = res;
          }
        })
      );
    }

    return {
      courseRegHtml,
      trackId,
      curriculumJson,
      approvedSections,
    };
  }

  async fetchSectionsRaw({ dk, pc, py, track, mufSqId }) {
    const cleanTrack = track || 'TRACK0';
    if (pc) {
      const years = [...new Set([new Date().getFullYear(), py].filter(Boolean))];
      for (const y of years) {
        const json = await this.ajx('ShowAvailableAllSections', {
          dk,
          pc,
          py: y,
          track: cleanTrack,
          ...(mufSqId ? { muf_sq_id: mufSqId } : {}),
        });
        if (String(json?.CODE) === '1') {
          return { sectionsJson: json, requestedYear: y };
        }
      }
    }

    const searchJson = await this.ajx('SearchCourse', { dk, track: cleanTrack });
    if (String(searchJson?.CODE) === '1') {
      return { sectionsJson: searchJson, requestedYear: null };
    }

    return { sectionsJson: null, requestedYear: null };
  }
}

export default {
  async fetch(request, env) {
    const corsHeaders = resolveCorsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const colo = request.cf?.colo || null;

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'aiadvisor-sdu-bridge',
          transport: 'cloudflare:sockets',
          colo,
          kzColo: KZ_COLOS.has(colo),
          country: request.cf?.country || null,
        },
        200,
        corsHeaders
      );
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
    }

    // Instant guard: SDU's Geo-IP firewall drops TCP SYNs from non-Kazakhstan colos (e.g. WAW/HEL/HKG).
    // Reject immediately in <1ms instead of hanging on a blocked TCP socket so the client can hop to ALA.
    if (colo && !KZ_COLOS.has(colo)) {
      return jsonResponse(
        {
          error: `SDU portal is temporarily unreachable: your request was routed via Cloudflare ${colo} outside Kazakhstan. Please try again in a few minutes`,
          sduUnavailable: true,
          retryableColo: true,
          colo,
        },
        503,
        corsHeaders
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, corsHeaders);
    }

    try {
      if (url.pathname === '/login') {
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (!username || !password) {
          return jsonResponse({ error: 'Username and password are required' }, 400, corsHeaders);
        }

        const sdu = new SduEdgeClient();
        const res = await sdu.login(username, password);
        if (!res.ok) {
          return jsonResponse({ error: 'Invalid username or password' }, 401, corsHeaders);
        }

        const bridgeToken = await encryptVaultToken(env, sdu.toVaultState());

        if (res.needs2fa) {
          const signed = await signEnvelope(env, {
            action: 'login_2fa',
            username,
            colo,
            data: { bridgeToken },
          });
          console.log(JSON.stringify({ event: 'sdu_bridge_login_2fa', colo }));
          return jsonResponse({ status: '2fa_required', ...signed }, 200, corsHeaders);
        }

        const bundle = await sdu.fetchWarmBundle();
        const updatedToken = await encryptVaultToken(env, sdu.toVaultState());
        const signed = await signEnvelope(env, {
          action: 'login_ok',
          username,
          colo,
          data: { bridgeToken: updatedToken, bundle },
        });
        console.log(JSON.stringify({ event: 'sdu_bridge_login_ok', colo }));
        return jsonResponse({ status: 'ok', ...signed }, 200, corsHeaders);
      }

      if (url.pathname === '/2fa') {
        const code = String(body.code || '').trim();
        const state = await decryptVaultToken(env, body.bridgeToken);
        if (!state || !state.u) {
          return jsonResponse({ error: '2FA verification session expired — please log in again' }, 400, corsHeaders);
        }
        if (!/^\d{6}$/.test(code)) {
          return jsonResponse({ error: 'Confirmation code must be exactly 6 digits' }, 400, corsHeaders);
        }

        const sdu = new SduEdgeClient(state);
        const r = await sdu.submit2fa(code);
        if (!r.ok) {
          return jsonResponse(
            {
              error:
                'Invalid or expired verification code. Please sign out and log in again to receive a new code.',
            },
            401,
            corsHeaders
          );
        }

        const bundle = await sdu.fetchWarmBundle();
        const updatedToken = await encryptVaultToken(env, sdu.toVaultState());
        const signed = await signEnvelope(env, {
          action: '2fa_ok',
          username: sdu.username,
          colo,
          data: { bridgeToken: updatedToken, bundle },
        });
        console.log(JSON.stringify({ event: 'sdu_bridge_2fa_ok', colo }));
        return jsonResponse({ status: 'ok', ...signed }, 200, corsHeaders);
      }

      if (url.pathname === '/me') {
        const state = await decryptVaultToken(env, body.bridgeToken);
        if (!state || !state.u) {
          return jsonResponse({ error: 'Bridge session token is missing or invalid', sessionExpired: true }, 401, corsHeaders);
        }

        const sdu = new SduEdgeClient(state);
        const bundle = await sdu.fetchWarmBundle();
        const updatedToken = await encryptVaultToken(env, sdu.toVaultState());
        const signed = await signEnvelope(env, {
          action: 'me_sync',
          username: sdu.username,
          colo,
          data: { bridgeToken: updatedToken, bundle },
        });
        return jsonResponse({ ok: true, ...signed }, 200, corsHeaders);
      }

      if (url.pathname === '/sections') {
        const state = await decryptVaultToken(env, body.bridgeToken);
        if (!state || !state.u) {
          return jsonResponse({ error: 'Bridge session token is missing or invalid', sessionExpired: true }, 401, corsHeaders);
        }
        const dk = String(body.dk || '').trim().toUpperCase();
        if (!dk) {
          return jsonResponse({ error: 'Course code (dk) is required' }, 400, corsHeaders);
        }

        const sdu = new SduEdgeClient(state);
        const result = await sdu.fetchSectionsRaw({
          dk,
          pc: body.pc || null,
          py: body.py || null,
          track: body.track || 'TRACK0',
          mufSqId: body.mufSqId || null,
        });
        const updatedToken = await encryptVaultToken(env, sdu.toVaultState());
        const signed = await signEnvelope(env, {
          action: 'sections_sync',
          username: sdu.username,
          colo,
          data: {
            code: dk,
            mufSqId: body.mufSqId || null,
            bridgeToken: updatedToken,
            sectionsJson: result.sectionsJson,
            requestedYear: result.requestedYear,
          },
        });
        return jsonResponse({ ok: true, ...signed }, 200, corsHeaders);
      }

      if (url.pathname === '/electives') {
        const state = await decryptVaultToken(env, body.bridgeToken);
        if (!state || !state.u) {
          return jsonResponse({ error: 'Bridge session token is missing or invalid', sessionExpired: true }, 401, corsHeaders);
        }
        const dk = String(body.dk || '').trim();
        const sdu = new SduEdgeClient(state);
        const electivesJson = await sdu.ajx('ShowElectiveCoursesByElCode', {
          sentFrom: 'NewReqByProgram',
          dk,
          muf_sq_id: body.mufSqId ?? '',
          period_no: body.periodNo ?? '',
          group_title: body.groupTitle ?? '',
          pc: body.pc ?? '',
          py: body.py ?? '',
          track: body.track ?? 'TRACK0',
          ctp: body.codeType ?? 'R',
          lg: body.lgCode ?? '',
          type: body.type ?? 'NAE',
        });
        const updatedToken = await encryptVaultToken(env, sdu.toVaultState());
        const signed = await signEnvelope(env, {
          action: 'electives_sync',
          username: sdu.username,
          colo,
          data: {
            dk,
            bridgeToken: updatedToken,
            electivesJson,
          },
        });
        return jsonResponse({ ok: true, ...signed }, 200, corsHeaders);
      }

      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    } catch (err) {
      const status = err.sessionExpired ? 401 : err.sduUnavailable ? 502 : 500;
      console.error(JSON.stringify({ event: 'sdu_bridge_error', path: url.pathname, colo, status, message: err.message }));
      const message =
        err.sduUnavailable && !KZ_COLOS.has(colo)
          ? `SDU portal is temporarily unreachable: your request was routed via Cloudflare ${colo || 'edge'} outside Kazakhstan. Please try again in a few minutes`
          : err.message || 'Bridge error';
      return jsonResponse(
        {
          error: message,
          ...(err.sessionExpired ? { sessionExpired: true } : {}),
          ...(err.sduUnavailable ? { sduUnavailable: true } : {}),
        },
        status,
        corsHeaders
      );
    }
  },
};
