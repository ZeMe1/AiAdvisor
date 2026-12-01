import { pool } from '../db.mjs';

export function normalizeCatalogRow(row) {
  if (!row) return null;
  const ectsNum = Number(row.ects);
  return {
    code: String(row.code || '').trim().toUpperCase(),
    name: String(row.name || row.code || '').trim(),
    ects: Number.isFinite(ectsNum) ? ectsNum : 5,
    description: row.description != null ? String(row.description) : '',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

export class CourseCatalogRepository {
  async listCourses({ search = '' } = {}) {
    const res = await pool.query(
      `SELECT code, name, ects, description, created_at
       FROM course_catalog
       ORDER BY code ASC`
    );
    const rows = (res.rows || []).map(normalizeCatalogRow).filter(Boolean);
    const trimmed = String(search || '').trim().toLowerCase();
    if (!trimmed) {
      return rows;
    }

    const compactQuery = trimmed.replace(/[\s-]+/g, '');
    return rows.filter((c) => {
      const codeLower = c.code.toLowerCase();
      const codeCompact = codeLower.replace(/[\s-]+/g, '');
      const nameLower = c.name.toLowerCase();
      const descLower = String(c.description || '').toLowerCase();
      return (
        codeLower.includes(trimmed) ||
        (compactQuery.length > 0 && codeCompact.includes(compactQuery)) ||
        nameLower.includes(trimmed) ||
        descLower.includes(trimmed)
      );
    });
  }

  async findByCode(code) {
    if (!code) return null;
    const cleanCode = String(code).trim().toUpperCase();
    const res = await pool.query(
      `SELECT code, name, ects, description, created_at
       FROM course_catalog
       WHERE UPPER(code) = $1`,
      [cleanCode]
    );
    return res.rows?.[0] ? normalizeCatalogRow(res.rows[0]) : null;
  }

  async insertCourse({ code, name, ects = 5, description = '' }) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || cleanCode).trim();
    const parsedEcts = Number(ects);
    const safeEcts = Number.isFinite(parsedEcts) ? Math.round(parsedEcts) : 5;
    const cleanDesc = description != null ? String(description).trim() : '';

    const res = await pool.query(
      `INSERT INTO course_catalog (code, name, ects, description)
       VALUES ($1, $2, $3, $4)
       RETURNING code, name, ects, description, created_at`,
      [cleanCode, cleanName, safeEcts, cleanDesc]
    );
    return normalizeCatalogRow(res.rows[0]);
  }

  async updateCourse(code, { name, ects, description = '' }) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || cleanCode).trim();
    const parsedEcts = Number(ects);
    const safeEcts = Number.isFinite(parsedEcts) ? Math.round(parsedEcts) : 5;
    const cleanDesc = description != null ? String(description).trim() : '';

    const res = await pool.query(
      `UPDATE course_catalog
       SET name = $1, ects = $2, description = $3
       WHERE UPPER(code) = $4
       RETURNING code, name, ects, description, created_at`,
      [cleanName, safeEcts, cleanDesc, cleanCode]
    );
    return res.rows?.[0] ? normalizeCatalogRow(res.rows[0]) : null;
  }

  async deleteCourse(code) {
    if (!code) return null;
    const cleanCode = String(code).trim().toUpperCase();
    const res = await pool.query(
      `DELETE FROM course_catalog
       WHERE UPPER(code) = $1
       RETURNING code, name, ects, description, created_at`,
      [cleanCode]
    );
    return res.rows?.[0] ? normalizeCatalogRow(res.rows[0]) : null;
  }
}

export const courseCatalogRepository = new CourseCatalogRepository();
