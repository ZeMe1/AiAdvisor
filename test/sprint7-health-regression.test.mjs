import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { auditService } from '../server/services/audit.service.mjs';
import { analyticsRepository } from '../server/repositories/analytics.repository.mjs';
import { cacheRepository } from '../server/repositories/cache.repository.mjs';

describe('Sprint 7 — US35: Health Monitoring, Data Retention, Release Notes & End-to-End Session Regression', () => {
  const adminUser = 's7qat_ops_admin';
  const studentUser = 's7qat_ops_student';
  const studentTrackKey = `${studentUser}:1117`;
  const sidAdmin = crypto.randomBytes(24).toString('hex');
  const sidStudent = crypto.randomBytes(24).toString('hex');

  const adminCookie = `zeme_session=${sidAdmin}`;
  const studentCookie = `zeme_session=${sidStudent}`;

  const cleanup = async () => {
    await pool.query('DELETE FROM sessions WHERE id = ANY($1::text[])', [[sidAdmin, sidStudent]]);
    await pool.query('DELETE FROM curriculum_cache WHERE track_id = $1', [studentTrackKey]);
    await pool.query('DELETE FROM student_data_cache WHERE username = $1', [studentUser]);
    await pool.query('DELETE FROM audit_logs WHERE actor_username = ANY($1::text[])', [
      [adminUser, studentUser],
    ]);
    await pool.query('DELETE FROM analytics_events WHERE username = ANY($1::text[])', [
      [adminUser, studentUser],
    ]);
    await pool.query('DELETE FROM user_presence WHERE username = ANY($1::text[])', [
      [adminUser, studentUser],
    ]);
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [
      [adminUser, studentUser],
    ]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const { rows: aRows } = await pool.query(
      `INSERT INTO users (username, display_name, role, is_blocked)
       VALUES ($1, 'Ops Admin', 'Administrator', false)
       RETURNING id`,
      [adminUser]
    );
    const { rows: sRows } = await pool.query(
      `INSERT INTO users (username, display_name, role, is_blocked)
       VALUES ($1, 'Ops Student', 'Student', false)
       RETURNING id`,
      [studentUser]
    );

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Administrator', 'authed', '{}'::jsonb),
              ($4, $5, $6, 'Student', 'authed', '{}'::jsonb)`,
      [sidAdmin, aRows[0].id, adminUser, sidStudent, sRows[0].id, studentUser]
    );
  });

  afterAll(async () => {
    await cleanup();
  });

  it('Production smoke check: GET /api/health returns 200 OK, version 1.7.0, and connected database diagnostics', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('zeme-ai-advisor');
    expect(res.body.version).toBe('1.7.0');
    expect(res.body.database).toBe('connected');
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('System overview & 365-day retention cleanup purges outdated logs while preserving recent logs and active student sessions', async () => {
    const expiredIso = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
    const freshIso = new Date().toISOString();

    const oldAudit = await auditService.log({
      actorUsername: studentUser,
      actorRole: 'Student',
      action: 'UNAUTHORIZED_CHAT_ACCESS',
      targetType: 'advisor_chat',
      targetId: 'legacy_target',
      status: 'DENIED',
      createdAt: expiredIso,
    });
    const freshAudit = await auditService.log({
      actorUsername: studentUser,
      actorRole: 'Student',
      action: 'UNAUTHORIZED_CHAT_ACCESS',
      targetType: 'advisor_chat',
      targetId: 'recent_target',
      status: 'DENIED',
      createdAt: freshIso,
    });

    await analyticsRepository.recordEvent({
      username: studentUser,
      eventType: 'portal_active',
      createdAt: expiredIso,
    });
    await analyticsRepository.recordEvent({
      username: studentUser,
      eventType: 'portal_active',
      createdAt: freshIso,
    });

    const overviewRes = await request(app)
      .get('/api/admin/system/overview')
      .set('Cookie', adminCookie);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.securityPosture.authRateLimitPerMin).toBe(10);
    expect(overviewRes.body.retentionPolicy.auditLogsDays).toBe(365);
    expect(overviewRes.body.releaseNotes.version).toBe('1.7.0');

    // Seed stale academic caches (10 days & 30 days old) — retention cleanup MUST NEVER delete them!
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    await cacheRepository.setStudentData(studentUser, {
      term: '2026 - 2027 Fall',
      isApproved: true,
      track: { id: '1117', gpa: 3.45 },
      progTrack: 'IS',
      approved: [],
      schedule: [],
    });
    await pool.query('UPDATE student_data_cache SET cached_at = $2 WHERE username = $1', [
      studentUser,
      tenDaysAgo,
    ]);
    await cacheRepository.setCurriculum(
      studentTrackKey,
      {
        program: { title: 'Information Systems', year: 2024 },
        semesters: [
          {
            no: 1,
            courses: [{ code: 'CSS 105', name: 'Programming 1', ects: '5', grade: 'A', status: 'passed' }],
          },
        ],
      },
      null
    );
    await pool.query('UPDATE curriculum_cache SET cached_at = $2 WHERE track_id = $1', [
      studentTrackKey,
      thirtyDaysAgo,
    ]);

    // Run retention cleanup
    const cleanupRes = await request(app)
      .post('/api/admin/system/retention-cleanup')
      .set('Cookie', adminCookie);
    expect(cleanupRes.status).toBe(200);
    expect(cleanupRes.body.success).toBe(true);
    expect(cleanupRes.body.purged.auditLogs).toBeGreaterThanOrEqual(1);
    expect(cleanupRes.body.purged.analyticsEvents).toBeGreaterThanOrEqual(1);

    // Regression Guarantee: Stale student_data_cache & curriculum_cache remain intact after cleanup!
    const preservedStuCache = await cacheRepository.getStudentData(studentUser, Infinity);
    expect(preservedStuCache).not.toBeNull();
    expect(preservedStuCache.track.id).toBe('1117');

    const preservedCurrCache = await cacheRepository.getCurriculum(studentTrackKey, Infinity);
    expect(preservedCurrCache).not.toBeNull();
    expect(preservedCurrCache.curriculum.semesters[0].courses[0].code).toBe('CSS 105');

    // Verify expired audit entry was purged while fresh audit entry remains
    const afterLogs = await request(app)
      .get(`/api/admin/audit-logs?actor=${encodeURIComponent(studentUser)}`)
      .set('Cookie', adminCookie);
    expect(afterLogs.status).toBe(200);
    const remainingIds = afterLogs.body.logs.map((l) => l.id);
    expect(remainingIds).not.toContain(oldAudit.id);
    expect(remainingIds).toContain(freshAudit.id);

    // Zero-Regression Guarantee: Student's active zeme_session still works across core endpoints
    const profileRes = await request(app).get('/api/profile').set('Cookie', studentCookie);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.username).toBe(studentUser);

    const syncRes = await request(app).get('/api/messages/sync').set('Cookie', studentCookie);
    expect(syncRes.status).toBe(200);
  });

  it('Release readiness: Verifies RELEASE_NOTES.md and English-only UI compliance on Sprint 7 frontend modules', () => {
    const root = process.cwd();
    const filesToVerify = [
      'RELEASE_NOTES.md',
      'web/src/components/AdminAnalyticsTab.jsx',
      'web/src/components/AdminReportsAuditTab.jsx',
    ];

    for (const relPath of filesToVerify) {
      const fullPath = path.join(root, relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      const text = fs.readFileSync(fullPath, 'utf8');
      expect(/[а-яёА-ЯЁ]/.test(text)).toBe(false);
      expect(text.includes('handleAuthError')).toBe(false);
    }
  });
});
