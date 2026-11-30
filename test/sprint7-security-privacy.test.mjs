import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { groupRepository } from '../server/repositories/group.repository.mjs';
import { messagesRepository } from '../server/repositories/messages.repository.mjs';
import { resetAuthRateLimiter } from '../server/middlewares/rate-limit.middleware.mjs';
import { validatePasswordPolicy, sanitizeCsvCell } from '../server/utils/security-policy.mjs';

describe('Sprint 7 — US34: Security Hardening, Brute-Force Protection, OWASP Headers & Chat Privacy Audit', () => {
  const adminUser = 's7qat_sec_admin';
  const advA = 's7qat_sec_adva';
  const advB = 's7qat_sec_advb';
  const studentA = 's7qat_sec_stua';
  const studentB = 's7qat_sec_stub';

  const allUsers = [adminUser, advA, advB, studentA, studentB];
  const groupNames = ['S7QAT-SEC-GA', 'S7QAT-SEC-GB'];

  const sidAdmin = crypto.randomBytes(24).toString('hex');
  const sidStudentB = crypto.randomBytes(24).toString('hex');
  const sidAdvB = crypto.randomBytes(24).toString('hex');

  const adminCookie = `zeme_session=${sidAdmin}`;
  const studentBCookie = `zeme_session=${sidStudentB}`;
  const advBCookie = `zeme_session=${sidAdvB}`;

  const PRIVATE_DIALOG_TEXT = 'Strictly confidential academic discussion between Student A and Advisor A';

  let gA;
  let gB;

  const cleanup = async () => {
    resetAuthRateLimiter();
    await pool.query('DELETE FROM sessions WHERE id = ANY($1::text[])', [
      [sidAdmin, sidStudentB, sidAdvB],
    ]);
    await pool.query('DELETE FROM audit_logs WHERE actor_username = ANY($1::text[])', [allUsers]);
    await pool.query(
      'DELETE FROM advisor_messages WHERE student_username = ANY($1::text[]) OR advisor_username = ANY($1::text[])',
      [allUsers]
    );
    await pool.query('DELETE FROM group_members WHERE username = ANY($1::text[])', [
      [studentA, studentB],
    ]);
    for (const name of groupNames) {
      const existing = await groupRepository.findGroupByName(name);
      if (existing) await groupRepository.deleteGroup(existing.id);
    }
    await pool.query('DELETE FROM user_presence WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [allUsers]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const insertUser = async (username, displayName, role) => {
      const { rows } = await pool.query(
        `INSERT INTO users (username, display_name, role, is_blocked)
         VALUES ($1, $2, $3, false)
         ON CONFLICT (username) DO UPDATE SET role = EXCLUDED.role, is_blocked = false
         RETURNING id`,
        [username, displayName, role]
      );
      return rows[0].id;
    };

    const idAdmin = await insertUser(adminUser, 'Security Admin', 'Administrator');
    await insertUser(advA, 'Dr. Advisor A', 'Advisor');
    const idAdvB = await insertUser(advB, 'Dr. Advisor B', 'Advisor');
    await insertUser(studentA, 'Student A', 'Student');
    const idStuB = await insertUser(studentB, 'Student B', 'Student');

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Administrator', 'authed', '{}'::jsonb),
              ($4, $5, $6, 'Student', 'authed', '{}'::jsonb),
              ($7, $8, $9, 'Advisor', 'authed', '{}'::jsonb)`,
      [
        sidAdmin,
        idAdmin,
        adminUser,
        sidStudentB,
        idStuB,
        studentB,
        sidAdvB,
        idAdvB,
        advB,
      ]
    );

    gA = await groupRepository.createGroup({
      name: groupNames[0],
      program: 'Computer Science',
      study_year: 2,
      advisor_username: advA,
    });
    gB = await groupRepository.createGroup({
      name: groupNames[1],
      program: 'Information Systems',
      study_year: 2,
      advisor_username: advB,
    });

    await groupRepository.enrollStudent(gA.id, studentA);
    await groupRepository.enrollStudent(gB.id, studentB);

    await messagesRepository.addDirectMessage({
      studentUsername: studentA,
      advisorUsername: advA,
      groupId: gA.id,
      senderUsername: studentA,
      content: PRIVATE_DIALOG_TEXT,
    });
  });

  afterAll(async () => {
    await cleanup();
  });

  it('QAT Scenario 1: Brute-force protection allows max 10 auth requests/min per IP and returns HTTP 429 on requests 11..20 without blocking other IPs', async () => {
    const attackerIp = '198.51.100.201';
    const legitimateIp = '198.51.100.202';

    const responses = [];
    for (let i = 0; i < 20; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', attackerIp)
        .send({});
      responses.push(res);
    }

    const firstTenStatuses = responses.slice(0, 10).map((r) => r.status);
    const nextTenStatuses = responses.slice(10, 20).map((r) => r.status);

    expect(firstTenStatuses.every((s) => s === 400)).toBe(true);
    expect(nextTenStatuses.every((s) => s === 429)).toBe(true);
    expect(responses[10].headers['retry-after']).toBeDefined();
    expect(responses[10].body.error).toContain('Too many authentication attempts');

    // Deferred check: legitimate user on another IP is NOT blocked
    const legitRes = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', legitimateIp)
      .send({});
    expect(legitRes.status).toBe(400);
  });

  it('QAT Scenario 2: Cross-student and cross-advisor chat requests return HTTP 403 and record UNAUTHORIZED_CHAT_ACCESS in audit_logs', async () => {
    const spyIp = '198.51.100.222';

    // 1. Student B tries to open dialog with Student A's advisor
    const dialogAttempt = await request(app)
      .get(`/api/messages/student/dialog?advisor=${encodeURIComponent(advA)}`)
      .set('Cookie', studentBCookie)
      .set('X-Forwarded-For', spyIp);
    expect(dialogAttempt.status).toBe(403);
    expect(JSON.stringify(dialogAttempt.body)).not.toContain(PRIVATE_DIALOG_TEXT);

    // 2. Student B tries to access advisor thread endpoint directly for Student A
    const threadAttempt = await request(app)
      .get(`/api/messages/advisor/threads/${encodeURIComponent(studentA)}`)
      .set('Cookie', studentBCookie)
      .set('X-Forwarded-For', spyIp);
    expect(threadAttempt.status).toBe(403);
    expect(JSON.stringify(threadAttempt.body)).not.toContain(PRIVATE_DIALOG_TEXT);

    // 3. Advisor B tries to read Student A's private dialog in Advisor A's group
    const crossAdvisorAttempt = await request(app)
      .get(`/api/messages/advisor/threads/${encodeURIComponent(studentA)}`)
      .set('Cookie', advBCookie)
      .set('X-Forwarded-For', spyIp);
    expect(crossAdvisorAttempt.status).toBe(403);
    expect(JSON.stringify(crossAdvisorAttempt.body)).not.toContain(PRIVATE_DIALOG_TEXT);

    // Verify all 3 attempts were recorded in audit_logs with status DENIED
    const auditRes = await request(app)
      .get('/api/admin/audit-logs?action=security&status=DENIED')
      .set('Cookie', adminCookie);
    expect(auditRes.status).toBe(200);

    const actorLogs = auditRes.body.logs.filter(
      (l) => l.actorUsername === studentB || l.actorUsername === advB
    );
    expect(actorLogs.length).toBeGreaterThanOrEqual(3);
    expect(actorLogs.every((l) => l.action === 'UNAUTHORIZED_CHAT_ACCESS')).toBe(true);
    expect(actorLogs.every((l) => l.status === 'DENIED')).toBe(true);
    expect(actorLogs.some((l) => l.ipAddress === spyIp)).toBe(true);
  });

  it('Fail Script & OWASP Top-10 Checklist: Enforces password policy (>=8 chars, letters + digits), HTTP security headers, and CSV formula sanitization', async () => {
    // Password policy checks (Fail script: 4-char password must be rejected)
    expect(validatePasswordPolicy('abcd').valid).toBe(false);
    expect(validatePasswordPolicy('1234').valid).toBe(false);
    expect(validatePasswordPolicy('onlyletters').valid).toBe(false);
    expect(validatePasswordPolicy('123456789').valid).toBe(false);
    expect(validatePasswordPolicy('SduSecure2026').valid).toBe(true);

    // CSV Injection defense
    expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell('+SUM(A1:A10)')).toBe("'+SUM(A1:A10)");
    expect(sanitizeCsvCell('@IMPORTXML("http://evil")')).toBe('"\'@IMPORTXML(""http://evil"")"');
    expect(sanitizeCsvCell(-2.5)).toBe('-2.5');

    // OWASP HTTP headers check
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
