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
    throw err;
  }
  return data;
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
  login: (username, password) => j('/api/auth/login', post({ username, password })),
  twoFa: (code) => j('/api/auth/2fa', post({ code })),
  logout: () => j('/api/auth/logout', { method: 'POST' }),
  me: (refresh = false) => j(`/api/me${refresh ? '?refresh=1' : ''}`),
  curriculum: () => j('/api/curriculum'),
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
  sections: (code, mufSqId, refresh = false) =>
    j(
      `/api/sections?code=${encodeURIComponent(code)}${mufSqId ? `&mufSqId=${encodeURIComponent(mufSqId)}` : ''}${
        refresh ? '&refresh=1' : ''
      }`
    ),
  search: (code) => j(`/api/search?code=${encodeURIComponent(code)}`),
  electives: (payload) => j('/api/electives', post(payload)),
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
