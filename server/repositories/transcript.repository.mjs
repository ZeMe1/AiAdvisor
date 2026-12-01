import { pool } from '../db.mjs';
import { normalizeCatalogCourseCode } from '../services/course-catalog.service.mjs';

function normalizeUploadRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: String(row.username || ''),
    filename: String(row.filename || 'Transcript'),
    fileType: String(row.file_type || 'pdf'),
    rowsCount: Number(row.rows_count) || 0,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function normalizeEntryRow(row) {
  if (!row) return null;
  const ectsNum = Number(row.ects);
  return {
    id: Number(row.id),
    username: String(row.username || ''),
    courseCode: normalizeCatalogCourseCode(row.course_code),
    courseName: String(row.course_name || row.course_code || '').trim(),
    ects: Number.isFinite(ectsNum) ? ectsNum : 5,
    grade: String(row.grade || '').toUpperCase().trim(),
    semester: Number(row.semester) || 1,
    source: String(row.source || 'manual'),
    uploadId: row.upload_id != null ? Number(row.upload_id) : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export class TranscriptRepository {
  async createUpload({ username, filename, fileType = 'pdf', rowsCount = 0 }) {
    const res = await pool.query(
      `INSERT INTO student_transcript_uploads (username, filename, file_type, rows_count)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, filename, file_type, rows_count, created_at`,
      [String(username).trim(), String(filename || 'Transcript').trim(), String(fileType || 'pdf').trim(), Number(rowsCount) || 0]
    );
    return normalizeUploadRow(res.rows[0]);
  }

  async listUploadsForUser(username) {
    if (!username) return [];
    const res = await pool.query(
      `SELECT id, username, filename, file_type, rows_count, created_at
       FROM student_transcript_uploads
       WHERE LOWER(username) = LOWER($1)
       ORDER BY created_at DESC, id DESC`,
      [String(username).trim()]
    );
    return (res.rows || []).map(normalizeUploadRow).filter(Boolean);
  }

  async deleteUpload(uploadId, username) {
    if (!uploadId || !username) return null;
    const res = await pool.query(
      `DELETE FROM student_transcript_uploads
       WHERE id = $1 AND LOWER(username) = LOWER($2)
       RETURNING id, username, filename, file_type, rows_count, created_at`,
      [Number(uploadId), String(username).trim()]
    );
    return res.rows?.[0] ? normalizeUploadRow(res.rows[0]) : null;
  }

  async upsertEntry({
    username,
    courseCode,
    courseName,
    ects = 5,
    grade,
    semester = 1,
    source = 'manual',
    uploadId = null,
  }) {
    const cleanUser = String(username || '').trim();
    const cleanCode = normalizeCatalogCourseCode(courseCode);
    const cleanName = String(courseName || cleanCode).trim();
    const parsedEcts = Number(ects);
    const safeEcts = Number.isFinite(parsedEcts) ? Math.round(parsedEcts * 10) / 10 : 5;
    const cleanGrade = String(grade || '').toUpperCase().trim();
    const safeSemester = Math.max(1, Math.min(12, Number(semester) || 1));
    const cleanSource = String(source || 'manual').trim();
    const safeUploadId = uploadId != null ? Number(uploadId) : null;

    const res = await pool.query(
      `INSERT INTO student_transcript_entries
         (username, course_code, course_name, ects, grade, semester, source, upload_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (username, course_code, semester)
       DO UPDATE SET
         course_name = EXCLUDED.course_name,
         ects = EXCLUDED.ects,
         grade = EXCLUDED.grade,
         source = EXCLUDED.source,
         upload_id = EXCLUDED.upload_id,
         updated_at = NOW()
       RETURNING id, username, course_code, course_name, ects, grade, semester, source, upload_id, created_at, updated_at`,
      [cleanUser, cleanCode, cleanName, safeEcts, cleanGrade, safeSemester, cleanSource, safeUploadId]
    );
    return normalizeEntryRow(res.rows[0]);
  }

  async listEntriesForUser(username) {
    if (!username) return [];
    const res = await pool.query(
      `SELECT id, username, course_code, course_name, ects, grade, semester, source, upload_id, created_at, updated_at
       FROM student_transcript_entries
       WHERE LOWER(username) = LOWER($1)
       ORDER BY semester ASC, course_code ASC, id ASC`,
      [String(username).trim()]
    );
    return (res.rows || []).map(normalizeEntryRow).filter(Boolean);
  }

  async listEntriesForUsers(usernames = []) {
    const cleanLower = Array.from(
      new Set((usernames || []).map((u) => String(u || '').trim().toLowerCase()).filter(Boolean))
    );
    if (cleanLower.length === 0) return [];

    const res = await pool.query(
      `SELECT id, username, course_code, course_name, ects, grade, semester, source, upload_id, created_at, updated_at
       FROM student_transcript_entries
       WHERE LOWER(username) = ANY($1::text[])
       ORDER BY semester ASC, course_code ASC, id ASC`,
      [cleanLower]
    );
    return (res.rows || []).map(normalizeEntryRow).filter(Boolean);
  }

  async deleteEntry(entryId, username) {
    if (!entryId || !username) return null;
    const res = await pool.query(
      `DELETE FROM student_transcript_entries
       WHERE id = $1 AND LOWER(username) = LOWER($2)
       RETURNING id, username, course_code, course_name, ects, grade, semester, source, upload_id, created_at, updated_at`,
      [Number(entryId), String(username).trim()]
    );
    return res.rows?.[0] ? normalizeEntryRow(res.rows[0]) : null;
  }

  async clearEntriesForUser(username) {
    if (!username) return { deletedEntries: 0, deletedUploads: 0 };
    const clean = String(username).trim();
    const [entriesRes, uploadsRes] = await Promise.all([
      pool.query('DELETE FROM student_transcript_entries WHERE LOWER(username) = LOWER($1)', [clean]),
      pool.query('DELETE FROM student_transcript_uploads WHERE LOWER(username) = LOWER($1)', [clean]),
    ]);
    return {
      deletedEntries: entriesRes.rowCount || 0,
      deletedUploads: uploadsRes.rowCount || 0,
    };
  }
}

export const transcriptRepository = new TranscriptRepository();
