import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { groupRepository } from '../server/repositories/group.repository.mjs';
import { cacheRepository } from '../server/repositories/cache.repository.mjs';
import { planRepository } from '../server/repositories/plan.repository.mjs';
import { messagesRepository } from '../server/repositories/messages.repository.mjs';
import { chatRepository } from '../server/repositories/chat.repository.mjs';
import { auditService } from '../server/services/audit.service.mjs';

describe('Sprint 7 — US32 & US33: Group Progress Reports (CSV/PDF) & Administrative Audit Trail', () => {
  const adminUser = 's7qat_rep_admin';
  const advisorUser = 's7qat_rep_advisor';
  const targetRoleUser = 's7qat_rep_role_target';
  const students = Array.from(
    { length: 30 },
    (_, i) => `s7qat_rep_stu_${String(i + 1).padStart(2, '0')}`
  );
  const allUsers = [adminUser, advisorUser, targetRoleUser, ...students];
  const groupName = 'S7QAT-REP-CS-23-1';
  const trackKey = `${students[0]}:TRK_S7QAT_REP`;
  const fallbackTrackKey = `${students[1]}:1117`;

  const sidAdmin = crypto.randomBytes(24).toString('hex');
  const sidStudent = crypto.randomBytes(24).toString('hex');
  const adminCookie = `zeme_session=${sidAdmin}`;
  const studentCookie = `zeme_session=${sidStudent}`;

  const SECRET_ADVISOR_MSG = 'CONFIDENTIAL_ADVISOR_DIALOG_DO_NOT_EXPORT_8822';
  const SECRET_AI_MSG = 'CONFIDENTIAL_AI_PROMPT_DO_NOT_EXPORT_9933';

  let grp;

  const cleanup = async () => {
    await pool.query('DELETE FROM sessions WHERE id = ANY($1::text[])', [[sidAdmin, sidStudent]]);
    await pool.query('DELETE FROM audit_logs WHERE actor_username = ANY($1::text[])', [
      [adminUser, students[0]],
    ]);
    await pool.query('DELETE FROM student_semester_plans WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query('DELETE FROM curriculum_cache WHERE track_id = ANY($1::text[])', [
      [trackKey, fallbackTrackKey],
    ]);
    await pool.query('DELETE FROM student_data_cache WHERE username = ANY($1::text[])', [allUsers]);
    await pool.query(
      'DELETE FROM advisor_messages WHERE student_username = ANY($1::text[]) OR advisor_username = ANY($1::text[])',
      [allUsers]
    );
    await chatRepository.clearMessages(students[0]);
    await pool.query('DELETE FROM group_members WHERE username = ANY($1::text[])', [students]);
    const existing = await groupRepository.findGroupByName(groupName);
    if (existing) await groupRepository.deleteGroup(existing.id);
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [allUsers]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const { rows: aRows } = await pool.query(
      `INSERT INTO users (username, display_name, role, is_blocked)
       VALUES ($1, 'Deanery Report Admin', 'Administrator', false)
       RETURNING id`,
      [adminUser]
    );
    await pool.query(
      `INSERT INTO users (username, display_name, role, is_blocked)
       VALUES ($1, 'Dr. Report Advisor', 'Advisor', false),
              ($2, 'Role Audit Target', 'Student', false)
       ON CONFLICT (username) DO NOTHING`,
      [advisorUser, targetRoleUser]
    );

    let firstStudentId = null;
    for (let i = 0; i < students.length; i++) {
      const { rows } = await pool.query(
        `INSERT INTO users (username, display_name, role, is_blocked)
         VALUES ($1, $2, 'Student', false)
         RETURNING id`,
        [students[i], `Report Student ${String(i + 1).padStart(2, '0')}`]
      );
      if (i === 0) firstStudentId = rows[0].id;
    }

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Administrator', 'authed', '{}'::jsonb),
              ($4, $5, $6, 'Student', 'authed', '{}'::jsonb)`,
      [sidAdmin, aRows[0].id, adminUser, sidStudent, firstStudentId, students[0]]
    );

    grp = await groupRepository.createGroup({
      name: groupName,
      program: 'Computer Science',
      study_year: 2,
      advisor_username: advisorUser,
    });

    for (const s of students) {
      await groupRepository.enrollStudent(grp.id, s);
    }

    // Seed exact academic data for student 01: A (4.0, 5 ECTS) + B (3.0, 5 ECTS) => GPA 3.50, 10 Completed ECTS, 15 Load ECTS
    await cacheRepository.setStudentData(students[0], {
      term: '2026 - 2027 Fall',
      isApproved: true,
      track: { id: 'TRK_S7QAT_REP' },
      progTrack: 'CS',
      approved: [],
      schedule: [],
    });
    await cacheRepository.setCurriculum(
      trackKey,
      {
        program: { title: 'Computer Science', name: 'Computer Science', year: 2025 },
        semesters: [
          {
            no: 1,
            courses: [
              { code: 'CSS 105', name: 'Programming 1', ects: 5, grade: 'A', status: 'passed' },
              { code: 'MAT 137', name: 'Mathematics 1', ects: 5, grade: 'B', status: 'passed' },
            ],
          },
        ],
      },
      null
    );
    await planRepository.savePlan(
      students[0],
      3,
      [
        { code: 'CSS 215', name: 'Data Structures', ects: 5 },
        { code: 'CSS 305', name: 'Database Systems', ects: 5 },
        { code: 'INF 318', name: 'Computer Networks', ects: 5 },
      ],
      15,
      true
    );

    // Seed confidential private chats that MUST NEVER appear in CSV or PDF reports (QAT Fail Script)
    await messagesRepository.addDirectMessage({
      studentUsername: students[0],
      advisorUsername: advisorUser,
      groupId: grp.id,
      senderUsername: students[0],
      content: SECRET_ADVISOR_MSG,
    });
    await chatRepository.addMessage(students[0], 'user', SECRET_AI_MSG);
  });

  afterAll(async () => {
    await cleanup();
  });

  it('enforces Administrator RBAC on report export and audit log endpoints', async () => {
    const unauth = await request(app).get(`/api/admin/reports/groups/${grp.id}/export?format=csv`);
    expect(unauth.status).toBe(401);

    const asStudent = await request(app)
      .get(`/api/admin/reports/groups/${grp.id}/export?format=csv`)
      .set('Cookie', studentCookie);
    expect(asStudent.status).toBe(403);

    const auditAsStudent = await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', studentCookie);
    expect(auditAsStudent.status).toBe(403);
  });

  it('US32 QAT Scenario 1: Exports CSV for 30 students within 10s SLA, matches analytics GPA/ECTS, excludes private chats, and logs audit record', async () => {
    const t0 = Date.now();
    const csvRes = await request(app)
      .get(`/api/admin/reports/groups/${grp.id}/export?format=csv&semester=${encodeURIComponent('2026 - 2027 Fall')}`)
      .set('Cookie', adminCookie);
    const elapsedMs = Date.now() - t0;

    expect(csvRes.status).toBe(200);
    expect(elapsedMs).toBeLessThan(10000);
    expect(String(csvRes.headers['content-type'])).toContain('text/csv');
    expect(String(csvRes.headers['content-disposition'])).toContain('.csv');

    const csvText = csvRes.text;
    expect(csvText).toContain('SDU University');
    expect(csvText).toContain(groupName);
    expect(csvText).toContain('Generated At');
    expect(csvText).toContain(students[0]);
    expect(csvText).toContain(students[29]);
    expect(csvText).toContain('3.50,10,15');

    // QAT Fail Check: Zero private chat data leaked
    expect(csvText).not.toContain(SECRET_ADVISOR_MSG);
    expect(csvText).not.toContain(SECRET_AI_MSG);

    // Compare numbers with Analytics Dashboard for exact parity
    const analyticsRes = await request(app)
      .get(`/api/admin/analytics?period=14d&group=${encodeURIComponent(groupName)}`)
      .set('Cookie', adminCookie);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.groupAcademicSummary.studentCount).toBe(30);
    expect(analyticsRes.body.groupAcademicSummary.averageGpaFormatted).toBe('3.50');
  });

  it('US32 QAT Scenario 2: Exports multi-page PDF with SDU University header, generation date, and group table without private chat data', async () => {
    const t0 = Date.now();
    const pdfRes = await request(app)
      .get(`/api/admin/reports/groups/${grp.id}/export?format=pdf&semester=${encodeURIComponent('2026 - 2027 Fall')}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .set('Cookie', adminCookie);
    const elapsedMs = Date.now() - t0;

    expect(pdfRes.status).toBe(200);
    expect(elapsedMs).toBeLessThan(10000);
    expect(String(pdfRes.headers['content-type'])).toContain('application/pdf');
    expect(String(pdfRes.headers['content-disposition'])).toContain('.pdf');

    const pdfContent = pdfRes.body.toString('latin1');
    expect(pdfContent.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfContent.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfContent).toContain('/Count 2');
    expect(pdfContent).toContain('SDU UNIVERSITY - OFFICIAL ACADEMIC PROGRESS REPORT');
    expect(pdfContent).toContain(`Group: ${groupName}`);
    expect(pdfContent).toContain('Generated:');
    expect(pdfContent).toContain(students[0]);
    expect(pdfContent).toContain(students[29]);

    // QAT Fail Check: Zero private chat data inside PDF
    expect(pdfContent).not.toContain(SECRET_ADVISOR_MSG);
    expect(pdfContent).not.toContain(SECRET_AI_MSG);
  });

  it('US33 Audit Trail: Automatically records exports & admin role/block mutations, strips sensitive keys, and supports filtering', async () => {
    // Trigger admin role update & block/unblock mutations
    const roleRes = await request(app)
      .put(`/api/admin/users/${encodeURIComponent(targetRoleUser)}/role`)
      .set('Cookie', adminCookie)
      .send({ role: 'Advisor' });
    expect(roleRes.status).toBe(200);

    const blockRes = await request(app)
      .put(`/api/admin/users/${encodeURIComponent(targetRoleUser)}/block`)
      .set('Cookie', adminCookie)
      .send({ is_blocked: true });
    expect(blockRes.status).toBe(200);

    const logsRes = await request(app)
      .get(`/api/admin/audit-logs?actor=${encodeURIComponent(adminUser)}`)
      .set('Cookie', adminCookie);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.summary.exportsCount).toBe(2);

    const actions = logsRes.body.logs.map((l) => l.action);
    expect(actions).toContain('REPORT_EXPORT_CSV');
    expect(actions).toContain('REPORT_EXPORT_PDF');
    expect(actions).toContain('USER_ROLE_UPDATED');
    expect(actions).toContain('USER_BLOCK_CHANGED');

    // Filter strictly by exports category
    const exportsOnly = await request(app)
      .get(`/api/admin/audit-logs?actor=${encodeURIComponent(adminUser)}&action=exports`)
      .set('Cookie', adminCookie);
    expect(exportsOnly.status).toBe(200);
    expect(exportsOnly.body.logs).toHaveLength(2);

    // Sanitization check: secrets & private chat payloads never stored in details
    const sanitized = auditService.sanitizeDetails({
      groupName,
      password: 'secretPassword123',
      sdu_jar: { PHPSESSID: 'abc' },
      content: 'private message',
    });
    expect(sanitized).toEqual({ groupName });
  });

  it('Regression: Computes GPA, Completed ECTS (including 0-ECTS P courses), and in-progress semester load via curriculum_cache prefix lookup when student_data_cache is absent', async () => {
    // Seed ONLY curriculum_cache for students[1] (NO student_data_cache row and NO student_semester_plans row)
    await cacheRepository.setCurriculum(
      fallbackTrackKey,
      {
        program: { title: 'Information Systems', name: 'Information Systems', year: 2024 },
        semesters: [
          {
            no: 1,
            courses: [
              { code: 'CSS 105', name: 'Programming 1', ects: '5', grade: 'A', status: 'passed' },
              { code: 'MAT 137', name: 'Mathematics 1', ects: '5', grade: 'B', status: 'passed' },
              { code: 'MDE 160', name: 'Educational Practice', ects: '0', grade: 'P', status: 'passed' },
              { code: 'INF 312', name: 'Software Engineering', ects: '5', grade: null, status: 'taken' },
            ],
          },
        ],
      },
      null
    );

    const previewRes = await request(app)
      .get(`/api/admin/reports/groups/${grp.id}/preview`)
      .set('Cookie', adminCookie);
    expect(previewRes.status).toBe(200);

    const stuRow = previewRes.body.students.find((s) => s.username === students[1]);
    expect(stuRow).toBeDefined();
    expect(stuRow.gpaFormatted).toBe('3.50');
    expect(stuRow.completedEcts).toBe(10); // MDE 160 ("0" ECTS) must add 0, not 5
    expect(stuRow.semesterLoadEcts).toBe(5); // INF 312 (status: 'taken') fallback load
  });
});
