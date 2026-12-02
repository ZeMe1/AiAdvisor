import { parseCourseRegPage } from '../../src/sdu/parsers/registrations.js';
import { parseCurriculumHtml } from '../../src/sdu/parsers/curriculum.js';
import { parseSectionsResponse } from '../../src/sdu/parsers/sections.js';
import { parseElectivesResponse } from '../../src/sdu/parsers/electives.js';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { sessionRepository } from '../repositories/session.repository.mjs';
import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { analyticsRepository } from '../repositories/analytics.repository.mjs';
import { splitPersistedSduJar, buildPersistedSduJar } from '../utils/sdu-session-vault.mjs';
import { verifySduBridgeEnvelope } from '../utils/sdu-bridge-verifier.mjs';
import { HttpError } from '../errors/http-error.mjs';

function formatFallbackHours(foundCourse) {
  if (!foundCourse?.hours) return '—';
  const teor = foundCourse.hours.teor ?? '0';
  const pract = foundCourse.hours.practice ?? '0';
  return `${teor} + ${pract}`;
}

export class SduBridgeService {
  async updateSessionBridgeToken(session, nextBridgeToken) {
    if (!session?.id || !nextBridgeToken || typeof nextBridgeToken !== 'string') return;
    const { cookies, encryptedAuth, bridgeToken } = splitPersistedSduJar(session.sdu_jar);
    if (bridgeToken === nextBridgeToken) return;

    const updatedJar = buildPersistedSduJar(cookies, encryptedAuth, nextBridgeToken);
    session.sdu_jar = updatedJar;
    await sessionRepository.updateSession(session.id, { sduJar: updatedJar }).catch(console.error);
  }

  async ingestWarmBundle(username, bundle) {
    if (!username || !bundle?.courseRegHtml) return null;

    const me = parseCourseRegPage(bundle.courseRegHtml);
    if (!me.authenticated) return null;

    const trackId = me.track?.id || bundle.trackId || null;
    let curriculum = null;
    let def = null;

    if (trackId) {
      const userTrackKey = `${username}:${trackId}`;
      if (
        bundle.curriculumJson &&
        String(bundle.curriculumJson.CODE) === '1' &&
        typeof bundle.curriculumJson.DATA === 'string'
      ) {
        curriculum = parseCurriculumHtml(bundle.curriculumJson.DATA);
        const withParams = curriculum.semesters
          .flatMap((s) => s.courses)
          .find((c) => c.sectionsParams);
        def = withParams?.sectionsParams ?? null;
        await cacheRepository.setCurriculum(userTrackKey, curriculum, def).catch(console.error);
      } else {
        const cachedCurr = await cacheRepository.getCurriculum(userTrackKey, Infinity).catch(() => null);
        curriculum = cachedCurr?.curriculum || null;
        def = cachedCurr?.sectionsDefaults || null;
      }
    }

    if (bundle.approvedSections && typeof bundle.approvedSections === 'object') {
      for (const [rawCode, entry] of Object.entries(bundle.approvedSections)) {
        if (entry?.sectionsJson && String(entry.sectionsJson.CODE) === '1') {
          const parsed = {
            ...parseSectionsResponse(entry.sectionsJson),
            ...(entry.requestedYear ? { requestedYear: entry.requestedYear } : {}),
          };
          await cacheRepository
            .setSections(`${String(rawCode).trim().toUpperCase()}:norm`, parsed)
            .catch(console.error);
        }
      }
    }

    const chips = [];
    if (Array.isArray(me.approved)) {
      for (const course of me.approved) {
        if (!course?.code) continue;
        const s = await cacheRepository
          .getSections(`${course.code.toUpperCase()}:norm`, Infinity)
          .catch(() => null);
        if (!s) continue;

        const n = s.theory?.find((t) => t.section === course.normalSection);
        const p = s.practice?.find((t) => t.section === course.practiceSection);
        for (const sec of [n, p]) {
          if (sec) {
            chips.push({
              code: course.code,
              kind: sec.kind,
              section: sec.section,
              teacher: sec.teacher,
              slots: sec.schedule,
            });
          }
        }
      }
    }

    const studentData = {
      authenticated: true,
      term: me.term,
      isApproved: me.isApproved,
      track: me.track,
      progTrack: me.progTrack,
      approved: me.approved,
      schedule: chips,
    };

    await cacheRepository.setStudentData(username, studentData).catch(console.error);
    return studentData;
  }

  async getBridgeContext(session, code = '') {
    const username = session?.username;
    const { bridgeToken } = splitPersistedSduJar(session?.sdu_jar);
    const studentData = await cacheRepository.getStudentData(username, Infinity).catch(() => null);
    const progTrack = studentData?.progTrack || 'TRACK0';

    let curriculum = null;
    let sectionsDefaults = null;

    if (studentData?.track?.id) {
      const cachedCurr = await cacheRepository
        .getCurriculum(`${username}:${studentData.track.id}`, Infinity)
        .catch(() => null);
      curriculum = cachedCurr?.curriculum || null;
      sectionsDefaults = cachedCurr?.sectionsDefaults || null;
    }

    if (!curriculum && username) {
      const byPrefix = await cacheRepository.getCurriculumByUsernamePrefix(username).catch(() => null);
      if (byPrefix?.curriculum) {
        curriculum = byPrefix.curriculum;
        const withParams = curriculum.semesters
          ?.flatMap((s) => s.courses || [])
          ?.find((c) => c.sectionsParams);
        sectionsDefaults = withParams?.sectionsParams ?? null;
      }
    }

    let params = sectionsDefaults || null;
    if (code && curriculum?.semesters) {
      const upper = String(code).trim().toUpperCase();
      const found = curriculum.semesters
        .flatMap((s) => s.courses || [])
        .find((c) => String(c?.code || '').trim().toUpperCase() === upper);
      if (found?.sectionsParams) {
        params = found.sectionsParams;
      }
    }

    return {
      bridgeToken: bridgeToken || null,
      params,
      progTrack,
    };
  }

  async ingestMeEnvelope(session, { bridgePayload, bridgeSignature }) {
    if (!session?.username) {
      throw HttpError.unauthorized('not authenticated');
    }

    const envelope = await verifySduBridgeEnvelope({
      bridgePayload,
      bridgeSignature,
      expectedAction: 'me_sync',
      expectedUsername: session.username,
    });

    const { bridgeToken, bundle } = envelope.data || {};
    if (bridgeToken) {
      await this.updateSessionBridgeToken(session, bridgeToken);
    }

    const studentData = await this.ingestWarmBundle(session.username, bundle);
    if (!studentData) {
      throw HttpError.badGateway('Could not parse SDU registration page from bridge');
    }

    studentData.user = { ...(studentData.user || {}), username: session.username };
    analyticsRepository.recordEventSafe({ username: session.username, eventType: 'portal_active' });
    return studentData;
  }

  async ingestSectionsEnvelope(session, { bridgePayload, bridgeSignature }) {
    if (!session?.username) {
      throw HttpError.unauthorized('not authenticated');
    }

    const envelope = await verifySduBridgeEnvelope({
      bridgePayload,
      bridgeSignature,
      expectedAction: 'sections_sync',
      expectedUsername: session.username,
    });

    const { code, mufSqId, bridgeToken, sectionsJson, requestedYear } = envelope.data || {};
    if (bridgeToken) {
      await this.updateSessionBridgeToken(session, bridgeToken);
    }

    const upperCode = String(code || '').trim().toUpperCase();
    const cacheKey = `${upperCode}:${mufSqId || 'norm'}`;

    if (sectionsJson && String(sectionsJson.CODE) === '1') {
      const parsed = {
        ...parseSectionsResponse(sectionsJson),
        ...(requestedYear ? { requestedYear } : {}),
      };
      await cacheRepository.setSections(cacheKey, parsed).catch(console.error);
      analyticsRepository.recordEventSafe({
        username: session.username,
        eventType: 'course_view',
        courseCode: upperCode,
      });
      return parsed;
    }

    // Fallback to stale cache or catalog metadata if course has no active sections in SDU
    const stale = await cacheRepository.getSections(cacheKey, Infinity).catch(() => null);
    if (stale) return stale;

    const catalogCourse = await courseCatalogRepository.findByCode(upperCode).catch(() => null);
    const ctx = await this.getBridgeContext(session, upperCode).catch(() => null);

    if (catalogCourse || /^[A-Z]{2,5}\s*\d{3}[A-Z]?$/i.test(upperCode)) {
      const cleanName = catalogCourse?.name || upperCode;
      const cleanEcts = Number(catalogCourse?.ects) || 5;
      const cleanHours = formatFallbackHours(null);
      return {
        course: {
          raw: `${upperCode} - ${cleanName} [ ${cleanHours} ] / ${cleanEcts} ects`,
          code: upperCode,
          name: cleanName,
          hours: cleanHours,
          ects: cleanEcts,
        },
        depCode: null,
        progCode: ctx?.params?.pc ?? null,
        theory: [],
        practice: [],
        lab: [],
        sectionsUnavailable: true,
        sectionsNotice:
          'No live sections were returned by the SDU portal for this course in the current term.',
      };
    }

    throw HttpError.notFound(`Course ${upperCode} was not found in your curriculum or on the SDU portal`);
  }

  async ingestElectivesEnvelope(session, { bridgePayload, bridgeSignature, candidates = [] }) {
    if (!session?.username) {
      throw HttpError.unauthorized('not authenticated');
    }

    const envelope = await verifySduBridgeEnvelope({
      bridgePayload,
      bridgeSignature,
      expectedAction: 'electives_sync',
      expectedUsername: session.username,
    });

    const { bridgeToken, electivesJson } = envelope.data || {};
    if (bridgeToken) {
      await this.updateSessionBridgeToken(session, bridgeToken);
    }

    const splitCandidates = (Array.isArray(candidates) ? candidates : [candidates])
      .flatMap((c) => String(c).split(/[,/]/))
      .map((s) => s.trim())
      .filter(Boolean);

    return parseElectivesResponse(electivesJson, splitCandidates);
  }
}

export const sduBridgeService = new SduBridgeService();
