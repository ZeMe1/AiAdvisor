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
      name: 'Information Systems (EN)',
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
            code: 'INF 106',
            name: 'Information and Communication Technologies',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A' : isMidGpa ? 'B+' : 'A-',
          },
          {
            code: 'MAT 156',
            name: 'Discrete Mathematics',
            hours: { teor: 2, practice: 2 },
            credits: 4,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A-' : isMidGpa ? 'B-' : 'B+',
          },
          {
            code: 'MDE 171',
            name: 'History of Kazakhstan',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isMidGpa ? 'B+' : 'A-',
          },
          {
            code: 'MDE 291',
            name: 'Physical Education 1',
            hours: { teor: 0, practice: 2 },
            credits: 1,
            ects: 2,
            status: 'passed',
            grade: 'A',
          },
        ],
      },
      {
        no: 2,
        courses: [
          {
            code: 'CSS 108',
            name: 'Programming Technologies and Educational Practice',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A' : isMidGpa ? 'B' : 'A-',
          },
          {
            code: 'INF 329',
            name: 'Fundamentals of Information Systems',
            hours: { teor: 1, practice: 1 },
            credits: 2,
            ects: 3,
            status: 'passed',
            grade: isMidGpa ? 'B+' : 'A',
          },
          {
            code: 'MAT 137',
            name: 'Mathematics for Information Systems 1',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A-' : isMidGpa ? 'B-' : 'B+',
          },
          {
            code: 'MAT 151',
            name: 'Linear Algebra',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'passed',
            grade: isHighGpa ? 'A-' : 'B+',
          },
          {
            code: 'MDE 292',
            name: 'Physical Education 2',
            hours: { teor: 0, practice: 2 },
            credits: 1,
            ects: 2,
            status: 'passed',
            grade: 'A',
          },
        ],
      },
      {
        no: 3,
        courses: [
          {
            code: 'CSS 215',
            name: 'Introduction to Algorithms',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'taken',
            grade: 'IP',
            sectionsParams: { dk: 'CSS 215', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 217',
            name: 'Software Architecture and Design Patterns',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'taken',
            grade: 'IP',
            sectionsParams: { dk: 'CSS 217', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MAT 138',
            name: 'Mathematics for Information Systems 2',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: variant === 'primary' ? 'failed' : 'passed',
            grade: variant === 'primary' ? 'F' : isHighGpa ? 'B+' : 'C+',
            sectionsParams: { dk: 'MAT 138', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 203',
            name: 'Information Security',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 203', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'CSS 331',
            name: 'Operating Systems',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 331', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MDE 293',
            name: 'Physical Education 3',
            hours: { teor: 0, practice: 2 },
            credits: 1,
            ects: 2,
            status: 'not_taken',
            grade: null,
          },
        ],
      },
      {
        no: 4,
        courses: [
          {
            code: 'INF 202',
            name: 'Database Management Systems 1',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 202', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 208',
            name: 'Business in Information Systems',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 208', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 313',
            name: 'Computer Networks 1',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 313', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MAT 251',
            name: 'Probability and Mathematical Statistics',
            hours: { teor: 2, practice: 2 },
            credits: 4,
            ects: 5,
            status: 'not_taken',
            grade: null,
          },
          {
            code: 'MDE 294',
            name: 'Physical Education 4',
            hours: { teor: 0, practice: 2 },
            credits: 1,
            ects: 2,
            status: 'not_taken',
            grade: null,
          },
        ],
      },
      {
        no: 5,
        courses: [
          {
            code: 'CSS 280',
            name: 'Industrial Practice 1',
            hours: { teor: 0, practice: 1 },
            credits: 1,
            ects: 2,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'CSS 280', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'INF 381',
            name: 'Project Management Information System',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            sectionsParams: { dk: 'INF 381', pc: 'IS', py: '2024', track: DEMO_TRACK_ID, mufSqId: 'demo' },
          },
          {
            code: 'MDE 153',
            name: 'Module of Social and Political Knowledge (Cultural Studies)',
            hours: { teor: 1, practice: 0 },
            credits: 1,
            ects: 2,
            status: 'not_taken',
            grade: null,
          },
          {
            code: 'MDE 154',
            name: 'Module of Social and Political Knowledge (Psychology)',
            hours: { teor: 1, practice: 0 },
            credits: 1,
            ects: 2,
            status: 'not_taken',
            grade: null,
          },
          {
            code: 'XXX 3XX',
            name: '* [ AE ] Technical Elective (INF 228, INF 369, INF 391)',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            isElective: true,
            type: 'Elective',
            elective: {
              mufSqId: 'demo-el-tech',
              periodNo: 5,
              groupName: 'Technical Elective',
              candidateCodes: ['INF 228', 'INF 369', 'INF 391'],
              codeType: 'R',
              lgCode: 'EN',
              type: 'AE',
            },
          },
        ],
      },
      {
        no: 6,
        courses: [
          {
            code: 'INF 395',
            name: 'Advanced Project for Information Systems',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
          },
          {
            code: 'MDE 172',
            name: 'Philosophy',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
          },
          {
            code: 'XXX 16X',
            name: '* [ NAE ] General Education Elective (MDE 162)',
            hours: { teor: 2, practice: 1 },
            credits: 3,
            ects: 5,
            status: 'not_taken',
            grade: null,
            isElective: true,
            type: 'Elective',
            elective: {
              mufSqId: 'demo-el-gen',
              periodNo: 6,
              groupName: 'General Education Elective',
              candidateCodes: ['MDE 162'],
              codeType: 'R',
              lgCode: 'EN',
              type: 'NAE',
            },
          },
        ],
      },
    ],
  };
}

function buildDemoStudentMe(persona, gpa = 3.28) {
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
        name: 'Introduction to Algorithms',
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
        code: 'CSS 217',
        name: 'Software Architecture and Design Patterns',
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
        code: 'CSS 217',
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
        raw: 'CSS 215 - Introduction to Algorithms [ 2 + 1 ] / 5 ects',
        code: 'CSS 215',
        name: 'Introduction to Algorithms',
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
    'CSS 217': {
      course: {
        raw: 'CSS 217 - Software Architecture and Design Patterns [ 2 + 1 ] / 5 ects',
        code: 'CSS 217',
        name: 'Software Architecture and Design Patterns',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_217_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Elena M.',
          quota: '26 / 30',
          practiceIds: ['demo_217_p1'],
          schedule: [
            { day: 2, time: '11:30' },
            { day: 4, time: '11:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_217_p1',
          kind: 'P',
          section: '02-P',
          teacher: 'TA Nurlan T.',
          quota: '21 / 25',
          schedule: [{ day: 3, time: '14:30' }],
        },
      ],
      lab: [],
    },
    'INF 202': {
      course: {
        raw: 'INF 202 - Database Management Systems 1 [ 2 + 1 ] / 5 ects',
        code: 'INF 202',
        name: 'Database Management Systems 1',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_202_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Sanzhar D.',
          quota: '21 / 30',
          practiceIds: ['demo_202_p1'],
          schedule: [
            { day: 1, time: '13:30' },
            { day: 3, time: '13:30' },
          ],
        },
        {
          id: 'demo_202_n2',
          kind: 'N',
          section: '02-N',
          teacher: 'Prof. Aigerim N.',
          quota: '15 / 30',
          practiceIds: ['demo_202_p1'],
          // Deliberately overlaps Monday 09:30 with CSS 215 in active basket for conflict guard demo
          schedule: [
            { day: 1, time: '09:30' },
            { day: 3, time: '15:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_202_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Timur M.',
          quota: '16 / 25',
          schedule: [{ day: 4, time: '15:30' }],
        },
      ],
      lab: [],
    },
    'INF 203': {
      course: {
        raw: 'INF 203 - Information Security [ 2 + 1 ] / 5 ects',
        code: 'INF 203',
        name: 'Information Security',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_203_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Daniyar B.',
          quota: '18 / 30',
          practiceIds: ['demo_203_p1'],
          schedule: [
            { day: 2, time: '13:30' },
            { day: 4, time: '13:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_203_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Ainur M.',
          quota: '15 / 25',
          schedule: [{ day: 5, time: '16:30' }],
        },
      ],
      lab: [],
    },
    'CSS 331': {
      course: {
        raw: 'CSS 331 - Operating Systems [ 2 + 1 ] / 5 ects',
        code: 'CSS 331',
        name: 'Operating Systems',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_331_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Marat K.',
          quota: '22 / 30',
          practiceIds: ['demo_331_p1'],
          schedule: [
            { day: 2, time: '15:30' },
            { day: 4, time: '15:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_331_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Assel R.',
          quota: '17 / 25',
          schedule: [{ day: 5, time: '15:30' }],
        },
      ],
      lab: [],
    },
    'INF 208': {
      course: {
        raw: 'INF 208 - Business in Information Systems [ 2 + 1 ] / 5 ects',
        code: 'INF 208',
        name: 'Business in Information Systems',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_208_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Aliya T.',
          quota: '19 / 30',
          practiceIds: ['demo_208_p1'],
          schedule: [
            { day: 2, time: '10:30' },
            { day: 4, time: '10:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_208_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Nurbol A.',
          quota: '14 / 25',
          schedule: [{ day: 5, time: '10:30' }],
        },
      ],
      lab: [],
    },
    'INF 313': {
      course: {
        raw: 'INF 313 - Computer Networks 1 [ 2 + 1 ] / 5 ects',
        code: 'INF 313',
        name: 'Computer Networks 1',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_313_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Ruslan A.',
          quota: '16 / 28',
          practiceIds: ['demo_313_p1'],
          schedule: [
            { day: 1, time: '15:30' },
            { day: 3, time: '15:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_313_p1',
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
        raw: 'MAT 138 - Mathematics for Information Systems 2 [ 2 + 1 ] / 5 ects',
        code: 'MAT 138',
        name: 'Mathematics for Information Systems 2',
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
        raw: 'CSS 280 - Industrial Practice 1 [ 0 + 1 ] / 2 ects',
        code: 'CSS 280',
        name: 'Industrial Practice 1',
        hours: '0 + 1',
        ects: 2,
      },
      theory: [
        {
          id: 'demo_280_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Timur Kassymov',
          quota: '20 / 30',
          practiceIds: [],
          schedule: [{ day: 5, time: '14:30' }],
        },
      ],
      practice: [],
      lab: [],
    },
    'INF 381': {
      course: {
        raw: 'INF 381 - Project Management Information System [ 2 + 1 ] / 5 ects',
        code: 'INF 381',
        name: 'Project Management Information System',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_381_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Askhat M.',
          quota: '22 / 30',
          practiceIds: ['demo_381_p1'],
          schedule: [
            { day: 1, time: '14:30' },
            { day: 3, time: '14:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_381_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Madina K.',
          quota: '18 / 25',
          schedule: [{ day: 4, time: '16:30' }],
        },
      ],
      lab: [],
    },
    'INF 228': {
      course: {
        raw: 'INF 228 - UX/UI Design [ 2 + 1 ] / 5 ects',
        code: 'INF 228',
        name: 'UX/UI Design',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_228_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Amina S.',
          quota: '19 / 30',
          practiceIds: ['demo_228_p1'],
          schedule: [
            { day: 2, time: '14:30' },
            { day: 4, time: '14:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_228_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Dastan O.',
          quota: '14 / 25',
          schedule: [{ day: 5, time: '12:30' }],
        },
      ],
      lab: [],
    },
    'INF 369': {
      course: {
        raw: 'INF 369 - Data Visualization and Storytelling [ 2 + 1 ] / 5 ects',
        code: 'INF 369',
        name: 'Data Visualization and Storytelling',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_369_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Dr. Nurlan K.',
          quota: '17 / 28',
          practiceIds: ['demo_369_p1'],
          schedule: [
            { day: 1, time: '16:30' },
            { day: 3, time: '16:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_369_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Sabina R.',
          quota: '13 / 24',
          schedule: [{ day: 5, time: '15:30' }],
        },
      ],
      lab: [],
    },
    'INF 391': {
      course: {
        raw: 'INF 391 - Management in IT Ops [ 3 + 0 ] / 5 ects',
        code: 'INF 391',
        name: 'Management in IT Ops',
        hours: '3 + 0',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_391_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Kairat B.',
          quota: '21 / 30',
          practiceIds: [],
          schedule: [
            { day: 2, time: '16:30' },
            { day: 4, time: '16:30' },
          ],
        },
      ],
      practice: [],
      lab: [],
    },
    'MDE 162': {
      course: {
        raw: 'MDE 162 - Law [ 2 + 1 ] / 5 ects',
        code: 'MDE 162',
        name: 'Law',
        hours: '2 + 1',
        ects: 5,
      },
      theory: [
        {
          id: 'demo_162_n1',
          kind: 'N',
          section: '01-N',
          teacher: 'Prof. Gulnara A.',
          quota: '23 / 35',
          practiceIds: ['demo_162_p1'],
          schedule: [
            { day: 1, time: '12:30' },
            { day: 3, time: '12:30' },
          ],
        },
      ],
      practice: [
        {
          id: 'demo_162_p1',
          kind: 'P',
          section: '01-P',
          teacher: 'TA Serik T.',
          quota: '19 / 30',
          schedule: [{ day: 4, time: '12:30' }],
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

const PRESERVE_REAL_NORM_KEYS = new Set(['CSS 215', 'INF 228', 'INF 369', 'MDE 162']);
const TECH_ELECTIVE_CANDIDATES = ['INF 228', 'INF 369', 'INF 391'];
const GEN_ELECTIVE_CANDIDATES = ['MDE 162'];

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
      cacheRepository.setStudentData(studentPersona.username, buildDemoStudentMe(studentPersona, 3.28)),
      cacheRepository.setStudentData(advisorPersona.username, buildDemoStudentMe(advisorPersona, 3.85)),
      cacheRepository.setStudentData(adminPersona.username, buildDemoStudentMe(adminPersona, 4.0)),
      cacheRepository.setCurriculum(`${studentPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
      cacheRepository.setCurriculum(`${advisorPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
      cacheRepository.setCurriculum(`${adminPersona.username}:${DEMO_TRACK_ID}`, primaryCurriculum, secDefaults),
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
      // Isolated :demo section caches for every demo course
      ...Object.entries(sectionsCatalog).map(([code, payload]) =>
        cacheRepository.setSections(`${code}:demo`, payload)
      ),
      // Non-colliding :norm caches for direct code lookup without overwriting real SDU portal caches
      ...Object.entries(sectionsCatalog)
        .filter(([code]) => !PRESERVE_REAL_NORM_KEYS.has(code))
        .map(([code, payload]) => cacheRepository.setSections(`${code}:norm`, payload)),
      // Dedicated elective mufSqId section caches so ElectivesPage -> CoursePage works in 1 click
      ...TECH_ELECTIVE_CANDIDATES.filter((c) => sectionsCatalog[c]).map((c) =>
        cacheRepository.setSections(`${c}:demo-el-tech`, sectionsCatalog[c])
      ),
      ...GEN_ELECTIVE_CANDIDATES.filter((c) => sectionsCatalog[c]).map((c) =>
        cacheRepository.setSections(`${c}:demo-el-gen`, sectionsCatalog[c])
      ),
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
        { courseCode: 'INF 106', courseName: 'Information and Communication Technologies', ects: 5, grade: 'A-', semester: 1 },
        { courseCode: 'MAT 156', courseName: 'Discrete Mathematics', ects: 5, grade: 'B+', semester: 1 },
        { courseCode: 'MDE 171', courseName: 'History of Kazakhstan', ects: 5, grade: 'A-', semester: 1 },
        { courseCode: 'MDE 291', courseName: 'Physical Education 1', ects: 2, grade: 'A', semester: 1 },
        { courseCode: 'CSS 108', courseName: 'Programming Technologies and Educational Practice', ects: 5, grade: 'A-', semester: 2 },
        { courseCode: 'INF 329', courseName: 'Fundamentals of Information Systems', ects: 3, grade: 'A', semester: 2 },
        { courseCode: 'MAT 137', courseName: 'Mathematics for Information Systems 1', ects: 5, grade: 'B+', semester: 2 },
        { courseCode: 'MAT 151', courseName: 'Linear Algebra', ects: 5, grade: 'B+', semester: 2 },
        { courseCode: 'MDE 292', courseName: 'Physical Education 2', ects: 2, grade: 'A', semester: 2 },
        { courseCode: 'MAT 138', courseName: 'Mathematics for Information Systems 2', ects: 5, grade: 'F', semester: 3 },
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
            name: 'Mathematics for Information Systems 2',
            ects: 5,
            semester: 3,
            isMandatory: true,
            isRetake: true,
            reason: 'Failed course retake — highest academic priority',
          },
          {
            code: 'INF 202',
            name: 'Database Management Systems 1',
            ects: 5,
            semester: 4,
            isMandatory: true,
            isRetake: false,
            reason: 'Required core curriculum course for Semester 4',
          },
          {
            code: 'INF 208',
            name: 'Business in Information Systems',
            ects: 5,
            semester: 4,
            isMandatory: true,
            isRetake: false,
            reason: 'Required core curriculum course for Semester 4',
          },
          {
            code: 'INF 313',
            name: 'Computer Networks 1',
            ects: 5,
            semester: 4,
            isMandatory: true,
            isRetake: false,
            reason: 'Required core curriculum course for Semester 4',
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
        content: 'Welcome to Semester 3! Please check your MAT 138 retake in the Study Plan and let me know if you have any schedule questions.',
        createdAt: twoHoursAgo,
      });
      await messagesRepository.addDirectMessage({
        studentUsername: studentPersona.username,
        advisorUsername: advisorPersona.username,
        groupId: group.id,
        senderUsername: studentPersona.username,
        content: 'Hello Dr. Kassymov! I generated my Semester 4 study plan with MAT 138 retake and INF 202 (Database Management Systems 1). Could you review it during office hours?',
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
        'Based on your Information Systems curriculum, you should prioritize retaking **MAT 138** (Mathematics for Information Systems 2) first, followed by eligible core courses **INF 202** (Database Management Systems 1) and **INF 313** (Computer Networks 1).',
        {
          links: [
            { label: 'Course Recommendations', url: '/recommendations', type: 'page' },
            { label: 'Curriculum Roadmap', url: '/roadmap', type: 'page' },
          ],
          courseCards: [],
        }
      );
    }

    // 9. Seed lightweight analytics events for today & recent days
    analyticsRepository.recordEventSafe({
      username: studentPersona.username,
      eventType: 'portal_active',
      metadata: { source: 'demo_seed' },
    });
    analyticsRepository.recordEventSafe({
      username: studentPersona.username,
      eventType: 'course_view',
      courseCode: 'INF 202',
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
