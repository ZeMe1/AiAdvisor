import { transcriptRepository } from '../repositories/transcript.repository.mjs';
import { planRepository } from '../repositories/plan.repository.mjs';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { groupRepository } from '../repositories/group.repository.mjs';
import { curriculumRepository } from '../repositories/curriculum.repository.mjs';
import { curriculumService } from './curriculum.service.mjs';
import { transcriptService, mergeTranscriptEntriesIntoCurriculum } from './transcript.service.mjs';
import { GRADE_POINTS } from './prerequisite.service.mjs';
import { normalizeCatalogCourseCode } from './course-catalog.service.mjs';
import { HttpError } from '../errors/http-error.mjs';

const STANDARD_BACHELOR_ECTS = 240;

function parseCourseEcts(rawEcts, defaultEcts = 5) {
  if (rawEcts === null || rawEcts === undefined || String(rawEcts).trim() === '') {
    return defaultEcts;
  }
  const num = Number(rawEcts);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : defaultEcts;
}

function classifyCourseState(course) {
  const grade = course?.grade ? String(course.grade).toUpperCase().trim() : null;
  const isTakenNow = course?.status === 'taken' || grade === 'IP';
  const isFailed =
    !isTakenNow && (course?.status === 'failed' || grade === 'F' || grade === 'FX');
  const isPassed =
    !isTakenNow &&
    !isFailed &&
    (course?.status === 'passed' ||
      (grade && !['F', 'FX', 'I', 'NA', 'IP'].includes(grade)));

  const hasNumericGpaWeight =
    !isTakenNow &&
    grade !== null &&
    GRADE_POINTS[grade] !== undefined &&
    !['I', 'NA', 'P', 'IP'].includes(grade);

  return {
    grade,
    isTakenNow,
    isFailed,
    isPassed,
    hasNumericGpaWeight,
    gradePoints: hasNumericGpaWeight ? GRADE_POINTS[grade] : null,
  };
}

export class AcademicProgressService {
  /**
   * Computes cumulative ECTS-weighted GPA, per-semester GPA trend, degree credit progress bar data,
   * and transcript management state from the exact same data source used by AI Recommendations (US10).
   */
  async getStudentProgress(client, explicitUsername = null) {
    const username = explicitUsername || client?.localUsername;
    if (!username) {
      throw HttpError.unauthorized('not authenticated');
    }

    const [
      baseCurriculum,
      transcriptEntries,
      transcriptUploads,
      studentData,
      savedPlan,
      groupInfo,
      assignedList,
    ] = await Promise.all([
      transcriptService.resolveCurriculumWithTranscript(client, username, {
        includeCatalogScaffold: false,
        allowEmptyFallback: true,
      }),
      transcriptRepository.listEntriesForUser(username),
      transcriptRepository.listUploadsForUser(username),
      cacheRepository.getStudentData(username, Infinity).catch(() => null),
      planRepository.getPlan(username).catch(() => null),
      groupRepository.getStudentGroupAndAdvisor(username).catch(() => null),
      curriculumRepository.listAssignedCurriculumsForUser(username).catch(() => []),
    ]);

    // Check if student has an active assigned custom curriculum (matching recommendationService)
    let activeCurriculum = baseCurriculum;
    if (assignedList && assignedList.length > 0) {
      const sduFlat = baseCurriculum?.semesters?.flatMap((s) => s.courses || []) || [];
      const customCurr = await curriculumService
        .getCurriculumForStudent(username, sduFlat, baseCurriculum)
        .catch(() => null);
      if (customCurr) {
        activeCurriculum = mergeTranscriptEntriesIntoCurriculum(transcriptEntries, customCurr);
      }
    }

    const semestersRaw = Array.isArray(activeCurriculum?.semesters)
      ? [...activeCurriculum.semesters].sort((a, b) => Number(a.no || 0) - Number(b.no || 0))
      : [];

    // Track in-progress codes from SDU registration basket / approved list
    const basketInProgressCodes = new Set();
    for (const sItem of studentData?.schedule || []) {
      const norm = normalizeCatalogCourseCode(sItem?.code);
      if (norm) basketInProgressCodes.add(norm);
    }

    // 1. Per-Semester GPA Trend & Course Breakdown
    const semesterTrend = [];
    const dedupByCode = new Map();
    const uniqueCurriculumEctsByCode = new Map();

    for (const sem of semestersRaw) {
      const semNo = Number(sem.no) || 1;
      const semCourses = Array.isArray(sem.courses) ? sem.courses : [];

      let semQualityPoints = 0;
      let semGpaEcts = 0;
      let semCompletedEcts = 0;
      let semInProgressEcts = 0;
      let semCompletedCount = 0;
      const formattedCourses = [];

      for (const idxCourse of semCourses) {
        const rawCode = idxCourse?.code ? String(idxCourse.code).trim() : '';
        if (!rawCode) continue;
        const normCode = normalizeCatalogCourseCode(rawCode);
        const isPlaceholder = /^XXX/i.test(normCode);
        const ects = parseCourseEcts(idxCourse.ects, 5);

        const uniqueCurriculumKey = isPlaceholder
          ? `${normCode}:${idxCourse.elective?.mufSqId || idxCourse.name || semNo}`
          : normCode;
        if (!uniqueCurriculumEctsByCode.has(uniqueCurriculumKey)) {
          uniqueCurriculumEctsByCode.set(uniqueCurriculumKey, ects);
        }

        const state = classifyCourseState(idxCourse);
        const isTakenViaBasket =
          !state.isPassed && !state.isFailed && basketInProgressCodes.has(normCode);
        const effectiveTaken = state.isTakenNow || isTakenViaBasket;

        if (effectiveTaken) {
          semInProgressEcts += ects;
        } else if (state.isPassed) {
          semCompletedEcts += ects;
          semCompletedCount++;
        }

        if (state.hasNumericGpaWeight && ects > 0) {
          semQualityPoints += state.gradePoints * ects;
          semGpaEcts += ects;
        }

        // Deduplicate across semesters for Cumulative GPA & Degree Credits (retake grade replacement)
        if (!isPlaceholder && (state.isPassed || state.isFailed || effectiveTaken)) {
          const prev = dedupByCode.get(normCode);
          if (!prev) {
            dedupByCode.set(normCode, {
              code: normCode,
              ects,
              state,
              effectiveTaken,
              semester: semNo,
            });
          } else if (state.isPassed) {
            // Later passing attempt overrides previous fail or earlier attempt
            dedupByCode.set(normCode, {
              code: normCode,
              ects,
              state,
              effectiveTaken: false,
              semester: semNo,
            });
          } else if (!prev.state.isPassed && state.isFailed) {
            dedupByCode.set(normCode, {
              code: normCode,
              ects,
              state,
              effectiveTaken: false,
              semester: semNo,
            });
          }
        }

        formattedCourses.push({
          code: normCode,
          name: String(idxCourse.name || normCode).trim(),
          ects,
          grade: state.grade || (effectiveTaken ? 'IP' : null),
          gradePoints: state.gradePoints,
          status: state.isPassed
            ? 'passed'
            : state.isFailed
            ? 'failed'
            : effectiveTaken
            ? 'taken'
            : 'not_taken',
          source: idxCourse.fromTranscript ? 'transcript' : 'portal',
        });
      }

      const semGpa =
        semGpaEcts > 0 ? Number((semQualityPoints / semGpaEcts).toFixed(2)) : null;

      semesterTrend.push({
        semester: semNo,
        label: `Semester ${semNo}`,
        gpa: semGpa,
        gpaFormatted: semGpa !== null ? semGpa.toFixed(2) : 'N/A',
        completedEcts: Math.round(semCompletedEcts * 10) / 10,
        inProgressEcts: Math.round(semInProgressEcts * 10) / 10,
        gradedEcts: Math.round(semGpaEcts * 10) / 10,
        courseCount: formattedCourses.length,
        completedCourseCount: semCompletedCount,
        hasGrades: semGpa !== null || semCompletedCount > 0,
        courses: formattedCourses,
      });
    }

    // Also include approved/in-progress courses from SDU student_data_cache if not already in curriculum
    for (const ac of Array.isArray(studentData?.approved) ? studentData.approved : []) {
      const normCode = normalizeCatalogCourseCode(ac?.code);
      if (!normCode || /^XXX/i.test(normCode) || dedupByCode.has(normCode)) continue;
      const ects = parseCourseEcts(ac?.ects ?? ac?.credits, 5);
      const state = classifyCourseState({
        status: ac?.status || 'taken',
        grade: ac?.grade ?? null,
      });
      dedupByCode.set(normCode, {
        code: normCode,
        ects,
        state,
        effectiveTaken: state.isTakenNow || (!state.isPassed && !state.isFailed),
        semester: 1,
      });
    }

    // 2. Cumulative GPA (strictly weighted by ECTS credits with retake replacement)
    let totalQualityPoints = 0;
    let totalGpaEcts = 0;
    let completedEcts = 0;
    let inProgressEcts = 0;

    for (const item of dedupByCode.values()) {
      const { ects, state, effectiveTaken } = item;
      if (effectiveTaken) {
        inProgressEcts += ects;
      } else if (state.isPassed) {
        completedEcts += ects;
      }

      if (!effectiveTaken && state.hasNumericGpaWeight && ects > 0) {
        totalQualityPoints += state.gradePoints * ects;
        totalGpaEcts += ects;
      }
    }

    let cumulativeGpa =
      totalGpaEcts > 0 ? Number((totalQualityPoints / totalGpaEcts).toFixed(2)) : null;

    if (
      cumulativeGpa === null &&
      studentData?.track?.gpa != null &&
      !Number.isNaN(Number(studentData.track.gpa))
    ) {
      cumulativeGpa = Number(Number(studentData.track.gpa).toFixed(2));
    }

    // 3. Degree Credits Progress
    let totalCurriculumEcts = 0;
    for (const val of uniqueCurriculumEctsByCode.values()) {
      totalCurriculumEcts += val;
    }
    const requiredEcts =
      totalCurriculumEcts >= 120
        ? Math.round(totalCurriculumEcts * 10) / 10
        : STANDARD_BACHELOR_ECTS;

    const cleanCompletedEcts = Math.round(completedEcts * 10) / 10;
    const cleanInProgressEcts = Math.round(inProgressEcts * 10) / 10;
    const plannedEcts =
      savedPlan?.total_ects != null ? Math.round(Number(savedPlan.total_ects) * 10) / 10 : 0;
    const remainingEcts = Math.max(
      0,
      Math.round((requiredEcts - cleanCompletedEcts) * 10) / 10
    );
    const completionPercent =
      requiredEcts > 0
        ? Math.min(100, Math.round((cleanCompletedEcts / requiredEcts) * 100))
        : 0;

    const completedSemestersCount = semesterTrend.filter((s) => s.hasGrades).length;

    const rawProg =
      groupInfo?.program ||
      (typeof activeCurriculum?.program === 'string'
        ? activeCurriculum.program
        : activeCurriculum?.program?.title || activeCurriculum?.program?.name) ||
      'General Program';

    return {
      program: String(rawProg).trim(),
      cumulativeGpa,
      cumulativeGpaFormatted: cumulativeGpa !== null ? cumulativeGpa.toFixed(2) : '0.00',
      hasGpaData: cumulativeGpa !== null,
      completedSemestersCount,
      degreeProgress: {
        completedEcts: cleanCompletedEcts,
        inProgressEcts: cleanInProgressEcts,
        plannedEcts,
        remainingEcts,
        requiredEcts,
        completionPercent,
      },
      semesterTrend,
      transcriptEntries,
      transcriptUploads,
    };
  }
}

export const academicProgressService = new AcademicProgressService();
