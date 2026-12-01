import { pool } from '../db.mjs';
import { groupRepository } from '../repositories/group.repository.mjs';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { transcriptRepository } from '../repositories/transcript.repository.mjs';
import { mergeTranscriptEntriesIntoCurriculum } from './transcript.service.mjs';
import { GRADE_POINTS } from './prerequisite.service.mjs';
import { normalizeCourseCode } from './rag.service.mjs';
import { HttpError } from '../errors/http-error.mjs';

function parseCourseEcts(rawEcts, defaultEcts = 5) {
  if (rawEcts === null || rawEcts === undefined || String(rawEcts).trim() === '') {
    return defaultEcts;
  }
  const num = Number(rawEcts);
  return Number.isFinite(num) && num >= 0 ? num : defaultEcts;
}

export class AcademicMetricsService {
  /**
   * Resolves a student's cached SDU curriculum even if their `student_data_cache` entry is absent,
   * by falling back to a prefix lookup (`<username>:%`) in `curriculum_cache`.
   */
  async resolveStudentCurriculum(username, sCache = null) {
    const clean = String(username || '').trim();
    if (!clean) return null;

    const trackId = sCache?.track?.id;
    if (trackId) {
      const direct = await cacheRepository
        .getCurriculum(`${clean}:${trackId}`, Infinity)
        .catch(() => null);
      if (direct?.curriculum) {
        return direct.curriculum;
      }
    }

    const { rows } = await pool
      .query(
        `SELECT track_id, curriculum, cached_at
         FROM curriculum_cache
         WHERE LOWER(track_id) LIKE $1
         ORDER BY cached_at DESC
         LIMIT 1`,
        [`${clean.toLowerCase()}:%`]
      )
      .catch(() => ({ rows: [] }));

    return rows?.[0]?.curriculum || null;
  }

  /**
   * Batch-loads read-only academic progress inputs for a list of students without N+1 SQL queries.
   */
  async loadBatchAcademicData(usernames = []) {
    const cleanUsers = Array.from(
      new Set((usernames || []).map((u) => String(u || '').trim()).filter(Boolean))
    );
    if (cleanUsers.length === 0) {
      return {
        studentCacheByUser: new Map(),
        curriculumByUser: new Map(),
        plansByUser: new Map(),
      };
    }

    const [cacheRes, plansRes, transcriptRows] = await Promise.all([
      pool
        .query(
          `SELECT username, term, track, approved_courses, cached_at
           FROM student_data_cache
           WHERE username = ANY($1::text[])`,
          [cleanUsers]
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT username, target_semester, courses, total_ects, is_approved, updated_at
           FROM student_semester_plans
           WHERE username = ANY($1::text[])`,
          [cleanUsers]
        )
        .catch(() => ({ rows: [] })),
      transcriptRepository.listEntriesForUsers(cleanUsers).catch(() => []),
    ]);

    const studentCacheByUser = new Map();
    for (const row of cacheRes.rows || []) {
      if (row?.username) {
        studentCacheByUser.set(String(row.username).trim().toLowerCase(), row);
      }
    }

    const plansByUser = new Map();
    for (const plan of plansRes.rows || []) {
      if (!plan?.username) continue;
      const key = String(plan.username).trim().toLowerCase();
      if (!plansByUser.has(key)) plansByUser.set(key, []);
      plansByUser.get(key).push(plan);
    }

    const transcriptByUser = new Map();
    for (const entry of transcriptRows || []) {
      if (!entry?.username) continue;
      const key = String(entry.username).trim().toLowerCase();
      if (!transcriptByUser.has(key)) transcriptByUser.set(key, []);
      transcriptByUser.get(key).push(entry);
    }

    const curriculumByUser = new Map();
    await Promise.all(
      cleanUsers.map(async (u) => {
        const uLower = u.toLowerCase();
        const sCache = studentCacheByUser.get(uLower) || null;
        let curr = await this.resolveStudentCurriculum(u, sCache);
        const userTranscript = transcriptByUser.get(uLower) || [];
        if (userTranscript.length > 0) {
          curr = mergeTranscriptEntriesIntoCurriculum(userTranscript, curr);
        }
        if (curr) {
          curriculumByUser.set(uLower, curr);
        }
      })
    );

    return {
      studentCacheByUser,
      curriculumByUser,
      plansByUser,
    };
  }

  selectStudentPlan(plans = [], semesterFilter = 'current') {
    if (!Array.isArray(plans) || plans.length === 0) return null;
    const semStr = String(semesterFilter || 'current').trim().toLowerCase();
    const numericSem = /^\d+$/.test(semStr) ? Number(semStr) : null;

    if (numericSem !== null) {
      const exact = plans.find((p) => Number(p.target_semester) === numericSem);
      if (exact) return exact;
    }

    return [...plans].sort(
      (a, b) => Number(b.target_semester || 0) - Number(a.target_semester || 0)
    )[0];
  }

  /**
   * Computes deterministic GPA, Completed ECTS, and Semester Load ECTS for a single student.
   * Shared identically between US31 Platform Analytics and US32 Deanery Progress Reports.
   */
  computeStudentMetrics(memberRow, rawData, { semester = 'current' } = {}) {
    const username = String(memberRow?.username || '').trim();
    const key = username.toLowerCase();
    const sCache = rawData?.studentCacheByUser?.get(key) || null;
    const curriculum = rawData?.curriculumByUser?.get(key) || null;
    const userPlans = rawData?.plansByUser?.get(key) || [];
    const selectedPlan = this.selectStudentPlan(userPlans, semester);

    let gpa = null;
    let completedEcts = 0;
    let inProgressCurriculumEcts = 0;
    const plannedCodesSet = new Set();

    if (curriculum && Array.isArray(curriculum.semesters)) {
      const allCourses = curriculum.semesters.flatMap((s) => s.courses || []);
      const dedupByCode = new Map();

      for (const c of allCourses) {
        const code = c?.code ? String(c.code).toUpperCase().trim() : '';
        if (!code) continue;
        const prev = dedupByCode.get(code);
        const grade = c.grade ? String(c.grade).toUpperCase().trim() : null;
        const isTakenNow = c.status === 'taken' || grade === 'IP';
        const isPassed =
          !isTakenNow &&
          (c.status === 'passed' ||
            (grade && !['F', 'FX', 'I', 'NA', 'IP'].includes(grade)));
        if (!prev || isPassed) {
          dedupByCode.set(code, c);
        }
      }

      let qualityPoints = 0;
      let gpaEcts = 0;
      let passedEcts = 0;

      for (const c of dedupByCode.values()) {
        const ects = parseCourseEcts(c.ects, 5);
        const grade = c.grade ? String(c.grade).toUpperCase().trim() : null;
        const isTakenNow = c.status === 'taken' || grade === 'IP';
        const isPassed =
          !isTakenNow &&
          (c.status === 'passed' ||
            (grade && !['F', 'FX', 'I', 'NA', 'IP'].includes(grade)));

        if (isTakenNow) {
          inProgressCurriculumEcts += ects;
          const norm = normalizeCourseCode(c.code);
          if (norm && !/^XXX/i.test(norm)) plannedCodesSet.add(norm);
        } else if (isPassed) {
          passedEcts += ects;
        }

        if (
          !isTakenNow &&
          grade &&
          GRADE_POINTS[grade] !== undefined &&
          !['I', 'NA'].includes(grade)
        ) {
          qualityPoints += GRADE_POINTS[grade] * ects;
          gpaEcts += ects;
        }
      }

      completedEcts = passedEcts;
      if (gpaEcts > 0) {
        gpa = Number((qualityPoints / gpaEcts).toFixed(2));
      }
    }

    if (gpa === null && sCache?.track?.gpa != null && !Number.isNaN(Number(sCache.track.gpa))) {
      gpa = Number(Number(sCache.track.gpa).toFixed(2));
    }

    let semesterLoadEcts = 0;

    if (selectedPlan && selectedPlan.total_ects != null) {
      semesterLoadEcts = Number(selectedPlan.total_ects) || 0;
      for (const c of Array.isArray(selectedPlan.courses) ? selectedPlan.courses : []) {
        const norm = normalizeCourseCode(c?.code);
        if (norm && !/^XXX/i.test(norm)) plannedCodesSet.add(norm);
      }
    } else if (Array.isArray(sCache?.approved_courses) && sCache.approved_courses.length > 0) {
      semesterLoadEcts = sCache.approved_courses.reduce(
        (sum, c) => sum + parseCourseEcts(c?.ects ?? c?.credits, 5),
        0
      );
    } else if (inProgressCurriculumEcts > 0) {
      semesterLoadEcts = inProgressCurriculumEcts;
    }

    if (Array.isArray(sCache?.approved_courses)) {
      for (const c of sCache.approved_courses) {
        const norm = normalizeCourseCode(c?.code);
        if (norm && !/^XXX/i.test(norm)) plannedCodesSet.add(norm);
      }
    }

    const fullName = String(memberRow?.display_name || username).trim() || username;

    return {
      username,
      fullName,
      gpa,
      gpaFormatted: gpa !== null ? gpa.toFixed(2) : 'N/A',
      completedEcts: Number(completedEcts) || 0,
      semesterLoadEcts: Number(semesterLoadEcts) || 0,
      targetSemester:
        selectedPlan?.target_semester != null ? Number(selectedPlan.target_semester) : null,
      currentTerm: sCache?.term || null,
      plannedCourseCodes: Array.from(plannedCodesSet),
    };
  }

  /**
   * Computes group-level student rows and summary statistics for both US31 Analytics & US32 Reports.
   */
  async computeGroupMetrics(groupId, { semester = 'current' } = {}) {
    const numericId = Number(groupId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw HttpError.badRequest('Invalid group ID');
    }

    const group = await groupRepository.findGroupById(numericId);
    if (!group) {
      throw HttpError.notFound('Group not found');
    }

    const members = await groupRepository.listGroupMembers(numericId);
    const sortedMembers = [...(members || [])].sort((a, b) =>
      String(a.username || '').localeCompare(String(b.username || ''))
    );

    const usernames = sortedMembers.map((m) => m.username);
    const rawData = await this.loadBatchAcademicData(usernames);

    const students = sortedMembers.map((member, idx) => {
      const metrics = this.computeStudentMetrics(member, rawData, { semester });
      return {
        index: idx + 1,
        username: metrics.username,
        fullName: metrics.fullName,
        program: group.program,
        studyYear: Number(group.study_year) || 1,
        gpa: metrics.gpa,
        gpaFormatted: metrics.gpaFormatted,
        completedEcts: metrics.completedEcts,
        semesterLoadEcts: metrics.semesterLoadEcts,
        targetSemester: metrics.targetSemester,
        currentTerm: metrics.currentTerm,
      };
    });

    const studentsWithGpa = students.filter((s) => s.gpa !== null && !Number.isNaN(s.gpa));
    const averageGpa =
      studentsWithGpa.length > 0
        ? Number(
            (
              studentsWithGpa.reduce((sum, s) => sum + s.gpa, 0) / studentsWithGpa.length
            ).toFixed(2)
          )
        : null;

    const totalStudents = students.length;
    const averageCompletedEcts =
      totalStudents > 0
        ? Math.round(
            (students.reduce((sum, s) => sum + s.completedEcts, 0) / totalStudents) * 10
          ) / 10
        : 0;
    const averageSemesterLoadEcts =
      totalStudents > 0
        ? Math.round(
            (students.reduce((sum, s) => sum + s.semesterLoadEcts, 0) / totalStudents) * 10
          ) / 10
        : 0;

    const detectedTerm =
      (semester && semester !== 'current' ? semester : null) ||
      students.find((s) => s.currentTerm)?.currentTerm ||
      '2026 - 2027 Fall';

    return {
      group: {
        id: group.id,
        name: group.name,
        program: group.program,
        studyYear: Number(group.study_year) || 1,
        advisorUsername: group.advisor_username || null,
        advisorDisplayName: group.advisor_display_name || group.advisor_username || 'Unassigned',
      },
      semester: detectedTerm,
      students,
      summary: {
        studentCount: totalStudents,
        averageGpa,
        averageGpaFormatted: averageGpa !== null ? averageGpa.toFixed(2) : 'N/A',
        averageCompletedEcts,
        averageSemesterLoadEcts,
      },
    };
  }
}

export const academicMetricsService = new AcademicMetricsService();
