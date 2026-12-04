import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { cacheRepository } from '../server/repositories/cache.repository.mjs';
import { cellsOf, markConflicts } from '../web/src/schedule.js';

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
}

describe('Sprint 2 & 3 — US8, US11, US12, US15: Schedule Planner, Conflicts, Eligibility & Roadmap QAT', () => {
  const studentUser = 's2qat_sched_student';
  const sidStudent = crypto.randomBytes(24).toString('hex');
  const studentCookie = `zeme_session=${sidStudent}`;
  const trackId = '9917';
  const currKey = `${studentUser}:${trackId}`;
  const sectionCacheKey = 'CSS 215:88215';

  const seededCurriculum = {
    program: {
      title: '2024-Information Systems (EN)',
      name: 'Information Systems',
      year: 2024,
      track: 'Main Track',
    },
    semesters: [
      {
        no: 1,
        courses: [
          {
            code: 'CSS 105',
            name: 'Fundamentals of Programming',
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: 'A',
          },
          {
            code: 'MAT 137',
            name: 'Mathematics 1',
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: 'B+',
          },
        ],
      },
      {
        no: 2,
        courses: [
          {
            code: 'CSS 108',
            name: 'Programming Technologies',
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: 'A-',
          },
          {
            code: 'MAT 138',
            name: 'Mathematics 2',
            credits: 3,
            ects: 5,
            status: 'failed',
            grade: 'F',
          },
        ],
      },
      {
        no: 3,
        courses: [
          {
            code: 'CSS 215',
            name: 'Data Structures & Algorithms',
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 215', pc: 'IS', py: '2024', track: trackId },
          },
          {
            code: 'INF 203',
            name: 'Information Security',
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
          },
        ],
      },
    ],
  };

  const seededCss215Sections = {
    course: {
      raw: 'CSS 215 - Data Structures & Algorithms [ 2 + 1 ] / 5 ects',
      code: 'CSS 215',
      name: 'Data Structures & Algorithms',
      hours: '2 + 1',
      ects: 5,
    },
    theory: [
      {
        id: 'sec_215_n1',
        section: '01-N',
        teacher: 'Prof. Knuth',
        quota: '18 / 25',
        practiceIds: ['sec_215_p1'],
        schedule: [{ day: 2, time: '10:30' }], // Tuesday 10:30 (clash-free)
      },
      {
        id: 'sec_215_n2',
        section: '02-N',
        teacher: 'Prof. Dijkstra',
        quota: '20 / 25',
        practiceIds: ['sec_215_p1'],
        schedule: [{ day: 1, time: '09:30' }], // Monday 09:30 (clashes with basket!)
      },
    ],
    practice: [
      {
        id: 'sec_215_p1',
        section: '01-P',
        teacher: 'TA Ada',
        quota: '12 / 25',
        schedule: [{ day: 4, time: '14:30' }],
      },
    ],
    lab: [],
  };

  const cleanup = async () => {
    await pool.query('DELETE FROM sessions WHERE id = $1', [sidStudent]);
    await pool.query('DELETE FROM student_data_cache WHERE username = $1', [studentUser]);
    await pool.query('DELETE FROM curriculum_cache WHERE track_id = $1', [currKey]);
    await pool.query('DELETE FROM course_sections_cache WHERE cache_key = $1', [sectionCacheKey]);
    await pool.query('DELETE FROM users WHERE username = $1', [studentUser]);
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const { rows } = await pool.query(
      `INSERT INTO users (username, display_name, role, is_blocked)
       VALUES ($1, 'Schedule QAT Student', 'Student', false)
       RETURNING id`,
      [studentUser]
    );

    await pool.query(
      `INSERT INTO sessions (id, user_id, username, role, status, sdu_jar)
       VALUES ($1, $2, $3, 'Student', 'authed', '{}'::jsonb)`,
      [sidStudent, rows[0].id, studentUser]
    );

    await cacheRepository.setStudentData(studentUser, {
      term: '2026 - 2027 Fall',
      isApproved: true,
      track: { id: trackId, gpa: 3.55 },
      progTrack: 'IS',
      approved: [
        {
          code: 'INF 202',
          name: 'Database Management Systems 1',
          credits: 3,
          ects: 5,
          normalSection: '01-N',
          status: 'taken',
        },
      ],
      schedule: [
        {
          code: 'INF 202',
          kind: 'N',
          section: '01-N',
          slots: [{ day: 1, time: '09:30' }], // Monday 09:30 in SDU Basket
        },
      ],
    });

    await cacheRepository.setCurriculum(currKey, seededCurriculum, {
      pc: 'IS',
      py: '2024',
      track: trackId,
    });
    await cacheRepository.setSections(sectionCacheKey, seededCss215Sections);
  });

  afterAll(async () => {
    await cleanup();
  });

  it('US8 QAT Scenario 1: Student loads curriculum & sections for CSS 215 and adds clash-free sections to My Plan', async () => {
    const [meRes, currRes, secRes] = await Promise.all([
      request(app).get('/api/me').set('Cookie', studentCookie),
      request(app).get('/api/curriculum').set('Cookie', studentCookie),
      request(app).get('/api/sections?code=CSS%20215&mufSqId=88215').set('Cookie', studentCookie),
    ]);

    expect(meRes.status).toBe(200);
    expect(meRes.body.approved[0].code).toBe('INF 202');

    expect(currRes.status).toBe(200);
    expect(currRes.body.semesters).toHaveLength(3);

    expect(secRes.status).toBe(200);
    expect(secRes.body.course.code).toBe('CSS 215');
    expect(secRes.body.theory).toHaveLength(2);
    expect(secRes.body.practice).toHaveLength(1);

    const { usePlanStore } = await import('../web/src/stores/planStore.js');
    usePlanStore.getState().initForUser(studentUser);
    usePlanStore.getState().addToPlan({
      code: 'CSS 215',
      name: secRes.body.course.name,
      theory: secRes.body.theory[0], // Tuesday 10:30
      practice: secRes.body.practice[0], // Thursday 14:30
      lab: null,
    });

    expect(usePlanStore.getState().plan).toHaveLength(1);
    expect(usePlanStore.getState().plan[0].code).toBe('CSS 215');
  });

  it('US8 QAT Scenario 2: Weekly schedule grid detects Monday 09:30 time-slot conflict against SDU basket', () => {
    const basketChip = {
      code: 'INF 202',
      day: 0, // Monday
      row: 1, // 09:30
      color: 'basket',
      label: 'INF 202 [01-N]',
    };

    // Candidate section 02-N of CSS 215 also meets Monday 09:30
    const clashCells = cellsOf(seededCss215Sections.theory[1]);
    expect(clashCells).toEqual([{ day: 0, row: 1 }]);

    const evaluated = markConflicts([
      basketChip,
      {
        code: 'CSS 215',
        day: clashCells[0].day,
        row: clashCells[0].row,
        color: 'sel',
        label: 'CSS 215 [02-N]',
      },
    ]);

    expect(evaluated[0].conflict).toBe(true);
    expect(evaluated[1].conflict).toBe(true);
  });

  it('US11, US12 & US15 API QAT: /api/eligibility and /api/roadmap mark CSS 215 eligible and INF 203 locked (missing CSS 215)', async () => {
    const [eligRes, roadmapRes] = await Promise.all([
      request(app).get('/api/eligibility').set('Cookie', studentCookie),
      request(app).get('/api/roadmap').set('Cookie', studentCookie),
    ]);

    expect(eligRes.status).toBe(200);
    // CSS 215 requires CSS 108 (passed with A-) -> eligible
    expect(eligRes.body.courses['CSS 215']?.eligible).toBe(true);
    expect(eligRes.body.courses['CSS 215']?.status).toBe('eligible');

    // INF 203 requires CSS 215 (not_taken) -> not_eligible
    expect(eligRes.body.courses['INF 203']?.eligible).toBe(false);
    expect(eligRes.body.courses['INF 203']?.status).toBe('not_eligible');
    expect(
      eligRes.body.courses['INF 203']?.missingPrerequisites.some((m) => m.code === 'CSS 215')
    ).toBe(true);

    expect(roadmapRes.status).toBe(200);
    expect(Array.isArray(roadmapRes.body.curriculums)).toBe(true);
    expect(roadmapRes.body.curriculums.length).toBeGreaterThanOrEqual(1);
  });
});
