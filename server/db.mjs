import pg from 'pg';

const { Pool } = pg;

import dotenv from 'dotenv';
import fs from 'fs';

if (fs.existsSync('.env.cloud')) {
  dotenv.config({ path: '.env.cloud' });
} else {
  dotenv.config();
}

const connectionString = process.env.DATABASE_URL;
const configuredPassword = process.env.PGPASSWORD || process.env.DB_PASSWORD;
const hasConfiguredPassword = typeof configuredPassword === 'string' && configuredPassword.trim().length > 0;
const shouldTryPostgres = Boolean(connectionString || hasConfiguredPassword);

const useInMemory = !shouldTryPostgres;

const realPool = shouldTryPostgres ? new Pool(connectionString ? {
  connectionString,
  ssl: connectionString && (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) ? false : { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 30000,
  keepAlive: true,
} : {
  user: process.env.PGUSER || 'postgres',
  host: process.env.PGHOST || '127.0.0.1',
  database: process.env.PGDATABASE || 'aiadvisor',
  password: configuredPassword,
  port: Number(process.env.PGPORT) || 5432,
}) : null;

if (realPool) {
  realPool.on('error', (err) => {
    console.warn('[db pool warning]', err.message);
  });
}

// -------------------------------------------------------------
// In-Memory Database Store (Resilience Fallback for Local Dev / Test)
// -------------------------------------------------------------
const configuredAdmins = String(process.env.ADMIN_USERNAME || '')
  .split(',')
  .map((u) => u.trim())
  .filter((u) => u && u.toLowerCase() !== 'admin');

const memTables = {
  users: [
    { id: 1, username: 'admin', role: 'Administrator', display_name: 'Administrator', avatar_url: null, is_blocked: false, created_at: new Date() },
    ...configuredAdmins.map((username, idx) => ({
      id: idx + 2,
      username,
      role: 'Administrator',
      display_name: username,
      avatar_url: null,
      is_blocked: false,
      created_at: new Date(),
    })),
  ],
  sessions: [],
  student_data_cache: new Map(),
  curriculum_cache: new Map(),
  course_sections_cache: new Map(),
  student_groups: [
    { id: 1, name: 'CS-23-1', program: 'Information Systems', study_year: 1, advisor_username: null, created_at: new Date() }
  ],
  group_members: [],
  prerequisites: [
    { id: 1, course_code: 'CSS 108', prereq_code: 'CSS 105', prereq_course_code: 'CSS 105', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 2, course_code: 'CSS 215', prereq_code: 'CSS 108', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 3, course_code: 'CSS 217', prereq_code: 'CSS 108', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 4, course_code: 'CSS 331', prereq_code: 'CSS 215', prereq_course_code: 'CSS 215', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 5, course_code: 'INF 202', prereq_code: 'CSS 108', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 6, course_code: 'INF 203', prereq_code: 'CSS 215', prereq_course_code: 'CSS 215', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 7, course_code: 'INF 313', prereq_code: 'CSS 108', prereq_course_code: 'CSS 108', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 8, course_code: 'INF 381', prereq_code: 'INF 202', prereq_course_code: 'INF 202', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 9, course_code: 'INF 395', prereq_code: 'INF 381', prereq_course_code: 'INF 381', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 10, course_code: 'INF 420', prereq_code: 'INF 395', prereq_course_code: 'INF 395', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 11, course_code: 'MAT 138', prereq_code: 'MAT 137', prereq_course_code: 'MAT 137', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 12, course_code: 'MAT 251', prereq_code: 'MAT 138', prereq_course_code: 'MAT 138', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 13, course_code: 'MDE 292', prereq_code: 'MDE 291', prereq_course_code: 'MDE 291', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 14, course_code: 'MDE 293', prereq_code: 'MDE 292', prereq_course_code: 'MDE 292', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
    { id: 15, course_code: 'MDE 294', prereq_code: 'MDE 293', prereq_course_code: 'MDE 293', min_grade: 'D', type: 'prerequisite', created_at: new Date().toISOString() },
  ],
  course_catalog: [
    { code: 'CSS 105', name: 'Fundamentals of Programming', ects: 5, description: 'Introduces programming fundamentals, algorithmic thinking, core data types, control flow, and structured coding.', created_at: new Date().toISOString() },
    { code: 'CSS 108', name: 'Programming Technologies and Educational Practice', ects: 5, description: 'Covers object-oriented programming, software modularity, practical labs, and foundational development workflows.', created_at: new Date().toISOString() },
    { code: 'CSS 215', name: 'Introduction to Algorithms', ects: 5, description: 'Covers core data structures, asymptotic complexity analysis, graph traversal, sorting, and dynamic programming.', created_at: new Date().toISOString() },
    { code: 'CSS 217', name: 'Software Architecture and Design Patterns', ects: 5, description: 'Examines layered software architectures, SOLID principles, and creational, structural, and behavioral design patterns.', created_at: new Date().toISOString() },
    { code: 'CSS 280', name: 'Industrial Practice 1', ects: 2, description: 'Supervised introductory industry internship focused on real-world IT team workflows and production tooling.', created_at: new Date().toISOString() },
    { code: 'CSS 331', name: 'Operating Systems', ects: 5, description: 'Covers OS architecture including processes, threads, CPU scheduling, synchronization, memory management, and file systems.', created_at: new Date().toISOString() },
    { code: 'CSS 410', name: 'Research Tools and Methods', ects: 5, description: 'Introduces academic research methodology, literature review, experimental evaluation, and scientific writing in IT.', created_at: new Date().toISOString() },
    { code: 'CSS 483', name: 'Industrial Practice 2', ects: 5, description: 'Intermediate applied internship in enterprise software engineering, analytics, or information systems operations.', created_at: new Date().toISOString() },
    { code: 'INF 106', name: 'Information and Communication Technologies', ects: 5, description: 'Covers digital infrastructure, computer systems, networking fundamentals, cloud tools, and cybersecurity basics.', created_at: new Date().toISOString() },
    { code: 'INF 202', name: 'Database Management Systems 1', ects: 5, description: 'Covers relational data modeling, ER diagrams, SQL querying, normalization, indexing, and ACID transaction control.', created_at: new Date().toISOString() },
    { code: 'INF 203', name: 'Information Security', ects: 5, description: 'Covers information security principles, cryptography, authentication, access control, threat modeling, and OWASP defenses.', created_at: new Date().toISOString() },
    { code: 'INF 208', name: 'Business in Information Systems', ects: 5, description: 'Explores enterprise business processes, ERP/CRM systems, digital transformation, and IT value alignment.', created_at: new Date().toISOString() },
    { code: 'INF 211', name: 'Educational Practice 2', ects: 1, description: 'Hands-on academic practice applying information systems modeling and software implementation techniques.', created_at: new Date().toISOString() },
    { code: 'INF 228', name: 'UX/UI Design', ects: 5, description: 'Covers user research, wireframing, design systems, interactive prototyping, accessibility, and usability testing.', created_at: new Date().toISOString() },
    { code: 'INF 313', name: 'Computer Networks 1', ects: 5, description: 'Covers OSI/TCP-IP models, Ethernet, IP addressing, routing, transport protocols, DNS, and HTTP diagnostics.', created_at: new Date().toISOString() },
    { code: 'INF 329', name: 'Fundamentals of Information Systems', ects: 3, description: 'Introduces information systems lifecycle, organizational decision support, requirements engineering, and system analysis.', created_at: new Date().toISOString() },
    { code: 'INF 369', name: 'Data Visualization and Storytelling', ects: 5, description: 'Covers visual encoding, exploratory dashboards, analytical charts, and executive data storytelling techniques.', created_at: new Date().toISOString() },
    { code: 'INF 381', name: 'Project Management Information System', ects: 5, description: 'Covers IT project scope, Agile/Waterfall planning, requirements specification, testing QA, risk tracking, and delivery.', created_at: new Date().toISOString() },
    { code: 'INF 391', name: 'Management in IT Ops', ects: 5, description: 'Covers IT service management, observability, incident response, SLAs, deployment automation, and cloud operations.', created_at: new Date().toISOString() },
    { code: 'INF 395', name: 'Advanced Project for Information Systems', ects: 5, description: 'Team-based full-stack information systems capstone integrating architecture, database design, and live deployment.', created_at: new Date().toISOString() },
    { code: 'INF 420', name: 'Senior Project', ects: 10, description: 'Comprehensive final-year engineering project demonstrating independent design, implementation, and empirical validation.', created_at: new Date().toISOString() },
    { code: 'INF 459', name: 'Startups Theory', ects: 6, description: 'Covers technology entrepreneurship, customer discovery, MVP validation, unit economics, and venture pitching.', created_at: new Date().toISOString() },
    { code: 'MAT 137', name: 'Mathematics for Information Systems 1', ects: 5, description: 'Covers limits, continuity, single-variable differentiation, optimization, and applied mathematical analysis.', created_at: new Date().toISOString() },
    { code: 'MAT 138', name: 'Mathematics for Information Systems 2', ects: 5, description: 'Covers integral calculus, series, multivariable functions, and analytical techniques for computing.', created_at: new Date().toISOString() },
    { code: 'MAT 151', name: 'Linear Algebra', ects: 5, description: 'Covers vector spaces, matrices, systems of linear equations, determinants, eigenvalues, and linear transformations.', created_at: new Date().toISOString() },
    { code: 'MAT 156', name: 'Discrete Mathematics', ects: 5, description: 'Covers propositional logic, set theory, combinatorics, relations, graph theory, and mathematical induction.', created_at: new Date().toISOString() },
    { code: 'MAT 251', name: 'Probability and Mathematical Statistics', ects: 5, description: 'Covers probability distributions, random variables, estimation, hypothesis testing, and regression modeling.', created_at: new Date().toISOString() },
    { code: 'MDE 151', name: 'Module of Social and Political Knowledge (Political Science)', ects: 2, description: 'Examines political institutions, governance models, public policy, and civic participation.', created_at: new Date().toISOString() },
    { code: 'MDE 152', name: 'Module of Social and Political Knowledge (Sociology)', ects: 2, description: 'Covers social structures, institutions, stratification, cultural dynamics, and sociological research methods.', created_at: new Date().toISOString() },
    { code: 'MDE 153', name: 'Module of Social and Political Knowledge (Cultural Studies)', ects: 2, description: 'Explores cultural heritage, global civilizations, intercultural communication, and modern cultural processes.', created_at: new Date().toISOString() },
    { code: 'MDE 154', name: 'Module of Social and Political Knowledge (Psychology)', ects: 2, description: 'Introduces cognitive psychology, interpersonal communication, teamwork, stress resilience, and personal development.', created_at: new Date().toISOString() },
    { code: 'MDE 160', name: 'Community Engagement and Value-Based Society 1', ects: 0, description: 'Civic engagement module promoting ethical leadership, volunteering, and social responsibility.', created_at: new Date().toISOString() },
    { code: 'MDE 162', name: 'Law', ects: 5, description: 'Covers constitutional, civil, labor, and digital law fundamentals relevant to technology professionals.', created_at: new Date().toISOString() },
    { code: 'MDE 170', name: 'Community Engagement and Value-Based Society 2', ects: 0, description: 'Continuation of civic leadership and community-oriented project participation.', created_at: new Date().toISOString() },
    { code: 'MDE 171', name: 'History of Kazakhstan', ects: 5, description: 'Covers key historical periods, cultural heritage, and modern statehood development of Kazakhstan.', created_at: new Date().toISOString() },
    { code: 'MDE 172', name: 'Philosophy', ects: 5, description: 'Examines philosophical traditions, epistemology, logic, ethics, and critical reasoning.', created_at: new Date().toISOString() },
    { code: 'MDE 291', name: 'Physical Education 1', ects: 2, description: 'Foundational university physical fitness, athletic training, and healthy lifestyle practice.', created_at: new Date().toISOString() },
    { code: 'MDE 292', name: 'Physical Education 2', ects: 2, description: 'Continued physical conditioning, team sports, and personal wellness training.', created_at: new Date().toISOString() },
    { code: 'MDE 293', name: 'Physical Education 3', ects: 2, description: 'Intermediate physical training focused on endurance, coordination, and sports electives.', created_at: new Date().toISOString() },
    { code: 'MDE 294', name: 'Physical Education 4', ects: 2, description: 'Final semester of structured university physical education and wellness practice.', created_at: new Date().toISOString() },
  ],
  program_curriculums: [],
  program_curriculum_courses: [],
  user_curriculums: [],
  recommendation_feedback: [],
  recommendation_configs: [
    { id: 1, version: 1, min_ects: 20, max_ects: 21, gpa_weight: 1.0, retake_weight: 2.0, interest_weight: 1.5, disabled_programs: [], created_by: 'System', is_active: true, created_at: new Date().toISOString() }
  ],
  ai_guardrail_configs: [],
  student_semester_plans: [],
  ai_chat_messages: [],
  ai_chat_log_reviews: [],
  user_presence: new Map(),
  advisor_messages: [],
  group_announcements: [],
  group_announcement_reads: [],
  audit_logs: [],
  analytics_events: [],
  student_transcript_uploads: [],
  student_transcript_entries: [],
};

let nextUserId = memTables.users.length + 1;
let nextGroupId = 2;
let nextCurrId = 1;
let nextChatId = 1;
let nextLogReviewId = 1;
let nextMemberId = 1;
let nextPlanId = 1;
let nextFeedbackId = 1;
let nextAdvisorMsgId = 1;
let nextAnnouncementId = 1;
let nextAuditLogId = 1;
let nextAnalyticsEventId = 1;
let nextPrereqId = 100;
let nextTranscriptUploadId = 1;
let nextTranscriptEntryId = 1;

function handleMemQuery(sql, params = []) {
  const norm = sql.trim().replace(/\s+/g, ' ');
  const upper = norm.toUpperCase();

  // DDL queries: CREATE TABLE, CREATE INDEX, ALTER TABLE
  if (upper.startsWith('CREATE TABLE') || upper.startsWith('CREATE INDEX') || upper.startsWith('ALTER TABLE')) {
    return { rows: [], rowCount: 0 };
  }

  // --- COUNT QUERIES ---
  if (upper.includes('SELECT COUNT(') || upper.includes('SELECT COALESCE(MAX(')) {
    if (upper.includes('COUNT(DISTINCT')) return { rows: [{ count: 0 }], rowCount: 1 };
    if (upper.includes('FROM RECOMMENDATION_FEEDBACK')) return { rows: [{ count: '0' }], rowCount: 1 };
    if (upper.includes('FROM SESSIONS')) return { rows: [{ count: '0' }], rowCount: 1 };
    if (upper.includes('MAX(VERSION)')) {
      if (upper.includes('FROM AI_GUARDRAIL_CONFIGS')) {
        const maxVer = memTables.ai_guardrail_configs.reduce((max, c) => Math.max(max, c.version || 0), 0);
        return { rows: [{ max_ver: maxVer }], rowCount: 1 };
      }
      const maxVer = memTables.recommendation_configs.reduce((max, c) => Math.max(max, c.version || 1), 0);
      return { rows: [{ max_ver: maxVer }], rowCount: 1 };
    }
    return { rows: [{ count: '0' }], rowCount: 1 };
  }

  // --- USERS ---
  if (upper.startsWith('SELECT * FROM USERS WHERE USERNAME = $1')) {
    const u = memTables.users.find((x) => x.username.toLowerCase() === String(params[0]).toLowerCase());
    return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
  }

  if (upper.startsWith('SELECT * FROM USERS WHERE ID = $1')) {
    const u = memTables.users.find((x) => x.id === Number(params[0]));
    return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
  }

  if (upper.startsWith('INSERT INTO USERS')) {
    let username = params[0];
    let role = params[1] || 'Student';
    let displayName = null;
    if (!username) {
      const match = norm.match(/VALUES\s*\(\s*'([^']+)'(?:\s*,\s*'([^']*)')?(?:\s*,\s*'([^']*)')?\s*\)/i);
      if (match) {
        username = match[1];
        displayName = match[2] || null;
        role = match[3] || 'Student';
      }
    }
    username = String(username || 'user');
    let u = memTables.users.find((x) => x.username.toLowerCase() === username.toLowerCase());
    if (!u) {
      u = { id: nextUserId++, username, role, display_name: displayName, avatar_url: null, is_blocked: false, created_at: new Date() };
      memTables.users.push(u);
    } else {
      if (displayName) u.display_name = displayName;
      if (role) u.role = role;
    }
    return { rows: [u], rowCount: 1 };
  }

  if (upper.startsWith('SELECT USERNAME, DISPLAY_NAME, AVATAR_URL, ROLE FROM USERS WHERE USERNAME = $1')) {
    const u = memTables.users.find((x) => x.username.toLowerCase() === String(params[0]).toLowerCase());
    return { rows: u ? [{ username: u.username, display_name: u.display_name, avatar_url: u.avatar_url, role: u.role }] : [], rowCount: u ? 1 : 0 };
  }

  if (upper.startsWith('UPDATE USERS SET DISPLAY_NAME = $1, AVATAR_URL = $2 WHERE USERNAME = $3')) {
    const u = memTables.users.find((x) => x.username.toLowerCase() === String(params[2]).toLowerCase());
    if (u) {
      u.display_name = params[0];
      u.avatar_url = params[1];
    }
    return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
  }

  if (upper.startsWith('SELECT ID, USERNAME, DISPLAY_NAME, ROLE, IS_BLOCKED, CREATED_AT FROM USERS')) {
    return { rows: [...memTables.users].reverse(), rowCount: memTables.users.length };
  }

  if (upper.startsWith('UPDATE USERS SET ROLE = $1 WHERE USERNAME = $2')) {
    const u = memTables.users.find((x) => x.username.toLowerCase() === String(params[1]).toLowerCase());
    if (u) u.role = params[0];
    return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
  }

  if (upper.startsWith('UPDATE USERS SET IS_BLOCKED = $1 WHERE USERNAME = $2')) {
    const u = memTables.users.find((x) => x.username.toLowerCase() === String(params[1]).toLowerCase());
    if (u) u.is_blocked = !!params[0];
    return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
  }

  // --- SESSIONS ---
  if (upper.startsWith('INSERT INTO SESSIONS')) {
    let id = params[0];
    let user_id = params[1];
    let username = params[2];
    let role = params[3];
    let status = params[4];
    let sduJarRaw = params[5];

    if (!username) {
      const match = norm.match(/VALUES\s*\(\s*\$1\s*,\s*\$2\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'/i);
      if (match) {
        username = match[1];
        role = match[2];
        status = match[3];
      }
    }

    const sdu_jar = typeof sduJarRaw === 'string' ? JSON.parse(sduJarRaw) : (sduJarRaw || {});
    const existingIdx = memTables.sessions.findIndex((s) => s.id === id);
    const session = {
      id,
      user_id,
      username: username || 'user',
      role: role || 'Student',
      status: status || 'authed',
      sdu_jar,
      created_at: new Date(),
      updated_at: new Date(),
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };
    if (existingIdx >= 0) memTables.sessions[existingIdx] = session;
    else memTables.sessions.push(session);
    return { rows: [session], rowCount: 1 };
  }

  if (upper.includes('FROM SESSIONS S') && upper.includes('JOIN USERS U') && upper.includes('WHERE S.ID = $1')) {
    const sessionId = params[0];
    const s = memTables.sessions.find((x) => x.id === sessionId);
    if (!s) return { rows: [], rowCount: 0 };
    const u = memTables.users.find((x) => x.id === s.user_id || (x.username && s.username && x.username.toLowerCase() === s.username.toLowerCase())) || { role: s.role, is_blocked: false };
    const joined = {
      id: s.id,
      user_id: s.user_id,
      username: s.username,
      role: u.role || s.role || 'Student',
      status: s.status,
      sdu_jar: s.sdu_jar,
      expires_at: s.expires_at,
      is_blocked: Boolean(u.is_blocked),
    };
    return { rows: [joined], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE SESSIONS SET')) {
    const sessionId = params[0];
    const s = memTables.sessions.find((x) => x.id === sessionId);
    if (s) {
      if (sql.includes('status = $2')) s.status = params[1];
      const jsonParam = params.find((p) => typeof p === 'string' && (p.startsWith('{') || p.startsWith('[')));
      if (jsonParam) s.sdu_jar = JSON.parse(jsonParam);
      s.updated_at = new Date();
    }
    return { rows: s ? [s] : [], rowCount: s ? 1 : 0 };
  }

  if (upper.startsWith('DELETE FROM SESSIONS WHERE ID = $1')) {
    memTables.sessions = memTables.sessions.filter((s) => s.id !== params[0]);
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM SESSIONS WHERE USERNAME = $1')) {
    memTables.sessions = memTables.sessions.filter((s) => s.username.toLowerCase() !== String(params[0]).toLowerCase());
    return { rows: [], rowCount: 1 };
  }

  // --- CACHE ---
  if (upper.startsWith('SELECT TERM, IS_APPROVED, TRACK, PROG_TRACK, APPROVED_COURSES, BASKET_SCHEDULE, CACHED_AT FROM STUDENT_DATA_CACHE')) {
    const item = memTables.student_data_cache.get(String(params[0]).toLowerCase());
    return { rows: item ? [item] : [], rowCount: item ? 1 : 0 };
  }

  if (upper.startsWith('INSERT INTO STUDENT_DATA_CACHE')) {
    const [username, term, is_approved, trackRaw, prog_track, approvedRaw, basketRaw] = params;
    const item = {
      username,
      term,
      is_approved: !!is_approved,
      track: typeof trackRaw === 'string' ? JSON.parse(trackRaw) : trackRaw,
      prog_track,
      approved_courses: typeof approvedRaw === 'string' ? JSON.parse(approvedRaw) : approvedRaw,
      basket_schedule: typeof basketRaw === 'string' ? JSON.parse(basketRaw) : basketRaw,
      cached_at: new Date(),
    };
    memTables.student_data_cache.set(String(username).toLowerCase(), item);
    return { rows: [item], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE STUDENT_DATA_CACHE SET CACHED_AT = $2 WHERE USERNAME = $1')) {
    const existing = memTables.student_data_cache.get(String(params[0]).toLowerCase());
    if (existing) existing.cached_at = new Date(params[1]);
    return { rows: existing ? [existing] : [], rowCount: existing ? 1 : 0 };
  }

  if (upper.startsWith('DELETE FROM STUDENT_DATA_CACHE WHERE USERNAME = $1')) {
    memTables.student_data_cache.delete(String(params[0]).toLowerCase());
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM STUDENT_DATA_CACHE WHERE USERNAME = ANY')) {
    for (const u of Array.isArray(params[0]) ? params[0] : []) {
      memTables.student_data_cache.delete(String(u).toLowerCase());
    }
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('SELECT CURRICULUM, SECTIONS_DEFAULTS, CACHED_AT FROM CURRICULUM_CACHE')) {
    const item = memTables.curriculum_cache.get(String(params[0]));
    return { rows: item ? [item] : [], rowCount: item ? 1 : 0 };
  }

  if (upper.startsWith('SELECT TRACK_ID, CURRICULUM, CACHED_AT FROM CURRICULUM_CACHE WHERE LOWER(TRACK_ID) LIKE $1')) {
    const prefix = String(params[0] || '').toLowerCase().replace(/%$/, '');
    const matches = [];
    for (const [k, v] of memTables.curriculum_cache.entries()) {
      if (String(k).toLowerCase().startsWith(prefix)) {
        matches.push(v);
      }
    }
    matches.sort((a, b) => new Date(b.cached_at).getTime() - new Date(a.cached_at).getTime());
    const top = matches.slice(0, 1);
    return { rows: top, rowCount: top.length };
  }

  if (upper.startsWith('INSERT INTO CURRICULUM_CACHE')) {
    const key = String(params[0]);
    const curr = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
    const def = params[2] ? (typeof params[2] === 'string' ? JSON.parse(params[2]) : params[2]) : null;
    const item = { track_id: key, curriculum: curr, sections_defaults: def, cached_at: new Date() };
    memTables.curriculum_cache.set(key, item);
    return { rows: [item], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE CURRICULUM_CACHE SET CACHED_AT = $2 WHERE TRACK_ID = $1')) {
    const existing = memTables.curriculum_cache.get(String(params[0]));
    if (existing) existing.cached_at = new Date(params[1]);
    return { rows: existing ? [existing] : [], rowCount: existing ? 1 : 0 };
  }

  if (upper.startsWith('DELETE FROM CURRICULUM_CACHE WHERE TRACK_ID = $1')) {
    memTables.curriculum_cache.delete(String(params[0]));
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM CURRICULUM_CACHE WHERE TRACK_ID = ANY')) {
    for (const k of Array.isArray(params[0]) ? params[0] : []) {
      memTables.curriculum_cache.delete(String(k));
    }
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('SELECT DATA, CACHED_AT FROM COURSE_SECTIONS_CACHE')) {
    const item = memTables.course_sections_cache.get(String(params[0]));
    return { rows: item ? [item] : [], rowCount: item ? 1 : 0 };
  }

  if (upper.startsWith('INSERT INTO COURSE_SECTIONS_CACHE')) {
    const key = String(params[0]);
    const data = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
    const item = { cache_key: key, data, cached_at: new Date() };
    memTables.course_sections_cache.set(key, item);
    return { rows: [item], rowCount: 1 };
  }

  // --- PREREQUISITES ---
  if (upper.startsWith('SELECT') && upper.includes('FROM PREREQUISITES') && !upper.includes('COURSE_CATALOG')) {
    const rows = [...memTables.prerequisites]
      .map((r) => {
        const prereq = r.prereq_code || r.prereq_course_code;
        return {
          id: r.id,
          course_code: r.course_code,
          prereq_code: prereq,
          prereq_course_code: prereq,
          min_grade: r.min_grade || 'D',
          type: r.type || 'prerequisite',
          created_at: r.created_at || new Date().toISOString(),
        };
      })
      .sort((a, b) => a.course_code.localeCompare(b.course_code) || a.prereq_code.localeCompare(b.prereq_code));
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('INSERT INTO PREREQUISITES')) {
    if (!params || params.length === 0) {
      return { rows: [], rowCount: 0 };
    }
    const course_code = String(params[0] || '').toUpperCase().trim();
    const prereq_code = String(params[1] || '').toUpperCase().trim();
    const min_grade = String(params[2] || 'D').toUpperCase().trim();
    const type = String(params[3] || 'prerequisite').toLowerCase().trim();
    const idx = memTables.prerequisites.findIndex(
      (r) =>
        r.course_code.toUpperCase() === course_code &&
        (r.prereq_code || r.prereq_course_code || '').toUpperCase() === prereq_code
    );
    if (idx >= 0) {
      if (upper.includes('DO NOTHING')) {
        return { rows: [], rowCount: 0 };
      }
      memTables.prerequisites[idx] = {
        ...memTables.prerequisites[idx],
        course_code,
        prereq_code,
        prereq_course_code: prereq_code,
        min_grade,
        type,
      };
      return { rows: [memTables.prerequisites[idx]], rowCount: 1 };
    }
    const rule = {
      id: nextPrereqId++,
      course_code,
      prereq_code,
      prereq_course_code: prereq_code,
      min_grade,
      type,
      created_at: new Date().toISOString(),
    };
    memTables.prerequisites.push(rule);
    return { rows: [rule], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM PREREQUISITES')) {
    if (upper.includes('WHERE ID = $1')) {
      const targetId = Number(params[0]);
      const removed = memTables.prerequisites.filter((r) => Number(r.id) === targetId);
      memTables.prerequisites = memTables.prerequisites.filter((r) => Number(r.id) !== targetId);
      return { rows: removed, rowCount: removed.length };
    }
    if (params.length >= 2 && upper.includes('COURSE_CODE') && (upper.includes('PREREQ_CODE') || upper.includes('PREREQ_COURSE_CODE'))) {
      const cCode = String(params[0] || '').toUpperCase().trim();
      const pCode = String(params[1] || '').toUpperCase().trim();
      const removed = memTables.prerequisites.filter(
        (r) =>
          r.course_code.toUpperCase().trim() === cCode &&
          (r.prereq_code || r.prereq_course_code || '').toUpperCase().trim() === pCode
      );
      memTables.prerequisites = memTables.prerequisites.filter(
        (r) =>
          !(
            r.course_code.toUpperCase().trim() === cCode &&
            (r.prereq_code || r.prereq_course_code || '').toUpperCase().trim() === pCode
          )
      );
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((c) => String(c).toUpperCase().trim()));
      const removed = memTables.prerequisites.filter(
        (r) =>
          set.has(r.course_code.toUpperCase().trim()) ||
          set.has((r.prereq_code || r.prereq_course_code || '').toUpperCase().trim())
      );
      memTables.prerequisites = memTables.prerequisites.filter(
        (r) =>
          !set.has(r.course_code.toUpperCase().trim()) &&
          !set.has((r.prereq_code || r.prereq_course_code || '').toUpperCase().trim())
      );
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('LIKE')) {
      const rawLike = params[0] || (norm.match(/LIKE\s+'([^']+)'/i)?.[1] ?? '');
      const prefix = String(rawLike).toUpperCase().replace(/%$/, '');
      if (prefix) {
        const before = memTables.prerequisites.length;
        memTables.prerequisites = memTables.prerequisites.filter(
          (r) =>
            !r.course_code.toUpperCase().startsWith(prefix) &&
            !(r.prereq_code || r.prereq_course_code || '').toUpperCase().startsWith(prefix)
        );
        return { rows: [], rowCount: before - memTables.prerequisites.length };
      }
    }
    return { rows: [], rowCount: 0 };
  }

  // --- STUDENT GROUPS & MEMBERS ---
  if (upper.startsWith('INSERT INTO STUDENT_GROUPS')) {
    const [name, program, study_year, advisor_username] = params;
    const group = {
      id: nextGroupId++,
      name,
      program,
      study_year: Number(study_year) || 1,
      advisor_username: advisor_username || null,
      created_at: new Date()
    };
    const existingIdx = memTables.student_groups.findIndex((g) => g.name.toLowerCase() === name.toLowerCase());
    if (existingIdx >= 0) memTables.student_groups[existingIdx] = group;
    else memTables.student_groups.push(group);
    return { rows: [group], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_GROUPS WHERE LOWER(NAME) = LOWER($1)')) {
    const g = memTables.student_groups.find((x) => x.name.toLowerCase() === String(params[0]).toLowerCase());
    return { rows: g ? [g] : [], rowCount: g ? 1 : 0 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_GROUPS') && (upper.includes('WHERE G.ID = $1') || upper.includes('WHERE ID = $1'))) {
    const g = memTables.student_groups.find((x) => x.id === Number(params[0]) || String(x.id) === String(params[0]));
    if (!g) return { rows: [], rowCount: 0 };
    const u = g.advisor_username ? memTables.users.find((x) => x.username.toLowerCase() === g.advisor_username.toLowerCase()) : null;
    return {
      rows: [{
        ...g,
        advisor_display_name: u?.display_name || null,
        advisor_avatar_url: u?.avatar_url || null,
        advisor_role: u?.role || 'Advisor'
      }],
      rowCount: 1
    };
  }

  if (upper.startsWith('UPDATE STUDENT_GROUPS SET ADVISOR_USERNAME = $1 WHERE ID = $2')) {
    const g = memTables.student_groups.find((x) => x.id === Number(params[1]) || String(x.id) === String(params[1]));
    if (g) g.advisor_username = params[0] || null;
    const u = g?.advisor_username ? memTables.users.find((x) => x.username.toLowerCase() === g.advisor_username.toLowerCase()) : null;
    return {
      rows: g ? [{
        ...g,
        advisor_display_name: u?.display_name || null,
        advisor_avatar_url: u?.avatar_url || null,
        advisor_role: u?.role || 'Advisor'
      }] : [],
      rowCount: g ? 1 : 0
    };
  }

  if (upper.startsWith('DELETE FROM STUDENT_GROUPS WHERE ID = $1')) {
    const targetId = Number(params[0]);
    const deleted = memTables.student_groups.find((g) => g.id === targetId || String(g.id) === String(params[0])) || null;
    memTables.student_groups = memTables.student_groups.filter((g) => g.id !== targetId && String(g.id) !== String(params[0]));
    memTables.group_members = memTables.group_members.filter((m) => m.group_id !== targetId && String(m.group_id) !== String(params[0]));
    return { rows: deleted ? [deleted] : [], rowCount: deleted ? 1 : 0 };
  }

  if (upper.startsWith('INSERT INTO GROUP_MEMBERS')) {
    const [group_id, username] = params;
    const member = { id: nextMemberId++, group_id: Number(group_id), username, enrolled_at: new Date() };
    const existingIdx = memTables.group_members.findIndex((m) => m.username.toLowerCase() === username.toLowerCase());
    if (existingIdx >= 0) memTables.group_members[existingIdx] = member;
    else memTables.group_members.push(member);
    return { rows: [member], rowCount: 1 };
  }

  if (upper.includes('FROM GROUP_MEMBERS M') && upper.includes('WHERE M.GROUP_ID = $1')) {
    const members = memTables.group_members.filter((m) => m.group_id === Number(params[0])).map((m) => {
      const u = memTables.users.find((x) => x.username.toLowerCase() === m.username.toLowerCase()) || {};
      return { id: m.id, username: m.username, enrolled_at: m.enrolled_at, display_name: u.display_name || null, avatar_url: u.avatar_url || null, role: u.role || 'Student' };
    });
    return { rows: members, rowCount: members.length };
  }

  if (upper.startsWith('DELETE FROM GROUP_MEMBERS WHERE GROUP_ID = $1 AND USERNAME = $2')) {
    const idx = memTables.group_members.findIndex((m) => m.group_id === Number(params[0]) && m.username.toLowerCase() === String(params[1]).toLowerCase());
    const deleted = idx >= 0 ? memTables.group_members.splice(idx, 1)[0] : null;
    return { rows: deleted ? [deleted] : [], rowCount: deleted ? 1 : 0 };
  }

  if (upper.includes('FROM STUDENT_GROUPS G')) {
    const groupsWithStats = memTables.student_groups.map((g) => {
      const u = g.advisor_username ? memTables.users.find((x) => x.username.toLowerCase() === g.advisor_username.toLowerCase()) : null;
      const memberCount = memTables.group_members.filter((m) => m.group_id === g.id).length;
      return {
        id: g.id,
        name: g.name,
        program: g.program,
        study_year: g.study_year,
        advisor_username: g.advisor_username,
        advisor_display_name: u?.display_name || null,
        advisor_avatar_url: u?.avatar_url || null,
        advisor_role: u?.role || 'Advisor',
        member_count: memberCount,
        created_at: g.created_at
      };
    });
    return { rows: groupsWithStats, rowCount: groupsWithStats.length };
  }

  if (upper.includes('FROM GROUP_MEMBERS M') && upper.includes('WHERE M.USERNAME = $1')) {
    const m = memTables.group_members.find((x) => x.username.toLowerCase() === String(params[0]).toLowerCase());
    if (!m) return { rows: [], rowCount: 0 };
    const g = memTables.student_groups.find((x) => x.id === m.group_id);
    const u = g?.advisor_username ? memTables.users.find((x) => x.username.toLowerCase() === g.advisor_username.toLowerCase()) : null;
    return {
      rows: g ? [{
        group_id: g.id,
        group_name: g.name,
        program: g.program,
        study_year: g.study_year,
        advisor_username: g.advisor_username,
        advisor_display_name: u?.display_name || null,
        advisor_avatar_url: u?.avatar_url || null,
        advisor_role: u?.role || 'Advisor'
      }] : [],
      rowCount: g ? 1 : 0,
    };
  }

  // --- COURSE CATALOG & CURRICULUMS ---
  if (upper.startsWith('SELECT') && (upper.includes('FROM COURSE_CATALOG') || upper.includes('SELECT 1 FROM COURSE_CATALOG'))) {
    const hasPrereqUnion = upper.includes('UNION') && upper.includes('FROM PREREQUISITES');
    if (upper.includes('SELECT 1 FROM COURSE_CATALOG') && upper.includes('WHERE UPPER(CODE) = $1')) {
      const code = String(params[0] || '').toUpperCase().trim();
      const inCat =
        memTables.course_catalog.some((c) => c.code.toUpperCase() === code) ||
        (hasPrereqUnion &&
          memTables.prerequisites.some(
            (r) =>
              r.course_code.toUpperCase() === code ||
              (r.prereq_code || r.prereq_course_code || '').toUpperCase() === code
          ));
      return { rows: inCat ? [{ '?column?': 1 }] : [], rowCount: inCat ? 1 : 0 };
    }
    if (hasPrereqUnion) {
      const unionRows = [...memTables.course_catalog];
      for (const r of memTables.prerequisites) {
        const c1 = r.course_code;
        const c2 = r.prereq_code || r.prereq_course_code;
        if (c1) unionRows.push({ code: c1, name: c1, ects: 5, description: null });
        if (c2) unionRows.push({ code: c2, name: c2, ects: 5, description: null });
      }
      return { rows: unionRows, rowCount: unionRows.length };
    }
    if (upper.includes('WHERE UPPER(CODE) = $1') || upper.includes('WHERE CODE = $1')) {
      const code = String(params[0] || '').toUpperCase().trim();
      const found = memTables.course_catalog.find((c) => c.code.toUpperCase() === code);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    const sorted = [...memTables.course_catalog].sort((a, b) => a.code.localeCompare(b.code));
    return { rows: sorted, rowCount: sorted.length };
  }

  if (upper.startsWith('INSERT INTO COURSE_CATALOG')) {
    if (!params || params.length === 0) {
      return { rows: [], rowCount: 0 };
    }
    const [code, name, ects, description] = params;
    const cleanCode = String(code || '').toUpperCase().trim();
    const parsedEcts = ects !== undefined && ects !== null ? Number(ects) : 5;
    const item = {
      code: cleanCode,
      name: name || cleanCode,
      ects: Number.isFinite(parsedEcts) ? parsedEcts : 5,
      description: description ?? null,
      created_at: new Date().toISOString(),
    };
    const idx = memTables.course_catalog.findIndex((c) => c.code.toUpperCase() === item.code);
    if (idx >= 0) {
      if (!upper.includes('ON CONFLICT')) {
        throw Object.assign(
          new Error('duplicate key value violates unique constraint "course_catalog_pkey"'),
          { code: '23505' }
        );
      }
      if (upper.includes('DO NOTHING')) {
        return { rows: [], rowCount: 0 };
      }
      memTables.course_catalog[idx] = {
        ...memTables.course_catalog[idx],
        name: item.name,
        ects: item.ects,
        description: item.description ?? memTables.course_catalog[idx].description ?? null,
      };
      return { rows: [memTables.course_catalog[idx]], rowCount: 1 };
    }
    memTables.course_catalog.push(item);
    return { rows: [item], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE COURSE_CATALOG')) {
    const [name, ects, description, targetCodeRaw] = params;
    const targetCode = String(targetCodeRaw || '').toUpperCase().trim();
    const idx = memTables.course_catalog.findIndex((c) => c.code.toUpperCase() === targetCode);
    if (idx < 0) {
      return { rows: [], rowCount: 0 };
    }
    const parsedEcts = ects !== undefined && ects !== null ? Number(ects) : memTables.course_catalog[idx].ects;
    memTables.course_catalog[idx] = {
      ...memTables.course_catalog[idx],
      name: name ?? memTables.course_catalog[idx].name,
      ects: Number.isFinite(parsedEcts) ? parsedEcts : memTables.course_catalog[idx].ects,
      description: description !== undefined ? description : memTables.course_catalog[idx].description,
    };
    return { rows: [memTables.course_catalog[idx]], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM COURSE_CATALOG')) {
    if (upper.includes('WHERE UPPER(CODE) = $1') || upper.includes('WHERE CODE = $1')) {
      const code = String(params[0] || '').toUpperCase().trim();
      const removed = memTables.course_catalog.filter((c) => c.code.toUpperCase() === code);
      memTables.course_catalog = memTables.course_catalog.filter((c) => c.code.toUpperCase() !== code);
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((c) => String(c).toUpperCase().trim()));
      const removed = memTables.course_catalog.filter((c) => set.has(c.code.toUpperCase()));
      memTables.course_catalog = memTables.course_catalog.filter((c) => !set.has(c.code.toUpperCase()));
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('LIKE')) {
      const rawLike = params[0] || (norm.match(/LIKE\s+'([^']+)'/i)?.[1] ?? '');
      const prefix = String(rawLike).toUpperCase().replace(/%$/, '');
      if (prefix) {
        const removed = memTables.course_catalog.filter((c) => c.code.toUpperCase().startsWith(prefix));
        memTables.course_catalog = memTables.course_catalog.filter((c) => !c.code.toUpperCase().startsWith(prefix));
        return { rows: removed, rowCount: removed.length };
      }
    }
    return { rows: [], rowCount: 0 };
  }

  if (upper.startsWith('INSERT INTO PROGRAM_CURRICULUMS')) {
    const [program, academic_year, version_title, is_published] = params;
    const curr = {
      id: memTables.program_curriculums.length + 1,
      program,
      academic_year: Number(academic_year),
      version_title,
      is_published: !!is_published,
      created_at: new Date()
    };
    memTables.program_curriculums.push(curr);
    return { rows: [curr], rowCount: 1 };
  }

  if (upper.includes('FROM PROGRAM_CURRICULUMS WHERE ID = $1')) {
    const c = memTables.program_curriculums.find((x) => x.id === Number(params[0]));
    return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
  }

  if (upper.includes('FROM PROGRAM_CURRICULUMS') && upper.includes('IS_PUBLISHED = TRUE')) {
    const list = memTables.program_curriculums
      .filter((c) => c.is_published && c.program.toLowerCase() === String(params[0]).toLowerCase())
      .filter((c) => (params[1] !== undefined && params[1] !== null ? c.academic_year === Number(params[1]) : true))
      .sort((a, b) => (b.academic_year || 0) - (a.academic_year || 0));
    return { rows: list, rowCount: list.length };
  }

  if (upper.startsWith('UPDATE PROGRAM_CURRICULUMS SET IS_PUBLISHED = $1 WHERE ID = $2')) {
    const c = memTables.program_curriculums.find((x) => x.id === Number(params[1]));
    if (c) c.is_published = !!params[0];
    return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
  }

  if (upper.startsWith('UPDATE PROGRAM_CURRICULUMS SET IS_PUBLISHED = FALSE WHERE PROGRAM = $1')) {
    for (const c of memTables.program_curriculums) {
      const matchProgram = c.program.toLowerCase() === String(params[0]).toLowerCase();
      const matchYear = params[1] !== undefined ? c.academic_year === Number(params[1]) : true;
      const matchNotId = params[2] !== undefined ? c.id !== Number(params[2]) : true;
      if (matchProgram && matchYear && matchNotId) {
        c.is_published = false;
      }
    }
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('INSERT INTO PROGRAM_CURRICULUM_COURSES')) {
    const [curriculum_id, semester, course_code, course_name, ects, course_type] = params;
    const c = { id: memTables.program_curriculum_courses.length + 1, curriculum_id: Number(curriculum_id), semester: Number(semester), course_code, course_name, ects: Number(ects) || 5, course_type: course_type || 'Mandatory' };
    memTables.program_curriculum_courses.push(c);
    return { rows: [c], rowCount: 1 };
  }

  if (upper.includes('FROM PROGRAM_CURRICULUM_COURSES WHERE CURRICULUM_ID = $1')) {
    const list = memTables.program_curriculum_courses.filter((c) => c.curriculum_id === Number(params[0]));
    return { rows: list, rowCount: list.length };
  }

  if (upper.startsWith('INSERT INTO USER_CURRICULUMS')) {
    const [username, curriculum_id] = params;
    const item = { username, curriculum_id: Number(curriculum_id), assigned_at: new Date() };
    const idx = memTables.user_curriculums.findIndex((u) => u.username.toLowerCase() === username.toLowerCase() && u.curriculum_id === Number(curriculum_id));
    if (idx >= 0) memTables.user_curriculums[idx] = item;
    else memTables.user_curriculums.push(item);
    return { rows: [item], rowCount: 1 };
  }

  if (upper.includes('FROM USER_CURRICULUMS UC') && upper.includes('WHERE UC.CURRICULUM_ID = $1')) {
    const assigned = memTables.user_curriculums
      .filter((u) => u.curriculum_id === Number(params[0]))
      .map((u) => {
        const user = memTables.users.find((x) => x.username.toLowerCase() === u.username.toLowerCase()) || {};
        return { username: u.username, assigned_at: u.assigned_at, display_name: user.display_name || null, role: user.role || 'Student' };
      });
    return { rows: assigned, rowCount: assigned.length };
  }

  if (upper.includes('FROM USER_CURRICULUMS UC') && upper.includes('WHERE UC.USERNAME = $1')) {
    const assigned = memTables.user_curriculums.filter((u) => u.username.toLowerCase() === String(params[0]).toLowerCase()).map((u) => {
      const c = memTables.program_curriculums.find((x) => x.id === u.curriculum_id) || {};
      return { id: c.id, program: c.program, academic_year: c.academic_year, version_title: c.version_title, is_published: c.is_published, created_at: c.created_at, assigned_at: u.assigned_at };
    });
    return { rows: assigned, rowCount: assigned.length };
  }

  if (upper.startsWith('DELETE FROM USER_CURRICULUMS WHERE CURRICULUM_ID = $1 AND USERNAME = $2')) {
    memTables.user_curriculums = memTables.user_curriculums.filter((u) => !(u.curriculum_id === Number(params[0]) && u.username.toLowerCase() === String(params[1]).toLowerCase()));
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM PROGRAM_CURRICULUMS WHERE ID = $1')) {
    const id = Number(params[0]);
    memTables.program_curriculums = memTables.program_curriculums.filter((c) => c.id !== id);
    memTables.program_curriculum_courses = memTables.program_curriculum_courses.filter((c) => c.curriculum_id !== id);
    memTables.user_curriculums = memTables.user_curriculums.filter((c) => c.curriculum_id !== id);
    return { rows: [], rowCount: 1 };
  }

  if (upper.includes('FROM PROGRAM_CURRICULUMS C') && upper.includes('LEFT JOIN PROGRAM_CURRICULUM_COURSES')) {
    const list = memTables.program_curriculums.map((c) => {
      const courses = memTables.program_curriculum_courses.filter((cc) => cc.curriculum_id === c.id);
      const students = memTables.user_curriculums.filter((uc) => uc.curriculum_id === c.id);
      return {
        id: c.id, program: c.program, academic_year: c.academic_year, version_title: c.version_title, is_published: c.is_published, created_at: c.created_at,
        course_count: courses.length,
        max_semester: courses.length > 0 ? Math.max(...courses.map((x) => x.semester)) : 0,
        student_count: students.length
      };
    });
    return { rows: list, rowCount: list.length };
  }

  // --- RECOMMENDATION CONFIGS ---
  if (upper.includes('FROM RECOMMENDATION_CONFIGS WHERE IS_ACTIVE = TRUE')) {
    const active = memTables.recommendation_configs.find((c) => c.is_active) || memTables.recommendation_configs[0];
    return { rows: active ? [active] : [], rowCount: active ? 1 : 0 };
  }

  if (upper.startsWith('UPDATE RECOMMENDATION_CONFIGS SET IS_ACTIVE = FALSE')) {
    for (const c of memTables.recommendation_configs) c.is_active = false;
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('INSERT INTO RECOMMENDATION_CONFIGS')) {
    const [version, min_ects, max_ects, gpa_weight, retake_weight, interest_weight, disabled_programsRaw, created_by] = params;
    const disabled_programs = typeof disabled_programsRaw === 'string' ? JSON.parse(disabled_programsRaw) : disabled_programsRaw;
    const cfg = {
      id: memTables.recommendation_configs.length + 1,
      version: Number(version),
      min_ects: Number(min_ects),
      max_ects: Number(max_ects),
      gpa_weight: Number(gpa_weight),
      retake_weight: Number(retake_weight),
      interest_weight: Number(interest_weight),
      disabled_programs,
      created_by: created_by || 'Administrator',
      created_at: new Date().toISOString(),
      is_active: true
    };
    memTables.recommendation_configs.push(cfg);
    return { rows: [cfg], rowCount: 1 };
  }

  // --- AI GUARDRAIL CONFIGS (US24) ---
  if (upper.includes('FROM AI_GUARDRAIL_CONFIGS WHERE IS_ACTIVE = TRUE')) {
    const active =
      memTables.ai_guardrail_configs
        .filter((c) => c.is_active)
        .sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null;
    return { rows: active ? [active] : [], rowCount: active ? 1 : 0 };
  }

  if (upper.startsWith('UPDATE AI_GUARDRAIL_CONFIGS SET IS_ACTIVE = FALSE')) {
    for (const c of memTables.ai_guardrail_configs) c.is_active = false;
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('INSERT INTO AI_GUARDRAIL_CONFIGS')) {
    const [
      version,
      blockedCategoriesRaw,
      customKeywordsRaw,
      refusal_message_en,
      refusal_message_ru,
      disclaimer_text,
      officialDeadlinesRaw,
      redact_sensitive_data,
      updated_by,
    ] = params;
    const parseJson = (val, fallback) => {
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return fallback; }
      }
      return val ?? fallback;
    };
    const cfg = {
      id: memTables.ai_guardrail_configs.length + 1,
      version: Number(version),
      blocked_categories: parseJson(blockedCategoriesRaw, []),
      custom_blocked_keywords: parseJson(customKeywordsRaw, []),
      refusal_message_en,
      refusal_message_ru,
      disclaimer_text,
      official_deadlines: parseJson(officialDeadlinesRaw, {}),
      redact_sensitive_data: Boolean(redact_sensitive_data),
      updated_by: updated_by || 'Administrator',
      created_at: new Date().toISOString(),
      is_active: true,
    };
    memTables.ai_guardrail_configs.push(cfg);
    return { rows: [cfg], rowCount: 1 };
  }

  // --- RECOMMENDATION FEEDBACK ---
  if (upper.includes('FROM RECOMMENDATION_FEEDBACK WHERE USERNAME = $1')) {
    const fb = memTables.recommendation_feedback.filter(
      (f) => f.username.toLowerCase() === String(params[0]).toLowerCase()
    );
    return { rows: fb, rowCount: fb.length };
  }

  if (upper.startsWith('INSERT INTO RECOMMENDATION_FEEDBACK')) {
    const [username, course_code, is_interested, target_semester] = params;
    const entry = { id: memTables.recommendation_feedback.length + 1, username, course_code, is_interested: !!is_interested, target_semester, created_at: new Date() };
    const idx = memTables.recommendation_feedback.findIndex((f) => f.username.toLowerCase() === username.toLowerCase() && f.course_code.toUpperCase() === course_code.toUpperCase());
    if (idx >= 0) memTables.recommendation_feedback[idx] = entry;
    else memTables.recommendation_feedback.push(entry);
    return { rows: [entry], rowCount: 1 };
  }

  // --- PLANS ---
  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_SEMESTER_PLANS WHERE USERNAME = $1')) {
    let userPlans = memTables.student_semester_plans.filter(
      (p) =>
        p.username.toLowerCase() === String(params[0]).toLowerCase() &&
        (params[1] !== undefined && params[1] !== null ? Number(p.target_semester) === Number(params[1]) : true)
    );
    if (upper.includes('ORDER BY TARGET_SEMESTER DESC')) {
      userPlans = [...userPlans].sort((a, b) => Number(b.target_semester) - Number(a.target_semester));
    } else if (upper.includes('ORDER BY TARGET_SEMESTER ASC')) {
      userPlans = [...userPlans].sort((a, b) => Number(a.target_semester) - Number(b.target_semester));
    }
    if (upper.includes('LIMIT 1')) {
      userPlans = userPlans.slice(0, 1);
    }
    return { rows: userPlans, rowCount: userPlans.length };
  }

  if (upper.startsWith('DELETE FROM STUDENT_SEMESTER_PLANS')) {
    const uname = String(params[0]).toLowerCase();
    const sem = params[1] !== undefined ? Number(params[1]) : null;
    const deleted = memTables.student_semester_plans.filter(
      (p) => p.username.toLowerCase() === uname && (sem === null || Number(p.target_semester) === sem)
    );
    memTables.student_semester_plans = memTables.student_semester_plans.filter(
      (p) => !(p.username.toLowerCase() === uname && (sem === null || Number(p.target_semester) === sem))
    );
    return { rows: deleted, rowCount: deleted.length };
  }

  if (upper.startsWith('INSERT INTO STUDENT_SEMESTER_PLANS')) {
    const [username, target_semester, coursesRaw, total_ects, is_approved] = params;
    const courses = typeof coursesRaw === 'string' ? JSON.parse(coursesRaw) : coursesRaw;
    const plan = { id: nextPlanId++, username, target_semester: Number(target_semester), courses, total_ects: Number(total_ects), is_approved, updated_at: new Date() };
    const idx = memTables.student_semester_plans.findIndex((p) => p.username.toLowerCase() === username.toLowerCase() && Number(p.target_semester) === Number(target_semester));
    if (idx >= 0) memTables.student_semester_plans[idx] = plan;
    else memTables.student_semester_plans.push(plan);
    return { rows: [plan], rowCount: 1 };
  }

  // --- AI CHAT MESSAGES & LOG REVIEWS (US21-US25) ---
  if (upper.startsWith('SELECT') && upper.includes('FROM AI_CHAT_MESSAGES WHERE USERNAME = $1')) {
    const uname = String(params[0] || '').toLowerCase();
    const limit = Number(params[1]) || 100;
    const rows = memTables.ai_chat_messages
      .filter((m) => String(m.username || '').toLowerCase() === uname)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id)
      .slice(0, limit);
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM AI_CHAT_MESSAGES WHERE ID = $1')) {
    const found = memTables.ai_chat_messages.find((m) => Number(m.id) === Number(params[0]));
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM AI_CHAT_MESSAGES')) {
    const rows = [...memTables.ai_chat_messages].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id
    );
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('INSERT INTO AI_CHAT_MESSAGES')) {
    const [username, sender, content, metaRaw, createdAtRaw] = params;
    let metadata = {};
    if (typeof metaRaw === 'string') {
      try { metadata = JSON.parse(metaRaw); } catch { metadata = {}; }
    } else if (metaRaw && typeof metaRaw === 'object') {
      metadata = metaRaw;
    }
    const created_at = createdAtRaw ? new Date(createdAtRaw).toISOString() : new Date().toISOString();
    const msg = {
      id: nextChatId++,
      username: String(username),
      sender: String(sender),
      content: String(content),
      metadata,
      created_at,
    };
    memTables.ai_chat_messages.push(msg);
    return { rows: [msg], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM AI_CHAT_MESSAGES WHERE USERNAME = $1')) {
    const uname = String(params[0] || '').toLowerCase();
    const removedIds = new Set(
      memTables.ai_chat_messages
        .filter((m) => String(m.username || '').toLowerCase() === uname)
        .map((m) => Number(m.id))
    );
    memTables.ai_chat_messages = memTables.ai_chat_messages.filter(
      (m) => String(m.username || '').toLowerCase() !== uname
    );
    memTables.ai_chat_log_reviews = memTables.ai_chat_log_reviews.filter(
      (r) => !removedIds.has(Number(r.message_id))
    );
    return { rows: [], rowCount: removedIds.size };
  }

  if (upper.startsWith('DELETE FROM AI_CHAT_MESSAGES WHERE CREATED_AT < $1')) {
    const cutoffMs = new Date(params[0]).getTime();
    const removed = memTables.ai_chat_messages.filter(
      (m) => new Date(m.created_at).getTime() < cutoffMs
    );
    const removedIds = new Set(removed.map((m) => Number(m.id)));
    memTables.ai_chat_messages = memTables.ai_chat_messages.filter(
      (m) => !removedIds.has(Number(m.id))
    );
    memTables.ai_chat_log_reviews = memTables.ai_chat_log_reviews.filter(
      (r) => !removedIds.has(Number(r.message_id))
    );
    return { rows: removed.map((m) => ({ id: m.id })), rowCount: removed.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM AI_CHAT_LOG_REVIEWS')) {
    const rows = [...memTables.ai_chat_log_reviews].sort(
      (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime() || b.id - a.id
    );
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('INSERT INTO AI_CHAT_LOG_REVIEWS')) {
    const [messageIdRaw, status, comment, reviewedBy] = params;
    const message_id = Number(messageIdRaw);
    const now = new Date().toISOString();
    const existingIdx = memTables.ai_chat_log_reviews.findIndex(
      (r) => Number(r.message_id) === message_id
    );
    if (existingIdx >= 0) {
      memTables.ai_chat_log_reviews[existingIdx] = {
        ...memTables.ai_chat_log_reviews[existingIdx],
        status,
        comment: comment || '',
        reviewed_by: reviewedBy || 'Administrator',
        updated_at: now,
      };
      return { rows: [memTables.ai_chat_log_reviews[existingIdx]], rowCount: 1 };
    }
    const review = {
      id: nextLogReviewId++,
      message_id,
      status,
      comment: comment || '',
      reviewed_by: reviewedBy || 'Administrator',
      created_at: now,
      updated_at: now,
    };
    memTables.ai_chat_log_reviews.push(review);
    return { rows: [review], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM AI_CHAT_LOG_REVIEWS WHERE MESSAGE_ID = $1')) {
    const messageId = Number(params[0]);
    const removed = memTables.ai_chat_log_reviews.filter((r) => Number(r.message_id) === messageId);
    memTables.ai_chat_log_reviews = memTables.ai_chat_log_reviews.filter(
      (r) => Number(r.message_id) !== messageId
    );
    return { rows: removed, rowCount: removed.length };
  }

  // --- USER PRESENCE & OFFICE HOURS (US30) ---
  if (upper.startsWith('INSERT INTO USER_PRESENCE')) {
    const username = String(params[0] || '');
    const key = username.toLowerCase();
    const prev = memTables.user_presence.get(key) || {
      username,
      last_seen_at: new Date().toISOString(),
      is_online: true,
      office_hours: '',
      response_time_note: '',
      updated_at: new Date().toISOString(),
    };
    const nowIso = new Date().toISOString();

    if (upper.includes('OFFICE_HOURS = $2')) {
      const updated = {
        ...prev,
        username,
        office_hours: params[1] ?? '',
        response_time_note: params[2] ?? '',
        updated_at: nowIso,
      };
      memTables.user_presence.set(key, updated);
      return { rows: [updated], rowCount: 1 };
    }

    if (upper.includes('IS_ONLINE = FALSE')) {
      const customSeen = params[1] ? new Date(params[1]).toISOString() : prev.last_seen_at || nowIso;
      const updated = {
        ...prev,
        username,
        last_seen_at: customSeen,
        is_online: false,
        updated_at: nowIso,
      };
      memTables.user_presence.set(key, updated);
      return { rows: [updated], rowCount: 1 };
    }

    const isOnline = params[1] !== undefined ? Boolean(params[1]) : true;
    const customSeen = params[2] ? new Date(params[2]).toISOString() : nowIso;
    const updated = {
      ...prev,
      username,
      last_seen_at: customSeen,
      is_online: isOnline,
      updated_at: nowIso,
    };
    memTables.user_presence.set(key, updated);
    return { rows: [updated], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM USER_PRESENCE WHERE USERNAME = $1')) {
    const row = memTables.user_presence.get(String(params[0] || '').toLowerCase());
    return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
  }

  if (upper.startsWith('DELETE FROM USER_PRESENCE')) {
    if (params[0]) {
      memTables.user_presence.delete(String(params[0]).toLowerCase());
    } else if (upper.includes('LIKE')) {
      for (const k of memTables.user_presence.keys()) {
        if (k.startsWith('test_')) memTables.user_presence.delete(k);
      }
    }
    return { rows: [], rowCount: 1 };
  }

  // --- ADVISOR DIRECT MESSAGES (US26, US27, US28) ---
  if (upper.startsWith('INSERT INTO ADVISOR_MESSAGES')) {
    const [student_username, advisor_username, group_id, sender_username, content, createdAtRaw] = params;
    const created_at = createdAtRaw ? new Date(createdAtRaw).toISOString() : new Date().toISOString();
    const row = {
      id: nextAdvisorMsgId++,
      student_username: String(student_username),
      advisor_username: String(advisor_username),
      group_id: group_id != null ? Number(group_id) : null,
      sender_username: String(sender_username),
      content: String(content),
      is_read: false,
      read_at: null,
      created_at,
    };
    memTables.advisor_messages.push(row);
    return { rows: [row], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE ADVISOR_MESSAGES SET IS_READ = TRUE')) {
    const [studentU, advisorU, readerU] = params.map((x) => String(x || '').toLowerCase());
    const nowIso = new Date().toISOString();
    const updated = [];
    for (const m of memTables.advisor_messages) {
      if (
        m.student_username.toLowerCase() === studentU &&
        m.advisor_username.toLowerCase() === advisorU &&
        m.sender_username.toLowerCase() !== readerU &&
        !m.is_read
      ) {
        m.is_read = true;
        m.read_at = nowIso;
        updated.push({ id: m.id });
      }
    }
    return { rows: updated, rowCount: updated.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM ADVISOR_MESSAGES')) {
    if (upper.includes('WHERE STUDENT_USERNAME = $1 AND ADVISOR_USERNAME = $2')) {
      const sU = String(params[0] || '').toLowerCase();
      const aU = String(params[1] || '').toLowerCase();
      const limit = Number(params[2]) || 200;
      const rows = memTables.advisor_messages
        .filter((m) => m.student_username.toLowerCase() === sU && m.advisor_username.toLowerCase() === aU)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id)
        .slice(-limit);
      return { rows, rowCount: rows.length };
    }

    if (upper.includes('WHERE ADVISOR_USERNAME = $1 AND SENDER_USERNAME != $1 AND IS_READ = FALSE')) {
      const aU = String(params[0] || '').toLowerCase();
      const rows = memTables.advisor_messages
        .filter((m) => m.advisor_username.toLowerCase() === aU && m.sender_username.toLowerCase() !== aU && !m.is_read)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id);
      return { rows, rowCount: rows.length };
    }

    if (upper.includes('WHERE STUDENT_USERNAME = $1 AND SENDER_USERNAME != $1 AND IS_READ = FALSE')) {
      const sU = String(params[0] || '').toLowerCase();
      const rows = memTables.advisor_messages
        .filter((m) => m.student_username.toLowerCase() === sU && m.sender_username.toLowerCase() !== sU && !m.is_read)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id);
      return { rows, rowCount: rows.length };
    }

    if (upper.includes('WHERE ADVISOR_USERNAME = $1')) {
      const aU = String(params[0] || '').toLowerCase();
      const rows = memTables.advisor_messages
        .filter((m) => m.advisor_username.toLowerCase() === aU)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id);
      return { rows, rowCount: rows.length };
    }
  }

  if (upper.startsWith('DELETE FROM ADVISOR_MESSAGES')) {
    if (upper.includes('LIKE')) {
      memTables.advisor_messages = memTables.advisor_messages.filter(
        (m) =>
          !m.student_username.toLowerCase().startsWith('test_') &&
          !m.advisor_username.toLowerCase().startsWith('test_')
      );
    } else if (params[0]) {
      const u = String(params[0]).toLowerCase();
      memTables.advisor_messages = memTables.advisor_messages.filter(
        (m) => m.student_username.toLowerCase() !== u && m.advisor_username.toLowerCase() !== u
      );
    }
    return { rows: [], rowCount: 1 };
  }

  // --- GROUP ANNOUNCEMENTS & READS (US29) ---
  if (upper.startsWith('INSERT INTO GROUP_ANNOUNCEMENTS')) {
    const [groupIdRaw, advisorUsername, content, recipientsRaw, createdAtRaw] = params;
    let recipient_usernames = [];
    if (typeof recipientsRaw === 'string') {
      try { recipient_usernames = JSON.parse(recipientsRaw); } catch { recipient_usernames = []; }
    } else if (Array.isArray(recipientsRaw)) {
      recipient_usernames = recipientsRaw;
    }
    const row = {
      id: nextAnnouncementId++,
      group_id: Number(groupIdRaw),
      advisor_username: String(advisorUsername),
      content: String(content),
      recipient_usernames,
      created_at: createdAtRaw ? new Date(createdAtRaw).toISOString() : new Date().toISOString(),
    };
    memTables.group_announcements.push(row);
    return { rows: [row], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM GROUP_ANNOUNCEMENTS WHERE GROUP_ID = $1')) {
    const gid = Number(params[0]);
    const limit = Number(params[1]) || 100;
    const rows = memTables.group_announcements
      .filter((a) => Number(a.group_id) === gid)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id)
      .slice(0, limit);
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('INSERT INTO GROUP_ANNOUNCEMENT_READS')) {
    const announcement_id = Number(params[0]);
    const student_username = String(params[1]);
    const exists = memTables.group_announcement_reads.some(
      (r) => Number(r.announcement_id) === announcement_id && r.student_username.toLowerCase() === student_username.toLowerCase()
    );
    if (!exists) {
      const row = { announcement_id, student_username, read_at: new Date().toISOString() };
      memTables.group_announcement_reads.push(row);
      return { rows: [row], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM GROUP_ANNOUNCEMENT_READS')) {
    const ids = new Set((Array.isArray(params[0]) ? params[0] : []).map(Number));
    const rows = memTables.group_announcement_reads.filter((r) => ids.has(Number(r.announcement_id)));
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('DELETE FROM GROUP_ANNOUNCEMENTS') || upper.startsWith('DELETE FROM GROUP_ANNOUNCEMENT_READS')) {
    if (upper.includes('GROUP_ANNOUNCEMENTS') && upper.includes('LIKE')) {
      const removedIds = new Set(
        memTables.group_announcements
          .filter((a) => a.advisor_username.toLowerCase().startsWith('test_'))
          .map((a) => a.id)
      );
      memTables.group_announcements = memTables.group_announcements.filter((a) => !removedIds.has(a.id));
      memTables.group_announcement_reads = memTables.group_announcement_reads.filter(
        (r) => !removedIds.has(Number(r.announcement_id))
      );
    }
    return { rows: [], rowCount: 1 };
  }

  // --- BATCH SNAPSHOT HELPERS FOR US27 ---
  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_DATA_CACHE WHERE USERNAME = ANY')) {
    const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
    const rows = [];
    for (const [k, v] of memTables.student_data_cache.entries()) {
      if (set.has(k)) rows.push(v);
    }
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_SEMESTER_PLANS WHERE USERNAME = ANY')) {
    const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
    const rows = memTables.student_semester_plans.filter((p) => set.has(p.username.toLowerCase()));
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM RECOMMENDATION_FEEDBACK WHERE USERNAME = ANY')) {
    const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
    const grouped = new Map();
    for (const fb of memTables.recommendation_feedback) {
      const k = fb.username.toLowerCase();
      if (!set.has(k)) continue;
      const prev = grouped.get(k);
      if (!prev || new Date(fb.created_at) > new Date(prev.last_feedback_at)) {
        grouped.set(k, { username: fb.username, last_feedback_at: fb.created_at });
      }
    }
    const rows = Array.from(grouped.values());
    return { rows, rowCount: rows.length };
  }

  // --- SPRINT 7: HEALTH PING, AUDIT LOGS & ANALYTICS (US31-US35) ---
  if (upper === 'SELECT 1 AS OK' || upper === 'SELECT 1') {
    return { rows: [{ ok: 1 }], rowCount: 1 };
  }

  if (upper.startsWith('INSERT INTO AUDIT_LOGS')) {
    const [
      actor_username,
      actor_role,
      action,
      target_type,
      target_id,
      status,
      ip_address,
      detailsRaw,
      createdAtRaw,
    ] = params;
    let details = {};
    if (typeof detailsRaw === 'string') {
      try { details = JSON.parse(detailsRaw); } catch { details = {}; }
    } else if (detailsRaw && typeof detailsRaw === 'object') {
      details = detailsRaw;
    }
    const row = {
      id: nextAuditLogId++,
      actor_username: String(actor_username || 'System'),
      actor_role: String(actor_role || 'System'),
      action: String(action || ''),
      target_type: String(target_type || ''),
      target_id: String(target_id ?? ''),
      status: String(status || 'SUCCESS'),
      ip_address: String(ip_address ?? ''),
      details,
      created_at: createdAtRaw ? new Date(createdAtRaw).toISOString() : new Date().toISOString(),
    };
    memTables.audit_logs.push(row);
    return { rows: [row], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM AUDIT_LOGS')) {
    const limit = params[0] !== undefined ? Number(params[0]) || 300 : 300;
    const rows = [...memTables.audit_logs]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id)
      .slice(0, limit);
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('DELETE FROM AUDIT_LOGS')) {
    if (upper.includes('CREATED_AT < $1')) {
      const cutoffMs = new Date(params[0]).getTime();
      const removed = memTables.audit_logs.filter((r) => new Date(r.created_at).getTime() < cutoffMs);
      memTables.audit_logs = memTables.audit_logs.filter((r) => new Date(r.created_at).getTime() >= cutoffMs);
      return { rows: removed.map((r) => ({ id: r.id })), rowCount: removed.length };
    }
    if (upper.includes('ACTOR_USERNAME = ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
      const before = memTables.audit_logs.length;
      memTables.audit_logs = memTables.audit_logs.filter((r) => !set.has(String(r.actor_username || '').toLowerCase()));
      return { rows: [], rowCount: before - memTables.audit_logs.length };
    }
    if (upper.includes('TARGET_ID = ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((t) => String(t).toLowerCase()));
      const before = memTables.audit_logs.length;
      memTables.audit_logs = memTables.audit_logs.filter((r) => !set.has(String(r.target_id || '').toLowerCase()));
      return { rows: [], rowCount: before - memTables.audit_logs.length };
    }
    return { rows: [], rowCount: 0 };
  }

  if (upper.startsWith('INSERT INTO ANALYTICS_EVENTS')) {
    const [username, event_type, course_code, metaRaw, createdAtRaw] = params;
    let metadata = {};
    if (typeof metaRaw === 'string') {
      try { metadata = JSON.parse(metaRaw); } catch { metadata = {}; }
    } else if (metaRaw && typeof metaRaw === 'object') {
      metadata = metaRaw;
    }
    const row = {
      id: nextAnalyticsEventId++,
      username: String(username || ''),
      event_type: String(event_type || ''),
      course_code: course_code ? String(course_code).toUpperCase().trim() : null,
      metadata,
      created_at: createdAtRaw ? new Date(createdAtRaw).toISOString() : new Date().toISOString(),
    };
    memTables.analytics_events.push(row);
    return { rows: [row], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM ANALYTICS_EVENTS')) {
    let rows = [...memTables.analytics_events];
    if (upper.includes('CREATED_AT >= $1') && params[0]) {
      const sinceMs = new Date(params[0]).getTime();
      rows = rows.filter((e) => new Date(e.created_at).getTime() >= sinceMs);
    }
    rows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id);
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('DELETE FROM ANALYTICS_EVENTS')) {
    if (upper.includes('CREATED_AT < $1')) {
      const cutoffMs = new Date(params[0]).getTime();
      const removed = memTables.analytics_events.filter((e) => new Date(e.created_at).getTime() < cutoffMs);
      memTables.analytics_events = memTables.analytics_events.filter((e) => new Date(e.created_at).getTime() >= cutoffMs);
      return { rows: removed.map((e) => ({ id: e.id })), rowCount: removed.length };
    }
    if (upper.includes('USERNAME = ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
      const before = memTables.analytics_events.length;
      memTables.analytics_events = memTables.analytics_events.filter((e) => !set.has(String(e.username || '').toLowerCase()));
      return { rows: [], rowCount: before - memTables.analytics_events.length };
    }
    return { rows: [], rowCount: 0 };
  }

  // Read-only table-wide helpers for Sprint 7 Analytics aggregation
  if (upper.startsWith('SELECT') && upper.includes('FROM GROUP_MEMBERS') && !upper.includes('WHERE')) {
    return { rows: [...memTables.group_members], rowCount: memTables.group_members.length };
  }

  if (upper.startsWith('SELECT USERNAME, CREATED_AT, UPDATED_AT FROM SESSIONS')) {
    const rows = memTables.sessions.map((s) => ({
      username: s.username,
      created_at: s.created_at,
      updated_at: s.updated_at,
    }));
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM USER_PRESENCE') && !upper.includes('WHERE')) {
    const rows = Array.from(memTables.user_presence.values());
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_SEMESTER_PLANS') && !upper.includes('WHERE')) {
    return { rows: [...memTables.student_semester_plans], rowCount: memTables.student_semester_plans.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM RECOMMENDATION_FEEDBACK') && !upper.includes('WHERE')) {
    return { rows: [...memTables.recommendation_feedback], rowCount: memTables.recommendation_feedback.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_DATA_CACHE') && !upper.includes('WHERE')) {
    const rows = Array.from(memTables.student_data_cache.values());
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM ADVISOR_MESSAGES') && !upper.includes('WHERE')) {
    return { rows: [...memTables.advisor_messages], rowCount: memTables.advisor_messages.length };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM GROUP_ANNOUNCEMENTS') && !upper.includes('WHERE')) {
    return { rows: [...memTables.group_announcements], rowCount: memTables.group_announcements.length };
  }

  // --- SPRINT 2: STUDENT TRANSCRIPT UPLOADS & ENTRIES (US9 & US10) ---
  if (upper.startsWith('INSERT INTO STUDENT_TRANSCRIPT_UPLOADS')) {
    const [username, filename, file_type, rows_count] = params;
    const row = {
      id: nextTranscriptUploadId++,
      username: String(username || ''),
      filename: String(filename || 'Transcript'),
      file_type: String(file_type || 'pdf'),
      rows_count: Number(rows_count) || 0,
      created_at: new Date().toISOString(),
    };
    memTables.student_transcript_uploads.push(row);
    return { rows: [row], rowCount: 1 };
  }

  if (upper.startsWith('UPDATE STUDENT_TRANSCRIPT_UPLOADS')) {
    const rowsCount = Number(params[0]) || 0;
    const targetId = Number(params[1]);
    const found = memTables.student_transcript_uploads.find((u) => Number(u.id) === targetId);
    if (found) found.rows_count = rowsCount;
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_TRANSCRIPT_UPLOADS')) {
    if (upper.includes('WHERE ID = $1')) {
      const targetId = Number(params[0]);
      const targetUser = params[1] ? String(params[1]).toLowerCase() : null;
      const found = memTables.student_transcript_uploads.find(
        (u) => Number(u.id) === targetId && (!targetUser || u.username.toLowerCase() === targetUser)
      );
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (upper.includes('USERNAME = $1') || upper.includes('LOWER(USERNAME) = LOWER($1)')) {
      const uLower = String(params[0] || '').toLowerCase();
      const rows = memTables.student_transcript_uploads
        .filter((u) => u.username.toLowerCase() === uLower)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id);
      return { rows, rowCount: rows.length };
    }
    const rows = [...memTables.student_transcript_uploads].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id
    );
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('DELETE FROM STUDENT_TRANSCRIPT_UPLOADS')) {
    if (upper.includes('WHERE ID = $1')) {
      const targetId = Number(params[0]);
      const targetUser = params[1] ? String(params[1]).toLowerCase() : null;
      const removed = memTables.student_transcript_uploads.filter(
        (u) => Number(u.id) === targetId && (!targetUser || u.username.toLowerCase() === targetUser)
      );
      const removedIds = new Set(removed.map((u) => Number(u.id)));
      memTables.student_transcript_uploads = memTables.student_transcript_uploads.filter(
        (u) => !removedIds.has(Number(u.id))
      );
      if (removedIds.size > 0) {
        memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
          (e) => !removedIds.has(Number(e.upload_id))
        );
      }
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
      const removed = memTables.student_transcript_uploads.filter((u) => set.has(u.username.toLowerCase()));
      const removedIds = new Set(removed.map((u) => Number(u.id)));
      memTables.student_transcript_uploads = memTables.student_transcript_uploads.filter(
        (u) => !set.has(u.username.toLowerCase())
      );
      if (removedIds.size > 0) {
        memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
          (e) => !removedIds.has(Number(e.upload_id))
        );
      }
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('LIKE')) {
      const rawLike = params[0] || (norm.match(/LIKE\s+'([^']+)'/i)?.[1] ?? '');
      const prefix = String(rawLike).toLowerCase().replace(/%$/, '');
      if (prefix) {
        const removed = memTables.student_transcript_uploads.filter((u) => u.username.toLowerCase().startsWith(prefix));
        const removedIds = new Set(removed.map((u) => Number(u.id)));
        memTables.student_transcript_uploads = memTables.student_transcript_uploads.filter(
          (u) => !u.username.toLowerCase().startsWith(prefix)
        );
        memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
          (e) => !removedIds.has(Number(e.upload_id)) && !e.username.toLowerCase().startsWith(prefix)
        );
        return { rows: removed, rowCount: removed.length };
      }
    }
    if (params[0]) {
      const uLower = String(params[0]).toLowerCase();
      const removed = memTables.student_transcript_uploads.filter((u) => u.username.toLowerCase() === uLower);
      const removedIds = new Set(removed.map((u) => Number(u.id)));
      memTables.student_transcript_uploads = memTables.student_transcript_uploads.filter(
        (u) => u.username.toLowerCase() !== uLower
      );
      memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
        (e) => !removedIds.has(Number(e.upload_id))
      );
      return { rows: removed, rowCount: removed.length };
    }
    return { rows: [], rowCount: 0 };
  }

  if (upper.startsWith('INSERT INTO STUDENT_TRANSCRIPT_ENTRIES')) {
    const [username, course_code, course_name, ectsRaw, grade, semesterRaw, source, uploadIdRaw] = params;
    const cleanUser = String(username || '').trim();
    const cleanCode = String(course_code || '').toUpperCase().trim();
    const cleanName = String(course_name || cleanCode).trim();
    const parsedEcts = ectsRaw !== undefined && ectsRaw !== null ? Number(ectsRaw) : 5;
    const ects = Number.isFinite(parsedEcts) ? parsedEcts : 5;
    const cleanGrade = String(grade || '').toUpperCase().trim();
    const semester = Number(semesterRaw) || 1;
    const cleanSource = String(source || 'manual').trim();
    const upload_id = uploadIdRaw !== undefined && uploadIdRaw !== null ? Number(uploadIdRaw) : null;
    const nowIso = new Date().toISOString();

    const existingIdx = memTables.student_transcript_entries.findIndex(
      (e) =>
        e.username.toLowerCase() === cleanUser.toLowerCase() &&
        e.course_code.toUpperCase() === cleanCode &&
        Number(e.semester) === semester
    );

    if (existingIdx >= 0) {
      if (!upper.includes('ON CONFLICT')) {
        throw Object.assign(
          new Error('duplicate key value violates unique constraint "student_transcript_entries_username_course_code_semester_key"'),
          { code: '23505' }
        );
      }
      if (upper.includes('DO NOTHING')) {
        return { rows: [], rowCount: 0 };
      }
      memTables.student_transcript_entries[existingIdx] = {
        ...memTables.student_transcript_entries[existingIdx],
        course_code: cleanCode,
        course_name: cleanName,
        ects,
        grade: cleanGrade,
        source: cleanSource,
        upload_id,
        updated_at: nowIso,
      };
      return { rows: [memTables.student_transcript_entries[existingIdx]], rowCount: 1 };
    }

    const entry = {
      id: nextTranscriptEntryId++,
      username: cleanUser,
      course_code: cleanCode,
      course_name: cleanName,
      ects,
      grade: cleanGrade,
      semester,
      source: cleanSource,
      upload_id,
      created_at: nowIso,
      updated_at: nowIso,
    };
    memTables.student_transcript_entries.push(entry);
    return { rows: [entry], rowCount: 1 };
  }

  if (upper.startsWith('SELECT') && upper.includes('FROM STUDENT_TRANSCRIPT_ENTRIES')) {
    if (upper.includes('ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
      const rows = memTables.student_transcript_entries
        .filter((e) => set.has(e.username.toLowerCase()))
        .sort((a, b) => Number(a.semester) - Number(b.semester) || a.course_code.localeCompare(b.course_code) || a.id - b.id);
      return { rows, rowCount: rows.length };
    }
    if (upper.includes('WHERE ID = $1')) {
      const targetId = Number(params[0]);
      const targetUser = params[1] ? String(params[1]).toLowerCase() : null;
      const found = memTables.student_transcript_entries.find(
        (e) => Number(e.id) === targetId && (!targetUser || e.username.toLowerCase() === targetUser)
      );
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (upper.includes('USERNAME = $1') || upper.includes('LOWER(USERNAME) = LOWER($1)')) {
      const uLower = String(params[0] || '').toLowerCase();
      const rows = memTables.student_transcript_entries
        .filter((e) => e.username.toLowerCase() === uLower)
        .sort((a, b) => Number(a.semester) - Number(b.semester) || a.course_code.localeCompare(b.course_code) || a.id - b.id);
      return { rows, rowCount: rows.length };
    }
    const rows = [...memTables.student_transcript_entries].sort(
      (a, b) => Number(a.semester) - Number(b.semester) || a.id - b.id
    );
    return { rows, rowCount: rows.length };
  }

  if (upper.startsWith('DELETE FROM STUDENT_TRANSCRIPT_ENTRIES')) {
    if (upper.includes('WHERE ID = $1')) {
      const targetId = Number(params[0]);
      const targetUser = params[1] ? String(params[1]).toLowerCase() : null;
      const removed = memTables.student_transcript_entries.filter(
        (e) => Number(e.id) === targetId && (!targetUser || e.username.toLowerCase() === targetUser)
      );
      const removedIds = new Set(removed.map((e) => Number(e.id)));
      memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
        (e) => !removedIds.has(Number(e.id))
      );
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('UPLOAD_ID = $1')) {
      const targetUploadId = Number(params[0]);
      const targetUser = params[1] ? String(params[1]).toLowerCase() : null;
      const removed = memTables.student_transcript_entries.filter(
        (e) => Number(e.upload_id) === targetUploadId && (!targetUser || e.username.toLowerCase() === targetUser)
      );
      const removedIds = new Set(removed.map((e) => Number(e.id)));
      memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
        (e) => !removedIds.has(Number(e.id))
      );
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('ANY')) {
      const set = new Set((Array.isArray(params[0]) ? params[0] : []).map((u) => String(u).toLowerCase()));
      const removed = memTables.student_transcript_entries.filter((e) => set.has(e.username.toLowerCase()));
      memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
        (e) => !set.has(e.username.toLowerCase())
      );
      return { rows: removed, rowCount: removed.length };
    }
    if (upper.includes('LIKE')) {
      const rawLike = params[0] || (norm.match(/LIKE\s+'([^']+)'/i)?.[1] ?? '');
      const prefix = String(rawLike).toLowerCase().replace(/%$/, '');
      if (prefix) {
        const removed = memTables.student_transcript_entries.filter((e) => e.username.toLowerCase().startsWith(prefix));
        memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
          (e) => !e.username.toLowerCase().startsWith(prefix)
        );
        return { rows: removed, rowCount: removed.length };
      }
    }
    if (params[0]) {
      const uLower = String(params[0]).toLowerCase();
      const removed = memTables.student_transcript_entries.filter((e) => e.username.toLowerCase() === uLower);
      memTables.student_transcript_entries = memTables.student_transcript_entries.filter(
        (e) => e.username.toLowerCase() !== uLower
      );
      return { rows: removed, rowCount: removed.length };
    }
    return { rows: [], rowCount: 0 };
  }

  // --- GENERAL DELETE ---
  if (upper.includes('DELETE FROM STUDENT_GROUPS WHERE NAME LIKE')) {
    memTables.student_groups = memTables.student_groups.filter((g) => !g.name.toUpperCase().startsWith('TEST-'));
    return { rows: [], rowCount: 1 };
  }

  if (upper.includes('DELETE FROM GROUP_MEMBERS WHERE USERNAME LIKE')) {
    memTables.group_members = memTables.group_members.filter((m) => !m.username.toLowerCase().startsWith('test_'));
    return { rows: [], rowCount: 1 };
  }

  if (upper.includes('DELETE FROM USERS WHERE USERNAME LIKE')) {
    memTables.users = memTables.users.filter((u) => !u.username.toLowerCase().startsWith('test_'));
    return { rows: [], rowCount: 1 };
  }

  if (upper.startsWith('DELETE FROM')) {
    return { rows: [], rowCount: 1 };
  }

  // General fallback for any other query
  return { rows: [], rowCount: 0 };
}

const TRANSIENT_PG_CODES = new Set([
  '57P01', '57P02', '57P03',
  '08006', '08003', '08001',
  'ECONNRESET', 'ETIMEDOUT', 'EPIPE',
]);

function isTransientConnectionError(err) {
  if (!err) return false;
  if (err.code && TRANSIENT_PG_CODES.has(err.code)) return true;
  const msg = String(err.message || '');
  return (
    msg.includes('Connection terminated') ||
    msg.includes('connection error and is not queryable') ||
    msg.includes('Client was closed') ||
    msg.includes('ECONNRESET')
  );
}

const pool = {
  async query(sqlOrConfig, params) {
    if (useInMemory || !realPool) {
      const sql = typeof sqlOrConfig === 'string' ? sqlOrConfig : sqlOrConfig.text;
      const p = typeof sqlOrConfig === 'string' ? params : (sqlOrConfig.values || []);
      return handleMemQuery(sql, p);
    }
    try {
      return await realPool.query(sqlOrConfig, params);
    } catch (err) {
      if (isTransientConnectionError(err)) {
        console.warn(`[db] Transient PostgreSQL socket reset (${err.message}), retrying on fresh connection...`);
        return await realPool.query(sqlOrConfig, params);
      }
      throw err;
    }
  },
  async end() {
    if (realPool) {
      try {
        await realPool.end();
      } catch {}
    }
  },
  on(...args) {
    if (realPool) {
      return realPool.on(...args);
    }
  }
};

let initDbPromise = null;

export async function initDb() {
  if (useInMemory || !realPool) {
    console.log('[db] Running with resilient in-memory database store.');
    return;
  }
  if (initDbPromise) {
    return initDbPromise;
  }

  initDbPromise = (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) UNIQUE NOT NULL,
          password_hash VARCHAR(255),
          display_name VARCHAR(255),
          avatar_url TEXT,
          role VARCHAR(50) DEFAULT 'Student',
          is_blocked BOOLEAN DEFAULT false,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

        CREATE TABLE IF NOT EXISTS sessions (
          id VARCHAR(64) PRIMARY KEY,
          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          username VARCHAR(255) NOT NULL,
          role VARCHAR(50) NOT NULL,
          status VARCHAR(50) NOT NULL,
          sdu_jar JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          expires_at TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '7 days')
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_username ON sessions(username);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

        CREATE TABLE IF NOT EXISTS student_data_cache (
          username VARCHAR(255) PRIMARY KEY,
          term VARCHAR(100),
          is_approved BOOLEAN DEFAULT false,
          track JSONB,
          prog_track VARCHAR(50),
          approved_courses JSONB DEFAULT '[]'::jsonb,
          basket_schedule JSONB DEFAULT '[]'::jsonb,
          cached_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS curriculum_cache (
          track_id VARCHAR(255) PRIMARY KEY,
          curriculum JSONB NOT NULL,
          sections_defaults JSONB,
          cached_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        ALTER TABLE curriculum_cache ALTER COLUMN track_id TYPE VARCHAR(255);

        CREATE TABLE IF NOT EXISTS course_sections_cache (
          cache_key VARCHAR(255) PRIMARY KEY,
          data JSONB NOT NULL,
          cached_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS prerequisites (
          id SERIAL PRIMARY KEY,
          course_code VARCHAR(32) NOT NULL,
          prereq_code VARCHAR(32) NOT NULL,
          min_grade VARCHAR(8) DEFAULT 'D',
          type VARCHAR(16) DEFAULT 'prerequisite',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE(course_code, prereq_code)
        );
        CREATE INDEX IF NOT EXISTS idx_prereq_course ON prerequisites(course_code);

        CREATE TABLE IF NOT EXISTS student_groups (
          id SERIAL PRIMARY KEY,
          name VARCHAR(100) UNIQUE NOT NULL,
          program VARCHAR(255) NOT NULL,
          study_year INTEGER NOT NULL DEFAULT 1,
          advisor_username VARCHAR(255) REFERENCES users(username) ON DELETE SET NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS group_members (
          id SERIAL PRIMARY KEY,
          group_id INTEGER REFERENCES student_groups(id) ON DELETE CASCADE,
          username VARCHAR(255) UNIQUE NOT NULL,
          enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON group_members(group_id);
        CREATE INDEX IF NOT EXISTS idx_group_members_username ON group_members(username);

        CREATE TABLE IF NOT EXISTS course_catalog (
          code VARCHAR(50) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          ects INT NOT NULL DEFAULT 5,
          description TEXT,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        ALTER TABLE course_catalog ADD COLUMN IF NOT EXISTS description TEXT;

        CREATE TABLE IF NOT EXISTS program_curriculums (
          id SERIAL PRIMARY KEY,
          program VARCHAR(255) NOT NULL,
          academic_year INT NOT NULL,
          version_title VARCHAR(255) NOT NULL,
          is_published BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_curriculums_lookup ON program_curriculums(program, academic_year, is_published);

        CREATE TABLE IF NOT EXISTS program_curriculum_courses (
          id SERIAL PRIMARY KEY,
          curriculum_id INT NOT NULL REFERENCES program_curriculums(id) ON DELETE CASCADE,
          semester INT NOT NULL,
          course_code VARCHAR(50) NOT NULL,
          course_name VARCHAR(255) NOT NULL,
          ects INT NOT NULL DEFAULT 5,
          course_type VARCHAR(50) NOT NULL DEFAULT 'Mandatory'
        );
        CREATE INDEX IF NOT EXISTS idx_curr_courses_curriculum ON program_curriculum_courses(curriculum_id);

        CREATE TABLE IF NOT EXISTS user_curriculums (
          username VARCHAR(255) NOT NULL REFERENCES users(username) ON DELETE CASCADE,
          curriculum_id INT NOT NULL REFERENCES program_curriculums(id) ON DELETE CASCADE,
          assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          PRIMARY KEY (username, curriculum_id)
        );
        CREATE INDEX IF NOT EXISTS idx_user_curriculums_curr_id ON user_curriculums(curriculum_id);

        CREATE TABLE IF NOT EXISTS recommendation_feedback (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          course_code VARCHAR(50) NOT NULL,
          is_interested BOOLEAN NOT NULL,
          target_semester INT,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE(username, course_code)
        );
        CREATE INDEX IF NOT EXISTS idx_rec_feedback_user ON recommendation_feedback(username);

        CREATE TABLE IF NOT EXISTS recommendation_configs (
          id SERIAL PRIMARY KEY,
          version INT NOT NULL,
          min_ects INT NOT NULL DEFAULT 20,
          max_ects INT NOT NULL DEFAULT 21,
          gpa_weight NUMERIC(4,2) NOT NULL DEFAULT 1.0,
          retake_weight NUMERIC(4,2) NOT NULL DEFAULT 2.0,
          interest_weight NUMERIC(4,2) NOT NULL DEFAULT 1.5,
          disabled_programs JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_by VARCHAR(255) DEFAULT 'System',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          is_active BOOLEAN NOT NULL DEFAULT TRUE
        );
        CREATE INDEX IF NOT EXISTS idx_rec_configs_active ON recommendation_configs(is_active);

        CREATE TABLE IF NOT EXISTS student_semester_plans (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          target_semester INT NOT NULL,
          courses JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_ects INT NOT NULL DEFAULT 0,
          is_approved BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE(username, target_semester)
        );
        CREATE INDEX IF NOT EXISTS idx_student_plans_user ON student_semester_plans(username);

        CREATE TABLE IF NOT EXISTS ai_chat_messages (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          sender VARCHAR(50) NOT NULL,
          content TEXT NOT NULL,
          metadata JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE ai_chat_messages ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

        CREATE TABLE IF NOT EXISTS ai_guardrail_configs (
          id SERIAL PRIMARY KEY,
          version INTEGER NOT NULL,
          blocked_categories JSONB NOT NULL DEFAULT '["politics","medical","legal","personal"]'::jsonb,
          custom_blocked_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
          refusal_message_en TEXT NOT NULL,
          refusal_message_ru TEXT NOT NULL,
          disclaimer_text TEXT NOT NULL,
          official_deadlines JSONB NOT NULL DEFAULT '{}'::jsonb,
          redact_sensitive_data BOOLEAN NOT NULL DEFAULT true,
          updated_by VARCHAR(255) DEFAULT 'Administrator',
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS ai_chat_log_reviews (
          id SERIAL PRIMARY KEY,
          message_id INTEGER UNIQUE NOT NULL REFERENCES ai_chat_messages(id) ON DELETE CASCADE,
          status VARCHAR(20) NOT NULL,
          comment TEXT DEFAULT '',
          reviewed_by VARCHAR(255) DEFAULT 'Administrator',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS user_presence (
          username VARCHAR(255) PRIMARY KEY,
          last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          is_online BOOLEAN NOT NULL DEFAULT TRUE,
          office_hours VARCHAR(255) DEFAULT '',
          response_time_note VARCHAR(255) DEFAULT '',
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS advisor_messages (
          id SERIAL PRIMARY KEY,
          student_username VARCHAR(255) NOT NULL,
          advisor_username VARCHAR(255) NOT NULL,
          group_id INTEGER REFERENCES student_groups(id) ON DELETE SET NULL,
          sender_username VARCHAR(255) NOT NULL,
          content TEXT NOT NULL,
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          read_at TIMESTAMP WITH TIME ZONE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_adv_msg_dialog ON advisor_messages(student_username, advisor_username, created_at ASC);
        CREATE INDEX IF NOT EXISTS idx_adv_msg_advisor_unread ON advisor_messages(advisor_username, is_read, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_adv_msg_student_unread ON advisor_messages(student_username, is_read, created_at DESC);

        CREATE TABLE IF NOT EXISTS group_announcements (
          id SERIAL PRIMARY KEY,
          group_id INTEGER NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
          advisor_username VARCHAR(255) NOT NULL,
          content TEXT NOT NULL,
          recipient_usernames JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_grp_ann_group ON group_announcements(group_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS group_announcement_reads (
          announcement_id INTEGER NOT NULL REFERENCES group_announcements(id) ON DELETE CASCADE,
          student_username VARCHAR(255) NOT NULL,
          read_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          PRIMARY KEY (announcement_id, student_username)
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id SERIAL PRIMARY KEY,
          actor_username VARCHAR(255) NOT NULL,
          actor_role VARCHAR(50) DEFAULT 'System',
          action VARCHAR(100) NOT NULL,
          target_type VARCHAR(100) NOT NULL,
          target_id VARCHAR(255) DEFAULT '',
          status VARCHAR(30) NOT NULL DEFAULT 'SUCCESS',
          ip_address VARCHAR(100) DEFAULT '',
          details JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_username, created_at DESC);

        CREATE TABLE IF NOT EXISTS analytics_events (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          event_type VARCHAR(64) NOT NULL,
          course_code VARCHAR(50),
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_analytics_events_user_day ON analytics_events(username, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_analytics_events_course ON analytics_events(course_code) WHERE course_code IS NOT NULL;

        INSERT INTO recommendation_configs (version, min_ects, max_ects, gpa_weight, retake_weight, interest_weight, disabled_programs, created_by, is_active)
        SELECT 1, 20, 21, 1.0, 2.0, 1.5, '[]'::jsonb, 'System', true
        WHERE NOT EXISTS (SELECT 1 FROM recommendation_configs);

        INSERT INTO course_catalog (code, name, ects, description)
        VALUES
          ('CSS 105', 'Fundamentals of Programming', 5, 'Introduces programming fundamentals, algorithmic thinking, core data types, control flow, and structured coding.'),
          ('CSS 108', 'Programming Technologies and Educational Practice', 5, 'Covers object-oriented programming, software modularity, practical labs, and foundational development workflows.'),
          ('CSS 215', 'Introduction to Algorithms', 5, 'Covers core data structures, asymptotic complexity analysis, graph traversal, sorting, and dynamic programming.'),
          ('CSS 217', 'Software Architecture and Design Patterns', 5, 'Examines layered software architectures, SOLID principles, and creational, structural, and behavioral design patterns.'),
          ('CSS 280', 'Industrial Practice 1', 2, 'Supervised introductory industry internship focused on real-world IT team workflows and production tooling.'),
          ('CSS 331', 'Operating Systems', 5, 'Covers OS architecture including processes, threads, CPU scheduling, synchronization, memory management, and file systems.'),
          ('CSS 410', 'Research Tools and Methods', 5, 'Introduces academic research methodology, literature review, experimental evaluation, and scientific writing in IT.'),
          ('CSS 483', 'Industrial Practice 2', 5, 'Intermediate applied internship in enterprise software engineering, analytics, or information systems operations.'),
          ('INF 106', 'Information and Communication Technologies', 5, 'Covers digital infrastructure, computer systems, networking fundamentals, cloud tools, and cybersecurity basics.'),
          ('INF 202', 'Database Management Systems 1', 5, 'Covers relational data modeling, ER diagrams, SQL querying, normalization, indexing, and ACID transaction control.'),
          ('INF 203', 'Information Security', 5, 'Covers information security principles, cryptography, authentication, access control, threat modeling, and OWASP defenses.'),
          ('INF 208', 'Business in Information Systems', 5, 'Explores enterprise business processes, ERP/CRM systems, digital transformation, and IT value alignment.'),
          ('INF 211', 'Educational Practice 2', 1, 'Hands-on academic practice applying information systems modeling and software implementation techniques.'),
          ('INF 228', 'UX/UI Design', 5, 'Covers user research, wireframing, design systems, interactive prototyping, accessibility, and usability testing.'),
          ('INF 313', 'Computer Networks 1', 5, 'Covers OSI/TCP-IP models, Ethernet, IP addressing, routing, transport protocols, DNS, and HTTP diagnostics.'),
          ('INF 329', 'Fundamentals of Information Systems', 3, 'Introduces information systems lifecycle, organizational decision support, requirements engineering, and system analysis.'),
          ('INF 369', 'Data Visualization and Storytelling', 5, 'Covers visual encoding, exploratory dashboards, analytical charts, and executive data storytelling techniques.'),
          ('INF 381', 'Project Management Information System', 5, 'Covers IT project scope, Agile/Waterfall planning, requirements specification, testing QA, risk tracking, and delivery.'),
          ('INF 391', 'Management in IT Ops', 5, 'Covers IT service management, observability, incident response, SLAs, deployment automation, and cloud operations.'),
          ('INF 395', 'Advanced Project for Information Systems', 5, 'Team-based full-stack information systems capstone integrating architecture, database design, and live deployment.'),
          ('INF 420', 'Senior Project', 10, 'Comprehensive final-year engineering project demonstrating independent design, implementation, and empirical validation.'),
          ('INF 459', 'Startups Theory', 6, 'Covers technology entrepreneurship, customer discovery, MVP validation, unit economics, and venture pitching.'),
          ('MAT 137', 'Mathematics for Information Systems 1', 5, 'Covers limits, continuity, single-variable differentiation, optimization, and applied mathematical analysis.'),
          ('MAT 138', 'Mathematics for Information Systems 2', 5, 'Covers integral calculus, series, multivariable functions, and analytical techniques for computing.'),
          ('MAT 151', 'Linear Algebra', 5, 'Covers vector spaces, matrices, systems of linear equations, determinants, eigenvalues, and linear transformations.'),
          ('MAT 156', 'Discrete Mathematics', 5, 'Covers propositional logic, set theory, combinatorics, relations, graph theory, and mathematical induction.'),
          ('MAT 251', 'Probability and Mathematical Statistics', 5, 'Covers probability distributions, random variables, estimation, hypothesis testing, and regression modeling.'),
          ('MDE 151', 'Module of Social and Political Knowledge (Political Science)', 2, 'Examines political institutions, governance models, public policy, and civic participation.'),
          ('MDE 152', 'Module of Social and Political Knowledge (Sociology)', 2, 'Covers social structures, institutions, stratification, cultural dynamics, and sociological research methods.'),
          ('MDE 153', 'Module of Social and Political Knowledge (Cultural Studies)', 2, 'Explores cultural heritage, global civilizations, intercultural communication, and modern cultural processes.'),
          ('MDE 154', 'Module of Social and Political Knowledge (Psychology)', 2, 'Introduces cognitive psychology, interpersonal communication, teamwork, stress resilience, and personal development.'),
          ('MDE 160', 'Community Engagement and Value-Based Society 1', 0, 'Civic engagement module promoting ethical leadership, volunteering, and social responsibility.'),
          ('MDE 162', 'Law', 5, 'Covers constitutional, civil, labor, and digital law fundamentals relevant to technology professionals.'),
          ('MDE 170', 'Community Engagement and Value-Based Society 2', 0, 'Continuation of civic leadership and community-oriented project participation.'),
          ('MDE 171', 'History of Kazakhstan', 5, 'Covers key historical periods, cultural heritage, and modern statehood development of Kazakhstan.'),
          ('MDE 172', 'Philosophy', 5, 'Examines philosophical traditions, epistemology, logic, ethics, and critical reasoning.'),
          ('MDE 291', 'Physical Education 1', 2, 'Foundational university physical fitness, athletic training, and healthy lifestyle practice.'),
          ('MDE 292', 'Physical Education 2', 2, 'Continued physical conditioning, team sports, and personal wellness training.'),
          ('MDE 293', 'Physical Education 3', 2, 'Intermediate physical training focused on endurance, coordination, and sports electives.'),
          ('MDE 294', 'Physical Education 4', 2, 'Final semester of structured university physical education and wellness practice.')
        ON CONFLICT (code) DO UPDATE SET
          description = COALESCE(course_catalog.description, EXCLUDED.description);

        CREATE TABLE IF NOT EXISTS student_transcript_uploads (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          filename VARCHAR(255) NOT NULL,
          file_type VARCHAR(32) NOT NULL DEFAULT 'pdf',
          rows_count INT NOT NULL DEFAULT 0,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_transcript_uploads_user ON student_transcript_uploads(username, created_at DESC);

        CREATE TABLE IF NOT EXISTS student_transcript_entries (
          id SERIAL PRIMARY KEY,
          username VARCHAR(255) NOT NULL,
          course_code VARCHAR(50) NOT NULL,
          course_name VARCHAR(255) NOT NULL,
          ects NUMERIC(4,1) NOT NULL DEFAULT 5,
          grade VARCHAR(8) NOT NULL,
          semester INT NOT NULL DEFAULT 1,
          source VARCHAR(20) NOT NULL DEFAULT 'manual',
          upload_id INT REFERENCES student_transcript_uploads(id) ON DELETE CASCADE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE(username, course_code, semester)
        );
        CREATE INDEX IF NOT EXISTS idx_transcript_entries_user ON student_transcript_entries(username, semester ASC);

        INSERT INTO prerequisites (course_code, prereq_code, min_grade, type)
        SELECT v.course_code, v.prereq_code, v.min_grade, v.type
        FROM (VALUES
          ('CSS 108', 'CSS 105', 'D', 'prerequisite'),
          ('CSS 215', 'CSS 108', 'D', 'prerequisite'),
          ('CSS 217', 'CSS 108', 'D', 'prerequisite'),
          ('CSS 331', 'CSS 215', 'D', 'prerequisite'),
          ('INF 202', 'CSS 108', 'D', 'prerequisite'),
          ('INF 203', 'CSS 215', 'D', 'prerequisite'),
          ('INF 313', 'CSS 108', 'D', 'prerequisite'),
          ('INF 381', 'INF 202', 'D', 'prerequisite'),
          ('INF 395', 'INF 381', 'D', 'prerequisite'),
          ('INF 420', 'INF 395', 'D', 'prerequisite'),
          ('MAT 138', 'MAT 137', 'D', 'prerequisite'),
          ('MAT 251', 'MAT 138', 'D', 'prerequisite'),
          ('MDE 292', 'MDE 291', 'D', 'prerequisite'),
          ('MDE 293', 'MDE 292', 'D', 'prerequisite'),
          ('MDE 294', 'MDE 293', 'D', 'prerequisite')
        ) AS v(course_code, prereq_code, min_grade, type)
        WHERE NOT EXISTS (
          SELECT 1 FROM prerequisites
          WHERE course_code IN ('CSS 108', 'CSS 215', 'INF 202', 'INF 381')
          LIMIT 1
        )
        AND NOT EXISTS (
          SELECT 1 FROM audit_logs WHERE action = 'PREREQUISITE_DELETED' LIMIT 1
        )
        ON CONFLICT (course_code, prereq_code) DO NOTHING;

        -- Relational integrity: ensure physical FOREIGN KEY constraints exist across user & catalog tables
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_group_members_username') THEN
            ALTER TABLE group_members
              ADD CONSTRAINT fk_group_members_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_advisor_messages_student') THEN
            ALTER TABLE advisor_messages
              ADD CONSTRAINT fk_advisor_messages_student
              FOREIGN KEY (student_username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_advisor_messages_advisor') THEN
            ALTER TABLE advisor_messages
              ADD CONSTRAINT fk_advisor_messages_advisor
              FOREIGN KEY (advisor_username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_advisor_messages_sender') THEN
            ALTER TABLE advisor_messages
              ADD CONSTRAINT fk_advisor_messages_sender
              FOREIGN KEY (sender_username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_group_announcements_advisor') THEN
            ALTER TABLE group_announcements
              ADD CONSTRAINT fk_group_announcements_advisor
              FOREIGN KEY (advisor_username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_group_announcement_reads_student') THEN
            ALTER TABLE group_announcement_reads
              ADD CONSTRAINT fk_group_announcement_reads_student
              FOREIGN KEY (student_username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_ai_chat_messages_username') THEN
            ALTER TABLE ai_chat_messages
              ADD CONSTRAINT fk_ai_chat_messages_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_semester_plans_username') THEN
            ALTER TABLE student_semester_plans
              ADD CONSTRAINT fk_student_semester_plans_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_transcript_uploads_username') THEN
            ALTER TABLE student_transcript_uploads
              ADD CONSTRAINT fk_student_transcript_uploads_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_transcript_entries_username') THEN
            ALTER TABLE student_transcript_entries
              ADD CONSTRAINT fk_student_transcript_entries_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_data_cache_username') THEN
            ALTER TABLE student_data_cache
              ADD CONSTRAINT fk_student_data_cache_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_presence_username') THEN
            ALTER TABLE user_presence
              ADD CONSTRAINT fk_user_presence_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_recommendation_feedback_username') THEN
            ALTER TABLE recommendation_feedback
              ADD CONSTRAINT fk_recommendation_feedback_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_analytics_events_username') THEN
            ALTER TABLE analytics_events
              ADD CONSTRAINT fk_analytics_events_username
              FOREIGN KEY (username) REFERENCES users(username) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_prerequisites_course_code') THEN
            ALTER TABLE prerequisites
              ADD CONSTRAINT fk_prerequisites_course_code
              FOREIGN KEY (course_code) REFERENCES course_catalog(code) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;

          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_prerequisites_prereq_code') THEN
            ALTER TABLE prerequisites
              ADD CONSTRAINT fk_prerequisites_prereq_code
              FOREIGN KEY (prereq_code) REFERENCES course_catalog(code) ON UPDATE CASCADE ON DELETE CASCADE;
          END IF;
        END $$;
      `);
      console.log('Database initialized with sessions, caching & AI assistant tables.');
    } catch (err) {
      initDbPromise = null;
      console.error('[db init error]', err.message);
    }
  })();

  return initDbPromise;
}

export { pool };
