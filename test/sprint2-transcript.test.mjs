import zlib from 'node:zlib';
import * as XLSX from 'xlsx';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server/index.mjs';
import { initDb, pool } from '../server/db.mjs';
import { userRepository } from '../server/repositories/user.repository.mjs';
import { sessionRepository } from '../server/repositories/session.repository.mjs';
import { transcriptRepository } from '../server/repositories/transcript.repository.mjs';

function buildCompressedTranscriptPdf(lines = []) {
  const ops = ['BT', '50 760 Td (SDU UNIVERSITY OFFICIAL TRANSCRIPT) Tj'];
  for (const line of lines) {
    const safe = String(line).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    ops.push(`0 -18 Td (${safe}) Tj`);
  }
  ops.push('ET');
  const compressed = zlib.deflateSync(Buffer.from(ops.join('\n'), 'latin1'));
  return Buffer.concat([
    Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
      'latin1'
    ),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
}

describe('Sprint 2 — US9: Upload Transcript (PDF/XLSX), Grade Normalization, Manual Mapping & Privacy', () => {
  const studentA = 'test_s2qat_tr_student_a';
  const studentB = 'test_s2qat_tr_student_b';

  let cookieA = '';
  let cookieB = '';

  const cleanup = async () => {
    await transcriptRepository.clearEntriesForUser(studentA);
    await transcriptRepository.clearEntriesForUser(studentB);
    await sessionRepository.deleteUserSessions(studentA);
    await sessionRepository.deleteUserSessions(studentB);
    await pool.query("DELETE FROM users WHERE username LIKE 'test_s2qat_tr_%'");
  };

  beforeAll(async () => {
    await initDb();
    await cleanup();

    const uA = await userRepository.findOrCreateUser(studentA);
    const uB = await userRepository.findOrCreateUser(studentB);

    const sidA = await sessionRepository.createSession({
      userId: uA.id,
      username: studentA,
      role: 'Student',
      status: 'authed',
    });
    const sidB = await sessionRepository.createSession({
      userId: uB.id,
      username: studentB,
      role: 'Student',
      status: 'authed',
    });

    cookieA = `zeme_session=${sidA}`;
    cookieB = `zeme_session=${sidB}`;
  });

  afterAll(async () => {
    await cleanup();
  });

  it('rejects unauthenticated transcript API calls with 401', async () => {
    const resParse = await request(app)
      .post('/api/transcript/parse')
      .send({ filename: 'test.pdf', fileBase64: 'JVBERi0xLjQ=' });
    expect(resParse.status).toBe(401);

    const resConfirm = await request(app)
      .post('/api/transcript/confirm')
      .send({ courses: [{ code: 'CS 101', grade: 'A', semester: 1 }] });
    expect(resConfirm.status).toBe(401);
  });

  it('US9 QAT Scenario 1: Parses valid PDF and XLSX transcripts (<30s SLA), normalizes grades, waits for confirmation, and unlocks prerequisites', async () => {
    const pdfBuf = buildCompressedTranscriptPdf([
      'Semester 1',
      'CS 101 Introduction to Computer Science 5 A',
      'MAT 137 Mathematics 1 5 88',
    ]);

    const t0 = Date.now();
    const parsePdfRes = await request(app)
      .post('/api/transcript/parse')
      .set('Cookie', cookieA)
      .send({
        filename: 'sdu_official_transcript.pdf',
        fileBase64: pdfBuf.toString('base64'),
      });
    const elapsedMs = Date.now() - t0;

    expect(parsePdfRes.status).toBe(200);
    expect(elapsedMs).toBeLessThan(30000);
    expect(parsePdfRes.body.recognized).toBe(true);
    expect(parsePdfRes.body.matchedCount).toBe(2);
    expect(parsePdfRes.body.unmappedCount).toBe(0);

    const cs101Row = parsePdfRes.body.rows.find((r) => r.matchedCourseCode === 'CS 101');
    const matRow = parsePdfRes.body.rows.find((r) => r.matchedCourseCode === 'MAT 137');
    expect(cs101Row?.normalizedGrade).toBe('A');
    expect(matRow?.normalizedGrade).toBe('B+'); // 88/100 normalized to B+

    // Responsibility A7: Not persisted before student confirmation
    const beforeConfirm = await request(app).get('/api/progress').set('Cookie', cookieA);
    expect(beforeConfirm.body.transcriptEntries).toHaveLength(0);

    // Also verify XLSX transcript parsing (100% row matching)
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      { Semester: 2, 'Course Code': 'CSS 105', 'Course Name': 'Fundamentals of Programming', ECTS: 5, Grade: 'a-' },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Transcript');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const parseXlsxRes = await request(app)
      .post('/api/transcript/parse')
      .set('Cookie', cookieA)
      .send({
        filename: 'grades_sem2.xlsx',
        fileBase64: xlsxBuf.toString('base64'),
      });
    expect(parseXlsxRes.status).toBe(200);
    expect(parseXlsxRes.body.recognized).toBe(true);
    expect(parseXlsxRes.body.matchedCount).toBe(1);
    expect(parseXlsxRes.body.rows[0].normalizedGrade).toBe('A-');

    // Confirm recognized list -> saved to academic profile and reflected in /api/eligibility
    const confirmRes = await request(app)
      .post('/api/transcript/confirm')
      .set('Cookie', cookieA)
      .send({
        filename: 'sdu_official_transcript.pdf',
        fileType: 'pdf',
        courses: [
          { code: 'CS 101', grade: 'A', semester: 1 },
          { code: 'MAT 137', grade: 'B+', semester: 1 },
          { code: 'CSS 105', grade: 'A-', semester: 2 },
        ],
      });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.savedCount).toBe(3);

    const eligRes = await request(app).get('/api/eligibility').set('Cookie', cookieA);
    expect(eligRes.status).toBe(200);
    expect(eligRes.body.courses['CS 201']?.eligible).toBe(true); // Unlocked by CS 101 (A >= C)
    expect(eligRes.body.courses['MAT 138']?.eligible).toBe(true); // Unlocked by MAT 137 (B+ >= D)
    expect(eligRes.body.courses['CSS 108']?.eligible).toBe(true); // Unlocked by CSS 105 (A- >= D)
  });

  it("US9 QAT Scenario 2: Scanned image PDF without text layer returns 'Could not recognize the file' and offers manual entry", async () => {
    const scannedImagePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length 12 >>\nstream\n\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\nendstream\nendobj\n%%EOF',
      'latin1'
    );

    const res = await request(app)
      .post('/api/transcript/parse')
      .set('Cookie', cookieA)
      .send({
        filename: 'scanned_camera_photo.pdf',
        fileBase64: scannedImagePdf.toString('base64'),
      });

    expect(res.status).toBe(200);
    expect(res.body.recognized).toBe(false);
    expect(res.body.message).toBe('Could not recognize the file');
    expect(res.body.allowManualEntry).toBe(true);
    expect(res.body.rows).toEqual([]);
  });

  it('US9 Fail Script Guard: Unrecognized course code is flagged for manual mapping and rejected if confirmed unmapped', async () => {
    const pdfWithUnmapped = buildCompressedTranscriptPdf([
      'Semester 2',
      'WRONG 999 Unmapped External Transfer Course 5 B',
    ]);

    const parseRes = await request(app)
      .post('/api/transcript/parse')
      .set('Cookie', cookieA)
      .send({
        filename: 'transfer_transcript.pdf',
        fileBase64: pdfWithUnmapped.toString('base64'),
      });

    expect(parseRes.status).toBe(200);
    expect(parseRes.body.recognized).toBe(true);
    expect(parseRes.body.unmappedCount).toBe(1);
    expect(parseRes.body.rows[0].isMatched).toBe(false);
    expect(parseRes.body.rows[0].matchedCourseCode).toBeNull();

    // Attempting to save WRONG 999 directly without mapping to catalog must fail with 400
    const badConfirm = await request(app)
      .post('/api/transcript/confirm')
      .set('Cookie', cookieA)
      .send({
        filename: 'transfer_transcript.pdf',
        fileType: 'pdf',
        courses: [{ code: 'WRONG 999', grade: 'B', semester: 2 }],
      });
    expect(badConfirm.status).toBe(400);
    expect(badConfirm.body.error).toContain('must be mapped to a valid catalog course');

    // Mapping WRONG 999 -> CS 201 succeeds cleanly
    const mappedConfirm = await request(app)
      .post('/api/transcript/confirm')
      .set('Cookie', cookieA)
      .send({
        filename: 'transfer_transcript.pdf',
        fileType: 'pdf',
        courses: [{ code: 'CS 201', grade: 'B', semester: 2 }],
      });
    expect(mappedConfirm.status).toBe(200);
    expect(mappedConfirm.body.entries.some((e) => e.courseCode === 'CS 201')).toBe(true);
    expect(mappedConfirm.body.entries.some((e) => e.courseCode === 'WRONG 999')).toBe(false);
  });

  it('Privacy & Deletability Constraint: Student B cannot view or delete Student A transcript; Student A can delete entries and uploads', async () => {
    const progA = await request(app).get('/api/progress').set('Cookie', cookieA);
    expect(progA.body.transcriptEntries.length).toBeGreaterThanOrEqual(4);
    const targetUploadId = progA.body.transcriptUploads[0].id;
    const targetEntryId = progA.body.transcriptEntries[0].id;

    // Student B sees zero entries/uploads from Student A
    const progB = await request(app).get('/api/progress').set('Cookie', cookieB);
    expect(progB.status).toBe(200);
    expect(progB.body.transcriptEntries).toHaveLength(0);
    expect(progB.body.transcriptUploads).toHaveLength(0);

    // Student B cannot delete Student A's entry or upload
    const hijackEntryDel = await request(app)
      .delete(`/api/transcript/entries/${targetEntryId}`)
      .set('Cookie', cookieB);
    expect(hijackEntryDel.status).toBe(404);

    const hijackUploadDel = await request(app)
      .delete(`/api/transcript/uploads/${targetUploadId}`)
      .set('Cookie', cookieB);
    expect(hijackUploadDel.status).toBe(404);

    // Student A deletes an upload -> cascade removes its entries while keeping session intact
    const ownDel = await request(app)
      .delete(`/api/transcript/uploads/${targetUploadId}`)
      .set('Cookie', cookieA);
    expect(ownDel.status).toBe(200);
    expect(ownDel.body.deleted).toBe(true);
    expect(ownDel.headers['set-cookie']).toBeUndefined();
  });
});
