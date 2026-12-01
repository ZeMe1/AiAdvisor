import { transcriptRepository } from '../repositories/transcript.repository.mjs';
import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { curriculumRepository } from '../repositories/curriculum.repository.mjs';
import { curriculumService } from './curriculum.service.mjs';
import { scheduleService } from './schedule.service.mjs';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { pool } from '../db.mjs';
import { normalizeCatalogCourseCode } from './course-catalog.service.mjs';
import { parseTranscriptFile, normalizeTranscriptGrade } from '../utils/transcript-parser.mjs';
import { HttpError } from '../errors/http-error.mjs';

function parseSafeEcts(val, fallback = 5) {
  if (val === null || val === undefined || String(val).trim() === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : fallback;
}

/**
 * Pure non-destructive overlay of confirmed transcript entries onto a student's curriculum object.
 * Never mutates `baseCurriculum` in place and never overwrites `student_data_cache` or `curriculum_cache`.
 */
export function mergeTranscriptEntriesIntoCurriculum(entries = [], baseCurriculum = null) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return baseCurriculum;
  }

  const baseProgram = baseCurriculum?.program
    ? typeof baseCurriculum.program === 'object'
      ? { ...baseCurriculum.program }
      : baseCurriculum.program
    : {
        title: 'Academic Transcript Profile',
        name: 'General Program',
        year: new Date().getFullYear(),
        track: 'Transcript',
      };

  const clonedSemesters = Array.isArray(baseCurriculum?.semesters)
    ? baseCurriculum.semesters.map((s) => ({
        ...s,
        no: Number(s.no) || 1,
        courses: Array.isArray(s.courses) ? s.courses.map((c) => ({ ...c })) : [],
      }))
    : [];

  const semByNo = new Map();
  for (const s of clonedSemesters) {
    semByNo.set(Number(s.no), s);
  }

  const ensureSemester = (semNo) => {
    const n = Math.max(1, Math.min(12, Number(semNo) || 1));
    if (!semByNo.has(n)) {
      const created = { no: n, courses: [] };
      clonedSemesters.push(created);
      semByNo.set(n, created);
    }
    return semByNo.get(n);
  };

  const sortedEntries = [...entries].sort(
    (a, b) => Number(a.semester) - Number(b.semester) || Number(a.id || 0) - Number(b.id || 0)
  );

  for (const entry of sortedEntries) {
    const code = normalizeCatalogCourseCode(entry.courseCode || entry.course_code);
    if (!code) continue;

    const grade = String(entry.grade || '').toUpperCase().trim();
    if (!grade) continue;

    const isFailed = grade === 'F' || grade === 'FX';
    const entryStatus = isFailed ? 'failed' : 'passed';
    const semNo = Math.max(1, Math.min(12, Number(entry.semester) || 1));
    const targetSem = ensureSemester(semNo);

    // Check if course already exists in targetSem
    const idxInTarget = targetSem.courses.findIndex(
      (c) => normalizeCatalogCourseCode(c.code) === code
    );

    if (idxInTarget >= 0) {
      const prev = targetSem.courses[idxInTarget];
      targetSem.courses[idxInTarget] = {
        ...prev,
        code,
        name: prev.name || entry.courseName || entry.course_name || code,
        ects: parseSafeEcts(entry.ects ?? prev.ects, 5),
        grade,
        status: entryStatus,
        fromTranscript: true,
      };
      continue;
    }

    // Check if course exists in another semester solely as an ungraded placeholder (`not_taken` / `available`)
    let preservedMeta = null;
    for (const s of clonedSemesters) {
      if (s.no === semNo) continue;
      const otherIdx = s.courses.findIndex((c) => normalizeCatalogCourseCode(c.code) === code);
      if (otherIdx >= 0) {
        const otherCourse = s.courses[otherIdx];
        const hasRealAttempt =
          otherCourse.status === 'passed' ||
          otherCourse.status === 'failed' ||
          otherCourse.status === 'taken' ||
          Boolean(otherCourse.grade);
        preservedMeta = otherCourse;
        if (!hasRealAttempt) {
          s.courses.splice(otherIdx, 1);
        }
        break;
      }
    }

    const ectsVal = parseSafeEcts(entry.ects ?? preservedMeta?.ects, 5);
    targetSem.courses.push({
      ...(preservedMeta || {}),
      code,
      name: entry.courseName || entry.course_name || preservedMeta?.name || code,
      ects: ectsVal,
      credits: preservedMeta?.credits ?? Math.max(1, Math.round(ectsVal * 0.6)),
      grade,
      status: entryStatus,
      fromTranscript: true,
    });
  }

  clonedSemesters.sort((a, b) => Number(a.no) - Number(b.no));

  return {
    ...(baseCurriculum || {}),
    program: baseProgram,
    semesters: clonedSemesters,
  };
}

export class TranscriptService {
  async resolveCachedStudentCurriculum(username, client = null) {
    if (!username) return null;
    const clean = String(username).trim();

    // 1. Check cached SDU curriculum first (fast, zero upstream SDU network risk)
    const sCache = await cacheRepository.getStudentData(clean, Infinity).catch(() => null);
    if (sCache?.track?.id) {
      const direct = await cacheRepository
        .getCurriculum(`${clean}:${sCache.track.id}`, Infinity)
        .catch(() => null);
      if (direct?.curriculum) return direct.curriculum;
    }

    const prefixRes = await pool
      .query(
        `SELECT track_id, curriculum, cached_at
         FROM curriculum_cache
         WHERE LOWER(track_id) LIKE $1
         ORDER BY cached_at DESC
         LIMIT 1`,
        [`${clean.toLowerCase()}:%`]
      )
      .catch(() => ({ rows: [] }));
    if (prefixRes.rows?.[0]?.curriculum) {
      return prefixRes.rows[0].curriculum;
    }

    // 2. Fallback to live SDU curriculum if client has active SDU session or DEMO mode
    if (client) {
      try {
        const live = await scheduleService.getCurriculum(client);
        if (live) return live;
      } catch {
        // Ignore upstream SDU errors — never disrupt transcript operations
      }
    }

    // 3. Fallback to assigned/group published curriculum
    const assigned = await curriculumService.getCurriculumForStudent(clean, []).catch(() => null);
    return assigned || null;
  }

  /**
   * Builds the complete dictionary of valid courses for a student (official course_catalog +
   * prerequisites union + student's SDU/assigned curriculum) for mapping & manual entry.
   */
  async buildKnownCoursesDictionary(username, client = null, preloadedCurriculum = null) {
    const [catalogRows, unionMap, studentCurr] = await Promise.all([
      courseCatalogRepository.listCourses(),
      curriculumRepository.getCatalogCourses(),
      preloadedCurriculum
        ? Promise.resolve(preloadedCurriculum)
        : this.resolveCachedStudentCurriculum(username, client),
    ]);

    const byCode = new Map();
    const byCompact = new Map();

    const registerCourse = ({ code, name, ects, defaultSemester = null }, overwriteMeta = false) => {
      const normCode = normalizeCatalogCourseCode(code);
      if (!normCode || /^XXX/i.test(normCode)) return;
      const existing = byCode.get(normCode);
      const parsedEcts = parseSafeEcts(ects, existing?.ects ?? 5);
      const cleanName = String(name || existing?.name || normCode).trim();

      if (!existing || overwriteMeta) {
        const item = {
          code: normCode,
          name: cleanName,
          ects: parsedEcts,
          defaultSemester: defaultSemester ?? existing?.defaultSemester ?? 1,
        };
        byCode.set(normCode, item);
        byCompact.set(normCode.replace(/[\s-]+/g, ''), item);
      } else if (defaultSemester && !existing.defaultSemester) {
        existing.defaultSemester = defaultSemester;
      }
    };

    for (const [code, row] of unionMap.entries()) {
      registerCourse({ code, name: row.name, ects: row.ects }, false);
    }

    if (studentCurr?.semesters) {
      for (const sem of studentCurr.semesters) {
        for (const c of sem.courses || []) {
          registerCourse(
            {
              code: c.code,
              name: c.name,
              ects: c.ects,
              defaultSemester: Number(sem.no) || 1,
            },
            true
          );
        }
      }
    }

    // Official course_catalog metadata takes highest priority for canonical title & ECTS
    for (const c of catalogRows || []) {
      registerCourse(
        {
          code: c.code,
          name: c.name,
          ects: c.ects,
          defaultSemester: byCode.get(normalizeCatalogCourseCode(c.code))?.defaultSemester ?? 1,
        },
        true
      );
    }

    const catalogOptions = Array.from(byCode.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    );

    return {
      byCode,
      byCompact,
      catalogOptions,
    };
  }

  async getCatalogOptions(username, client = null) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    const { catalogOptions } = await this.buildKnownCoursesDictionary(username, client);
    return { courses: catalogOptions, total: catalogOptions.length };
  }

  async getStudentTranscript(username) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    const [entries, uploads] = await Promise.all([
      transcriptRepository.listEntriesForUser(username),
      transcriptRepository.listUploadsForUser(username),
    ]);
    return { entries, uploads };
  }

  /**
   * Parses an uploaded PDF/XLSX/CSV transcript and matches extracted rows against the catalog
   * WITHOUT persisting anything until explicit student confirmation (US9 Responsibility A7).
   */
  async previewTranscriptUpload(username, { filename, fileBase64 } = {}, client = null) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    const cleanFilename = String(filename || 'transcript.pdf').trim();

    const [parsed, dict] = await Promise.all([
      Promise.resolve(parseTranscriptFile({ filename: cleanFilename, fileBase64 })),
      this.buildKnownCoursesDictionary(username, client),
    ]);

    if (!parsed.recognized || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        filename: cleanFilename,
        fileType: parsed.fileType || 'pdf',
        rows: [],
        matchedCount: 0,
        unmappedCount: 0,
        catalogOptions: dict.catalogOptions,
      };
    }

    let matchedCount = 0;
    let unmappedCount = 0;

    const previewRows = parsed.rows.map((r, index) => {
      const normCode = normalizeCatalogCourseCode(r.code);
      const compact = normCode.replace(/[\s-]+/g, '');
      const catalogHit = dict.byCode.get(normCode) || dict.byCompact.get(compact) || null;

      if (catalogHit) {
        matchedCount++;
        return {
          rowIndex: index + 1,
          rawCode: r.rawCode || normCode,
          detectedName: r.name || catalogHit.name,
          isMatched: true,
          matchedCourseCode: catalogHit.code,
          catalogName: catalogHit.name,
          ects: catalogHit.ects,
          normalizedGrade: r.grade,
          semester: r.semester || catalogHit.defaultSemester || 1,
        };
      }

      unmappedCount++;
      return {
        rowIndex: index + 1,
        rawCode: r.rawCode || normCode,
        detectedName: r.name || normCode,
        isMatched: false,
        matchedCourseCode: null,
        catalogName: null,
        ects: r.ects || 5,
        normalizedGrade: r.grade,
        semester: r.semester || 1,
      };
    });

    return {
      recognized: true,
      message: null,
      allowManualEntry: true,
      filename: cleanFilename,
      fileType: parsed.fileType,
      rows: previewRows,
      matchedCount,
      unmappedCount,
      catalogOptions: dict.catalogOptions,
    };
  }

  /**
   * Saves the student-confirmed list of transcript courses after verifying every code maps to a valid catalog course.
   */
  async confirmTranscript(
    username,
    { filename = 'Transcript Upload', fileType = 'pdf', courses = [] } = {},
    client = null
  ) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    if (!Array.isArray(courses) || courses.length === 0) {
      throw HttpError.badRequest('At least one course is required to confirm');
    }

    const dict = await this.buildKnownCoursesDictionary(username, client);
    const validated = [];

    for (const item of courses) {
      const normCode = normalizeCatalogCourseCode(item?.code);
      const compact = normCode.replace(/[\s-]+/g, '');
      const catalogHit = dict.byCode.get(normCode) || dict.byCompact.get(compact) || null;

      if (!normCode || !catalogHit) {
        throw HttpError.badRequest(
          `Unrecognized course code '${item?.code || ''}' must be mapped to a valid catalog course before saving`
        );
      }

      const normGrade = normalizeTranscriptGrade(item?.grade);
      if (!normGrade) {
        throw HttpError.badRequest(
          `Invalid grade '${item?.grade || ''}' for course '${catalogHit.code}'`
        );
      }

      const sem = Math.max(1, Math.min(12, Number(item?.semester) || catalogHit.defaultSemester || 1));
      const ects =
        item?.ects !== undefined && item?.ects !== null
          ? parseSafeEcts(item.ects, catalogHit.ects)
          : catalogHit.ects;

      validated.push({
        courseCode: catalogHit.code,
        courseName: catalogHit.name,
        ects,
        grade: normGrade,
        semester: sem,
      });
    }

    const upload = await transcriptRepository.createUpload({
      username,
      filename: String(filename || 'Transcript Upload').trim(),
      fileType: String(fileType || 'pdf').trim(),
      rowsCount: validated.length,
    });

    for (const row of validated) {
      await transcriptRepository.upsertEntry({
        username,
        courseCode: row.courseCode,
        courseName: row.courseName,
        ects: row.ects,
        grade: row.grade,
        semester: row.semester,
        source: fileType === 'manual' ? 'manual' : 'upload',
        uploadId: upload.id,
      });
    }

    const [entries, uploads] = await Promise.all([
      transcriptRepository.listEntriesForUser(username),
      transcriptRepository.listUploadsForUser(username),
    ]);

    return {
      savedCount: validated.length,
      upload,
      entries,
      uploads,
    };
  }

  async addManualEntry(username, { code, grade, semester = 1 } = {}, client = null) {
    if (!username) throw HttpError.unauthorized('not authenticated');

    const dict = await this.buildKnownCoursesDictionary(username, client);
    const normCode = normalizeCatalogCourseCode(code);
    const compact = normCode.replace(/[\s-]+/g, '');
    const catalogHit = dict.byCode.get(normCode) || dict.byCompact.get(compact) || null;

    if (!normCode || !catalogHit) {
      throw HttpError.badRequest(
        `Course '${code || ''}' does not exist in the course catalog`
      );
    }

    const normGrade = normalizeTranscriptGrade(grade);
    if (!normGrade) {
      throw HttpError.badRequest(
        `Invalid grade '${grade || ''}'. Allowed grades: A, A-, B+, B, B-, C+, C, C-, D+, D, FX, F, P (or 0-100 score)`
      );
    }

    const safeSem = Math.max(1, Math.min(12, Number(semester) || catalogHit.defaultSemester || 1));

    const entry = await transcriptRepository.upsertEntry({
      username,
      courseCode: catalogHit.code,
      courseName: catalogHit.name,
      ects: catalogHit.ects,
      grade: normGrade,
      semester: safeSem,
      source: 'manual',
      uploadId: null,
    });

    const entries = await transcriptRepository.listEntriesForUser(username);
    return {
      entry,
      entries,
    };
  }

  async deleteEntry(username, entryId) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    const deleted = await transcriptRepository.deleteEntry(entryId, username);
    if (!deleted) {
      throw HttpError.notFound('Transcript entry not found');
    }
    const entries = await transcriptRepository.listEntriesForUser(username);
    return {
      deleted: true,
      entry: deleted,
      entries,
    };
  }

  async deleteUpload(username, uploadId) {
    if (!username) throw HttpError.unauthorized('not authenticated');
    const deleted = await transcriptRepository.deleteUpload(uploadId, username);
    if (!deleted) {
      throw HttpError.notFound('Transcript upload not found');
    }
    const [entries, uploads] = await Promise.all([
      transcriptRepository.listEntriesForUser(username),
      transcriptRepository.listUploadsForUser(username),
    ]);
    return {
      deleted: true,
      upload: deleted,
      entries,
      uploads,
    };
  }

  /**
   * Non-destructively merges a student's confirmed transcript entries into `baseCurriculum`.
   * If the student has 0 uploaded/manual transcript entries, returns `baseCurriculum` untouched.
   */
  async mergeTranscriptIntoCurriculum(username, baseCurriculum) {
    if (!username) return baseCurriculum;
    const entries = await transcriptRepository.listEntriesForUser(username).catch(() => []);
    if (!entries || entries.length === 0) {
      return baseCurriculum;
    }
    return mergeTranscriptEntriesIntoCurriculum(entries, baseCurriculum);
  }

  /**
   * Resolves the student's curriculum (SDU portal/cache -> cached prefix/assigned -> optional catalog scaffold)
   * and overlays confirmed transcript entries without mutating SDU caches.
   */
  async resolveCurriculumWithTranscript(
    client,
    username,
    { includeCatalogScaffold = false, allowEmptyFallback = false } = {}
  ) {
    const cleanUser = username || client?.localUsername || null;
    let baseCurriculum = null;
    let sduError = null;

    if (client) {
      try {
        baseCurriculum = await scheduleService.getCurriculum(client);
      } catch (err) {
        sduError = err;
      }
    }

    if (!baseCurriculum && cleanUser) {
      baseCurriculum = await this.resolveCachedStudentCurriculum(cleanUser, null);
    }

    const entries = cleanUser
      ? await transcriptRepository.listEntriesForUser(cleanUser).catch(() => [])
      : [];

    if (!baseCurriculum && entries.length === 0) {
      if (allowEmptyFallback) {
        return {
          program: {
            title: 'General Program',
            name: 'General Program',
            year: new Date().getFullYear(),
            track: 'Official Track',
          },
          semesters: [],
        };
      }
      if (sduError) throw sduError;
      return null;
    }

    if (!baseCurriculum && includeCatalogScaffold) {
      const catalogRows = await courseCatalogRepository.listCourses().catch(() => []);
      baseCurriculum = {
        program: {
          title: 'General Program',
          name: 'General Program',
          year: new Date().getFullYear(),
          track: 'Catalog Track',
        },
        semesters: [
          {
            no: 1,
            courses: (catalogRows || []).map((c) => ({
              code: c.code,
              name: c.name,
              ects: c.ects,
              credits: Math.max(1, Math.round(Number(c.ects || 5) * 0.6)),
              status: 'not_taken',
              grade: null,
              type: 'Mandatory',
            })),
          },
        ],
      };
    }

    return mergeTranscriptEntriesIntoCurriculum(entries, baseCurriculum);
  }
}

export const transcriptService = new TranscriptService();
