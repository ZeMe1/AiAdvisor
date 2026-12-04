import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { DEMO_GROUP_NAME, DEMO_PERSONAS } from '../server/services/demo-accounts.service.mjs';

describe('Stage 1.1 — One-Click Reviewer Demo Accounts (Student, Advisor, Administrator)', () => {
  const demoSessionIds = [];

  function extractSessionCookie(res) {
    const raw = res.headers['set-cookie']?.[0] || '';
    const pair = raw.split(';')[0] || '';
    const sid = pair.replace(/^zeme_session=/, '').trim();
    if (sid) demoSessionIds.push(sid);
    return pair;
  }

  beforeAll(async () => {
    await initDb();
  });

  afterAll(async () => {
    if (demoSessionIds.length > 0) {
      await pool
        .query('DELETE FROM sessions WHERE id = ANY($1::text[])', [demoSessionIds])
        .catch(() => {});
    }
  });

  it('rejects invalid demo roles with HTTP 400 and enforces ENABLE_DEMO_LOGIN=false guard with HTTP 403', async () => {
    const badRes = await request(app)
      .post('/api/demo/login')
      .set('X-Forwarded-For', '203.0.113.51')
      .send({ role: 'SuperUser' });
    expect(badRes.status).toBe(400);

    const prevFlag = process.env.ENABLE_DEMO_LOGIN;
    process.env.ENABLE_DEMO_LOGIN = 'false';
    try {
      const disabledRes = await request(app)
        .post('/api/demo/login')
        .set('X-Forwarded-For', '203.0.113.52')
        .send({ role: 'Student' });
      expect(disabledRes.status).toBe(403);
      expect(disabledRes.body.error).toContain('disabled');
    } finally {
      if (prevFlag === undefined) delete process.env.ENABLE_DEMO_LOGIN;
      else process.env.ENABLE_DEMO_LOGIN = prevFlag;
    }
  });

  it('logs in as Student Demo in 1 click and immediately serves /api/me, curriculum, sections, progress, recommendations, dialog and AI chat', async () => {
    const loginRes = await request(app)
      .post('/api/demo/login')
      .set('X-Forwarded-For', '203.0.113.53')
      .send({ role: 'Student' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.status).toBe('ok');
    expect(loginRes.body.role).toBe('Student');
    expect(loginRes.body.username).toBe(DEMO_PERSONAS.Student.username);

    const cookie = extractSessionCookie(loginRes);
    expect(cookie).toMatch(/^zeme_session=/);

    const [meRes, profRes, currRes, secRes, progRes, recRes, dialogRes, chatRes, elecRes, elecSecRes] =
      await Promise.all([
        request(app).get('/api/me').set('Cookie', cookie),
        request(app).get('/api/profile').set('Cookie', cookie),
        request(app).get('/api/curriculum').set('Cookie', cookie),
        request(app).get('/api/sections?code=INF%20202&mufSqId=demo&cacheOnly=1').set('Cookie', cookie),
        request(app).get('/api/progress').set('Cookie', cookie),
        request(app).get('/api/recommendations').set('Cookie', cookie),
        request(app).get('/api/messages/student/dialog').set('Cookie', cookie),
        request(app).get('/api/chat/messages').set('Cookie', cookie),
        request(app)
          .post('/api/electives')
          .set('Cookie', cookie)
          .send({
            dk: 'XXX 3XX',
            mufSqId: 'demo-el-tech',
            periodNo: 5,
            groupName: 'Technical Elective',
            candidates: ['INF 228', 'INF 369', 'INF 391'],
            codeType: 'R',
            lgCode: 'EN',
            type: 'AE',
          }),
        request(app)
          .get('/api/sections?code=INF%20228&mufSqId=demo-el-tech&cacheOnly=1')
          .set('Cookie', cookie),
      ]);

    expect(meRes.status).toBe(200);
    expect(meRes.body.authenticated).toBe(true);
    expect(meRes.body.approved.length).toBeGreaterThanOrEqual(2);

    expect(profRes.status).toBe(200);
    expect(profRes.body.role).toBe('Student');

    expect(currRes.status).toBe(200);
    expect(currRes.body.semesters.length).toBeGreaterThanOrEqual(6);

    expect(secRes.status).toBe(200);
    expect(secRes.body.course?.code).toBe('INF 202');
    expect(secRes.body.theory.length).toBeGreaterThanOrEqual(2);

    expect(elecRes.status).toBe(200);
    expect(elecRes.body.courses.some((c) => c.code === 'INF 228' && /UX\/UI/i.test(c.name))).toBe(true);

    expect(elecSecRes.status).toBe(200);
    expect(elecSecRes.body.course?.code).toBe('INF 228');
    expect(elecSecRes.body.theory.length).toBeGreaterThanOrEqual(1);

    expect(progRes.status).toBe(200);
    expect(progRes.body.hasGpaData).toBe(true);

    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendedSet.length).toBeGreaterThanOrEqual(1);

    expect(dialogRes.status).toBe(200);
    expect(dialogRes.body.assigned).toBe(true);
    expect(dialogRes.body.group?.name).toBe(DEMO_GROUP_NAME);
    expect(dialogRes.body.advisor?.username).toBe(DEMO_PERSONAS.Advisor.username);
    expect(dialogRes.body.messages.length).toBeGreaterThanOrEqual(2);

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.messages.length).toBeGreaterThanOrEqual(2);

    // Idempotency check: second Student Demo login must not duplicate seeded messages
    const msgCountBefore = dialogRes.body.messages.length;
    const secondLogin = await request(app)
      .post('/api/demo/login')
      .set('X-Forwarded-For', '203.0.113.53')
      .send({ role: 'Student' });
    expect(secondLogin.status).toBe(200);
    const cookie2 = extractSessionCookie(secondLogin);

    const dialogAfter = await request(app).get('/api/messages/student/dialog').set('Cookie', cookie2);
    expect(dialogAfter.status).toBe(200);
    expect(dialogAfter.body.messages.length).toBe(msgCountBefore);
  });

  it('logs in as Advisor Demo in 1 click, serves Advisor Inbox with DEMO-IS-24 student snapshots, and denies /api/admin/*', async () => {
    const loginRes = await request(app)
      .post('/api/demo/login')
      .set('X-Forwarded-For', '203.0.113.54')
      .send({ role: 'Advisor' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.role).toBe('Advisor');
    const cookie = extractSessionCookie(loginRes);

    const [inboxRes, adminRes] = await Promise.all([
      request(app).get('/api/messages/advisor/inbox').set('Cookie', cookie),
      request(app).get('/api/admin/users').set('Cookie', cookie),
    ]);

    expect(inboxRes.status).toBe(200);
    expect(inboxRes.body.groups.some((g) => g.name === DEMO_GROUP_NAME)).toBe(true);
    expect(inboxRes.body.students.length).toBeGreaterThanOrEqual(3);
    const primaryStudent = inboxRes.body.students.find(
      (s) => s.username === DEMO_PERSONAS.Student.username
    );
    expect(primaryStudent).toBeDefined();
    expect(primaryStudent.academicSnapshot.readOnly).toBe(true);

    expect(adminRes.status).toBe(403);
  });

  it('logs in as Administrator Demo in 1 click, serves admin analytics & audit logs, and cleanly invalidates session on logout', async () => {
    const loginRes = await request(app)
      .post('/api/demo/login')
      .set('X-Forwarded-For', '203.0.113.55')
      .send({ role: 'Administrator' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.role).toBe('Administrator');
    const cookie = extractSessionCookie(loginRes);

    const [usersRes, analyticsRes, auditRes] = await Promise.all([
      request(app).get('/api/admin/users').set('Cookie', cookie),
      request(app).get('/api/admin/analytics?period=14d').set('Cookie', cookie),
      request(app)
        .get(`/api/admin/audit-logs?actor=${encodeURIComponent(DEMO_PERSONAS.Administrator.username)}`)
        .set('Cookie', cookie),
    ]);

    expect(usersRes.status).toBe(200);
    expect(Array.isArray(usersRes.body)).toBe(true);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.kpis.monthlyActiveUsers).toBeGreaterThanOrEqual(1);

    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.some((l) => l.action === 'DEMO_SESSION_STARTED')).toBe(true);

    // Logout must delete the demo session cleanly using standard /api/auth/logout
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('X-Forwarded-For', '203.0.113.55')
      .set('Cookie', cookie);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app).get('/api/admin/users').set('Cookie', cookie);
    expect(afterLogout.status).toBe(401);
  });

  it('preserves English-only UI and No-False-Logout rules on updated Login.jsx', () => {
    const loginSrc = fs.readFileSync(path.join(process.cwd(), 'web/src/components/Login.jsx'), 'utf8');
    expect(/[а-яёА-ЯЁ]/.test(loginSrc)).toBe(false);
    expect(loginSrc.includes('handleAuthError')).toBe(false);
  });
});
