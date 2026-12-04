import { userRepository } from '../repositories/user.repository.mjs';
import { sessionRepository } from '../repositories/session.repository.mjs';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { groupRepository } from '../repositories/group.repository.mjs';
import { transcriptRepository } from '../repositories/transcript.repository.mjs';
import { planRepository } from '../repositories/plan.repository.mjs';
import { presenceRepository } from '../repositories/presence.repository.mjs';
import { messagesRepository } from '../repositories/messages.repository.mjs';
import { chatRepository } from '../repositories/chat.repository.mjs';
import { analyticsRepository } from '../repositories/analytics.repository.mjs';
import { auditService, extractRequestIp } from './audit.service.mjs';
import { HttpError } from '../errors/http-error.mjs';

export const DEMO_TRACK_ID = 'DEMO-IS-2024';
export const DEMO_GROUP_NAME = 'DEMO-IS-24';
export const DEMO_TERM = '2026 - 2027 Fall';

export const DEMO_PERSONAS = Object.freeze({
  Student: Object.freeze({
    username: 'demo_student',
    displayName: 'Aruzhan Saparova (Demo)',
    role: 'Student',
    program: 'Information Systems',
    studyYear: 2,
  }),
  Advisor: Object.freeze({
    username: 'demo_advisor',
    displayName: 'Dr. Timur Kassymov (Demo)',
    role: 'Advisor',
    program: 'Information Systems',
    studyYear: 2,
  }),
  Administrator: Object.freeze({
    username: 'demo_admin',
    displayName: 'Registrar Admin (Demo)',
    role: 'Administrator',
    program: 'Information Systems',
    studyYear: 2,
  }),
});

export const DEMO_CLASSMATES = Object.freeze([
  Object.freeze({
    username: 'demo_student_2',
    displayName: 'Dias Nurlanov (Demo)',
    role: 'Student',
    gpa: 3.72,
  }),
  Object.freeze({
    username: 'demo_student_3',
    displayName: 'Madina Alimova (Demo)',
    role: 'Student',
    gpa: 3.18,
  }),
]);

function buildDemoCurriculum(variant = 'primary') {
  const isHighGpa = variant === 'classmate2';
  const isMidGpa = variant === 'classmate3';

  return {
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
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isMidGpa ? 'B' : 'A',
          },
          {
            code: 'MAT 137',
            name: 'Mathematics 1',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A-' : isMidGpa ? 'B-' : 'B+',
          },
          {
            code: 'MDE 162',
            name: 'Academic English 1',
            hours: { teor: 0, practice: 3 },
            credits: 2,
            ects: 3,
            status: 'passed',
            grade: 'A',
          },
          {
            code: 'HIST 101',
            name: 'History of Kazakhstan',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isMidGpa ? 'B+' : 'A-',
          },
        ],
      },
      {
        no: 2,
        courses: [
          {
            code: 'CSS 108',
            name: 'Programming Technologies',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A' : isMidGpa ? 'B' : 'A-',
          },
          {
            code: 'MAT 138',
            name: 'Mathematics 2',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: variant === 'primary' ? 'failed' : 'passed',
            grade: variant === 'primary' ? 'F' : isHighGpa ? 'B+' : 'C+',
            sectionsParams: { dk: 'MAT 138', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MDE 171',
            name: 'Academic English 2',
            hours: { teor: 0, practice: 3 },
            credits: 2,
            ects: 3,
            status: 'passed',
            grade: 'A-',
          },
          {
            code: 'MDE 291',
            name: 'Philosophy',
            hours: { teor: 2, practice: 1 },
            credits: 2,
            ects: 3,
            status: 'passed',
            grade: 'B+',
          },
        ],
      },
      {
        no: 3,
        courses: [
          {
            code: 'CSS 215',
            name: 'Data Structures & Algorithms',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'taken',
            grade: 'IP',
            sectionsParams: { dk: 'CSS 215', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 280',
            name: 'Web Development Basics',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'taken',
            grade: 'IP',
            sectionsParams: { dk: 'CSS 280', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 216',
            name: 'Mobile Application Development',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 216', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MDE 292',
            name: 'Sociology & Social Science',
            hours: { teor: 2, practice: 1 },
            credits: 2,
            ects: 3,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'MDE 292', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
        ],
      },
      {
        no: 4,
        courses: [
          {
            code: 'CSS 305',
            name: 'Database Systems',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 305', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 318',
            name: 'Computer Networks',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 318', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 311',
            name: 'Operating Systems',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 311', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
        ],
      },
      {
        no: 5,
        courses: [
          {
            code: 'INF 376',
            name: 'Information Security',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 376', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 320',
            name: 'Software Engineering',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 320', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
        ],
      },
      {
        no: 6,
        courses: [
          {
            code: 'CSS 405',
            name: 'Artificial Intelligence',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            isElective: true,
            type: 'Elective',
            sectionsParams: { dk: 'CSS 405', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 451',
            name: 'Cloud Computing & DevOps',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            isElective: true,
            type: 'Elective',
            sectionsParams: { dk: 'INF 451', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
        ],
      },
    ],
  };
}

function buildDemoStudentMe(persona, gpa = 3.45) {
  return {
    authenticated: true,
    term: DEMO_TERM,
    isApproved: true,
    user: {
      username: persona.username,
      name: persona.displayName,
      program: '2024-Information Systems (EN)',
      granted: 30,
      used: 10,
      left: 20,
    },
    track: {
      id: DEMO_TRACK_ID,
      name: 'Main Track',
      gpa,
    },
    progTrack: 'IS',
    approved: [
      {
        code: 'CSS 215',
        name: 'Data Structures & Algorithms',
        credits: 3,
        ects: 5,
        hours: '2 + 1',
        normalSection: '01-N',
        normalTeacher: 'Dr. Arman K.',
        practiceSection: '01-P',
        practiceTeacher: 'TA Dana B.',
        status: 'Approved',
      },
      {
        code: 'CSS 280',
        name: 'Web Development Basics',
        credits: 3,
        ects: 5,
        hours: '2 + 1',
        normalSection: '01-N',
        normalTeacher: 'Prof. Elena M.',
        practiceSection: '02-P',
        practiceTeacher: 'TA Nurlan T.',
        status: 'Approved',
      },
    ],
    schedule: [
      {
        code: 'CSS 215',
        kind: 'N',
        section: '01-N',
        teacher: 'Dr. Arman K.',
        slots: [
          { day: 1, time: '09:30' },
          { day: 3, time: '09:30' },
        ],
      },
      {
        code: 'CSS 215',
        kind: 'P',
        section: '01-P',
        teacher: 'TA Dana B.',
        slots: [{ day: 5, time: '11:30' }],
      },
      {
        code: 'CSS 280',
        kind: 'N',
        section: '01-N',
        teacher: 'Prof. Elena M.',
        slots: [
          { day: 2, time: '11:30' },
          { day: 4, time: '11:30' },
        ],
      },
    ],
  };
}

function normalizeDemoSection(courseCode, sec) {
  let quota = 30;
  let enrolled = 18;
  if (typeof sec.quota === 'string' && sec.quota.includes('/')) {
    const [enr, cap] = sec.quota.split('/').map((n) => Number(n.trim()));
    if (Number.isFinite(enr)) enrolled = enr;
    if (Number.isFinite(cap)) quota = cap;
  } else {
    if (Number.isFinite(Number(sec.quota))) quota = Number(sec.quota);
    if (Number.isFinite(Number(sec.enrolled))) enrolled = Number(sec.enrolled);
  }
  const reserved = Number(sec.reserved) || 0;
  const seatsLeft = Math.max(0, quota - enrolled - reserved);
  return {
    ...sec,
    courseCode,
    year: 2026,
    term: 1,
    message: sec.message || '',
    quota,
    enrolled,
    reserved,
    seatsLeft,
    isAvailable: sec.isAvailable !== undefined ? Boolean(sec.isAvailable) : seatsLeft > 0,
    isScheduled: true,
    practiceIds: Array.isArray(sec.practiceIds) ? sec.practiceIds : [],
    labIds: Array.isArray(sec.labIds) ? sec.labIds : [],
  };
}

function buildDemoSectionsCatalog() {
  const rawCatalog = {
    'CSS 215': {
      course: {
        raw: 'CSS 215 - Data Structures & Algorithms [ 2 + 1 ] / 5 ects',
        code: 'CSS 215',
        name: 'Data Structures & Algorithms',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_215_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Arman K.',
          quota: '24 / 30',
          practiceIds: ['demo_215_p1', 'demo_215_p2'],
          schedule: [
            { day: 1, time: '09:30' },
            { day: 3, time: '09:30' },
          ],
        },
        {
          id: 'demo_215_n2',
          kind: 'N',
          section: '02-N',
          teacher: 'Prof. Yerlan T.',
          quota: '19 / 30',
          practiceIds: ['demo_215_p2'],
          schedule: [
            { day: 2, time: '14:30' },
            { day: 4, time: '14:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_215_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Dana B.',
          quota: '18 / 25',
          schedule: [{ day: 5, time: '11:30' }],
        },
        {
          id: 'demo_215_p2',
          kind: 'P',
          section: '02-P',
          teacher: 'TA Alibek S.',
          quota: '14 / 25',
          schedule: [{ day: 5, time: '14:30' }],
        },
      ],
      lab: [],
    },
    'CSS 216': {
      course: {
        raw: 'CSS 216 - Mobile Application Development [ 2 + 1 ] / 5 ects',
        code: 'CSS 216',
        name: 'Mobile Application Development',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_216_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Sanzhar D.',
          quota: '21 / 30',
          practiceIds: ['demo_216_p1'],
          schedule: [
            { day: 1, time: '13:30' },
            { day: 3, time: '13:30' },
          ],
        },
        {
          id: 'demo_216_n2',
          kind: 'N',
          section: '02-N',
          teacher: 'Prof. Aigerim N.',
          quota: '15 / 30',
          practiceIds: ['demo_216_p1'],
          // Deliberately overlaps Monday 09:30 with CSS 215 in basket for conflict demos
          schedule: [
            { day: 1, time: '09:30' },
            { day: 3, time: '15:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_216_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Timur M.',
          quota: '16 / 25',
          schedule: [{ day: 4, time: '15:30' }],
        },
      ],
      lab: [],
    },
    'CSS 305': {
      course: {
        raw: 'CSS 305 - Database Systems [ 2 + 1 ] / 5 ects',
        code: 'CSS 305',
        name: 'Database Systems',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_305_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Marat K.',
          quota: '22 / 30',
          practiceIds: ['demo_305_p1'],
          schedule: [
            { day: 2, time: '15:30' },
            { day: 4, time: '15:30' },
          ],
        },
        {
          id: 'demo_305_n2',
          kind: 'N',
          section: '02-N',
          teacher: 'Dr. Marat K.',
          quota: '12 / 30',
          practiceIds: ['demo_305_p1'],
          // Deliberate conflict with Monday 09:30 basket slot
          schedule: [
            { day: 1, time: '09:30' },
            { day: 3, time: '11:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_305_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Assel R.',
          quota: '17 / 25',
          schedule: [{ day: 5, time: '15:30' }],
        },
      ],
      lab: [],
    },
    'INF 318': {
      course: {
        raw: 'INF 318 - Computer Networks [ 2 + 1 ] / 5 ects',
        code: 'INF 318',
        name: 'Computer Networks',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_318_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Ruslan A.',
          quota: '16 / 28',
          practiceIds: ['demo_318_p1'],
          schedule: [
            { day: 1, time: '15:30' },
            { day: 3, time: '15:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_318_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Eldar K.',
          quota: '12 / 24',
          schedule: [{ day: 5, time: '13:30' }],
        },
      ],
      lab: [],
    },
    'MAT 138': {
      course: {
        raw: 'MAT 138 - Mathematics 2 [ 2 + 1 ] / 5 ects',
        code: 'MAT 138',
        name: 'Mathematics 2',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_138_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Zhanar S.',
          quota: '20 / 35',
          practiceIds: ['demo_138_p1'],
          schedule: [
            { day: 2, time: '09:30' },
            { day: 4, time: '09:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_138_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Bakyt N.',
          quota: '19 / 30',
          schedule: [{ day: 5, time: '09:30' }],
        },
      ],
      lab: [],
    },
    'CSS 280': {
      course: {
        raw: 'CSS 280 - Web Development Basics [ 2 + 1 ] / 5 ects',
        code: 'CSS 280',
        name: 'Web Development Basics',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_280_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Elena M.',
          quota: '26 / 30',
          practiceIds: ['demo_280_p1'],
          schedule: [
            { day: 2, time: '11:30' },
            { day: 4, time: '11:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_280_p1',
          kind: 'P',
          section: '02-P',
          teacher: 'TA Nurlan T.',
          quota: '21 / 25',
          schedule: [{ day: 3, time: '14:30' }],
        },
      ],
      lab: [],
    },
    'INF 376': {
      course: {
        raw: 'INF 376 - Information Security [ 2 + 1 ] / 5 ects',
        code: 'INF 376',
        name: 'Information Security',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_376_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Daniyar B.',
          quota: '18 / 30',
          practiceIds: ['demo_376_p1'],
          schedule: [
            { day: 2, time: '13:30' },
            { day: 4, time: '13:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_376_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Ainur M.',
          quota: '15 / 25',
          schedule: [{ day: 5, time: '16:30' }],
        },
      ],
      lab: [],
    },
  };

  const normalized = {};
  for (const [code, payload] of Object.entries(rawCatalog)) {
    normalized[code] = {
      ...payload,
      theory: (payload.theory || []).map((s) => normalizeDemoSection(code, s)),
      practice: (payload.practice || []).map((s) => normalizeDemoSection(code, s)),
      lab: (payload.lab || []).map((s) => normalizeDemoSection(code, s)),
    };
  }
  return normalized;
}

export class DemoAccountsService {
  async ensureDemoUser({ username, displayName, role }) {
    let user = await userRepository.findByUsername(username);
    if (!user) {
      user = await userRepository.findOrCreateUser(username);
    }

    if (user.role !== role) {
      await userRepository.updateRole(username, role);
      user.role = role;
    }

    if (user.is_blocked) {
      await userRepository.setBlocked(username, false);
      user.is_blocked = false;
    }

    if (!user.display_name) {
      await userRepository.updateProfile(username, {
        display_name: displayName,
        avatar_url: user.avatar_url || null,
      });
      user.display_name = displayName;
    }

    return user;
  }

  /**
   * Idempotently ensures all 3 reviewer demo personas, academic caches,
   * DEMO-IS-24 group enrollment, advisor messaging thread, announcements,
   * transcript entries, study plan, and sample analytics events exist.
   */
  async ensureDemoEnvironment() {
    const studentPersona = DEMO_PERSONAS.Student;
    const advisorPersona = DEMO_PERSONAS.Advisor;
    const adminPersona = DEMO_PERSONAS.Administrator;

    // 1. Ensure all demo users exist with accurate roles & unblocked status
    const [studentUser, advisorUser, adminUser] = await Promise.all([
      this.ensureDemoUser(studentPersona),
      this.ensureDemoUser(advisorPersona),
      this.ensureDemoUser(adminPersona),
      ...DEMO_CLASSMATES.map((c) => this.ensureDemoUser(c)),
    ]);

    // 2. Ensure DEMO-IS-24 group exists with demo_advisor assigned and demo students enrolled
    let group = await groupRepository.findGroupByName(DEMO_GROUP_NAME);
    if (!group) {
      group = await groupRepository.createGroup({
        name: DEMO_GROUP_NAME,
        program: 'Information Systems',
        study_year: 2,
        advisor_username: advisorPersona.username,
      });
    } else if (group.advisor_username !== advisorPersona.username) {
      await groupRepository.assignAdvisor(group.id, advisorPersona.username);
    }

    await Promise.all([
      groupRepository.enrollStudent(group.id, studentPersona.username),
      ...DEMO_CLASSMATES.map((c) => groupRepository.enrollStudent(group.id, c.username)),
    ]);

    // 3. Refresh fresh SWR academic caches (2h/4h/24h TTL) so every page loads in <50ms without SDU portal
    const primaryCurriculum = buildDemoCurriculum('primary');
    const secDefaults = { pc: 'IS', py: '2024', track: DEMO_TRACK_ID };
    const sectionsCatalog = buildDemoSectionsCatalog();

    await Promise.all([
      // Student, Advisor, and Admin all get fresh student_data_cache & curriculum_cache so /api/me & / never error
      cacheRepository.setStudentData(studentPersona.username, buildDemoStudentMe(studentPersona, 3.18)),
      cacheRepository.setStudentData(advisorPersona.username, buildDemoStudentMe(advisorPersona, 3.85)),
      cacheRepository.setStudentData(adminPersona.username, buildDemoStudentMe(adminPersona, 4.0)),
      cacheRepository.setCurriculum(`${studentPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
      cacheRepository.setCurriculum(`${advisorPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
      cacheRepository.setCurriculum(`${adminPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
      // Classmates for rich Advisor Inbox snapshots and Deanery Progress Reports (US27, US32)
      cacheRepository.setStudentData(
        DEMO_CLASSMATES[0].username,
        buildDemoStudentMe(DEMO_CLASSMATES[0], DEMO_CLASSMATES[0].gpa)
      ),
      cacheRepository.setStudentData(
        DEMO_CLASSMATES[1].username,
        buildDemoStudentMe(DEMO_CLASSMATES[1], DEMO_CLASSMATES[1].gpa)
      ),
      cacheRepository.setCurriculum(
        `${DEMO_CLASSMATES[0].username}:${DEMO_TRACK_ID}`,
        buildDemoCurriculum('classmate2'),
        secDefaults
      ),
      cacheRepository.setCurriculum(
        `${DEMO_CLASSMATES[1].username}:${DEMO_TRACK_ID}`,
        buildDemoCurriculum('classmate3'),
        secDefaults
      ),
      // Course sections cache under isolated :demo keys (+ non-conflicting :norm keys for direct search)
      ...Object.entries(sectionsCatalog).map(([code, payload]) =>
        cacheRepository.setSections(`${code}:demo`, payload)
      ),
      ...Object.entries(sectionsCatalog)
        .filter(([code]) => code !== 'CSS 215')
        .map(([code, payload]) => cacheRepository.setSections(`${code}:norm`, payload)),
    ]);

    // 4. Advisor presence & Office Hours (US30)
    const existingAdvPresence = await presenceRepository.getPresence(advisorPersona.username).catch(() => null);
    if (!existingAdvPresence || !existingAdvPresence.office_hours) {
      await presenceRepository.updateOfficeHours(advisorPersona.username, {
        office_hours: 'Mon, Wed 14:00-16:00 (Room F-302)',
        response_time_note: 'Usually replies within 2 hours on weekdays',
      });
    } else {
      await presenceRepository.touchPresence(advisorPersona.username, true);
    }

    // 5. Seed confirmed transcript entries for demo_student if none exist yet (US9 & US10)
    const existingTranscript = await transcriptRepository
      .listEntriesForUser(studentPersona.username)
      .catch(() => []);
    if (existingTranscript.length === 0) {
      const seedEntries = [
        { courseCode: 'CSS 105', courseName: 'Fundamentals of Programming', ects: 5, grade: 'A', semester: 1 },
        { courseCode: 'MAT 137', courseName: 'Mathematics 1', ects: 5, grade: 'B+', semester: 1 },
        { courseCode: 'MDE 162', courseName: 'Academic English 1', ects: 3, grade: 'A', semester: 1 },
        { courseCode: 'HIST 101', courseName: 'History of Kazakhstan', ects: 5, grade: 'A-', semester: 1 },
        { courseCode: 'CSS 108', courseName: 'Programming Technologies', ects: 5, grade: 'A-', semester: 2 },
        { courseCode: 'MAT 138', courseName: 'Mathematics 2', ects: 5, grade: 'F', semester: 2 },
        { courseCode: 'MDE 171', courseName: 'Academic English 2', ects: 3, grade: 'A-', semester: 2 },
        { courseCode: 'MDE 291', courseName: 'Philosophy', ects: 3, grade: 'B+', semester: 2 },
      ];
      for (const entry of seedEntries) {
        await transcriptRepository.upsertEntry({
          username: studentPersona.username,
          ...entry,
          source: 'manual',
        });
      }
    }

    // 6. Seed approved study plan for Semester 4 if none exists yet (US17)
    const existingPlan = await planRepository.getPlan(studentPersona.username).catch(() => null);
    if (!existingPlan) {
      await planRepository.savePlan(
        studentPersona.username,
        4,
        [
          {
            code: 'MAT 138',
            name: 'Mathematics 2',
            ects: 5,
            semester: 2,
            isMandatory: true,
            isRetake: true,
            reason: 'Failed course retake — highest academic priority',
          },
          {
            code: 'CSS 305',
            name: 'Database Systems',
            ects: 5,
            semester: 4,
            isMandatory: true,
            isRetake: false,
            reason: 'Required core curriculum course for Semester 4',
          },
          {
            code: 'INF 318',
            name: 'Computer Networks',
            ects: 5,
            semester: 4,
            isMandatory: true,
            isRetake: false,
            reason: 'Required core curriculum course for Semester 4',
          },
          {
            code: 'CSS 216',
            name: 'Mobile Application Development',
            ects: 5,
            semester: 3,
            isMandatory: true,
            isRetake: false,
            reason: 'Overdue mandatory course from Semester 3 — prerequisites fulfilled',
          },
        ],
        20,
        true
      );
    }

    // 7. Seed 1-to-1 Advisor chat & Group Announcement if empty (US26, US27, US28, US29)
    const existingDialog = await messagesRepository
      .getDialogMessages(studentPersona.username, advisorPersona.username, 5)
      .catch(() => []);
    if (existingDialog.length === 0) {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      await messagesRepository.addDirectMessage({
        studentUsername: studentPersona.username,
        advisorUsername: advisorPersona.username,
        groupId: group.id,
        senderUsername: advisorPersona.username,
        content: 'Welcome to Semester 3! Please check your Mathematics 2 retake in the Study Plan and let me know if you have any schedule questions.',
        createdAt: twoHoursAgo,
      });
      await messagesRepository.addDirectMessage({
        studentUsername: studentPersona.username,
        advisorUsername: advisorPersona.username,
        groupId: group.id,
        senderUsername: studentPersona.username,
        content: 'Hello Dr. Kassymov! I generated my Semester 4 study plan with MAT 138 retake and CSS 305. Could you review it during office hours?',
        createdAt: oneHourAgo,
      });
    }

    const existingAnnouncements = await messagesRepository
      .listGroupAnnouncements(group.id, 5)
      .catch(() => []);
    if (existingAnnouncements.length === 0) {
      await messagesRepository.createAnnouncement({
        groupId: group.id,
        advisorUsername: advisorPersona.username,
        content: 'Reminder for DEMO-IS-24: Add/Drop registration deadline closes this Friday at 18:00. Please verify all prerequisites before finalizing sections.',
        recipientUsernames: [
          studentPersona.username,
          ...DEMO_CLASSMATES.map((c) => c.username),
        ],
      });
    }

    // 8. Seed 1 sample AI Assistant conversation if empty (US21, US25)
    const existingAiChat = await chatRepository
      .getMessages(studentPersona.username, 5)
      .catch(() => []);
    if (existingAiChat.length === 0) {
      await chatRepository.addMessage(
        studentPersona.username,
        'user',
        'Which courses should I prioritize next semester?'
      );
      await chatRepository.addMessage(
        studentPersona.username,
        'assistant',
        'Based on your Information Systems curriculum, you should prioritize retaking **MAT 138** (Mathematics 2) first, followed by eligible core courses **CSS 305** (Database Systems) and **INF 318** (Computer Networks).',
        {
          links: [
            { label: 'Course Recommendations', url: '/recommendations', type: 'page' },
            { label: 'Curriculum Roadmap', url: '/roadmap', type: 'page' },
          ],
          courseCards: [],
        }
      );
    }

    // 9. Seed lightweight analytics events for today & recent days if none recorded for demo_student
    analyticsRepository.recordEventSafe({
      username: studentPersona.username,
      eventType: 'portal_active',
      metadata: { source: 'demo_seed' },
    });
    analyticsRepository.recordEventSafe({
      username: studentPersona.username,
      eventType: 'course_view',
      courseCode: 'CSS 305',
      metadata: { source: 'demo_seed' },
    });
    analyticsRepository.recordEventSafe({
      username: DEMO_CLASSMATES[0].username,
      eventType: 'portal_active',
      metadata: { source: 'demo_seed' },
    });

    return {
      Student: studentUser,
      Advisor: advisorUser,
      Administrator: adminUser,
      group,
    };
  }

  /**
   * Creates an authenticated local PostgreSQL session for one of the 3 reviewer demo roles.
   */
  async loginAsDemoRole(role, req = null) {
    if (process.env.ENABLE_DEMO_LOGIN === 'false') {
      throw HttpError.forbidden('Demo reviewer login is disabled on this environment');
    }

    const persona = DEMO_PERSONAS[role];
    if (!persona) {
      throw HttpError.badRequest('Invalid demo role. Allowed: Student, Advisor, Administrator');
    }

    const seeded = await this.ensureDemoEnvironment();
    const user = seeded[role];

    const sessionId = await sessionRepository.createSession({
      userId: user.id,
      username: user.username,
      role: user.role,
      status: 'authed',
      sduJar: {},
    });

    await presenceRepository.touchPresence(user.username, true).catch(() => {});

    await auditService.log({
      actorUsername: user.username,
      actorRole: user.role,
      action: 'DEMO_SESSION_STARTED',
      targetType: 'session',
      targetId: user.username,
      status: 'SUCCESS',
      ipAddress: extractRequestIp(req),
      details: { role: user.role, mode: 'reviewer_quick_login' },
    });

    return {
      sessionId,
      status: 'ok',
      username: user.username,
      displayName: user.display_name || persona.displayName,
      role: user.role,
    };
  }
}

export const demoAccountsService = new DemoAccountsService();
