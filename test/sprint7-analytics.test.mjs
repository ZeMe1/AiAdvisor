import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { groupRepository } from '../server/repositories/group.repository.mjs';
import { analyticsRepository } from '../server/repositories/analytics.repository.mjs';
import { planRepository } from '../server/repositories/plan.repository.mjs';
import { recommendationRepository } from '../server/repositories/recommendation.repository.mjs';
import { messagesRepository } from '../server/repositories/messages.repository.mjs';
import { chatRepository } from '../server/repositories/chat.repository.mjs';

describe('Sprint 7 — US31: Platform Analytics Dashboard, DAU Deduplication & Group Filtering', () => {
  const adminUser = 's7qat_ana_admin';
  const advCs = 's7qat_ana_adv_cs';
  const sCs1 = 's7qat_ana_scs1';
  const sCs2 = 's7qat_ana_scs2';
  const sIs1 = 's7qat_ana_sis1';

  const allUsers = [adminUser, advCs, sCs1, sCs2, sIs1];
  const groupNames = ['S7QAT-ANA-CS-23-1', 'S7QAT-ANA-IS-23-2'];

  const sidAdmin = crypto.randomBytes(24).toString('hex');
  const sidStudent = crypto.randomBytes(24).toString('hex');
  const adminCookie = `zeme_session=${sidAdmin}`;
  const studentCookie = `zeme_session=${sidStudent}`;

  const PRIVATE_SECRET = 'S7_PRIVATE_CHAT_HISTORY_SECRET_4411';

  let gCs;
  let gIs;

  const cleanup = async () => {
    await pool.query('DELETE FROM sessions WHERE id = ANY($1::text[])', [[sidAdmin, sidStudent]]);
    await pool.query('DELETE FROM analytics_events WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM student_semester_plans WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM recommendation_feedback WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query(
      'DELETE FROM advisor_messages WHERE student_username = ANY($1::text[]) OR advisor_username = ANY($1::text[])',
      [allUsers]
    );
    for (const u of allUsers) {
      await chatRepository.clearMessages(u);
    }
    await pool.query('DELETE FROM group_members WHERE username = ANY($1::text[])', [allUsers]);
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
         ON CONFLICT (username) DO UPDATE SET display_name = EXCLUDED.display_name, role = EXCLUDED.role, is_blocked = false
         RETURNING id`,
        [username, displayName, role]
      );
      return rows[0].id;
    };

    const idAdmin = await insertUser(adminUser, 'Analytics Admin', 'Administrator');
    await insertUser(advCs, 'Dr. CS Advisor', 'Advisor');
    const idSCs1 = await insertUser(sCs1, 'Student CS One', 'Student');
    await insertUser(sCs2, 'Student CS Two', 'Student');
    await insertUser(sIs1, 'Student IS One', 'Student');

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Administrator', 'authed', '{}'::jsonb),
              ($4, $5, $6, 'Student', 'authed', '{}'::jsonb)`,
      [sidAdmin, idAdmin, adminUser, sidStudent, idSCs1, sCs1]
    );

    gCs = await groupRepository.createGroup({
      name: groupNames[0],
      program: 'Computer Science',
      study_year: 2,
      advisor_username: advCs,
    });
    gIs = await groupRepository.createGroup({
      name: groupNames[1],
      program: 'Information Systems',
      study_year: 3,
      advisor_username: null,
    });

    await groupRepository.enrollStudent(gCs.id, sCs1);
    await groupRepository.enrollStudent(gCs.id, sCs2);
    await groupRepository.enrollStudent(gIs.id, sIs1);

    const now = Date.now();
    const fiveDaysAgoIso = new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgoIso = new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString();
    const todayIso = new Date(now).toISOString();

    // Seed multi-day activity across 2 weeks for sCs1 (retention)
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'portal_active',
      createdAt: tenDaysAgoIso,
    });
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'course_view',
      courseCode: 'CSS 215',
      createdAt: fiveDaysAgoIso,
    });

    // Seed 6 distinct actions TODAY for sCs1 (must count strictly ONCE in today's DAU!)
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'portal_active',
      createdAt: todayIso,
    });
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'course_view',
      courseCode: 'CSS 215',
      createdAt: todayIso,
    });
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'course_view',
      courseCode: 'CSS 305',
      createdAt: todayIso,
    });
    await analyticsRepository.recordEvent({
      username: sCs1,
      eventType: 'ai_recommendation',
      createdAt: todayIso,
    });
    await planRepository.savePlan(
      sCs1,
      3,
      [
        { code: 'CSS 215', name: 'Data Structures & Algorithms', ects: 5 },
        { code: 'CSS 305', name: 'Database Systems', ects: 5 },
      ],
      10,
      true
    );
    await recommendationRepository.saveFeedback(sCs1, 'CSS 215', true, 3);
    await chatRepository.addMessage(sCs1, 'user', `Tell me about CSS 215 ${PRIVATE_SECRET}`, {
      createdAt: todayIso,
    });
    await chatRepository.addMessage(sCs1, 'assistant', 'CSS 215 covers core data structures.', {
      createdAt: todayIso,
    });
    await messagesRepository.addDirectMessage({
      studentUsername: sCs1,
      advisorUsername: advCs,
      groupId: gCs.id,
      senderUsername: sCs1,
      content: `Hello Advisor ${PRIVATE_SECRET}`,
      createdAt: todayIso,
    });
    await messagesRepository.createAnnouncement({
      groupId: gCs.id,
      advisorUsername: advCs,
      content: 'CS Group meeting tomorrow',
      recipientUsernames: [sCs1, sCs2],
      createdAt: todayIso,
    });

    // Seed 1 action today for sCs2 (2nd student in CS group)
    await analyticsRepository.recordEvent({
      username: sCs2,
      eventType: 'portal_active',
      createdAt: todayIso,
    });

    // Seed separate course & activity for sIs1 in Information Systems group
    await analyticsRepository.recordEvent({
      username: sIs1,
      eventType: 'course_view',
      courseCode: 'INF 451',
      createdAt: todayIso,
    });
    await planRepository.savePlan(
      sIs1,
      5,
      [{ code: 'INF 451', name: 'Cloud Computing & DevOps', ects: 5 }],
      5,
      true
    );
  });

  afterAll(async () => {
    await cleanup();
  });

  it('enforces Administrator RBAC on /api/admin/analytics (401 unauthenticated, 403 student)', async () => {
    const unauth = await request(app).get('/api/admin/analytics');
    expect(unauth.status).toBe(401);

    const asStudent = await request(app)
      .get('/api/admin/analytics')
      .set('Cookie', studentCookie);
    expect(asStudent.status).toBe(403);
  });

  it('QAT Scenario 1: Opens 14-day analytics within 5s SLA showing DAU/MAU, retention, top-10 courses, AI & chat metrics without exposing private content', async () => {
    const t0 = Date.now();
    const res = await request(app)
      .get('/api/admin/analytics?period=14d')
      .set('Cookie', adminCookie);
    const elapsedMs = Date.now() - t0;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeLessThan(5000);
    expect(res.body.aggregatedOnly).toBe(true);
    expect(res.body.dailySeries).toHaveLength(14);
    expect(res.body.kpis.periodActiveUsers).toBeGreaterThanOrEqual(3);
    expect(res.body.kpis.monthlyActiveUsers).toBeGreaterThanOrEqual(3);
    expect(res.body.kpis.newRegistrations).toBeGreaterThanOrEqual(3);
    expect(res.body.kpis.retentionRate).toBeGreaterThan(0);

    expect(Array.isArray(res.body.topCourses)).toBe(true);
    expect(res.body.topCourses.length).toBeLessThanOrEqual(10);
    expect(res.body.topCourses.some((c) => c.code === 'CSS 215')).toBe(true);

    expect(res.body.aiUsage.assistantConversations).toBeGreaterThanOrEqual(1);
    expect(res.body.aiUsage.recommendationsCount).toBeGreaterThanOrEqual(1);
    expect(res.body.chatVolume.totalMessages).toBeGreaterThanOrEqual(2);

    // Privacy constraint: no personal chat history leaked
    expect(JSON.stringify(res.body)).not.toContain(PRIVATE_SECRET);
  });

  it('QAT Scenario 2 & Fail Script Check: Filtering by group recalculates all charts exclusively for that group and never double-counts DAU', async () => {
    const res = await request(app)
      .get(`/api/admin/analytics?period=14d&group=${encodeURIComponent(groupNames[0])}`)
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.filters.group).toBe(groupNames[0]);

    // sCs1 performed 6 actions today and sCs2 performed 1 action today -> DAU MUST be strictly 2 (no double-counting!)
    expect(res.body.kpis.dauToday).toBe(2);
    expect(res.body.kpis.totalRegisteredUsers).toBe(2);

    // Only CS group courses appear; INF 451 from IS group is strictly excluded
    const courseCodes = res.body.topCourses.map((c) => c.code);
    expect(courseCodes).toContain('CSS 215');
    expect(courseCodes).toContain('CSS 305');
    expect(courseCodes).not.toContain('INF 451');

    expect(res.body.aiUsage.assistantConversations).toBe(1);
    expect(res.body.chatVolume.directMessages).toBe(1);
    expect(res.body.chatVolume.groupAnnouncements).toBe(1);
    expect(res.body.groupAcademicSummary).not.toBeNull();
    expect(res.body.groupAcademicSummary.studentCount).toBe(2);
  });
});
