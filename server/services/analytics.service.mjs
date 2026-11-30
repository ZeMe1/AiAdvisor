import { analyticsRepository } from '../repositories/analytics.repository.mjs';
import { academicMetricsService } from './academic-metrics.service.mjs';
import { isProgramMatching } from './recommendation.service.mjs';
import { normalizeCourseCode } from './rag.service.mjs';

export const ANALYTICS_RETENTION_DAYS = 365;

const PERIOD_DAYS_MAP = Object.freeze({
  '7d': 7,
  '14d': 14,
  '30d': 30,
  '90d': 90,
  semester: 120,
});

function toUtcDateKey(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function formatShortDayLabel(dateKey) {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function buildWindowDates(daysCount, nowDate = new Date()) {
  const safeDays = Math.max(1, Number(daysCount) || 14);
  const endUtc = new Date(
    Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );
  const startUtc = new Date(
    Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate() - (safeDays - 1),
      0,
      0,
      0,
      0
    )
  );

  const dateKeys = [];
  for (let i = 0; i < safeDays; i++) {
    const cur = new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000);
    dateKeys.push(cur.toISOString().slice(0, 10));
  }

  const mauStartUtc = new Date(
    Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate() - 29,
      0,
      0,
      0,
      0
    )
  );

  return {
    startMs: startUtc.getTime(),
    endMs: endUtc.getTime(),
    mauStartMs: mauStartUtc.getTime(),
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
    dateKeys,
  };
}

export class AnalyticsService {
  /**
   * Computes aggregated platform analytics (US31):
   * - DAU/MAU strictly deduplicated per unique student per day (Set-based, zero double counting)
   * - Registrations & cohort retention rate for selected period
   * - Top-10 popular courses
   * - AI recommendations, saved study plans, AI assistant conversations & advisor chat volume
   * - Dynamic recalculation when filtered by `program` or `group`
   */
  async getPlatformAnalytics(
    { period = '14d', program = 'all', group = 'all' } = {},
    nowDate = new Date()
  ) {
    const normalizedPeriod = PERIOD_DAYS_MAP[period] ? period : '14d';
    const daysCount = PERIOD_DAYS_MAP[normalizedPeriod];
    const windowInfo = buildWindowDates(daysCount, nowDate);

    const raw = await analyticsRepository.fetchRawAnalyticsInputs();

    // 1. Build available Program & Group lists and resolve active scope
    const cleanProgramFilter =
      program && String(program).trim().toLowerCase() !== 'all'
        ? String(program).trim()
        : null;
    const cleanGroupFilter =
      group && String(group).trim().toLowerCase() !== 'all'
        ? String(group).trim()
        : null;

    const programLabelsMap = new Map();
    for (const g of raw.groups) {
      const pName = String(g.program || '').trim();
      if (pName && !programLabelsMap.has(pName.toLowerCase())) {
        programLabelsMap.set(pName.toLowerCase(), pName);
      }
    }
    const availablePrograms = Array.from(programLabelsMap.values()).sort((a, b) =>
      a.localeCompare(b)
    );

    const availableGroups = raw.groups
      .filter((g) =>
        cleanProgramFilter ? isProgramMatching(g.program, cleanProgramFilter) : true
      )
      .map((g) => ({
        id: Number(g.id),
        name: g.name,
        program: g.program,
        studyYear: Number(g.study_year) || 1,
        memberCount: Number(g.member_count) || 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const membersByGroupId = new Map();
    for (const m of raw.groupMembers) {
      const gid = Number(m.group_id);
      const uname = String(m.username || '').trim().toLowerCase();
      if (!gid || !uname) continue;
      if (!membersByGroupId.has(gid)) membersByGroupId.set(gid, new Set());
      membersByGroupId.get(gid).add(uname);
    }

    let isScoped = false;
    let selectedGroupObj = null;
    const matchedGroupIds = new Set();
    const scopedUsers = new Set();

    if (cleanGroupFilter) {
      isScoped = true;
      const targetLower = cleanGroupFilter.toLowerCase();
      const targetGroup = raw.groups.find(
        (g) =>
          String(g.name || '').trim().toLowerCase() === targetLower ||
          String(g.id) === cleanGroupFilter
      );
      if (targetGroup) {
        selectedGroupObj = targetGroup;
        matchedGroupIds.add(Number(targetGroup.id));
        const gMembers = membersByGroupId.get(Number(targetGroup.id)) || new Set();
        for (const u of gMembers) scopedUsers.add(u);
      }
    } else if (cleanProgramFilter) {
      isScoped = true;
      for (const g of raw.groups) {
        if (isProgramMatching(g.program, cleanProgramFilter)) {
          matchedGroupIds.add(Number(g.id));
          const gMembers = membersByGroupId.get(Number(g.id)) || new Set();
          for (const u of gMembers) scopedUsers.add(u);
        }
      }
      // Include students whose cached SDU track matches the selected program
      for (const sc of raw.studentCache) {
        const trackTitle = sc?.track?.name || sc?.prog_track || '';
        if (trackTitle && isProgramMatching(trackTitle, cleanProgramFilter) && sc.username) {
          scopedUsers.add(String(sc.username).trim().toLowerCase());
        }
      }
    }

    const inScope = (username) => {
      const clean = String(username || '').trim().toLowerCase();
      if (!clean) return false;
      if (!isScoped) return true;
      return scopedUsers.has(clean);
    };

    // 2. Daily Active Users (DAU), Monthly Active Users (MAU), Registrations & Retention
    const dailyActiveSets = new Map();
    const dailyRegistrationCounts = new Map();
    for (const dk of windowInfo.dateKeys) {
      dailyActiveSets.set(dk, new Set());
      dailyRegistrationCounts.set(dk, 0);
    }

    const mauUsersSet = new Set();
    const periodActiveUsersSet = new Set();
    const activeDaysByUser = new Map();
    const registrationDayByUser = new Map();

    let totalRegisteredUsers = 0;
    let newRegistrations = 0;

    for (const u of raw.users) {
      const uname = String(u?.username || '').trim();
      if (!uname || !inScope(uname)) continue;
      totalRegisteredUsers += 1;

      if (u.created_at) {
        const regDate = new Date(u.created_at);
        const regMs = regDate.getTime();
        if (!Number.isNaN(regMs)) {
          const regKey = toUtcDateKey(regDate);
          registrationDayByUser.set(uname.toLowerCase(), regKey);
          if (regMs >= windowInfo.startMs && regMs <= windowInfo.endMs && regKey) {
            newRegistrations += 1;
            if (dailyRegistrationCounts.has(regKey)) {
              dailyRegistrationCounts.set(regKey, dailyRegistrationCounts.get(regKey) + 1);
            }
          }
        }
      }
    }

    const recordActivity = (username, rawTimestamp) => {
      const clean = String(username || '').trim().toLowerCase();
      if (!clean || !rawTimestamp || !inScope(clean)) return;
      const d = new Date(rawTimestamp);
      const ms = d.getTime();
      if (Number.isNaN(ms)) return;

      if (ms >= windowInfo.mauStartMs && ms <= windowInfo.endMs) {
        mauUsersSet.add(clean);
      }
      if (ms >= windowInfo.startMs && ms <= windowInfo.endMs) {
        const dayKey = toUtcDateKey(d);
        if (!dayKey) return;
        periodActiveUsersSet.add(clean);
        dailyActiveSets.get(dayKey)?.add(clean);

        if (!activeDaysByUser.has(clean)) activeDaysByUser.set(clean, new Set());
        activeDaysByUser.get(clean).add(dayKey);
      }
    };

    for (const ev of raw.events) {
      recordActivity(ev.username, ev.created_at);
    }
    for (const msg of raw.aiMessages) {
      if (msg.sender === 'user') {
        recordActivity(msg.username, msg.created_at);
      }
    }
    for (const dm of raw.advisorMessages) {
      recordActivity(dm.sender_username, dm.created_at);
    }
    for (const p of raw.plans) {
      recordActivity(p.username, p.updated_at || p.created_at);
    }
    for (const fb of raw.feedback) {
      recordActivity(fb.username, fb.created_at);
    }
    for (const pr of raw.presence) {
      recordActivity(pr.username, pr.last_seen_at);
    }
    for (const s of raw.sessions) {
      recordActivity(s.username, s.created_at);
      if (s.updated_at) recordActivity(s.username, s.updated_at);
    }

    let returningUsersCount = 0;
    for (const uLower of periodActiveUsersSet) {
      const daysSet = activeDaysByUser.get(uLower);
      const regKey = registrationDayByUser.get(uLower);
      const activeMultipleDays = daysSet && daysSet.size >= 2;
      const activeAfterRegistration =
        regKey && daysSet && Array.from(daysSet).some((dk) => dk > regKey);
      if (activeMultipleDays || activeAfterRegistration) {
        returningUsersCount += 1;
      }
    }

    const periodActiveUsers = periodActiveUsersSet.size;
    const retentionRate =
      periodActiveUsers > 0
        ? Math.round((returningUsersCount / periodActiveUsers) * 1000) / 10
        : 0;

    const dailySeries = windowInfo.dateKeys.map((dk) => ({
      date: dk,
      label: formatShortDayLabel(dk),
      dau: dailyActiveSets.get(dk)?.size || 0,
      registrations: dailyRegistrationCounts.get(dk) || 0,
    }));

    const dauToday = dailySeries.length > 0 ? dailySeries[dailySeries.length - 1].dau : 0;
    const peakDau = dailySeries.reduce((max, item) => Math.max(max, item.dau), 0);
    const averageDau =
      dailySeries.length > 0
        ? Math.round(
            (dailySeries.reduce((sum, item) => sum + item.dau, 0) / dailySeries.length) * 10
          ) / 10
        : 0;

    // 3. Top-10 Popular Courses (aggregated across plans, registrations, positive feedback & views)
    const courseStatsMap = new Map();
    const ensureCourseEntry = (rawCode, fallbackName = null, fallbackEcts = null) => {
      const normCode = normalizeCourseCode(rawCode);
      if (!normCode || /^XXX/i.test(normCode)) return null;
      let item = courseStatsMap.get(normCode);
      if (!item) {
        const cat = raw.catalogMap.get(normCode);
        item = {
          code: normCode,
          name: cat?.name || fallbackName || normCode,
          ects: Number(cat?.ects) || Number(fallbackEcts) || 5,
          studentsSet: new Set(),
          plannedStudentsSet: new Set(),
          likedStudentsSet: new Set(),
          viewsCount: 0,
        };
        courseStatsMap.set(normCode, item);
      } else if (item.name === item.code && fallbackName) {
        item.name = fallbackName;
      }
      return item;
    };

    for (const p of raw.plans) {
      const uLower = String(p?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      let coursesList = p.courses;
      if (typeof coursesList === 'string') {
        try {
          coursesList = JSON.parse(coursesList);
        } catch {
          coursesList = [];
        }
      }
      for (const c of Array.isArray(coursesList) ? coursesList : []) {
        const entry = ensureCourseEntry(c?.code, c?.name, c?.ects);
        if (entry) {
          entry.studentsSet.add(uLower);
          entry.plannedStudentsSet.add(uLower);
        }
      }
    }

    for (const sc of raw.studentCache) {
      const uLower = String(sc?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      let approved = sc.approved_courses;
      if (typeof approved === 'string') {
        try {
          approved = JSON.parse(approved);
        } catch {
          approved = [];
        }
      }
      for (const c of Array.isArray(approved) ? approved : []) {
        const entry = ensureCourseEntry(c?.code, c?.name, c?.ects);
        if (entry) {
          entry.studentsSet.add(uLower);
          entry.plannedStudentsSet.add(uLower);
        }
      }
    }

    for (const fb of raw.feedback) {
      const uLower = String(fb?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower) || !fb.is_interested) continue;
      const entry = ensureCourseEntry(fb.course_code);
      if (entry) {
        entry.studentsSet.add(uLower);
        entry.likedStudentsSet.add(uLower);
      }
    }

    for (const ev of raw.events) {
      const uLower = String(ev?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      const ts = new Date(ev.created_at).getTime();
      if (Number.isNaN(ts) || ts < windowInfo.startMs || ts > windowInfo.endMs) continue;
      if (ev.event_type === 'course_view' && ev.course_code) {
        const entry = ensureCourseEntry(ev.course_code);
        if (entry) {
          entry.studentsSet.add(uLower);
          entry.viewsCount += 1;
        }
      }
    }

    const topCourses = Array.from(courseStatsMap.values())
      .map((item) => {
        const studentCount = item.studentsSet.size;
        const plannedCount = item.plannedStudentsSet.size;
        const interestedCount = item.likedStudentsSet.size;
        const totalInteractions = plannedCount + interestedCount + item.viewsCount;
        return {
          code: item.code,
          name: item.name,
          ects: item.ects,
          studentCount,
          plannedCount,
          interestedCount,
          viewsCount: item.viewsCount,
          totalInteractions,
        };
      })
      .filter((c) => c.studentCount > 0 || c.totalInteractions > 0)
      .sort(
        (a, b) =>
          b.studentCount - a.studentCount ||
          b.totalInteractions - a.totalInteractions ||
          a.code.localeCompare(b.code)
      )
      .slice(0, 10);

    // 4. AI Usage & Advisor Chat Volume in Selected Window
    let assistantConversations = 0;
    let userPrompts = 0;
    const uniqueAiUsersSet = new Set();

    for (const msg of raw.aiMessages) {
      const uLower = String(msg?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      const ts = new Date(msg.created_at).getTime();
      if (Number.isNaN(ts) || ts < windowInfo.startMs || ts > windowInfo.endMs) continue;
      uniqueAiUsersSet.add(uLower);
      if (msg.sender === 'assistant') assistantConversations += 1;
      else if (msg.sender === 'user') userPrompts += 1;
    }

    let recEventsCount = 0;
    for (const ev of raw.events) {
      const uLower = String(ev?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      const ts = new Date(ev.created_at).getTime();
      if (Number.isNaN(ts) || ts < windowInfo.startMs || ts > windowInfo.endMs) continue;
      if (
        ev.event_type === 'ai_recommendation' ||
        ev.event_type === 'study_plan_generated' ||
        ev.event_type === 'chat_plan_action'
      ) {
        recEventsCount += 1;
      }
    }

    let studyPlansSaved = 0;
    for (const p of raw.plans) {
      const uLower = String(p?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      const ts = new Date(p.updated_at || p.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= windowInfo.startMs && ts <= windowInfo.endMs) {
        studyPlansSaved += 1;
      }
    }

    let feedbackSubmitted = 0;
    for (const fb of raw.feedback) {
      const uLower = String(fb?.username || '').trim().toLowerCase();
      if (!uLower || !inScope(uLower)) continue;
      const ts = new Date(fb.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= windowInfo.startMs && ts <= windowInfo.endMs) {
        feedbackSubmitted += 1;
      }
    }

    const recommendationsCount = Math.max(
      recEventsCount,
      studyPlansSaved + feedbackSubmitted
    );

    let directMessages = 0;
    for (const dm of raw.advisorMessages) {
      const sLower = String(dm?.student_username || '').trim().toLowerCase();
      if (!sLower || !inScope(sLower)) continue;
      const ts = new Date(dm.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= windowInfo.startMs && ts <= windowInfo.endMs) {
        directMessages += 1;
      }
    }

    let groupAnnouncements = 0;
    for (const ann of raw.announcements) {
      const gid = Number(ann?.group_id);
      if (isScoped && !matchedGroupIds.has(gid)) continue;
      const ts = new Date(ann.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= windowInfo.startMs && ts <= windowInfo.endMs) {
        groupAnnouncements += 1;
      }
    }

    // 5. Optional Group Academic Summary when a specific group is selected (parity with US32)
    let groupAcademicSummary = null;
    if (selectedGroupObj) {
      const groupMetrics = await academicMetricsService
        .computeGroupMetrics(selectedGroupObj.id)
        .catch(() => null);
      if (groupMetrics) {
        groupAcademicSummary = groupMetrics.summary;
      }
    }

    return {
      filters: {
        period: normalizedPeriod,
        daysCount,
        program: cleanProgramFilter || 'all',
        group: selectedGroupObj ? selectedGroupObj.name : cleanGroupFilter || 'all',
        startDate: windowInfo.startIso,
        endDate: windowInfo.endIso,
      },
      availablePrograms,
      availableGroups,
      aggregatedOnly: true,
      kpis: {
        dauToday,
        peakDau,
        averageDau,
        periodActiveUsers,
        monthlyActiveUsers: mauUsersSet.size,
        totalRegisteredUsers,
        newRegistrations,
        returningUsers: returningUsersCount,
        retentionRate,
      },
      dailySeries,
      topCourses,
      aiUsage: {
        recommendationsCount,
        studyPlansSaved,
        feedbackSubmitted,
        assistantConversations,
        userPrompts,
        uniqueStudentsUsingAi: uniqueAiUsersSet.size,
      },
      chatVolume: {
        directMessages,
        groupAnnouncements,
        totalMessages: directMessages + groupAnnouncements,
      },
      groupAcademicSummary,
      generatedAt: new Date().toISOString(),
    };
  }

  async purgeExpiredEvents(retentionDays = ANALYTICS_RETENTION_DAYS) {
    const days = Math.max(1, Number(retentionDays) || ANALYTICS_RETENTION_DAYS);
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    return analyticsRepository.purgeOlderThan(cutoff);
  }
}

export const analyticsService = new AnalyticsService();
