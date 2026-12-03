const SDU_BRIDGE_URLS =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SDU_BRIDGE_URL
    ? [import.meta.env.VITE_SDU_BRIDGE_URL]
    : [
        'https://sdu-bridge.aiadvisor-sdu.workers.dev',
        'https://sdu-bridge-2.aiadvisor-sdu.workers.dev',
        'https://sdu-bridge-3.aiadvisor-sdu.workers.dev',
      ];

let pinnedBridgeChannel = null;
let inflightChannelProbe = null;
let pending2faBridgeToken = null;
let inflightMeSync = null;

async function resolveKzBridgeChannel(forceRefresh = false) {
  if (pinnedBridgeChannel && !forceRefresh) {
    return pinnedBridgeChannel;
  }
  if (inflightChannelProbe && !forceRefresh) {
    return inflightChannelProbe;
  }

  inflightChannelProbe = (async () => {
    // Credentialed and anonymous fetch calls use distinct browser TCP socket pools (RFC 9113),
    // ensuring independent ephemeral source ports across ISP ECMP paths so we reliably land on ALA.
    const candidates = [];
    for (const url of SDU_BRIDGE_URLS) {
      candidates.push({ url, credentials: 'omit' });
      candidates.push({ url, credentials: 'include' });
    }

    try {
      const winner = await Promise.any(
        candidates.map(async (ch) => {
          const res = await fetch(`${ch.url}/health`, {
            method: 'GET',
            credentials: ch.credentials,
            cache: 'no-store',
            signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(3_500) : undefined,
          });
          if (!res.ok) throw new Error('Bridge health failed');
          const info = await res.json();
          if (!info?.kzColo) throw new Error(`Non-KZ colo: ${info?.colo || 'unknown'}`);
          return ch;
        })
      );
      pinnedBridgeChannel = winner;
      return winner;
    } catch {
      return { url: SDU_BRIDGE_URLS[0], credentials: 'omit' };
    } finally {
      inflightChannelProbe = null;
    }
  })();

  return inflightChannelProbe;
}

async function j(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  let data = {};
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: res.statusText };
  }
  if (!res.ok) {
    const err = new Error(data.error || res.statusText);
    err.status = res.status;
    err.sessionExpired = data.sessionExpired;
    err.sduUnavailable = data.sduUnavailable;
    throw err;
  }
  return data;
}

async function bridgePost(path, body) {
  let lastErr = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ch = await resolveKzBridgeChannel(attempt > 0);
    const res = await fetch(`${ch.url}${path}`, {
      method: 'POST',
      credentials: ch.credentials,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(22_000) : undefined,
    });

    let data = {};
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: res.statusText || 'Bridge response error' };
    }

    if (res.ok) {
      return data;
    }

    const err = new Error(data.error || res.statusText || 'SDU Bridge request failed');
    err.status = res.status;
    err.sessionExpired = data.sessionExpired;
    err.sduUnavailable = data.sduUnavailable;
    err.retryableColo = data.retryableColo;
    lastErr = err;

    if (data.retryableColo && attempt === 0) {
      pinnedBridgeChannel = null;
      continue;
    }
    throw err;
  }

  throw lastErr;
}

function extractBridgeTokenFromPayload(bridgePayload) {
  try {
    const parsed = JSON.parse(bridgePayload);
    return parsed?.data?.bridgeToken || null;
  } catch {
    return null;
  }
}

async function syncMeViaBridge() {
  if (inflightMeSync) return inflightMeSync;
  inflightMeSync = (async () => {
    try {
      const ctx = await j('/api/bridge/context').catch(() => null);
      if (!ctx?.bridgeToken) return null;
      const bRes = await bridgePost('/me', { bridgeToken: ctx.bridgeToken });
      if (!bRes?.bridgePayload || !bRes?.bridgeSignature) return null;
      return await j(
        '/api/bridge/me',
        post({
          bridgePayload: bRes.bridgePayload,
          bridgeSignature: bRes.bridgeSignature,
        })
      );
    } finally {
      inflightMeSync = null;
    }
  })();
  return inflightMeSync;
}

async function downloadBlob(url) {
  const res = await fetch(url);
  if (!res.ok) {
    let message = res.statusText || 'Failed to download report';
    try {
      const text = await res.text();
      const parsed = JSON.parse(text);
      if (parsed?.error) message = parsed.error;
    } catch {
      // keep fallback statusText
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1].trim() : null;
  const blob = await res.blob();
  return {
    blob,
    filename,
    contentType: res.headers.get('content-type') || '',
  };
}

const post = (body) => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  login: async (username, password) => {
    pending2faBridgeToken = null;
    let bridgeResult = null;
    try {
      bridgeResult = await bridgePost('/login', { username, password });
    } catch (err) {
      // Auth rejections (400/401/403) from SDU via bridge surface immediately
      if (err?.status === 400 || err?.status === 401 || err?.status === 403) {
        throw err;
      }
      // Network fallback to direct server login (works on local KZ dev if Edge PoP is in maintenance)
      try {
        return await j('/api/auth/login', post({ username, password }));
      } catch (fallbackErr) {
        throw err?.sduUnavailable ? err : fallbackErr;
      }
    }

    if (bridgeResult?.status === '2fa_required') {
      pending2faBridgeToken = extractBridgeTokenFromPayload(bridgeResult.bridgePayload);
    }

    return j(
      '/api/auth/login',
      post({
        username,
        password: '__sdu_bridge_verified__',
        bridgePayload: bridgeResult.bridgePayload,
        bridgeSignature: bridgeResult.bridgeSignature,
      })
    );
  },

  twoFa: async (code) => {
    let bridgeToken = pending2faBridgeToken;
    if (!bridgeToken) {
      const tokenRes = await j('/api/auth/bridge-token').catch(() => null);
      bridgeToken = tokenRes?.bridgeToken || null;
    }

    if (!bridgeToken) {
      return j('/api/auth/2fa', post({ code }));
    }

    const bridgeResult = await bridgePost('/2fa', { code, bridgeToken });
    pending2faBridgeToken = null;

    return j(
      '/api/auth/2fa',
      post({
        code,
        bridgePayload: bridgeResult.bridgePayload,
        bridgeSignature: bridgeResult.bridgeSignature,
      })
    );
  },

  logout: () => {
    pending2faBridgeToken = null;
    return j('/api/auth/logout', { method: 'POST' });
  },

  demoLogin: (role) => {
    pending2faBridgeToken = null;
    return j('/api/demo/login', post({ role }));
  },

  me: async (refresh = false) => {
    if (refresh) {
      const synced = await syncMeViaBridge().catch(() => null);
      if (synced) return synced;
      return j('/api/me?refresh=1');
    }

    const data = await j('/api/me');
    if (data?.stale && !data?.demo) {
      // Refresh stale cache asynchronously in the background without blocking app boot
      syncMeViaBridge().catch(() => {});
    }
    return data;
  },

  curriculum: async () => {
    try {
      return await j('/api/curriculum');
    } catch (err) {
      const synced = await syncMeViaBridge().catch(() => null);
      if (synced) {
        return j('/api/curriculum');
      }
      throw err;
    }
  },

  roadmap: () => j('/api/roadmap'),
  eligibility: () => j('/api/eligibility'),
  recommendations: () => j('/api/recommendations'),
  submitRecommendationFeedback: (courseCode, isInterested, targetSemester) =>
    j('/api/recommendations/feedback', post({ courseCode, isInterested, targetSemester })),
  simulateWhatIf: (body) => j('/api/simulation', post(body || {})),
  getSimulation: () => j('/api/simulation'),
  generatePlan: (body) => j('/api/plan/generate', post(body || {})),
  savePlan: (body) => j('/api/plan/save', post(body || {})),
  getSavedPlan: (targetSemester) => j(`/api/plan${targetSemester ? `?targetSemester=${targetSemester}` : ''}`),

  sections: async (code, mufSqId, refresh = false) => {
    const qsBase = `code=${encodeURIComponent(code)}${mufSqId ? `&mufSqId=${encodeURIComponent(mufSqId)}` : ''}`;

    if (!refresh) {
      const cached = await j(`/api/sections?${qsBase}&cacheOnly=1`).catch(() => null);
      if (cached && !cached.cacheMiss) {
        return cached;
      }
    }

    const ctx = await j(`/api/bridge/context?code=${encodeURIComponent(code)}`).catch(() => null);
    if (ctx?.bridgeToken) {
      try {
        const bRes = await bridgePost('/sections', {
          bridgeToken: ctx.bridgeToken,
          dk: code,
          pc: ctx.params?.pc ?? null,
          py: ctx.params?.py ?? null,
          track: ctx.params?.track || ctx.progTrack || 'TRACK0',
          mufSqId: mufSqId || null,
        });
        if (bRes?.bridgePayload && bRes?.bridgeSignature) {
          return await j(
            '/api/bridge/sections',
            post({
              bridgePayload: bRes.bridgePayload,
              bridgeSignature: bRes.bridgeSignature,
            })
          );
        }
      } catch {
        // Fall through to graceful server cache/catalog fallback
      }
    }

    return j(`/api/sections?${qsBase}${refresh ? '&refresh=1' : ''}`);
  },

  search: (code) => api.sections(code, undefined, false),

  electives: async (payload) => {
    const ctx = await j('/api/bridge/context').catch(() => null);
    if (ctx?.bridgeToken) {
      try {
        const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
        const groupTitle = payload?.groupName
          ? `${payload.groupName} (${candidates.join(', ')})`
          : '';
        const bRes = await bridgePost('/electives', {
          bridgeToken: ctx.bridgeToken,
          dk: payload?.dk,
          mufSqId: payload?.mufSqId ?? null,
          periodNo: payload?.periodNo ?? null,
          groupTitle,
          pc: ctx.params?.pc ?? null,
          py: ctx.params?.py ?? null,
          track: ctx.params?.track || ctx.progTrack || 'TRACK0',
          codeType: payload?.codeType ?? 'R',
          lgCode: payload?.lgCode ?? '',
          type: payload?.type ?? 'NAE',
        });
        if (bRes?.bridgePayload && bRes?.bridgeSignature) {
          return await j(
            '/api/bridge/electives',
            post({
              bridgePayload: bRes.bridgePayload,
              bridgeSignature: bRes.bridgeSignature,
              candidates,
            })
          );
        }
      } catch {
        // Fall through to server fallback candidates
      }
    }

    return j('/api/electives', post(payload));
  },
  profile: () => j('/api/profile'),
  updateProfile: (body) => j('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
  getMyAdvisor: () => j('/api/advisor'),
  adminGetUsers: () => j('/api/admin/users'),
  adminUpdateRole: (username, role) => j(`/api/admin/users/${encodeURIComponent(username)}/role`, { method: 'PUT', body: JSON.stringify({ role }) }),
  adminBlockUser: (username, is_blocked) => j(`/api/admin/users/${encodeURIComponent(username)}/block`, { method: 'PUT', body: JSON.stringify({ is_blocked }) }),
  adminGetGroups: () => j('/api/admin/groups'),
  adminCreateGroup: (body) => j('/api/admin/groups', post(body)),
  adminDeleteGroup: (id) => j(`/api/admin/groups/${id}`, { method: 'DELETE' }),
  adminAssignAdvisor: (id, advisor_username) => j(`/api/admin/groups/${id}/advisor`, { method: 'PUT', body: JSON.stringify({ advisor_username }) }),
  adminGetGroupMembers: (id) => j(`/api/admin/groups/${id}/members`),
  adminEnrollStudent: (id, username) => j(`/api/admin/groups/${id}/members`, post({ username })),
  adminRemoveStudent: (id, username) => j(`/api/admin/groups/${id}/members/${encodeURIComponent(username)}`, { method: 'DELETE' }),
  adminGetCurriculums: () => j('/api/admin/curriculums'),
  adminPreviewCurriculum: (body) => j('/api/admin/curriculums/preview', post(body)),
  adminImportCurriculum: (body) => j('/api/admin/curriculums', post(body)),
  adminGetCurriculumDetails: (id) => j(`/api/admin/curriculums/${id}`),
  adminSetCurriculumPublished: (id, is_published) => j(`/api/admin/curriculums/${id}/publish`, { method: 'PATCH', body: JSON.stringify({ is_published }) }),
  adminDeleteCurriculum: (id) => j(`/api/admin/curriculums/${id}`, { method: 'DELETE' }),
  adminGetCurriculumStudents: (id) => j(`/api/admin/curriculums/${id}/students`),
  adminAssignCurriculumStudent: (id, username) => j(`/api/admin/curriculums/${id}/students`, post({ username })),
  adminRemoveCurriculumStudent: (id, username) => j(`/api/admin/curriculums/${id}/students/${encodeURIComponent(username)}`, { method: 'DELETE' }),
  adminGetRecommendationConfig: () => j('/api/admin/recommendations/config'),
  adminUpdateRecommendationConfig: (body) => j('/api/admin/recommendations/config', { method: 'PUT', body: JSON.stringify(body) }),
  adminResetRecommendationConfig: () => j('/api/admin/recommendations/config/reset', { method: 'POST' }),
  adminGetGuardrailConfig: () => j('/api/admin/guardrails/config'),
  adminUpdateGuardrailConfig: (body) => j('/api/admin/guardrails/config', { method: 'PUT', body: JSON.stringify(body) }),
  adminResetGuardrailConfig: () => j('/api/admin/guardrails/config/reset', { method: 'POST' }),
  adminGetAssistantLogs: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return j(`/api/admin/assistant-logs${qs ? `?${qs}` : ''}`);
  },
  adminFlagAssistantLog: (messageId, body) =>
    j(`/api/admin/assistant-logs/${encodeURIComponent(messageId)}/flag`, post(body)),
  adminRemoveAssistantLogFlag: (messageId) =>
    j(`/api/admin/assistant-logs/${encodeURIComponent(messageId)}/flag`, { method: 'DELETE' }),
  adminPurgeAssistantLogs: () => j('/api/admin/assistant-logs/purge', { method: 'POST' }),
  getChatMessages: () => j('/api/chat/messages'),
  sendChatMessage: (message) => j('/api/chat/message', post({ message })),
  addChatCourseToPlan: (courseCode, targetSemester) => j('/api/chat/plan/add', post({ courseCode, targetSemester })),
  removeChatCourseFromPlan: (courseCode, targetSemester) => j('/api/chat/plan/remove', post({ courseCode, targetSemester })),
  clearChatMessages: () => j('/api/chat/messages', { method: 'DELETE' }),
  syncMessages: (since) =>
    j(`/api/messages/sync${since ? `?since=${encodeURIComponent(since)}` : ''}`),
  getMyPresence: () => j('/api/messages/presence/me'),
  updateOfficeHours: (body) =>
    j('/api/messages/presence/office-hours', { method: 'PUT', body: JSON.stringify(body) }),
  getAdvisorPresence: (advisor) =>
    j(`/api/messages/presence/advisor${advisor ? `?advisor=${encodeURIComponent(advisor)}` : ''}`),
  getStudentDialog: (advisor) =>
    j(`/api/messages/student/dialog${advisor ? `?advisor=${encodeURIComponent(advisor)}` : ''}`),
  sendStudentMessage: (body) => j('/api/messages/student/dialog', post(body)),
  getStudentAnnouncements: () => j('/api/messages/student/announcements'),
  markStudentAnnouncementsRead: () =>
    j('/api/messages/student/announcements/read', { method: 'POST' }),
  getAdvisorInbox: () => j('/api/messages/advisor/inbox'),
  getAdvisorThread: (studentUsername) =>
    j(`/api/messages/advisor/threads/${encodeURIComponent(studentUsername)}`),
  sendAdvisorMessage: (studentUsername, content) =>
    j(`/api/messages/advisor/threads/${encodeURIComponent(studentUsername)}`, post({ content })),
  getAdvisorGroupAnnouncements: (groupId) =>
    j(`/api/messages/advisor/groups/${encodeURIComponent(groupId)}/announcements`),
  sendAdvisorGroupAnnouncement: (groupId, content) =>
    j(`/api/messages/advisor/groups/${encodeURIComponent(groupId)}/announcements`, post({ content })),
  health: () => j('/api/health'),
  adminGetAnalytics: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return j(`/api/admin/analytics${qs ? `?${qs}` : ''}`);
  },
  adminPreviewGroupReport: (groupId, semester = 'current') => {
    const qs = new URLSearchParams({ semester: semester || 'current' }).toString();
    return j(`/api/admin/reports/groups/${encodeURIComponent(groupId)}/preview?${qs}`);
  },
  adminExportGroupReport: (groupId, { format = 'csv', semester = 'current' } = {}) => {
    const qs = new URLSearchParams({
      format: format || 'csv',
      semester: semester || 'current',
    }).toString();
    return downloadBlob(`/api/admin/reports/groups/${encodeURIComponent(groupId)}/export?${qs}`);
  },
  adminGetAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return j(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`);
  },
  adminGetSystemOverview: () => j('/api/admin/system/overview'),
  adminRunRetentionCleanup: () =>
    j('/api/admin/system/retention-cleanup', { method: 'POST' }),
  // Sprint 2: Course Catalog, Prerequisite DAG, Transcript & Academic Progress (US6, US7, US9, US10)
  adminGetCourses: (search = '') =>
    j(`/api/admin/courses${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  adminCreateCourse: (body) => j('/api/admin/courses', post(body)),
  adminUpdateCourse: (code, body) =>
    j(`/api/admin/courses/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  adminGetPrerequisites: (search = '') =>
    j(`/api/admin/prerequisites${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  adminAddPrerequisite: (body) => j('/api/admin/prerequisites', post(body)),
  adminDeletePrerequisite: (courseCode, prereqCode) => {
    const qs = new URLSearchParams({ courseCode, prereqCode }).toString();
    return j(`/api/admin/prerequisites?${qs}`, { method: 'DELETE' });
  },
  progress: () => j('/api/progress'),
  transcriptCatalogOptions: () => j('/api/transcript/catalog-options'),
  parseTranscript: (filename, fileBase64) =>
    j('/api/transcript/parse', post({ filename, fileBase64 })),
  confirmTranscript: (body) => j('/api/transcript/confirm', post(body)),
  addManualTranscriptEntry: (body) => j('/api/transcript/manual', post(body)),
  deleteTranscriptEntry: (id) =>
    j(`/api/transcript/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteTranscriptUpload: (id) =>
    j(`/api/transcript/uploads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
