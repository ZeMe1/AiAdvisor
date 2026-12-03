import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { SduClient } from '../src/sdu/client.js';
import { scheduleService } from '../server/services/schedule.service.mjs';
import { resetAuthRateLimiter } from '../server/middlewares/rate-limit.middleware.mjs';
import { loginSchema, twoFaSchema } from '../server/schemas/auth.schema.mjs';
import {
  updateProfileSchema,
  updateRoleSchema,
  blockUserSchema,
} from '../server/schemas/user.schema.mjs';
import {
  encryptSduCredentials,
  decryptSduCredentials,
  splitPersistedSduJar,
  buildPersistedSduJar,
} from '../server/utils/sdu-session-vault.mjs';
import {
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
} from '../server/middlewares/session.middleware.mjs';
import { requireAuth, requireAdmin } from '../server/middlewares/auth.middleware.mjs';
import { groupRepository } from '../server/repositories/group.repository.mjs';

describe('Sprint 1 — US1 to US5: Unit & QA Acceptance Tests (Auth, Session, Admin Guard, Profile, Users)', () => {
  const newStudent = 's1qat_new_student';
  const studentA = 's1qat_student_a';
  const advisorA = 's1qat_advisor_a';
  const adminUser = 's1qat_admin';
  const targetUser = 's1qat_target_user';
  const groupName = 'S1QAT-GRP-01';

  const allUsers = [newStudent, studentA, advisorA, adminUser, targetUser];

  const sidStudentA = crypto.randomBytes(24).toString('hex');
  const sidAdvisorA = crypto.randomBytes(24).toString('hex');
  const sidAdmin = crypto.randomBytes(24).toString('hex');
  const sidTarget = crypto.randomBytes(24).toString('hex');

  const studentCookie = `zeme_session=${sidStudentA}`;
  const advisorCookie = `zeme_session=${sidAdvisorA}`;
  const adminCookie = `zeme_session=${sidAdmin}`;
  const targetCookie = `zeme_session=${sidTarget}`;

  const cleanup = async () => {
    resetAuthRateLimiter();
    await pool.query('DELETE FROM sessions WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM audit_logs WHERE actor_username = ANY($1::text[]) OR target_id = ANY($1::text[])', [
      allUsers,
    ]);
    await pool.query('DELETE FROM group_members WHERE username = ANY($1::text[])', [allUsers]);
    const existingGrp = await groupRepository.findGroupByName(groupName);
    if (existingGrp) {
      await groupRepository.deleteGroup(existingGrp.id);
    }
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [allUsers]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const insertUser = async (username, displayName, role, isBlocked = false) => {
      const { rows } = await pool.query(
        `INSERT INTO users (username, display_name, role, is_blocked)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               role = EXCLUDED.role,
               is_blocked = EXCLUDED.is_blocked
         RETURNING id`,
        [username, displayName, role, isBlocked]
      );
      return rows[0].id;
    };

    const idStuA = await insertUser(studentA, 'Student Alpha', 'Student');
    const idAdvA = await insertUser(advisorA, 'Dr. Beta Advisor', 'Advisor');
    const idAdm = await insertUser(adminUser, 'Platform Admin', 'Administrator');
    const idTarget = await insertUser(targetUser, 'Target Student', 'Student');

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Student', 'authed', '{}'::jsonb),
              ($4, $5, $6, 'Advisor', 'authed', '{}'::jsonb),
              ($7, $8, $9, 'Administrator', 'authed', '{}'::jsonb),
              ($10, $11, $12, 'Student', 'authed', '{}'::jsonb)`,
      [
        sidStudentA, idStuA, studentA,
        sidAdvisorA, idAdvA, advisorA,
        sidAdmin, idAdm, adminUser,
        sidTarget, idTarget, targetUser,
      ]
    );

    const grp = await groupRepository.createGroup({
      name: groupName,
      program: 'Information Systems',
      study_year: 2,
      advisor_username: advisorA,
    });
    await groupRepository.enrollStudent(grp.id, studentA);
  });

  beforeEach(() => {
    // Use dedicated X-Forwarded-For IP per suite instead of clearing shared rate limiter
  });

  afterAll(async () => {
    await cleanup();
  });

  // =========================================================================
  // US1: Authenticate via SDU Portal & 2FA
  // =========================================================================
  describe('US1: Authenticate via SDU Portal & 2FA (Unit + QAT)', () => {
    it('Unit: loginSchema & twoFaSchema validate credentials and 6-digit 2FA codes', () => {
      expect(loginSchema.safeParse({ username: ' 220103001 ', password: 'secret' }).success).toBe(true);
      expect(loginSchema.safeParse({ username: '', password: 'secret' }).success).toBe(false);
      expect(twoFaSchema.safeParse({ code: '482910' }).success).toBe(true);
      expect(twoFaSchema.safeParse({ code: '12345' }).success).toBe(false);
      expect(twoFaSchema.safeParse({ code: '12ab56' }).success).toBe(false);
    });

    it('Unit: AES-256-GCM SDU session vault encrypts, decrypts, and rejects tampered ciphertext', () => {
      const encrypted = encryptSduCredentials({
        username: '220103001',
        password: 'MySduPassword99',
        canSilentRelogin: true,
      });
      expect(encrypted).toMatch(/^v1:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);
      expect(encrypted).not.toContain('MySduPassword99');

      const decrypted = decryptSduCredentials(encrypted);
      expect(decrypted).toEqual({
        username: '220103001',
        password: 'MySduPassword99',
        canSilentRelogin: true,
      });

      const tampered = encrypted.slice(0, -2) + (encrypted.endsWith('00') ? 'ff' : '00');
      expect(decryptSduCredentials(tampered)).toBeNull();

      const jar = buildPersistedSduJar({ PHPSESSID: 'abc123' }, encrypted, 'bridge_tok');
      const split = splitPersistedSduJar(jar);
      expect(split.cookies).toEqual({ PHPSESSID: 'abc123' });
      expect(split.encryptedAuth).toBe(encrypted);
      expect(split.bridgeToken).toBe('bridge_tok');
    });

    it('QAT Scenario 1: First-time SDU login + 6-digit 2FA provisions local user profile and transitions session to authed', async () => {
      const loginSpy = vi
        .spyOn(SduClient.prototype, 'login')
        .mockImplementation(async function mockLogin() {
          this.jar.set('PHPSESSID', 'mock_php_sess_1');
          this.status = 'pending_2fa';
          return { ok: true, needs2fa: true };
        });
      const twoFaSpy = vi
        .spyOn(SduClient.prototype, 'submit2fa')
        .mockImplementation(async function mock2fa(code) {
          if (code !== '654321') return { ok: false, reason: 'bad_code' };
          this.jar.set('uname', newStudent);
          this.status = 'authed';
          return { ok: true };
        });
      const warmSpy = vi.spyOn(scheduleService, 'warmSessionOnLogin').mockResolvedValue();

      try {
        // Step 1: Login -> requires 2FA & auto-provisions user in `users`
        const loginRes = await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', '203.0.113.11')
          .send({ username: newStudent, password: 'ValidPortalPassword1' });

        expect(loginRes.status).toBe(200);
        expect(loginRes.body.status).toBe('2fa_required');
        const rawSetCookie = loginRes.headers['set-cookie']?.[0] || '';
        expect(rawSetCookie).toContain('zeme_session=');
        expect(rawSetCookie).toContain('HttpOnly');

        const cookieHeader = rawSetCookie.split(';')[0];

        // While pending_2fa, protected endpoints are still blocked (401)
        const pre2faProfile = await request(app).get('/api/profile').set('Cookie', cookieHeader);
        expect(pre2faProfile.status).toBe(401);

        // Step 2 (QAT Scenario 2 check): Wrong 6-digit 2FA code is rejected with 401
        const bad2fa = await request(app)
          .post('/api/auth/2fa')
          .set('X-Forwarded-For', '203.0.113.11')
          .set('Cookie', cookieHeader)
          .send({ code: '000000' });
        expect(bad2fa.status).toBe(401);

        // Step 3: Valid 6-digit 2FA code transitions session to authed
        const ok2fa = await request(app)
          .post('/api/auth/2fa')
          .set('X-Forwarded-For', '203.0.113.11')
          .set('Cookie', cookieHeader)
          .send({ code: '654321' });
        expect(ok2fa.status).toBe(200);
        expect(ok2fa.body.status).toBe('ok');

        // Verify user profile was automatically provisioned with no plaintext password
        const profileRes = await request(app).get('/api/profile').set('Cookie', cookieHeader);
        expect(profileRes.status).toBe(200);
        expect(profileRes.body.username).toBe(newStudent);
        expect(profileRes.body.role).toBe('Student');

        const { rows } = await pool.query('SELECT password_hash FROM users WHERE username = $1', [
          newStudent,
        ]);
        expect(rows[0].password_hash ?? null).toBeNull();
      } finally {
        loginSpy.mockRestore();
        twoFaSpy.mockRestore();
        warmSpy.mockRestore();
      }
    });

    it('QAT Scenario 2: Rejects invalid SDU credentials with HTTP 401 and does not create a session', async () => {
      const loginSpy = vi
        .spyOn(SduClient.prototype, 'login')
        .mockResolvedValue({ ok: false, reason: 'bad_credentials' });

      try {
        const res = await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', '203.0.113.12')
          .send({ username: 'unknown_sdu_student', password: 'WrongPassword' });

        expect(res.status).toBe(401);
        expect(res.body.error).toContain('Invalid username or password');
        expect(res.headers['set-cookie']).toBeUndefined();
      } finally {
        loginSpy.mockRestore();
      }
    });
  });

  // =========================================================================
  // US2: Log In / Log Out & Persistent Session
  // =========================================================================
  describe('US2: Log In / Log Out & Persistent Session (Unit + QAT)', () => {
    it('Unit: parseCookies, setSessionCookie, and clearSessionCookie format HttpOnly cookies properly', () => {
      const parsed = parseCookies({
        headers: { cookie: 'foo=bar; zeme_session=tok_abc_123; theme=navy' },
      });
      expect(parsed.zeme_session).toBe('tok_abc_123');

      let headerVal = '';
      const mockRes = {
        setHeader: (_k, v) => {
          headerVal = v;
        },
      };
      setSessionCookie(mockRes, 'session_xyz');
      expect(headerVal).toContain('zeme_session=session_xyz');
      expect(headerVal).toContain('HttpOnly');
      expect(headerVal).toContain('SameSite=Lax');
      expect(headerVal).toContain('Max-Age=604800'); // 7 days

      clearSessionCookie(mockRes);
      expect(headerVal).toContain('Max-Age=0');
    });

    it('QAT Scenario 1 & 2: Persists authenticated session across requests and invalidates server session on Logout', async () => {
      const tempSid = crypto.randomBytes(24).toString('hex');
      const { rows } = await pool.query('SELECT id FROM users WHERE username = $1', [studentA]);
      await pool.query(
        `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
         VALUES ($1, $2, $3, 'Student', 'authed', '{}'::jsonb)`,
        [tempSid, rows[0].id, studentA]
      );
      const tempCookie = `zeme_session=${tempSid}`;

      // Scenario 1: Session stays active across consecutive requests
      const firstCheck = await request(app).get('/api/profile').set('Cookie', tempCookie);
      expect(firstCheck.status).toBe(200);
      expect(firstCheck.body.username).toBe(studentA);

      const secondCheck = await request(app).get('/api/profile').set('Cookie', tempCookie);
      expect(secondCheck.status).toBe(200);

      // Scenario 2: Manual logout deletes session from PostgreSQL and clears cookie
      const logoutSpy = vi.spyOn(SduClient.prototype, 'logout').mockResolvedValue();
      try {
        const logoutRes = await request(app)
          .post('/api/auth/logout')
          .set('X-Forwarded-For', '203.0.113.13')
          .set('Cookie', tempCookie);
        expect(logoutRes.status).toBe(200);
        expect(logoutRes.body.status).toBe('ok');
        expect(logoutRes.headers['set-cookie']?.[0]).toContain('Max-Age=0');

        // Reusing old session token returns 401 'not authenticated'
        const afterLogout = await request(app).get('/api/profile').set('Cookie', tempCookie);
        expect(afterLogout.status).toBe(401);
        expect(afterLogout.body.error).toBe('not authenticated');
      } finally {
        logoutSpy.mockRestore();
      }
    });
  });

  // =========================================================================
  // US3: Secure Access to the Admin Panel
  // =========================================================================
  describe('US3: Secure Access to the Admin Panel (Unit + QAT)', () => {
    it('Unit: requireAuth & requireAdmin enforce strict RBAC for anonymous, Student, Advisor, and Administrator', () => {
      expect(() => requireAuth({ client: null })).toThrow(/not authenticated/);
      expect(() =>
        requireAdmin({ client: { status: 'authed', localRole: 'Student' } })
      ).toThrow(/Administrator privileges required/);
      expect(() =>
        requireAdmin({ client: { status: 'authed', localRole: 'Advisor' } })
      ).toThrow(/Administrator privileges required/);

      const adminClient = { status: 'authed', localRole: 'Administrator' };
      expect(requireAdmin({ client: adminClient })).toBe(adminClient);
    });

    it('QAT Scenario 1 & 2: Administrator accesses /api/admin/users (200) while Student & Advisor receive HTTP 403', async () => {
      const stuRes = await request(app).get('/api/admin/users').set('Cookie', studentCookie);
      expect(stuRes.status).toBe(403);
      expect(stuRes.body.error).toContain('Administrator privileges required');

      const advRes = await request(app).get('/api/admin/users').set('Cookie', advisorCookie);
      expect(advRes.status).toBe(403);

      const admRes = await request(app).get('/api/admin/users').set('Cookie', adminCookie);
      expect(admRes.status).toBe(200);
      expect(Array.isArray(admRes.body)).toBe(true);
    });
  });

  // =========================================================================
  // US4: Manage Personal Profile
  // =========================================================================
  describe('US4: Manage Personal Profile (Unit + QAT)', () => {
    it('Unit: updateProfileSchema accepts valid display_name/avatar_url and rejects >100-char names or >500 KB avatars', () => {
      expect(
        updateProfileSchema.safeParse({
          display_name: 'Aruzhan S.',
          avatar_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        }).success
      ).toBe(true);

      expect(
        updateProfileSchema.safeParse({ display_name: 'X'.repeat(101) }).success
      ).toBe(false);

      expect(
        updateProfileSchema.safeParse({ avatar_url: 'A'.repeat(500_001) }).success
      ).toBe(false);
    });

    it('QAT Scenario 1 & 2: Student updates display name & avatar, views read-only group/advisor, and oversized payloads are rejected', async () => {
      const sampleAvatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAE=';

      // Scenario 1: Valid profile update
      const updateRes = await request(app)
        .put('/api/profile')
        .set('Cookie', studentCookie)
        .send({ display_name: 'Updated Student Alpha', avatar_url: sampleAvatar });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.display_name).toBe('Updated Student Alpha');
      expect(updateRes.body.avatar_url).toBe(sampleAvatar);

      // Verify persistence and read-only SDU group + advisor info
      const [profRes, advCardRes] = await Promise.all([
        request(app).get('/api/profile').set('Cookie', studentCookie),
        request(app).get('/api/advisor').set('Cookie', studentCookie),
      ]);
      expect(profRes.status).toBe(200);
      expect(profRes.body.display_name).toBe('Updated Student Alpha');
      expect(profRes.body.role).toBe('Student');
      expect(advCardRes.status).toBe(200);
      expect(advCardRes.body.group?.name).toBe(groupName);
      expect(advCardRes.body.advisor?.username).toBe(advisorA);

      // Scenario 2: Oversized avatar (> 500 KB) rejected with 400; previous avatar remains intact
      const badRes = await request(app)
        .put('/api/profile')
        .set('Cookie', studentCookie)
        .send({ display_name: 'Should Not Save', avatar_url: 'A'.repeat(510_000) });
      expect(badRes.status).toBe(400);

      const unchanged = await request(app).get('/api/profile').set('Cookie', studentCookie);
      expect(unchanged.body.display_name).toBe('Updated Student Alpha');
      expect(unchanged.body.avatar_url).toBe(sampleAvatar);
    });
  });

  // =========================================================================
  // US5: Manage Users and Roles
  // =========================================================================
  describe('US5: Manage Users and Roles (Unit + QAT)', () => {
    it('Unit: updateRoleSchema & blockUserSchema validate allowed roles and boolean block flags', () => {
      expect(updateRoleSchema.safeParse({ role: 'Student' }).success).toBe(true);
      expect(updateRoleSchema.safeParse({ role: 'Advisor' }).success).toBe(true);
      expect(updateRoleSchema.safeParse({ role: 'Administrator' }).success).toBe(true);
      expect(updateRoleSchema.safeParse({ role: 'SuperAdmin' }).success).toBe(false);

      expect(blockUserSchema.safeParse({ is_blocked: true }).success).toBe(true);
      expect(blockUserSchema.safeParse({})).toHaveProperty('success', false);
    });

    it('QAT Scenario 1 & Fail Script: Blocking a user revokes active sessions immediately, blocks SDU login with 403, and records audit logs', async () => {
      // 1. Role assignment + audit log check
      const roleRes = await request(app)
        .put(`/api/admin/users/${encodeURIComponent(targetUser)}/role`)
        .set('Cookie', adminCookie)
        .send({ role: 'Advisor' });
      expect(roleRes.status).toBe(200);
      expect(roleRes.body.role).toBe('Advisor');

      // Target's session is currently active
      const activeBefore = await request(app).get('/api/profile').set('Cookie', targetCookie);
      expect(activeBefore.status).toBe(200);

      // 2. Administrator blocks targetUser
      const blockRes = await request(app)
        .put(`/api/admin/users/${encodeURIComponent(targetUser)}/block`)
        .set('Cookie', adminCookie)
        .send({ is_blocked: true });
      expect(blockRes.status).toBe(200);
      expect(blockRes.body.is_blocked).toBe(true);

      // Fail Script Guard: Blocked user's previously active session is immediately revoked (401)
      const afterBlockSession = await request(app).get('/api/profile').set('Cookie', targetCookie);
      expect(afterBlockSession.status).toBe(401);

      // QAT Scenario 1: Blocked user cannot log in even with valid SDU portal credentials (403)
      const loginSpy = vi.spyOn(SduClient.prototype, 'login').mockResolvedValue({
        ok: true,
        needs2fa: false,
      });
      try {
        const blockedLogin = await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', '203.0.113.14')
          .send({ username: targetUser, password: 'CorrectSduPassword1' });
        expect(blockedLogin.status).toBe(403);
        expect(blockedLogin.body.error).toContain('blocked');
      } finally {
        loginSpy.mockRestore();
      }

      // Verify both USER_ROLE_UPDATED and USER_BLOCK_CHANGED are recorded in audit_logs
      const auditRes = await request(app)
        .get(`/api/admin/audit-logs?actor=${encodeURIComponent(adminUser)}`)
        .set('Cookie', adminCookie);
      expect(auditRes.status).toBe(200);
      const actions = auditRes.body.logs.map((l) => l.action);
      expect(actions).toContain('USER_ROLE_UPDATED');
      expect(actions).toContain('USER_BLOCK_CHANGED');

      // 3. Unblock restores user status
      const unblockRes = await request(app)
        .put(`/api/admin/users/${encodeURIComponent(targetUser)}/block`)
        .set('Cookie', adminCookie)
        .send({ is_blocked: false });
      expect(unblockRes.status).toBe(200);
      expect(unblockRes.body.is_blocked).toBe(false);
    });
  });
});
