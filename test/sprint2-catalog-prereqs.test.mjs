import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { userRepository } from '../server/repositories/user.repository.mjs';
import { userService } from '../server/services/user.service.mjs';
import { sessionRepository } from '../server/repositories/session.repository.mjs';
import { courseCatalogRepository } from '../server/repositories/course-catalog.repository.mjs';
import { prerequisiteRepository } from '../server/repositories/prerequisite.repository.mjs';
import { curriculumRepository } from '../server/repositories/curriculum.repository.mjs';
import { curriculumService } from '../server/services/curriculum.service.mjs';
import { planRepository } from '../server/repositories/plan.repository.mjs';

describe('Sprint 2 — US6 & US7: Manage Course Catalog, Prerequisites & DAG Cycle Detection', () => {
  const adminUser = 'test_s2qat_cat_admin';
  const studentUser = 'test_s2qat_cat_student';
  const testCodes = ['S2QAT 101', 'S2QAT 201', 'S2QAT 301', 'S2QAT 205'];

  let adminCookie = '';
  let studentCookie = '';

  const cleanup = async () => {
    await pool.query(
      'DELETE FROM prerequisites WHERE course_code = ANY($1::text[]) OR prereq_code = ANY($1::text[])',
      [testCodes]
    );
    for (const code of testCodes) {
      await courseCatalogRepository.deleteCourse(code);
    }
    await pool.query('DELETE FROM student_semester_plans WHERE username = $1', [studentUser]);
    await sessionRepository.deleteUserSessions(adminUser);
    await sessionRepository.deleteUserSessions(studentUser);
    await pool.query('DELETE FROM audit_logs WHERE actor_username = ANY($1::text[])', [
      [adminUser, studentUser],
    ]);
    await pool.query("DELETE FROM users WHERE username LIKE 'test_s2qat_cat_%'");
    curriculumRepository.clearCatalogCache();
    prerequisiteRepository.clearCache();
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const adm = await userRepository.findOrCreateUser(adminUser);
    await userService.updateUserRole(adminUser, 'Administrator');
    const stu = await userRepository.findOrCreateUser(studentUser);

    const admSid = await sessionRepository.createSession({
      userId: adm.id,
      username: adminUser,
      role: 'Administrator',
      status: 'authed',
    });
    const stuSid = await sessionRepository.createSession({
      userId: stu.id,
      username: studentUser,
      role: 'Student',
      status: 'authed',
    });

    adminCookie = `zeme_session=${admSid}`;
    studentCookie = `zeme_session=${stuSid}`;
  });

  afterAll(async () => {
    await cleanup();
  });

  it('enforces Administrator RBAC on /api/admin/courses and /api/admin/prerequisites (401 unauth, 403 student)', async () => {
    const unauthCourses = await request(app).get('/api/admin/courses');
    expect(unauthCourses.status).toBe(401);

    const unauthPrereqs = await request(app).get('/api/admin/prerequisites');
    expect(unauthPrereqs.status).toBe(401);

    const stuCourses = await request(app)
      .get('/api/admin/courses')
      .set('Cookie', studentCookie);
    expect(stuCourses.status).toBe(403);

    const stuCreateCourse = await request(app)
      .post('/api/admin/courses')
      .set('Cookie', studentCookie)
      .send({ code: 'S2QAT 205', name: 'Unauthorized Course', ects: 5 });
    expect(stuCreateCourse.status).toBe(403);

    const stuAddPrereq = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', studentCookie)
      .send({ courseCode: 'CS 201', prereqCode: 'CS 101', minGrade: 'C' });
    expect(stuAddPrereq.status).toBe(403);
  });

  it('US6 QAT Scenario 1: Administrator adds and updates a course with immediate cache refresh and audit logging (<3s SLA)', async () => {
    // Prime catalog cache first to verify immediate invalidation on create/update
    const beforeMap = await curriculumRepository.getCatalogCourses();
    expect(beforeMap.has('S2QAT 205')).toBe(false);

    const t0 = Date.now();
    const createRes = await request(app)
      .post('/api/admin/courses')
      .set('Cookie', adminCookie)
      .send({
        code: 's2qat-205',
        name: 'Systems & Concurrent Programming',
        ects: 5,
        description: 'Covers POSIX threads, memory models, and systems programming.',
      });
    const elapsedMs = Date.now() - t0;

    expect(createRes.status).toBe(201);
    expect(elapsedMs).toBeLessThan(3000);
    expect(createRes.body.code).toBe('S2QAT 205');
    expect(createRes.body.ects).toBe(5);

    // Appears immediately in catalog search
    const searchRes = await request(app)
      .get('/api/admin/courses?search=Concurrent')
      .set('Cookie', adminCookie);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.courses.some((c) => c.code === 'S2QAT 205')).toBe(true);

    // Immediately available in curriculum validation & student transcript catalog options
    const validation = await curriculumService.validateCourses([
      { semester: 3, course_code: 'S2QAT 205', course_name: 'Systems', ects: 5 },
    ]);
    expect(validation.is_valid).toBe(true);

    const stuOpts = await request(app)
      .get('/api/transcript/catalog-options')
      .set('Cookie', studentCookie);
    expect(stuOpts.status).toBe(200);
    expect(stuOpts.body.courses.some((c) => c.code === 'S2QAT 205')).toBe(true);

    // Update course metadata (title, ECTS, description)
    const updateRes = await request(app)
      .put(`/api/admin/courses/${encodeURIComponent('S2QAT 205')}`)
      .set('Cookie', adminCookie)
      .send({
        name: 'Advanced Systems Programming',
        ects: 6,
        description: 'Updated syllabus including async I/O and kernel interfaces.',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.name).toBe('Advanced Systems Programming');
    expect(updateRes.body.ects).toBe(6);

    const refreshedMap = await curriculumRepository.getCatalogCourses();
    expect(Number(refreshedMap.get('S2QAT 205')?.ects)).toBe(6);

    // Verify COURSE_CREATED and COURSE_UPDATED in audit trail
    const auditRes = await request(app)
      .get(`/api/admin/audit-logs?actor=${encodeURIComponent(adminUser)}`)
      .set('Cookie', adminCookie);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.logs.map((l) => l.action);
    expect(actions).toContain('COURSE_CREATED');
    expect(actions).toContain('COURSE_UPDATED');
  });

  it("US6 QAT Scenario 2 & Fail Script: Rejects duplicate course codes ('CS 101' / 'cs-101') with 'Course code must be unique'", async () => {
    for (const duplicateCode of ['CS 101', 'cs-101', 'cs101', 'S2QAT 205']) {
      const dupRes = await request(app)
        .post('/api/admin/courses')
        .set('Cookie', adminCookie)
        .send({
          code: duplicateCode,
          name: 'Duplicate Course Attempt',
          ects: 5,
          description: 'Should not be saved',
        });

      expect(dupRes.status).toBe(400);
      expect(dupRes.body.error).toBe('Course code must be unique');
    }

    // Verify only 1 entry for CS 101 exists in catalog
    const listRes = await request(app)
      .get('/api/admin/courses?search=CS 101')
      .set('Cookie', adminCookie);
    const cs101Matches = listRes.body.courses.filter((c) => c.code === 'CS 101');
    expect(cs101Matches).toHaveLength(1);
  });

  it('US7 QAT Scenario 1: Administrator adds prerequisite & corequisite links, renders DAG (<5s), enforces eligibility, and removes links', async () => {
    // Seed dedicated chain courses S2QAT 101 -> S2QAT 201 -> S2QAT 301
    for (const [code, name] of [
      ['S2QAT 101', 'Foundations of Computing'],
      ['S2QAT 201', 'Intermediate Computing'],
      ['S2QAT 301', 'Capstone Systems Lab'],
    ]) {
      const r = await request(app)
        .post('/api/admin/courses')
        .set('Cookie', adminCookie)
        .send({ code, name, ects: 5, description: name });
      expect(r.status).toBe(201);
    }

    // Save an approved student plan beforehand to verify Constraint A10 (approved plans unaffected)
    await planRepository.savePlan(
      studentUser,
      3,
      [{ code: 'S2QAT 201', name: 'Intermediate Computing', ects: 5 }],
      5,
      true
    );

    // Add prerequisite: S2QAT 201 requires S2QAT 101 (min grade C)
    const addPrereqRes = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', adminCookie)
      .send({
        courseCode: 'S2QAT 201',
        prereqCode: 'S2QAT 101',
        minGrade: 'C',
        type: 'prerequisite',
      });
    expect(addPrereqRes.status).toBe(201);
    expect(addPrereqRes.body.minGrade).toBe('C');
    expect(addPrereqRes.body.type).toBe('prerequisite');

    // Add corequisite: S2QAT 301 requires S2QAT 201 (corequisite, min grade D)
    const addCoreqRes = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', adminCookie)
      .send({
        courseCode: 'S2QAT 301',
        prereqCode: 'S2QAT 201',
        minGrade: 'D',
        type: 'corequisite',
      });
    expect(addCoreqRes.status).toBe(201);
    expect(addCoreqRes.body.type).toBe('corequisite');

    // Fetch DAG graph (<5s SLA)
    const t0 = Date.now();
    const graphRes = await request(app)
      .get('/api/admin/prerequisites?search=S2QAT')
      .set('Cookie', adminCookie);
    const graphElapsed = Date.now() - t0;

    expect(graphRes.status).toBe(200);
    expect(graphElapsed).toBeLessThan(5000);
    expect(graphRes.body.stats.isDagValid).toBe(true);
    expect(graphRes.body.stats.prerequisiteCount).toBe(1);
    expect(graphRes.body.stats.corequisiteCount).toBe(1);

    const levels = Object.fromEntries(graphRes.body.nodes.map((n) => [n.code, n.level]));
    expect(levels['S2QAT 101']).toBe(0);
    expect(levels['S2QAT 201']).toBe(1);
    expect(levels['S2QAT 301']).toBe(2);

    // Eligibility endpoint immediately enforces the new prerequisite link
    const eligBefore = await request(app)
      .get('/api/eligibility')
      .set('Cookie', studentCookie);
    expect(eligBefore.status).toBe(200);
    expect(eligBefore.body.courses['S2QAT 201']?.eligible).toBe(false);
    expect(eligBefore.body.courses['S2QAT 201']?.missingPrerequisites?.[0]?.code).toBe('S2QAT 101');

    // Approved student study plan remains intact (Constraint A10)
    const preservedPlan = await planRepository.getPlan(studentUser, 3);
    expect(preservedPlan?.is_approved).toBe(true);
    expect(preservedPlan?.courses).toHaveLength(1);
    expect(preservedPlan?.courses[0].code).toBe('S2QAT 201');
  });

  it("US7 QAT Scenario 2 & Fail Script: Rejects self, 2-step, and 3-step cycles with 'Circular dependency detected' and allows link removal", async () => {
    // 1. Self-dependency: S2QAT 101 -> S2QAT 101
    const selfCycle = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', adminCookie)
      .send({ courseCode: 'S2QAT 101', prereqCode: 'S2QAT 101', minGrade: 'D' });
    expect(selfCycle.status).toBe(400);
    expect(selfCycle.body.error).toContain('Circular dependency detected');

    // 2. Direct 2-step cycle: S2QAT 201 already requires S2QAT 101; try making S2QAT 101 require S2QAT 201
    const directCycle = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', adminCookie)
      .send({ courseCode: 'S2QAT 101', prereqCode: 'S2QAT 201', minGrade: 'D' });
    expect(directCycle.status).toBe(400);
    expect(directCycle.body.error).toContain('Circular dependency detected');

    // 3. Transitive 3-step cycle: S2QAT 301 -> S2QAT 201 -> S2QAT 101; try making S2QAT 101 require S2QAT 301
    const transitiveCycle = await request(app)
      .post('/api/admin/prerequisites')
      .set('Cookie', adminCookie)
      .send({ courseCode: 'S2QAT 101', prereqCode: 'S2QAT 301', minGrade: 'D' });
    expect(transitiveCycle.status).toBe(400);
    expect(transitiveCycle.body.error).toContain('Circular dependency detected');

    // Verify cyclic edges were NOT saved
    const graphCheck = await request(app)
      .get('/api/admin/prerequisites?search=S2QAT')
      .set('Cookie', adminCookie);
    expect(graphCheck.body.edges).toHaveLength(2);
    expect(graphCheck.body.stats.isDagValid).toBe(true);

    // 4. Remove link S2QAT 201 -> S2QAT 101 and verify immediate eligibility update
    const delRes = await request(app)
      .delete(
        `/api/admin/prerequisites?courseCode=${encodeURIComponent('S2QAT 201')}&prereqCode=${encodeURIComponent('S2QAT 101')}`
      )
      .set('Cookie', adminCookie);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    const eligAfter = await request(app)
      .get('/api/eligibility')
      .set('Cookie', studentCookie);
    expect(eligAfter.body.courses['S2QAT 201']?.eligible).toBe(true);
  });
});
