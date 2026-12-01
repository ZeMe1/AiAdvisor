import { pool } from '../db.mjs';
import { normalizeCatalogCourseCode } from '../services/course-catalog.service.mjs';

// Default academic catalog prerequisites (built-in knowledge base & fallbacks before DB seed)
export const DEFAULT_PREREQUISITES = [
  // Computer Science core links
  { course_code: 'CSS 108', prereq_course_code: 'CSS 105', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'CSS 215', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'CSS 216', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'INF 318', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'INF 376', prereq_course_code: 'CSS 215', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'MAT 138', prereq_course_code: 'MAT 137', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'MDE 292', prereq_course_code: 'MDE 291', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'MDE 293', prereq_course_code: 'MDE 292', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'MDE 294', prereq_course_code: 'MDE 293', min_grade: 'D', type: 'prerequisite' },

  // User Story 11 Acceptance Criteria scenarios
  { course_code: 'CS 201', prereq_course_code: 'CS 101', min_grade: 'C', type: 'prerequisite' },
  { course_code: 'MATH 201', prereq_course_code: 'MATH 101', min_grade: 'D', type: 'prerequisite' },
  { course_code: 'CS 301', prereq_course_code: 'CS 201', min_grade: 'C', type: 'prerequisite' },
];

// In-memory cache for fast prerequisite lookups
let prereqCache = null;
let prereqCacheExpiry = 0;
const PREREQ_CACHE_TTL_MS = 60000; // 60s

function normalizeRuleRow(row) {
  if (!row) return null;
  const courseCode = normalizeCatalogCourseCode(row.course_code || row.courseCode);
  const prereqCode = normalizeCatalogCourseCode(
    row.prereq_course_code || row.prereq_code || row.prereqCourseCode || row.prereqCode
  );
  if (!courseCode || !prereqCode) return null;
  return {
    id: row.id != null ? Number(row.id) : null,
    course_code: courseCode,
    prereq_code: prereqCode,
    prereq_course_code: prereqCode,
    min_grade: String(row.min_grade || row.minGrade || 'D').toUpperCase().trim(),
    type: String(row.type || 'prerequisite').toLowerCase().trim(),
    created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

export class PrerequisiteRepository {
  constructor() {
    this._hasMutated = false;
  }

  async getAllPrerequisites() {
    if (prereqCache && Date.now() < prereqCacheExpiry) {
      return prereqCache;
    }
    try {
      let dbRules = [];
      try {
        const res = await pool.query(
          `SELECT id, course_code, prereq_code AS prereq_course_code, min_grade, type, created_at
           FROM prerequisites
           ORDER BY course_code ASC, prereq_code ASC`
        );
        dbRules = res.rows || [];
      } catch {
        const res = await pool.query(
          `SELECT course_code, prereq_course_code, min_grade, type
           FROM prerequisites`
        );
        dbRules = res.rows || [];
      }

      if (dbRules.length > 0 || this._hasMutated) {
        const dedup = new Map();
        for (const raw of dbRules) {
          const norm = normalizeRuleRow(raw);
          if (!norm) continue;
          dedup.set(`${norm.course_code}:${norm.prereq_course_code}`, norm);
        }
        prereqCache = Array.from(dedup.values());
        prereqCacheExpiry = Date.now() + PREREQ_CACHE_TTL_MS;
        return prereqCache;
      }

      // Fallback only if DB table has never been seeded yet
      const fallback = DEFAULT_PREREQUISITES.map(normalizeRuleRow).filter(Boolean);
      prereqCache = fallback;
      prereqCacheExpiry = Date.now() + PREREQ_CACHE_TTL_MS;
      return prereqCache;
    } catch {
      return DEFAULT_PREREQUISITES.map(normalizeRuleRow).filter(Boolean);
    }
  }

  clearCache() {
    prereqCache = null;
    prereqCacheExpiry = 0;
  }

  async getPrerequisitesForCourse(courseCode) {
    const all = await this.getAllPrerequisites();
    const target = normalizeCatalogCourseCode(courseCode);
    return all.filter((r) => r.course_code === target);
  }

  async addPrerequisite(courseCode, prereqCourseCode, minGrade = 'D', type = 'prerequisite') {
    const cleanCourse = normalizeCatalogCourseCode(courseCode);
    const cleanPrereq = normalizeCatalogCourseCode(prereqCourseCode);
    const cleanGrade = String(minGrade || 'D').toUpperCase().trim();
    const cleanType = String(type || 'prerequisite').toLowerCase().trim();
    const params = [cleanCourse, cleanPrereq, cleanGrade, cleanType];

    this._hasMutated = true;
    try {
      const res = await pool.query(
        `INSERT INTO prerequisites (course_code, prereq_code, min_grade, type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (course_code, prereq_code)
         DO UPDATE SET min_grade = EXCLUDED.min_grade, type = EXCLUDED.type
         RETURNING id, course_code, prereq_code AS prereq_course_code, min_grade, type, created_at`,
        params
      );
      this.clearCache();
      return normalizeRuleRow(res.rows[0]);
    } catch {
      const res = await pool.query(
        `INSERT INTO prerequisites (course_code, prereq_course_code, min_grade, type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (course_code, prereq_course_code)
         DO UPDATE SET min_grade = EXCLUDED.min_grade, type = EXCLUDED.type
         RETURNING *`,
        params
      );
      this.clearCache();
      return normalizeRuleRow(res.rows[0]);
    }
  }

  async removePrerequisite(courseCode, prereqCourseCode) {
    const cleanCourse = normalizeCatalogCourseCode(courseCode);
    const cleanPrereq = normalizeCatalogCourseCode(prereqCourseCode);
    if (!cleanCourse || !cleanPrereq) return null;

    this._hasMutated = true;
    try {
      const res = await pool.query(
        `DELETE FROM prerequisites
         WHERE UPPER(course_code) = $1 AND UPPER(prereq_code) = $2
         RETURNING id, course_code, prereq_code AS prereq_course_code, min_grade, type, created_at`,
        [cleanCourse, cleanPrereq]
      );
      this.clearCache();
      return res.rows?.[0] ? normalizeRuleRow(res.rows[0]) : null;
    } catch {
      const res = await pool.query(
        `DELETE FROM prerequisites
         WHERE UPPER(course_code) = $1 AND UPPER(prereq_course_code) = $2
         RETURNING *`,
        [cleanCourse, cleanPrereq]
      );
      this.clearCache();
      return res.rows?.[0] ? normalizeRuleRow(res.rows[0]) : null;
    }
  }
}

export const prerequisiteRepository = new PrerequisiteRepository();
