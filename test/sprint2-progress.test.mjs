import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { userRepository } from '../server/repositories/user.repository.mjs';
import { sessionRepository } from '../server/repositories/session.repository.mjs';
import { courseCatalogRepository } from '../server/repositories/course-catalog.repository.mjs';
import { courseCatalogService } from '../server/services/course-catalog.service.mjs';
import { transcriptRepository } from '../server/repositories/transcript.repository.mjs';
import { ragService } from '../server/services/rag.service.mjs';
import { academicMetricsService } from '../server/services/academic-metrics.service.mjs';

describe('Sprint 2 — US10: See GPA and Academic Progress (ECTS-Weighted Formula & Real-Time Recalculation)', () => {
  const studentUser = 'test_s2qat_prog_student';
  const lowCreditCourse = 'S2PRG 102';
  const zeroCreditCourse = 'S2PRG 160';

  let studentCookie = '';

  const cleanup = async () => {
    await transcriptRepository.clearEntriesForUser(studentUser);
    await courseCatalogRepository.deleteCourse(lowCreditCourse);
    await courseCatalogRepository.deleteCourse(zeroCreditCourse);
    await sessionRepository.deleteUserSessions(studentUser);
    await pool.query('DELETE FROM audit_logs WHERE target_id = ANY($1::text[])', [
      [lowCreditCourse, zeroCreditCourse],
    ]);
    await pool.query("DELETE FROM users WHERE username LIKE 'test_s2qat_prog_%'");
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    // Seed a 2-ECTS course and a 0-ECTS pass/fail practice course to verify strict ECTS weighting
    await courseCatalogService.createCourse({
      code: lowCreditCourse,
      name: 'Academic Writing Workshop',
      ects: 2,
      description: '2 ECTS workshop',
    });
    await courseCatalogService.createCourse({
      code: zeroCreditCourse,
      name: 'Educational Practice',
      ects: 0,
      description: '0 ECTS pass/fail internship',
    });

    const u = await userRepository.findOrCreateUser(studentUser);
    const sid = await sessionRepository.createSession({
      userId: u.id,
      username: studentUser,
      role: 'Student',
      status: 'authed',
    });
    studentCookie = `zeme_session=${sid}`;
  });

  afterAll(async () => {
    await cleanup();
  });

  it('US10 QAT Scenario 1 & Fail Script Check: Calculates cumulative and per-semester GPA strictly weighted by ECTS credits', async () => {
    // Semester 1: CS 101 (5 ECTS, Grade A = 4.0) + S2PRG 160 (0 ECTS, Grade P)
    // Semester 2: S2PRG 102 (2 ECTS, Grade C = 2.0)
    // Weighted GPA = (4.0 * 5 + 2.0 * 2) / (5 + 2) = 24 / 7 = 3.43 (NOT unweighted 3.00!)
    const confRes = await request(app)
      .post('/api/transcript/confirm')
      .set('Cookie', studentCookie)
      .send({
        filename: 'two_semesters.pdf',
        fileType: 'pdf',
        courses: [
          { code: 'CS 101', grade: 'A', semester: 1 },
          { code: zeroCreditCourse, grade: 'P', semester: 1 },
          { code: lowCreditCourse, grade: 'C', semester: 2 },
        ],
      });
    expect(confRes.status).toBe(200);

    const progRes = await request(app).get('/api/progress').set('Cookie', studentCookie);
    expect(progRes.status).toBe(200);

    // Fail Script Guard: unweighted average of A (4.0) and C (2.0) would be 3.00; ECTS-weighted is 3.43
    expect(progRes.body.cumulativeGpa).not.toBe(3.0);
    expect(progRes.body.cumulativeGpa).toBe(3.43);
    expect(progRes.body.cumulativeGpaFormatted).toBe('3.43');

    // Per-semester GPA breakdown
    expect(progRes.body.semesterTrend).toHaveLength(2);
    const sem1 = progRes.body.semesterTrend.find((s) => s.semester === 1);
    const sem2 = progRes.body.semesterTrend.find((s) => s.semester === 2);
    expect(sem1.gpaFormatted).toBe('4.00');
    expect(sem1.completedEcts).toBe(5); // 5 + 0 ECTS
    expect(sem2.gpaFormatted).toBe('2.00');
    expect(sem2.completedEcts).toBe(2);

    // Degree progress bar data
    expect(progRes.body.degreeProgress.completedEcts).toBe(7);
    expect(progRes.body.degreeProgress.requiredEcts).toBe(240);
    expect(progRes.body.degreeProgress.remainingEcts).toBe(233);
    expect(progRes.body.degreeProgress.completionPercent).toBe(Math.round((7 / 240) * 100));
  });

  it('US10 QAT Scenario 2 & AI Parity Constraint: Adding a new grade A recalculates GPA (<5s SLA) and matches AI Recommendations, RAG & Reports', async () => {
    // Add MAT 137 (5 ECTS, Grade A = 4.0) in Semester 2
    // New Weighted GPA = (4.0*5 + 2.0*2 + 4.0*5) / (5 + 2 + 5) = 44 / 12 = 3.67, Completed ECTS = 12
    const addRes = await request(app)
      .post('/api/transcript/manual')
      .set('Cookie', studentCookie)
      .send({
        code: 'MAT 137',
        grade: 'A',
        semester: 2,
      });
    expect(addRes.status).toBe(200);

    const t0 = Date.now();
    const progRes = await request(app).get('/api/progress').set('Cookie', studentCookie);
    const elapsedMs = Date.now() - t0;

    expect(progRes.status).toBe(200);
    expect(elapsedMs).toBeLessThan(5000);
    expect(progRes.body.cumulativeGpa).toBe(3.67);
    expect(progRes.body.cumulativeGpaFormatted).toBe('3.67');
    expect(progRes.body.degreeProgress.completedEcts).toBe(12);

    // Semester 2 trend chart now includes MAT 137: (2.0*2 + 4.0*5) / (2 + 5) = 24 / 7 = 3.43
    const sem2 = progRes.body.semesterTrend.find((s) => s.semester === 2);
    expect(sem2.gpaFormatted).toBe('3.43');
    expect(sem2.courses.some((c) => c.code === 'MAT 137' && c.grade === 'A')).toBe(true);

    // Constraint A10: Exact data parity with AI Recommendations (US16), RAG Assistant (US22), and Deanery Metrics (US31/US32)
    const recRes = await request(app)
      .get('/api/recommendations')
      .set('Cookie', studentCookie);
    expect(recRes.status).toBe(200);
    expect(recRes.body.gpa).toBe(progRes.body.cumulativeGpaFormatted);
    expect(recRes.body.completedCredits).toBe(progRes.body.degreeProgress.completedEcts);

    const ragCtx = await ragService.buildStudentContext(studentUser);
    expect(ragCtx.gpa).toBe(progRes.body.cumulativeGpaFormatted);
    expect(ragCtx.completedEcts).toBe(progRes.body.degreeProgress.completedEcts);

    const rawBatch = await academicMetricsService.loadBatchAcademicData([studentUser]);
    const metrics = academicMetricsService.computeStudentMetrics(
      { username: studentUser, display_name: 'Progress Student' },
      rawBatch
    );
    expect(metrics.gpaFormatted).toBe(progRes.body.cumulativeGpaFormatted);
    expect(metrics.completedEcts).toBe(progRes.body.degreeProgress.completedEcts);
  });

  it('Retake Grade Replacement: Passing retake in a later semester overrides earlier F in Cumulative GPA while preserving semester history', async () => {
    // Student fails MATH 101 in Semester 1 (5 ECTS, F = 0.0) -> Cumulative GPA drops: 44 / 17 = 2.59
    await request(app)
      .post('/api/transcript/manual')
      .set('Cookie', studentCookie)
      .send({ code: 'MATH 101', grade: 'F', semester: 1 });

    const progAfterFail = await request(app).get('/api/progress').set('Cookie', studentCookie);
    expect(progAfterFail.body.cumulativeGpa).toBe(2.59);

    // Student retakes MATH 101 in Semester 3 and gets A (4.0) -> Cumulative GPA becomes (44 + 20) / 17 = 64 / 17 = 3.76
    await request(app)
      .post('/api/transcript/manual')
      .set('Cookie', studentCookie)
      .send({ code: 'MATH 101', grade: 'A', semester: 3 });

    const progAfterRetake = await request(app).get('/api/progress').set('Cookie', studentCookie);
    expect(progAfterRetake.body.cumulativeGpa).toBe(3.76);
    expect(progAfterRetake.body.degreeProgress.completedEcts).toBe(17);
    expect(progAfterRetake.body.semesterTrend).toHaveLength(3);
  });
});
