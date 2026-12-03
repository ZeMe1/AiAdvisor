import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';

const mockSocketConnect = vi.fn();
vi.mock('cloudflare:sockets', () => ({
  connect: (...args) => mockSocketConnect(...args),
}));

import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { resetAuthRateLimiter } from '../server/middlewares/rate-limit.middleware.mjs';
import sduBridgeWorker from '../cloudflare/sdu-bridge/src/worker.mjs';

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function signTestEnvelope(privateKey, { action, username, data, expOffsetMs = 120_000, nonce }) {
  const now = Date.now();
  const envelope = {
    v: 1,
    action,
    username,
    colo: 'ALA',
    iat: now,
    exp: now + expOffsetMs,
    nonce: nonce || crypto.randomUUID(),
    data,
  };
  const bridgePayload = JSON.stringify(envelope);
  const sig = await crypto.webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    Buffer.from(bridgePayload, 'utf8')
  );
  return {
    bridgePayload,
    bridgeSignature: toBase64Url(sig),
  };
}

const SAMPLE_COURSE_REG_HTML = `
  <div class="modTitle">Course Registration (2026 - 2027 Fall)
    <select id="selectTrack"><option value="7701">Main Track</option></select>
    <input type="hidden" id="progTrack" value="TRACK0" />
  </div>
  <div class="modContent">
    Your registration is APPROVED.
    <table class="clsTbl">
      <tr>
        <td>1</td><td>CSS 215</td><td title="Dr. Ada">01-N</td><td title="Dr. Ada">02-P</td><td></td>
        <td>Data Structures & Algorithms</td><td title="2+1+0">3</td><td>5</td><td>APPROVED</td><td>0</td>
      </tr>
    </table>
  </div>
`;

const SAMPLE_CURRICULUM_HTML = `
  <div class="subTitle">2024-Information Systems (EN)<br/>Main Track</div>
  <table class="relParent">
    <tr class="absNum"><td class="num">3</td></tr>
    <tr><td>
      <table class="clsTbl">
        <tr style="color:#0000CC">
          <td>1</td><td>CSS 215</td><td>Data Structures & Algorithms</td><td></td>
          <td>2</td><td>1</td><td>3</td><td>5</td><td></td><td>CSS 108</td>
          <td><a onclick="ShowAvailableAllSections({dersKod:'CSS 215', progCode:'INF', progYear:2024, progTrack:'TRACK0', sentFrom:'NewReqByProgram'})">Choose</a></td>
          <td></td>
        </tr>
      </table>
    </td></tr>
  </table>
`;

const SAMPLE_SECTIONS_JSON = {
  CODE: 1,
  DATA: '<div class="desc"><b>CSS 215 - Data Structures & Algorithms [ 2 + 1 + 0 ] / 5 ects</b></div>',
  DATA2: [
    {
      '9901': {
        DERS_SOBE_ID: '9901',
        DERS_KOD: 'CSS 215',
        YEAR: '2026',
        TERM: '1',
        SECTION: '01-N',
        TEACHER: 'Dr. Ada',
        K_TEOR: '2',
        K_PRAT: '1',
        K_LAB: '0',
        K_QU: '3',
        QUOTA: '30',
        STUD_COUNT: '18',
        RESERVED_QUOTA: '0',
        SCHEDULED: '1',
        SCHEDULE: '1.09:30-10:20,1.10:30-11:20',
        PRACTICE: '9902',
        LAB: '',
      },
    },
    {
      '9902': {
        DERS_SOBE_ID: '9902',
        DERS_KOD: 'CSS 215',
        YEAR: '2026',
        TERM: '1',
        SECTION: '02-P',
        TEACHER: 'Dr. Ada',
        K_TEOR: '2',
        K_PRAT: '1',
        K_LAB: '0',
        K_QU: '3',
        QUOTA: '30',
        STUD_COUNT: '18',
        RESERVED_QUOTA: '0',
        SCHEDULED: '1',
        SCHEDULE: '3.11:30-12:20',
        PRACTICE: '',
        LAB: '',
      },
    },
    [],
  ],
  DATA3: { DEP_CODE: 'INF', PROG_CODE: 'INF' },
};

describe('Cloudflare Edge SDU Bridge — ECDSA P-256 Verification & End-to-End Session Sync', () => {
  const stuLogin = 'bridge_qat_stu1';
  const stu2fa = 'bridge_qat_stu2fa';
  const allUsers = [stuLogin, stu2fa];

  let kp;
  let prevEnvJwk;

  const cleanup = async () => {
    resetAuthRateLimiter();
    await pool.query('DELETE FROM sessions WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM student_data_cache WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query("DELETE FROM curriculum_cache WHERE track_id LIKE 'bridge_qat_%'");
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [allUsers]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    kp = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const pubJwk = await crypto.webcrypto.subtle.exportKey('jwk', kp.publicKey);
    prevEnvJwk = process.env.SDU_BRIDGE_PUBLIC_JWK;
    process.env.SDU_BRIDGE_PUBLIC_JWK = JSON.stringify({
      kty: pubJwk.kty,
      crv: pubJwk.crv,
      x: pubJwk.x,
      y: pubJwk.y,
    });
  });

  afterAll(async () => {
    if (prevEnvJwk === undefined) delete process.env.SDU_BRIDGE_PUBLIC_JWK;
    else process.env.SDU_BRIDGE_PUBLIC_JWK = prevEnvJwk;
    await cleanup();
  });

  it('rejects tampered, expired, replayed, and cross-user SDU bridge envelopes', async () => {
    const valid = await signTestEnvelope(kp.privateKey, {
      action: 'login_ok',
      username: stuLogin,
      data: { bridgeToken: 'v1:aa:bb' },
    });

    // 1. Tampered payload with original signature -> 401
    const tamperedPayload = valid.bridgePayload.replace(stuLogin, 'admin');
    const tamperedRes = await request(app).post('/api/auth/login').send({
      username: 'admin',
      password: '__sdu_bridge_verified__',
      bridgePayload: tamperedPayload,
      bridgeSignature: valid.bridgeSignature,
    });
    expect(tamperedRes.status).toBe(401);

    // 2. Username mismatch between request body and signed envelope -> 403
    const mismatchRes = await request(app).post('/api/auth/login').send({
      username: 'someone_else',
      password: '__sdu_bridge_verified__',
      bridgePayload: valid.bridgePayload,
      bridgeSignature: valid.bridgeSignature,
    });
    expect(mismatchRes.status).toBe(403);

    // 3. Expired envelope -> 401
    const expired = await signTestEnvelope(kp.privateKey, {
      action: 'login_ok',
      username: stuLogin,
      expOffsetMs: -60_000,
      data: { bridgeToken: 'v1:aa:bb' },
    });
    const expRes = await request(app).post('/api/auth/login').send({
      username: stuLogin,
      password: '__sdu_bridge_verified__',
      bridgePayload: expired.bridgePayload,
      bridgeSignature: expired.bridgeSignature,
    });
    expect(expRes.status).toBe(401);

    // 4. Replay prevention on identical nonce -> first succeeds (200), second fails (401)
    const replayable = await signTestEnvelope(kp.privateKey, {
      action: 'login_2fa',
      username: stuLogin,
      nonce: 'fixed-test-nonce-' + Date.now(),
      data: { bridgeToken: 'v1:cc:dd' },
    });
    const firstUse = await request(app).post('/api/auth/login').send({
      username: stuLogin,
      password: '__sdu_bridge_verified__',
      bridgePayload: replayable.bridgePayload,
      bridgeSignature: replayable.bridgeSignature,
    });
    expect(firstUse.status).toBe(200);

    const secondUse = await request(app).post('/api/auth/login').send({
      username: stuLogin,
      password: '__sdu_bridge_verified__',
      bridgePayload: replayable.bridgePayload,
      bridgeSignature: replayable.bridgeSignature,
    });
    expect(secondUse.status).toBe(401);
  });

  it('completes direct bridge login, warms student/curriculum/sections caches, and serves /api/me & /api/sections instantly', async () => {
    resetAuthRateLimiter();
    const signedLogin = await signTestEnvelope(kp.privateKey, {
      action: 'login_ok',
      username: stuLogin,
      data: {
        bridgeToken: 'v1:1122:encrypted_bridge_token',
        bundle: {
          courseRegHtml: SAMPLE_COURSE_REG_HTML,
          trackId: '7701',
          curriculumJson: { CODE: 1, DATA: SAMPLE_CURRICULUM_HTML },
          approvedSections: {
            'CSS 215': { sectionsJson: SAMPLE_SECTIONS_JSON, requestedYear: 2026 },
          },
        },
      },
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      username: stuLogin,
      password: '__sdu_bridge_verified__',
      ...signedLogin,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.status).toBe('ok');
    const cookie = loginRes.headers['set-cookie']?.[0]?.split(';')[0];
    expect(cookie).toContain('zeme_session=');

    // /api/me serves warmed registration & schedule chips immediately
    const meRes = await request(app).get('/api/me').set('Cookie', cookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.term).toBe('2026 - 2027 Fall');
    expect(meRes.body.approved).toHaveLength(1);
    expect(meRes.body.approved[0].code).toBe('CSS 215');
    expect(meRes.body.schedule.length).toBeGreaterThanOrEqual(2);

    // /api/curriculum serves warmed curriculum immediately
    const currRes = await request(app).get('/api/curriculum').set('Cookie', cookie);
    expect(currRes.status).toBe(200);
    expect(currRes.body.semesters[0].courses[0].code).toBe('CSS 215');

    // /api/bridge/context provides bridgeToken and sectionsParams for live section queries
    const ctxRes = await request(app)
      .get('/api/bridge/context?code=CSS%20215')
      .set('Cookie', cookie);
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body.bridgeToken).toBe('v1:1122:encrypted_bridge_token');
    expect(ctxRes.body.params?.pc).toBe('INF');

    // /api/bridge/sections ingests signed live sections and updates cache
    const signedSections = await signTestEnvelope(kp.privateKey, {
      action: 'sections_sync',
      username: stuLogin,
      data: {
        code: 'CSS 215',
        mufSqId: null,
        bridgeToken: 'v1:3344:rotated_bridge_token',
        sectionsJson: SAMPLE_SECTIONS_JSON,
        requestedYear: 2026,
      },
    });
    const secSyncRes = await request(app)
      .post('/api/bridge/sections')
      .set('Cookie', cookie)
      .send(signedSections);
    expect(secSyncRes.status).toBe(200);
    expect(secSyncRes.body.theory[0].section).toBe('01-N');
    expect(secSyncRes.body.seatsLeft ?? secSyncRes.body.theory[0].seatsLeft).toBe(12);
  });

  it('completes 2FA bridge flow (pending_2fa -> /api/auth/bridge-token -> /api/auth/2fa -> authed)', async () => {
    resetAuthRateLimiter();
    const signed2faInit = await signTestEnvelope(kp.privateKey, {
      action: 'login_2fa',
      username: stu2fa,
      data: { bridgeToken: 'v1:pending:2fa_token' },
    });

    const initRes = await request(app).post('/api/auth/login').send({
      username: stu2fa,
      password: '__sdu_bridge_verified__',
      ...signed2faInit,
    });
    expect(initRes.status).toBe(200);
    expect(initRes.body.status).toBe('2fa_required');
    const cookie = initRes.headers['set-cookie']?.[0]?.split(';')[0];

    const tokRes = await request(app).get('/api/auth/bridge-token').set('Cookie', cookie);
    expect(tokRes.status).toBe(200);
    expect(tokRes.body.bridgeToken).toBe('v1:pending:2fa_token');

    const signed2faDone = await signTestEnvelope(kp.privateKey, {
      action: '2fa_ok',
      username: stu2fa,
      data: {
        bridgeToken: 'v1:authed:2fa_token',
        bundle: {
          courseRegHtml: SAMPLE_COURSE_REG_HTML,
          trackId: '7701',
          curriculumJson: { CODE: 1, DATA: SAMPLE_CURRICULUM_HTML },
          approvedSections: {},
        },
      },
    });

    const doneRes = await request(app)
      .post('/api/auth/2fa')
      .set('Cookie', cookie)
      .send({ code: '123456', ...signed2faDone });
    expect(doneRes.status).toBe(200);
    expect(doneRes.body.status).toBe('ok');

    const meRes = await request(app).get('/api/me').set('Cookie', cookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user?.username).toBe(stu2fa);
  });

  it('worker.mjs: enforces instant non-KZ colo guard (503) and executes cloudflare:sockets 302 login on ALA', async () => {
    resetAuthRateLimiter();
    const privJwk = await crypto.webcrypto.subtle.exportKey('jwk', kp.privateKey);
    const workerEnv = {
      BRIDGE_PRIVATE_JWK: JSON.stringify(privJwk),
      BRIDGE_VAULT_SECRET: 'a'.repeat(64),
    };

    // 1. Non-KZ colo (e.g. WAW) must immediately return 503 retryableColo without opening a socket
    mockSocketConnect.mockClear();
    const wawReq = new Request('https://sdu-bridge.aiadvisor-sdu.workers.dev/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ai-advisor-olive.vercel.app' },
      body: JSON.stringify({ username: stu2fa, password: 'any_password' }),
    });
    Object.defineProperty(wawReq, 'cf', { value: { colo: 'WAW', country: 'KZ' } });

    const wawRes = await sduBridgeWorker.fetch(wawReq, workerEnv);
    expect(wawRes.status).toBe(503);
    const wawBody = await wawRes.json();
    expect(wawBody.retryableColo).toBe(true);
    expect(wawBody.sduUnavailable).toBe(true);
    expect(mockSocketConnect).not.toHaveBeenCalled();

    // 2. ALA colo: raw HTTP/1.1 TLS socket transport handles GET /, POST /loginAuth.php -> 302 verification.php
    const capturedRequests = [];
    mockSocketConnect.mockImplementation(() => {
      let rawWritten = '';
      let streamController = null;
      const readable = new ReadableStream({
        start(controller) {
          streamController = controller;
        },
      });
      const writable = new WritableStream({
        write(chunk) {
          rawWritten += Buffer.from(chunk).toString('utf8');
          capturedRequests.push(rawWritten);
          let httpResp;
          if (rawWritten.startsWith('GET / ')) {
            httpResp = [
              'HTTP/1.1 200 OK',
              'Set-Cookie: PHPSESSID=init_sess_01; path=/',
              'Content-Length: 2',
              'Connection: close',
              '',
              'OK',
            ].join('\r\n');
          } else if (rawWritten.startsWith('POST /loginAuth.php ')) {
            if (rawWritten.includes('valid_sdu_pass')) {
              httpResp = [
                'HTTP/1.1 302 Found',
                'Set-Cookie: PHPSESSID=auth_sess_02; path=/',
                'Location: verification.php',
                'Content-Length: 0',
                'Connection: close',
                '',
                '',
              ].join('\r\n');
            } else {
              httpResp = [
                'HTTP/1.1 200 OK',
                'Content-Type: text/html; charset=UTF-8',
                'Transfer-Encoding: chunked',
                'Connection: close',
                '',
                '15',
                '<title>Login</title>\n',
                '0',
                '',
                '',
              ].join('\r\n');
            }
          } else {
            httpResp = [
              'HTTP/1.1 200 OK',
              'Content-Length: 10',
              'Connection: close',
              '',
              'Enter code',
            ].join('\r\n');
          }
          streamController.enqueue(new Uint8Array(Buffer.from(httpResp, 'utf8')));
          streamController.close();
        },
      });
      return {
        opened: Promise.resolve({ remoteAddress: '92.47.198.154' }),
        writable,
        readable,
        close: () => Promise.resolve(),
      };
    });

    // Wrong password -> 401
    const badReq = new Request('https://sdu-bridge.aiadvisor-sdu.workers.dev/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ai-advisor-olive.vercel.app' },
      body: JSON.stringify({ username: stu2fa, password: 'wrong_password' }),
    });
    Object.defineProperty(badReq, 'cf', { value: { colo: 'ALA', country: 'KZ' } });
    const badRes = await sduBridgeWorker.fetch(badReq, workerEnv);
    expect(badRes.status).toBe(401);

    // Valid password -> 200 2fa_required + signed ECDSA P-256 envelope accepted by Express /api/auth/login
    const okReq = new Request('https://sdu-bridge.aiadvisor-sdu.workers.dev/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ai-advisor-olive.vercel.app' },
      body: JSON.stringify({ username: stu2fa, password: 'valid_sdu_pass' }),
    });
    Object.defineProperty(okReq, 'cf', { value: { colo: 'ALA', country: 'KZ' } });
    const okRes = await sduBridgeWorker.fetch(okReq, workerEnv);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('access-control-allow-credentials')).toBe('true');
    const okBody = await okRes.json();
    expect(okBody.status).toBe('2fa_required');

    const backendRes = await request(app).post('/api/auth/login').send({
      username: stu2fa,
      password: '__sdu_bridge_verified__',
      bridgePayload: okBody.bridgePayload,
      bridgeSignature: okBody.bridgeSignature,
    });
    expect(backendRes.status).toBe(200);
    expect(backendRes.body.status).toBe('2fa_required');
  });
});
