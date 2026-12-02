import { SduClient } from '../../src/sdu/client.js';
import { cacheRepository } from '../repositories/cache.repository.mjs';
import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { HttpError } from '../errors/http-error.mjs';
import { demo } from '../demo-data.mjs';

const DEMO = process.env.DEMO === '1';

let sharedServiceClient = null;

function getServiceSduClient() {
  const user = process.env.SDU_SERVICE_USER;
  const pass = process.env.SDU_SERVICE_PASS;
  if (!user || !pass) return null;

  if (!sharedServiceClient) {
    const sc = new SduClient();
    sc.recoverSession = async (target) => {
      const fresh = new SduClient();
      const prevUname = target.jar.get('uname');
      if (prevUname) fresh.jar.set('uname', prevUname);
      const r = await fresh.login(user, pass);
      if (!r.ok || r.needs2fa) return false;
      target.jar.clear();
      for (const [k, v] of fresh.jar.entries()) target.jar.set(k, v);
      target.status = 'authed';
      return true;
    };
    sharedServiceClient = sc;
  }
  return sharedServiceClient;
}

function isUpstreamPortalFailure(err) {
  if (!err) return false;
  if (err.sessionExpired || err.sduUnavailable) return true;
  return /SDU ajx|HTTP 5\d\d|fetch failed|Unable to reach SDU portal/i.test(String(err.message || ''));
}

function formatFallbackHours(foundCourse) {
  if (!foundCourse?.hours) return '—';
  const teor = foundCourse.hours.teor ?? '0';
  const pract = foundCourse.hours.practice ?? '0';
  return `${teor} + ${pract}`;
}

function buildUnavailableSectionsPayload(code, { foundCourse = null, catalogCourse = null, params = null } = {}) {
  const cleanCode = String(foundCourse?.code || catalogCourse?.code || code || '').trim().toUpperCase();
  const cleanName =
    foundCourse?.name ||
    catalogCourse?.name ||
    cleanCode;
  const cleanEcts =
    Number(foundCourse?.ects) ||
    Number(catalogCourse?.ects) ||
    5;
  const cleanHours = formatFallbackHours(foundCourse);

  return {
    course: {
      raw: `${cleanCode} - ${cleanName} [ ${cleanHours} ] / ${cleanEcts} ects`,
      code: cleanCode,
      name: cleanName,
      hours: cleanHours,
      ects: cleanEcts,
    },
    depCode: null,
    progCode: params?.pc ?? null,
    theory: [],
    practice: [],
    lab: [],
    sectionsUnavailable: true,
    sectionsNotice:
      'Live section quotas from the SDU portal are temporarily unavailable. Showing catalog metadata — click Retry to reload live sections.',
  };
}

export class ScheduleService {
  /**
   * Pre-warms student_data_cache, curriculum_cache, and selectable curriculum
   * course sections right inside the login/2FA container while PHPSESSID is warm.
   */
  async warmSessionOnLogin(client) {
    if (DEMO || !client?.localUsername) return;
    const meData = await this.getMe(client, false);
    const trackId = meData?.track?.id;
    if (!trackId) return;

    const userTrackKey = `${client.localUsername}:${trackId}`;
    const cachedCurr = await cacheRepository.getCurriculum(userTrackKey, Infinity);
    const curriculum = cachedCurr?.curriculum;
    if (!curriculum?.semesters) return;

    const selectableCourses = curriculum.semesters
      .flatMap((s) => s.courses || [])
      .filter((c) => c?.code && c?.sectionsParams && c.status !== 'passed')
      .slice(0, 5);

    for (const c of selectableCourses) {
      const cacheKey = `${c.code.toUpperCase()}:norm`;
      const existing = await cacheRepository.getSections(cacheKey);
      if (existing) continue;
      try {
        const s = await client.getSections({ ...c.sectionsParams, dk: c.code });
        await cacheRepository.setSections(cacheKey, s).catch(console.error);
      } catch {
        // Best-effort warm; never block login
      }
    }
  }

  async getCurriculum(client) {
    if (DEMO) return demo.curriculum();

    const username = client?.localUsername;
    const cacheKey = (tId) => (username ? `${username}:${tId}` : String(tId));

    // 1. Сначала проверяем кэш студента в БД — там уже сохранён trackId (постоянен для студента)
    const studentData = await cacheRepository.getStudentData(username);
    let trackId = studentData?.track?.id;

    if (!trackId) {
      const staleStudent = await cacheRepository.getStudentData(username, Infinity);
      trackId = staleStudent?.track?.id;
    }

    if (trackId) {
      const cached = await cacheRepository.getCurriculum(cacheKey(trackId));
      if (cached) return cached.curriculum;
      if (client?.bridgeToken) {
        const bridgeCurr = await cacheRepository.getCurriculum(cacheKey(trackId), Infinity);
        if (bridgeCurr) return bridgeCurr.curriculum;
      }
    }

    // 2. Только если trackId ещё нет в БД, запрашиваем страницу регистраций
    if (!trackId) {
      try {
        const me = await client.getCourseReg();
        if (me.authenticated !== false) trackId = me.track?.id;
      } catch (err) {
        console.warn('[getCurriculum] getCourseReg failed:', err.message);
      }
    }

    // 2b. Fallback по префиксу username в curriculum_cache
    if (!trackId && username) {
      const byPrefix = await cacheRepository.getCurriculumByUsernamePrefix(username).catch(() => null);
      if (byPrefix?.curriculum) {
        return byPrefix.curriculum;
      }
    }

    if (!trackId) {
      throw HttpError.badGateway('Could not resolve program track from the SDU portal');
    }

    const cached = await cacheRepository.getCurriculum(cacheKey(trackId));
    if (cached) return cached.curriculum;

    try {
      const curriculum = await client.getCurriculum(trackId);
      const withParams = curriculum.semesters.flatMap((s) => s.courses).find((c) => c.sectionsParams);
      const sectionsDefaults = withParams?.sectionsParams ?? null;

      await cacheRepository.setCurriculum(cacheKey(trackId), curriculum, sectionsDefaults).catch(console.error);
      return curriculum;
    } catch (err) {
      // Fallback на любой ранее сохраненный куррикулум этого студента
      const stale = await cacheRepository.getCurriculum(cacheKey(trackId), Infinity);
      if (stale) {
        console.warn(`[getCurriculum] Returning stale cached curriculum for ${username} (track ${trackId}) due to:`, err.message);
        return stale.curriculum;
      }
      throw err;
    }
  }

  async getMe(client, forceRefresh = false) {
    if (DEMO) return demo.me();

    // 1. Проверяем кэш в БД
    if (!forceRefresh) {
      const cached = await cacheRepository.getStudentData(client.localUsername);
      if (cached) return cached;

      if (client?.bridgeToken) {
        const bridgeCached = await cacheRepository.getStudentData(client.localUsername, Infinity);
        if (bridgeCached) {
          return { ...bridgeCached, stale: true };
        }
        return {
          authenticated: true,
          term: null,
          isApproved: false,
          track: null,
          progTrack: 'TRACK0',
          approved: [],
          schedule: [],
          stale: true,
        };
      }
    }

    // 2. Запрашиваем свежие данные с портала SDU
    let me;
    try {
      me = await client.getCourseReg();
    } catch (err) {
      const cached = await cacheRepository.getStudentData(client.localUsername, Infinity);
      if (cached) {
        console.warn(`[getMe] Returning stale student cache for ${client.localUsername} due to SDU error:`, err.message);
        return cached;
      }
      const byPrefix = await cacheRepository.getCurriculumByUsernamePrefix(client.localUsername).catch(() => null);
      if (byPrefix?.curriculum) {
        return {
          authenticated: true,
          term: null,
          isApproved: false,
          track: { id: byPrefix.trackId, name: byPrefix.curriculum?.program?.track || null },
          progTrack: 'TRACK0',
          approved: [],
          schedule: [],
        };
      }
      throw err;
    }

    if (me.authenticated === false) {
      const cached = await cacheRepository.getStudentData(client.localUsername, Infinity);
      if (cached) {
        console.warn(`[getMe] SDU returned unauthenticated, returning stale student cache for ${client.localUsername}`);
        return cached;
      }
      const byPrefix = await cacheRepository.getCurriculumByUsernamePrefix(client.localUsername).catch(() => null);
      if (byPrefix?.curriculum) {
        return {
          authenticated: true,
          term: null,
          isApproved: false,
          track: { id: byPrefix.trackId, name: byPrefix.curriculum?.program?.track || null },
          progTrack: 'TRACK0',
          approved: [],
          schedule: [],
        };
      }
      throw HttpError.sessionExpired();
    }

    const trackId = me.track?.id;
    let curriculum = null;
    let def = null;

    if (trackId) {
      const userTrackKey = client?.localUsername ? `${client.localUsername}:${trackId}` : String(trackId);
      const cachedCurr = await cacheRepository.getCurriculum(userTrackKey);
      if (cachedCurr) {
        curriculum = cachedCurr.curriculum;
        def = cachedCurr.sectionsDefaults;
      } else {
        try {
          curriculum = await client.getCurriculum(trackId);
          const withParams = curriculum.semesters.flatMap((s) => s.courses).find((c) => c.sectionsParams);
          def = withParams?.sectionsParams ?? null;
          await cacheRepository.setCurriculum(userTrackKey, curriculum, def).catch(console.error);
        } catch { /* ошибка куррикулума не должна блокировать /api/me */ }
      }
    }

    const chips = [];
    if (curriculum && Array.isArray(me.approved)) {
      const curriculumByCode = new Map(
        curriculum.semesters.flatMap((s) => s.courses).map((c) => [c.code, c])
      );

      for (const course of me.approved) {
        const params = curriculumByCode.get(course.code)?.sectionsParams ?? def;
        if (!params) continue;
        try {
          const cacheKey = `${course.code.toUpperCase()}:norm`;
          let s = await cacheRepository.getSections(cacheKey);
          if (!s) {
            s = await client.getSections({ ...params, dk: course.code });
            await cacheRepository.setSections(cacheKey, s).catch(console.error);
          }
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
        } catch {
          // У курса может не быть секций
        }
      }
    }

    const data = {
      authenticated: true,
      term: me.term,
      isApproved: me.isApproved,
      track: me.track,
      progTrack: me.progTrack,
      approved: me.approved,
      schedule: chips,
    };

    await cacheRepository.setStudentData(client.localUsername, data).catch(console.error);
    return data;
  }

  async #fetchSectionsViaClient(sduClient, { code, mufSqId, params, progTrack }) {
    if (params) {
      return sduClient.getSections({ ...params, dk: code, mufSqId });
    }
    return sduClient.searchCourse(code, progTrack ?? 'TRACK0');
  }

  async getSections(client, code, mufSqId, { forceRefresh = false, cacheOnly = false } = {}) {
    if (DEMO) return demo.sections(code);

    const upperCode = String(code || '').trim().toUpperCase();
    const cacheKey = `${upperCode}:${mufSqId || 'norm'}`;

    // 1. Проверяем свежий кэш секций
    if (!forceRefresh) {
      const cached = await cacheRepository.getSections(cacheKey);
      if (cached) return cached;
      if (cacheOnly) return { cacheMiss: true };
    }

    let curriculum = null;
    let found = null;
    let params = null;

    try {
      curriculum = await this.getCurriculum(client);
      found =
        curriculum?.semesters
          ?.flatMap((s) => s.courses || [])
          ?.find((c) => String(c?.code || '').trim().toUpperCase() === upperCode) || null;
      params = found?.sectionsParams ?? null;
    } catch {
      // Continue with search fallback even if curriculum lookup failed
    }

    const studentData = await cacheRepository.getStudentData(client?.localUsername, Infinity).catch(() => null);
    const progTrack = studentData?.progTrack ?? 'TRACK0';

    try {
      const liveData = await this.#fetchSectionsViaClient(client, {
        code: upperCode,
        mufSqId,
        params,
        progTrack,
      });
      await cacheRepository.setSections(cacheKey, liveData).catch(console.error);
      return liveData;
    } catch (primaryErr) {
      // 2. Если есть сервисный аккаунт SDU (для 2FA-сессий без тихого релогина) — пробуем через него
      const serviceClient = getServiceSduClient();
      if (serviceClient && isUpstreamPortalFailure(primaryErr)) {
        try {
          if (serviceClient.status !== 'authed') {
            await serviceClient.recoverSession?.(serviceClient);
          }
          const serviceData = await this.#fetchSectionsViaClient(serviceClient, {
            code: upperCode,
            mufSqId,
            params,
            progTrack,
          });
          await cacheRepository.setSections(cacheKey, serviceData).catch(console.error);
          return serviceData;
        } catch (svcErr) {
          console.warn(`[getSections] Service SDU fallback failed for ${upperCode}:`, svcErr.message);
        }
      }

      // 3. Stale-While-Revalidate кэш секций (Infinity TTL)
      const stale = await cacheRepository.getSections(cacheKey, Infinity);
      if (stale) {
        console.warn(`[getSections] Returning stale cached sections for ${upperCode} due to:`, primaryErr.message);
        return stale;
      }

      if (mufSqId) {
        const normStale = await cacheRepository.getSections(`${upperCode}:norm`, Infinity);
        if (normStale) return normStale;
      }

      // 4. Никогда не показываем пользователю ошибку "Сессия портала истекла" —
      // отдаём карточку курса из куррикулума или каталога БД с флагом sectionsUnavailable
      if (isUpstreamPortalFailure(primaryErr)) {
        const catalogCourse = await courseCatalogRepository.findByCode(upperCode).catch(() => null);
        if (found || catalogCourse || /^[A-Z]{2,5}\s*\d{3}[A-Z]?$/i.test(upperCode)) {
          console.warn(
            `[getSections] Returning graceful catalog fallback for ${upperCode} due to upstream SDU error:`,
            primaryErr.message
          );
          return buildUnavailableSectionsPayload(upperCode, {
            foundCourse: found,
            catalogCourse,
            params,
          });
        }
      }

      throw HttpError.notFound(`Course ${upperCode} was not found in your curriculum or on the SDU portal`);
    }
  }

  async searchCourse(client, code) {
    if (DEMO) return demo.sections(code);
    return this.getSections(client, code, undefined);
  }

  async getElectives(client, payload) {
    const { dk, mufSqId, periodNo, groupName, candidates = [], codeType, lgCode, type } = payload;
    const splitCandidates = (Array.isArray(candidates) ? candidates : [candidates])
      .flatMap((c) => String(c).split(/[,/]/))
      .map((s) => s.trim())
      .filter(Boolean);

    if (DEMO) {
      return { fromPortal: false, courses: splitCandidates.map((code) => ({ code, name: '' })) };
    }

    let def = {};
    try {
      const studentData = await cacheRepository.getStudentData(client.localUsername);
      if (studentData?.track?.id) {
        const cachedCurr = await cacheRepository.getCurriculum(studentData.track.id);
        if (cachedCurr?.sectionsDefaults) def = cachedCurr.sectionsDefaults;
      }
      if (!def.pc && typeof client.getCurriculum === 'function') {
        await this.getCurriculum(client);
        const cachedCurr = await cacheRepository.getCurriculum(studentData?.track?.id);
        if (cachedCurr?.sectionsDefaults) def = cachedCurr.sectionsDefaults;
      }
    } catch (e) {
      console.warn('[getElectives] failed to get curriculum defaults:', e.message);
    }

    const groupTitle = groupName ? `${groupName} (${splitCandidates.join(', ')})` : '';
    try {
      return await client.getElectiveCourses({
        dk: String(dk),
        mufSqId: mufSqId ?? null,
        periodNo: periodNo ?? null,
        groupTitle,
        pc: def.pc,
        py: def.py,
        track: def.track,
        codeType: codeType ?? 'R',
        lgCode: lgCode ?? '',
        type: type ?? 'NAE',
        fallbackCodes: splitCandidates,
      });
    } catch (err) {
      console.warn(`[getElectives] Upstream SDU call failed for ${dk}: ${err.message}. Returning fallback candidates.`);
      return {
        fromPortal: false,
        courses: splitCandidates.map((code) => ({ code, name: '' })),
      };
    }
  }
}

export const scheduleService = new ScheduleService();
