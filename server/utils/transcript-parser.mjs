import zlib from 'node:zlib';
import * as XLSX from 'xlsx';
import { normalizeCatalogCourseCode } from '../services/course-catalog.service.mjs';

export const CANONICAL_TRANSCRIPT_GRADES = new Set([
  'A',
  'A-',
  'B+',
  'B',
  'B-',
  'C+',
  'C',
  'C-',
  'D+',
  'D',
  'FX',
  'F',
  'P',
]);

const NON_COURSE_PREFIXES = new Set([
  'PDF',
  'PAGE',
  'GPA',
  'CGPA',
  'SGPA',
  'ECTS',
  'YEAR',
  'FALL',
  'TERM',
  'SEM',
  'DATE',
  'TIME',
  'USER',
  'ROOM',
  'HTTP',
  'ISBN',
  'ISSN',
]);

/**
 * Normalizes letter grades ("a", "B +", "pass", "fx") or numeric scores (0-100)
 * to the official SDU University letter-grade scale (US9 Constraint A9).
 */
export function normalizeTranscriptGrade(rawGrade) {
  if (rawGrade === null || rawGrade === undefined) return null;
  const cleaned = String(rawGrade)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/%$/, '');

  if (!cleaned) return null;

  if (CANONICAL_TRANSCRIPT_GRADES.has(cleaned)) {
    return cleaned;
  }

  if (['PASS', 'PASSED', 'CR', 'CREDIT', 'ЗАЧЕТ', 'ЗАЧЁТ'].includes(cleaned)) {
    return 'P';
  }

  if (['FAIL', 'FAILED', 'NP', 'НЕЗАЧЕТ', 'НЕЗАЧЁТ'].includes(cleaned)) {
    return 'F';
  }

  // Numeric 0-100 percentage score conversion to SDU scale
  if (/^\d{1,3}(\.\d+)?$/.test(cleaned)) {
    const score = Number(cleaned);
    if (!Number.isFinite(score) || score < 0 || score > 100) return null;
    if (score >= 95) return 'A';
    if (score >= 90) return 'A-';
    if (score >= 85) return 'B+';
    if (score >= 80) return 'B';
    if (score >= 75) return 'B-';
    if (score >= 70) return 'C+';
    if (score >= 65) return 'C';
    if (score >= 60) return 'C-';
    if (score >= 55) return 'D+';
    if (score >= 50) return 'D';
    if (score >= 25) return 'FX';
    return 'F';
  }

  return null;
}

export function decodeBase64ToBuffer(fileBase64) {
  if (Buffer.isBuffer(fileBase64)) return fileBase64;
  if (typeof fileBase64 !== 'string' || !fileBase64.trim()) {
    return Buffer.alloc(0);
  }
  const stripped = fileBase64.replace(/^data:[^;]*;base64,/i, '').trim();
  return Buffer.from(stripped, 'base64');
}

function parseSemesterNumber(raw, fallback = 1) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const str = String(raw).trim();
  const direct = str.match(/\b(1[0-2]|[1-9])\b/);
  if (direct) {
    const n = Number(direct[1]);
    if (n >= 1 && n <= 12) return n;
  }
  return fallback;
}

function parseEctsNumber(raw, fallback = 5) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
  const num = Number(String(raw).trim().replace(',', '.'));
  if (Number.isFinite(num) && num >= 0 && num <= 30) {
    return Math.round(num * 10) / 10;
  }
  return fallback;
}

/**
 * Parses XLSX or CSV transcript buffers using `xlsx`.
 */
export function parseSpreadsheetTranscriptBuffer(buffer, fileType = 'xlsx') {
  try {
    if (!buffer || buffer.length === 0) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        fileType,
        rows: [],
      };
    }

    // Reject binary PDF/JPEG/PNG accidentally renamed to .xlsx/.csv
    const headAscii = buffer.subarray(0, 8).toString('latin1');
    if (
      headAscii.startsWith('%PDF-') ||
      (buffer[0] === 0xff && buffer[1] === 0xd8) ||
      (buffer[0] === 0x89 && headAscii.slice(1, 4) === 'PNG')
    ) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        fileType,
        rows: [],
      };
    }

    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const rows = [];

    for (const sheetName of workbook.SheetNames || []) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      for (const row of jsonRows) {
        const keys = Object.keys(row);
        const findCol = (exactList, partialList) => {
          for (const k of keys) {
            const clean = k.trim().toLowerCase();
            if (exactList.includes(clean)) return String(row[k]).trim();
          }
          for (const k of keys) {
            const clean = k.trim().toLowerCase();
            if (partialList.some((p) => clean.includes(p))) return String(row[k]).trim();
          }
          return '';
        };

        const rawCode = findCol(
          ['code', 'course code', 'course_code', 'subject code', 'код'],
          ['code', 'код']
        );
        const rawName = findCol(
          ['name', 'title', 'course name', 'course_name', 'subject', 'дисциплина', 'название'],
          ['name', 'title', 'subject', 'дисциплин', 'назван']
        );
        const rawGrade = findCol(
          ['grade', 'letter', 'letter grade', 'mark', 'final grade', 'оценка'],
          ['grade', 'letter', 'mark', 'оценк', 'score']
        );
        const rawEcts = findCol(
          ['ects', 'credits', 'ects credits', 'кредиты'],
          ['ects', 'credit', 'кредит']
        );
        const rawSem = findCol(
          ['semester', 'term', 'period', 'семестр'],
          ['sem', 'term', 'period', 'семестр']
        );

        const code = normalizeCatalogCourseCode(rawCode);
        const grade = normalizeTranscriptGrade(rawGrade);
        if (!code || !grade) continue;

        rows.push({
          rawCode: rawCode.trim(),
          code,
          name: rawName.trim() || code,
          ects: parseEctsNumber(rawEcts, 5),
          grade,
          rawGrade: rawGrade.trim(),
          semester: parseSemesterNumber(rawSem, 1),
        });
      }

      // Fallback for headerless sheets: scan raw matrix rows
      if (rows.length === 0) {
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        const textLines = matrix
          .map((cells) => (Array.isArray(cells) ? cells.map((c) => String(c ?? '').trim()).filter(Boolean).join('  ') : ''))
          .filter(Boolean);
        const extracted = extractTranscriptRowsFromLines(textLines);
        rows.push(...extracted);
      }
    }

    if (rows.length === 0) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        fileType,
        rows: [],
      };
    }

    return {
      recognized: true,
      message: null,
      allowManualEntry: true,
      fileType,
      rows,
    };
  } catch {
    return {
      recognized: false,
      message: 'Could not recognize the file',
      allowManualEntry: true,
      fileType,
      rows: [],
    };
  }
}

function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const next = raw[i];
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next >= '0' && next <= '7') {
      let oct = next;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else if (next === '\r' || next === '\n') {
      if (next === '\r' && raw[i + 1] === '\n') i++;
    } else {
      out += next;
    }
  }
  return out;
}

function parseToUnicodeCMap(text, cmap) {
  // Parse beginbfchar ... endbfchar
  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfCharRegex.exec(text)) !== null) {
    const pairRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p;
    while ((p = pairRegex.exec(m[1])) !== null) {
      const srcHex = p[1].toUpperCase();
      const dstHex = p[2];
      let decoded = '';
      for (let i = 0; i < dstHex.length; i += 4) {
        const codeUnit = parseInt(dstHex.slice(i, i + 4), 16);
        if (!Number.isNaN(codeUnit)) decoded += String.fromCharCode(codeUnit);
      }
      if (decoded) cmap.set(srcHex, decoded);
    }
  }

  // Parse beginbfrange ... endbfrange
  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRegex.exec(text)) !== null) {
    const rangeRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let r;
    while ((r = rangeRegex.exec(m[1])) !== null) {
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      const targetStart = parseInt(r[3], 16);
      const hexWidth = r[1].length;
      if (Number.isNaN(start) || Number.isNaN(end) || Number.isNaN(targetStart) || end - start > 512) {
        continue;
      }
      for (let c = start; c <= end; c++) {
        const key = c.toString(16).toUpperCase().padStart(hexWidth, '0');
        cmap.set(key, String.fromCharCode(targetStart + (c - start)));
      }
    }
  }
}

function decodePdfHexString(hexRaw, cmap) {
  const clean = hexRaw.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';

  if (cmap && cmap.size > 0) {
    // Try 4-hex CID lookup first if all chunks match, else 2-hex lookup
    if (clean.length % 4 === 0) {
      let allMatched4 = true;
      let out4 = '';
      for (let i = 0; i < clean.length; i += 4) {
        const k = clean.slice(i, i + 4);
        if (cmap.has(k)) out4 += cmap.get(k);
        else {
          allMatched4 = false;
          break;
        }
      }
      if (allMatched4 && out4) return out4;
    }
    if (clean.length % 2 === 0) {
      let matchedAny2 = false;
      let out2 = '';
      for (let i = 0; i < clean.length; i += 2) {
        const k = clean.slice(i, i + 2);
        if (cmap.has(k)) {
          out2 += cmap.get(k);
          matchedAny2 = true;
        } else {
          out2 += String.fromCharCode(parseInt(k, 16));
        }
      }
      if (matchedAny2) return out2;
    }
  }

  // UTF-16BE BOM or 00XX pattern
  if (clean.startsWith('FEFF') || (clean.length >= 4 && clean.length % 4 === 0 && clean.startsWith('00'))) {
    const startIdx = clean.startsWith('FEFF') ? 4 : 0;
    let out = '';
    for (let i = startIdx; i < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (!Number.isNaN(code) && code > 0) out += String.fromCharCode(code);
    }
    return out;
  }

  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  let out = '';
  for (let i = 0; i < padded.length; i += 2) {
    const byte = parseInt(padded.slice(i, i + 2), 16);
    if (!Number.isNaN(byte) && byte > 0) out += String.fromCharCode(byte);
  }
  return out;
}

function extractBalancedParenStringsAndHex(segment, cmap) {
  let out = '';
  let i = 0;
  while (i < segment.length) {
    const ch = segment[i];
    if (ch === '(') {
      let depth = 1;
      i++;
      let inner = '';
      while (i < segment.length && depth > 0) {
        if (segment[i] === '\\') {
          inner += segment.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (segment[i] === '(') depth++;
        else if (segment[i] === ')') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
        inner += segment[i];
        i++;
      }
      out += decodePdfLiteralString(inner);
    } else if (ch === '<' && segment[i + 1] !== '<') {
      const closeIdx = segment.indexOf('>', i + 1);
      if (closeIdx === -1) break;
      out += decodePdfHexString(segment.slice(i + 1, closeIdx), cmap);
      i = closeIdx + 1;
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      let numStr = '';
      while (i < segment.length && /[-0-9.]/.test(segment[i])) {
        numStr += segment[i++];
      }
      const kern = Number(numStr);
      if (Number.isFinite(kern) && kern < -100 && !out.endsWith(' ')) {
        out += ' ';
      }
    } else {
      i++;
    }
  }
  return out;
}

function decompressPdfStream(rawSlice, dictHeader) {
  const isImage = /\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode/i.test(dictHeader);
  if (isImage) return null;

  const isFlate = /\/FlateDecode/i.test(dictHeader);
  if (isFlate) {
    try {
      return zlib.inflateSync(rawSlice).toString('latin1');
    } catch {
      try {
        return zlib.inflateRawSync(rawSlice).toString('latin1');
      } catch {
        return null;
      }
    }
  }

  return rawSlice.toString('latin1');
}

export function extractTextLinesFromPdfBuffer(buffer) {
  if (!buffer || buffer.length < 16) return [];
  const prefix = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
  if (!prefix.includes('%PDF-')) return [];

  const fullLatin = buffer.toString('latin1');
  const decodedStreams = [];
  const cmap = new Map();

  let searchPos = 0;
  while (searchPos < fullLatin.length) {
    const streamMatchIdx = fullLatin.indexOf('stream', searchPos);
    if (streamMatchIdx === -1) break;

    // Ensure `stream` is not `endstream`
    if (streamMatchIdx >= 3 && fullLatin.slice(streamMatchIdx - 3, streamMatchIdx) === 'end') {
      searchPos = streamMatchIdx + 6;
      continue;
    }

    let dataStart = streamMatchIdx + 6;
    if (fullLatin[dataStart] === '\r' && fullLatin[dataStart + 1] === '\n') dataStart += 2;
    else if (fullLatin[dataStart] === '\n' || fullLatin[dataStart] === '\r') dataStart += 1;
    else {
      searchPos = streamMatchIdx + 6;
      continue;
    }

    const endStreamIdx = fullLatin.indexOf('endstream', dataStart);
    if (endStreamIdx === -1) break;

    let dataEnd = endStreamIdx;
    if (fullLatin[dataEnd - 2] === '\r' && fullLatin[dataEnd - 1] === '\n') dataEnd -= 2;
    else if (fullLatin[dataEnd - 1] === '\n' || fullLatin[dataEnd - 1] === '\r') dataEnd -= 1;

    const dictHeader = fullLatin.slice(Math.max(0, streamMatchIdx - 350), streamMatchIdx);
    const rawSlice = buffer.subarray(dataStart, Math.max(dataStart, dataEnd));
    const decoded = decompressPdfStream(rawSlice, dictHeader);

    if (decoded) {
      if (decoded.includes('beginbfchar') || decoded.includes('beginbfrange')) {
        parseToUnicodeCMap(decoded, cmap);
      } else {
        decodedStreams.push(decoded);
      }
    }

    searchPos = endStreamIdx + 9;
  }

  const lines = [];

  for (const content of decodedStreams) {
    let currentLine = '';
    let lastY = null;

    const flushLine = () => {
      const trimmed = currentLine.replace(/\s+/g, ' ').trim();
      if (trimmed) lines.push(trimmed);
      currentLine = '';
    };

    // Process text operators in stream order: Tm, Td, TD, T*, (... ) Tj, <...> Tj, [...] TJ, '...' , "..."
    const opRegex =
      /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Td|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+TD|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|\bT\*|\bET\b|\[([\s\S]*?)\]\s*TJ|(\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>)\s*(?:Tj|')/g;

    let m;
    while ((m = opRegex.exec(content)) !== null) {
      const fullOp = m[0];
      if (m[2] !== undefined || m[4] !== undefined) {
        // Td / TD: relative dy
        const dy = Number(m[2] ?? m[4]);
        if (Number.isFinite(dy) && Math.abs(dy) > 1.5) {
          flushLine();
          if (lastY !== null) lastY += dy;
        } else if (currentLine && !currentLine.endsWith(' ')) {
          currentLine += ' ';
        }
      } else if (m[10] !== undefined) {
        // Tm: absolute y is group 10
        const y = Number(m[10]);
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          flushLine();
        } else if (currentLine && !currentLine.endsWith(' ')) {
          currentLine += ' ';
        }
        lastY = y;
      } else if (fullOp === 'T*') {
        flushLine();
      } else if (fullOp === 'ET') {
        // Keep same line if next BT has identical Y, otherwise flush at end of stream
        if (currentLine && !currentLine.endsWith(' ')) currentLine += ' ';
      } else if (m[11] !== undefined) {
        const piece = extractBalancedParenStringsAndHex(m[11], cmap);
        if (piece) {
          if (piece.includes('\n')) {
            const parts = piece.split(/\r?\n/);
            currentLine += parts[0];
            for (let pIdx = 1; pIdx < parts.length; pIdx++) {
              flushLine();
              currentLine = parts[pIdx];
            }
          } else {
            currentLine += piece;
          }
        }
      } else if (m[12] !== undefined) {
        const token = m[12];
        const piece = token.startsWith('(')
          ? decodePdfLiteralString(token.slice(1, -1))
          : decodePdfHexString(token.slice(1, -1), cmap);
        if (piece) {
          if (piece.includes('\n')) {
            const parts = piece.split(/\r?\n/);
            currentLine += parts[0];
            for (let pIdx = 1; pIdx < parts.length; pIdx++) {
              flushLine();
              currentLine = parts[pIdx];
            }
          } else {
            currentLine += piece;
          }
        }
      }
    }

    flushLine();
  }

  return lines;
}

export function extractTranscriptRowsFromLines(lines = []) {
  const rows = [];
  let currentSemester = 1;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = String(lines[idx] || '').replace(/\s+/g, ' ').trim();
    if (!line) continue;

    // Detect standalone or inline semester headers: "Semester 2", "2nd Semester", "Term 3", "Семестр 4"
    const semHeader =
      line.match(/\b(?:semester|term|period|семестр)\s*[:#-]?\s*(1[0-2]|[1-9])\b/i) ||
      line.match(/\b(1[0-2]|[1-9])(?:st|nd|rd|th)?\s+(?:semester|term|семестр)\b/i);
    if (semHeader) {
      currentSemester = Number(semHeader[1]) || currentSemester;
    }

    // Match course code pattern on the line (e.g. "CS 101", "CSS-105", "MATH 201", "WRONG 999")
    const codeMatch = line.match(/\b([A-Za-z]{2,6})\s*-?\s*(\d{2,4}[A-Za-z]?)\b/);
    if (!codeMatch) continue;

    const prefixUpper = codeMatch[1].toUpperCase();
    if (NON_COURSE_PREFIXES.has(prefixUpper)) continue;

    const rawCode = codeMatch[0].trim();
    const normalizedCode = `${prefixUpper} ${codeMatch[2].toUpperCase()}`;

    // Inspect the remainder of the line after the course code (plus next line if grade wrapped)
    const afterCode = line.slice(codeMatch.index + codeMatch[0].length).trim();
    const beforeCode = line.slice(0, codeMatch.index).trim();

    // Check if beforeCode starts with an explicit semester number (e.g. "2  CS 201  Intermediate Programming  5  A-")
    let rowSemester = currentSemester;
    const leadingSem = beforeCode.match(/^(?:sem(?:ester)?\s*)?(1[0-2]|[1-9])\b/i);
    if (leadingSem) {
      rowSemester = Number(leadingSem[1]);
    }

    const tokens = afterCode
      .replace(/[|;,()[\]]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    // Scan from the right end of the line for grade and ECTS
    let detectedGrade = null;
    let gradeTokenIdx = -1;

    for (let t = tokens.length - 1; t >= 0; t--) {
      const tok = tokens[t];
      // Avoid mistaking small integer ECTS (e.g. "3", "5", "6") for numeric 0-24 "F" grade!
      const isSmallInteger = /^\d{1,2}$/.test(tok) && Number(tok) <= 15;
      if (isSmallInteger) continue;

      const normGrade = normalizeTranscriptGrade(tok);
      if (normGrade) {
        detectedGrade = normGrade;
        gradeTokenIdx = t;
        break;
      }
    }

    if (!detectedGrade) continue;

    // Look for ECTS value near the grade or labelled with ECTS
    let detectedEcts = 5;
    let ectsTokenIdx = -1;
    const explicitEctsMatch = afterCode.match(/\b(\d{1,2}(?:\.\d)?)\s*ECTS\b/i);
    if (explicitEctsMatch) {
      detectedEcts = parseEctsNumber(explicitEctsMatch[1], 5);
    } else {
      for (let t = gradeTokenIdx - 1; t >= 0; t--) {
        if (/^\d{1,2}(?:\.\d)?$/.test(tokens[t])) {
          const val = Number(tokens[t]);
          if (val >= 0 && val <= 30) {
            detectedEcts = val;
            ectsTokenIdx = t;
            break;
          }
        }
      }
    }

    // Reconstruct clean course title from tokens before ECTS / Grade
    const nameEndIdx = ectsTokenIdx >= 0 ? ectsTokenIdx : gradeTokenIdx;
    const titleTokens = tokens
      .slice(0, Math.max(0, nameEndIdx))
      .filter((w) => !/^(ECTS|CREDITS?|CR|GRADE|SEMESTER)$/i.test(w));
    const extractedName = titleTokens.join(' ').replace(/^[-–—:]+\s*|\s*[-–—:]+$/g, '').trim();

    rows.push({
      rawCode,
      code: normalizedCode,
      name: extractedName || normalizedCode,
      ects: detectedEcts,
      grade: detectedGrade,
      rawGrade: tokens[gradeTokenIdx],
      semester: rowSemester,
    });
  }

  return rows;
}

export function parsePdfTranscriptBuffer(buffer) {
  try {
    const lines = extractTextLinesFromPdfBuffer(buffer);
    if (!lines || lines.length === 0) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        fileType: 'pdf',
        rows: [],
      };
    }

    const rows = extractTranscriptRowsFromLines(lines);
    if (rows.length === 0) {
      return {
        recognized: false,
        message: 'Could not recognize the file',
        allowManualEntry: true,
        fileType: 'pdf',
        rows: [],
      };
    }

    return {
      recognized: true,
      message: null,
      allowManualEntry: true,
      fileType: 'pdf',
      rows,
    };
  } catch {
    return {
      recognized: false,
      message: 'Could not recognize the file',
      allowManualEntry: true,
      fileType: 'pdf',
      rows: [],
    };
  }
}

export function detectTranscriptFileType(filename = '', buffer = null) {
  const lower = String(filename || '').trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  if (buffer && buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'pdf';
  }
  return 'pdf';
}

export function parseTranscriptFile({ filename = '', fileBase64 = '' } = {}) {
  const buffer = decodeBase64ToBuffer(fileBase64);
  const fileType = detectTranscriptFileType(filename, buffer);

  if (!buffer || buffer.length === 0) {
    return {
      recognized: false,
      message: 'Could not recognize the file',
      allowManualEntry: true,
      fileType,
      rows: [],
    };
  }

  if (fileType === 'xlsx' || fileType === 'csv') {
    return parseSpreadsheetTranscriptBuffer(buffer, fileType);
  }

  // If extension says .pdf (or unknown), verify PDF signature
  return parsePdfTranscriptBuffer(buffer);
}
