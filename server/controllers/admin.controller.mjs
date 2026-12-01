import { userService } from '../services/user.service.mjs';
import { groupService } from '../services/group.service.mjs';
import { curriculumService } from '../services/curriculum.service.mjs';
import { recommendationService } from '../services/recommendation.service.mjs';
import { guardrailService } from '../services/guardrail.service.mjs';
import { assistantLogsService } from '../services/assistant-logs.service.mjs';
import { auditService, AUDIT_ACTIONS, extractRequestIp } from '../services/audit.service.mjs';
import { analyticsService } from '../services/analytics.service.mjs';
import { reportsService } from '../services/reports.service.mjs';
import { systemHealthService } from '../services/system-health.service.mjs';
import { courseCatalogService } from '../services/course-catalog.service.mjs';
import { prerequisiteService } from '../services/prerequisite.service.mjs';

export class AdminController {
  async listUsers(req, res) {
    const users = await userService.listAllUsers();
    res.json(users);
  }

  async updateRole(req, res) {
    const { username } = req.params;
    const { role } = req.body;
    const updated = await userService.updateUserRole(username, role);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.USER_ROLE_UPDATED,
      targetType: 'user',
      targetId: username,
      details: { newRole: updated?.role || role },
    });
    res.json(updated);
  }

  async blockUser(req, res) {
    const { username } = req.params;
    const { is_blocked } = req.body;
    const updated = await userService.setUserBlocked(username, is_blocked);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.USER_BLOCK_CHANGED,
      targetType: 'user',
      targetId: username,
      details: { isBlocked: Boolean(updated?.is_blocked ?? is_blocked) },
    });
    res.json(updated);
  }

  // --- Group & Advisor Management (US13) ---
  async listGroups(req, res) {
    const groups = await groupService.listGroups();
    res.json(groups);
  }

  async createGroup(req, res) {
    const group = await groupService.createGroup(req.body);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GROUP_CREATED,
      targetType: 'student_group',
      targetId: group?.name || '',
      details: {
        groupId: group?.id,
        program: group?.program,
        studyYear: group?.study_year,
        advisorUsername: group?.advisor_username || null,
      },
    });
    res.status(201).json(group);
  }

  async assignAdvisor(req, res) {
    const groupId = parseInt(req.params.id, 10);
    const { advisor_username } = req.body;
    const updated = await groupService.assignAdvisor(groupId, advisor_username);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GROUP_ADVISOR_ASSIGNED,
      targetType: 'student_group',
      targetId: updated?.name || String(groupId),
      details: { groupId, advisorUsername: advisor_username || null },
    });
    res.json(updated);
  }

  async listGroupMembers(req, res) {
    const groupId = parseInt(req.params.id, 10);
    const members = await groupService.listGroupMembers(groupId);
    res.json(members);
  }

  async enrollStudent(req, res) {
    const groupId = parseInt(req.params.id, 10);
    const { username } = req.body;
    const members = await groupService.enrollStudent(groupId, username);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GROUP_STUDENT_ENROLLED,
      targetType: 'student_group',
      targetId: String(groupId),
      details: { groupId, studentUsername: username },
    });
    res.json(members);
  }

  async removeStudent(req, res) {
    const groupId = parseInt(req.params.id, 10);
    const { username } = req.params;
    const members = await groupService.removeStudent(groupId, username);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GROUP_STUDENT_REMOVED,
      targetType: 'student_group',
      targetId: String(groupId),
      details: { groupId, studentUsername: username },
    });
    res.json(members);
  }

  async deleteGroup(req, res) {
    const groupId = parseInt(req.params.id, 10);
    const deleted = await groupService.deleteGroup(groupId);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GROUP_DELETED,
      targetType: 'student_group',
      targetId: deleted?.name || String(groupId),
      details: { groupId },
    });
    res.json({ success: true, group: deleted });
  }

  // --- Curriculum Management (US14) ---
  async listCurriculums(req, res) {
    const list = await curriculumService.listCurriculums();
    res.json(list);
  }

  async previewCurriculum(req, res) {
    const preview = await curriculumService.previewCurriculum(req.body);
    res.json(preview);
  }

  async importCurriculum(req, res) {
    const result = await curriculumService.importCurriculum(req.body);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.CURRICULUM_IMPORTED,
      targetType: 'curriculum',
      targetId: String(result?.curriculum?.id || ''),
      details: {
        program: result?.curriculum?.program,
        academicYear: result?.curriculum?.academic_year,
        versionTitle: result?.curriculum?.version_title,
        totalCourses: result?.total_courses,
        isPublished: Boolean(result?.curriculum?.is_published),
      },
    });
    res.status(201).json(result);
  }

  async getCurriculum(req, res) {
    const id = parseInt(req.params.id, 10);
    const curr = await curriculumService.getCurriculumDetails(id);
    res.json(curr);
  }

  async setCurriculumPublished(req, res) {
    const id = parseInt(req.params.id, 10);
    const { is_published } = req.body;
    const updated = await curriculumService.setPublished(id, Boolean(is_published));
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.CURRICULUM_PUBLISH_CHANGED,
      targetType: 'curriculum',
      targetId: String(id),
      details: { curriculumId: id, isPublished: Boolean(is_published) },
    });
    res.json(updated);
  }

  async deleteCurriculum(req, res) {
    const id = parseInt(req.params.id, 10);
    const result = await curriculumService.deleteCurriculum(id);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.CURRICULUM_DELETED,
      targetType: 'curriculum',
      targetId: String(id),
      details: { curriculumId: id },
    });
    res.json(result);
  }

  async listCurriculumStudents(req, res) {
    const id = parseInt(req.params.id, 10);
    const list = await curriculumService.listAssignedStudents(id);
    res.json(list);
  }

  async assignCurriculumStudent(req, res) {
    const id = parseInt(req.params.id, 10);
    const { username } = req.body;
    const list = await curriculumService.assignStudent(id, username);
    res.json(list);
  }

  async removeCurriculumStudent(req, res) {
    const id = parseInt(req.params.id, 10);
    const { username } = req.params;
    const list = await curriculumService.removeStudent(id, username);
    res.json(list);
  }

  // --- Recommendation Engine Configuration (US20) ---
  async getRecommendationConfig(req, res) {
    const data = await recommendationService.getConfig();
    res.json(data);
  }

  async updateRecommendationConfig(req, res) {
    const adminUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const updated = await recommendationService.updateConfig(req.body, adminUsername);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.RECOMMENDATION_CONFIG_UPDATED,
      targetType: 'recommendation_config',
      targetId: `v${updated?.version || ''}`,
      details: {
        version: updated?.version,
        minEcts: updated?.min_ects,
        maxEcts: updated?.max_ects,
      },
    });
    res.json(updated);
  }

  async resetRecommendationConfig(req, res) {
    const adminUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const reset = await recommendationService.resetConfig(adminUsername);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.RECOMMENDATION_CONFIG_RESET,
      targetType: 'recommendation_config',
      targetId: `v${reset?.version || ''}`,
    });
    res.json(reset);
  }

  // --- AI Assistant Guardrails Configuration (US24) ---
  async getGuardrailConfig(req, res) {
    const data = await guardrailService.getConfig();
    res.json(data);
  }

  async updateGuardrailConfig(req, res) {
    const adminUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const updated = await guardrailService.updateConfig(req.body, adminUsername);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GUARDRAIL_CONFIG_UPDATED,
      targetType: 'guardrail_config',
      targetId: `v${updated?.version || ''}`,
      details: {
        version: updated?.version,
        blockedCategories: updated?.blocked_categories,
        redactSensitiveData: updated?.redact_sensitive_data,
      },
    });
    res.json(updated);
  }

  async resetGuardrailConfig(req, res) {
    const adminUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const reset = await guardrailService.resetConfig(adminUsername);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.GUARDRAIL_CONFIG_RESET,
      targetType: 'guardrail_config',
      targetId: `v${reset?.version || ''}`,
    });
    res.json(reset);
  }

  // --- Assistant Conversation Logs & ML Review Queue (US25) ---
  async getAssistantLogs(req, res) {
    const { group, status, period, from, to } = req.query;
    const data = await assistantLogsService.getLogsDashboard({ group, status, period, from, to });
    res.json(data);
  }

  async flagAssistantLog(req, res) {
    const adminUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const flagged = await assistantLogsService.flagAnswer(req.params.messageId, req.body, adminUsername);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.ASSISTANT_LOG_FLAGGED,
      targetType: 'assistant_message',
      targetId: String(req.params.messageId),
      details: { flagStatus: flagged?.flagStatus },
    });
    res.json(flagged);
  }

  async removeAssistantLogFlag(req, res) {
    const result = await assistantLogsService.removeFlag(req.params.messageId);
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.ASSISTANT_LOG_UNFLAGGED,
      targetType: 'assistant_message',
      targetId: String(req.params.messageId),
    });
    res.json(result);
  }

  async purgeAssistantLogs(req, res) {
    const result = await assistantLogsService.purgeExpiredLogs();
    await auditService.logFromRequest(req, {
      action: AUDIT_ACTIONS.DATA_RETENTION_CLEANUP,
      targetType: 'assistant_logs',
      targetId: 'expired_365d',
      details: { deletedCount: result?.deletedCount },
    });
    res.json(result);
  }

  // --- Sprint 7: Platform Analytics, Group Reports, Audit Trail & System Ops (US31-US35) ---
  async getAnalytics(req, res) {
    const { period, program, group } = req.query || {};
    const data = await analyticsService.getPlatformAnalytics({ period, program, group });
    res.json(data);
  }

  async previewGroupReport(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const report = await reportsService.previewGroupReport(
      req.params.id,
      { semester: req.query?.semester || 'current' },
      { actorUsername, actorRole }
    );
    res.json(report);
  }

  async exportGroupReport(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);

    const exported = await reportsService.exportGroupReport(
      req.params.id,
      {
        format: req.query?.format || 'csv',
        semester: req.query?.semester || 'current',
      },
      { actorUsername, actorRole, ipAddress }
    );

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(exported.buffer);
  }

  async getAuditLogs(req, res) {
    const data = await auditService.getAuditLogs(req.query || {});
    res.json(data);
  }

  async getSystemOverview(_req, res) {
    const data = await systemHealthService.getSystemOverview();
    res.json(data);
  }

  async runRetentionCleanup(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);
    const result = await systemHealthService.runRetentionCleanup({
      actorUsername,
      actorRole,
      ipAddress,
    });
    res.json(result);
  }

  // --- Sprint 2: Course Catalog & Prerequisite DAG Management (US6 & US7) ---
  async listCourses(req, res) {
    const data = await courseCatalogService.listCourses({
      search: req.query?.search || '',
    });
    res.json(data);
  }

  async createCourse(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);
    const created = await courseCatalogService.createCourse(req.body, {
      actorUsername,
      actorRole,
      ipAddress,
    });
    res.status(201).json(created);
  }

  async updateCourse(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);
    const updated = await courseCatalogService.updateCourse(req.params.code, req.body, {
      actorUsername,
      actorRole,
      ipAddress,
    });
    res.json(updated);
  }

  async getPrerequisites(req, res) {
    const data = await prerequisiteService.getPrerequisiteGraph({
      search: req.query?.search || '',
    });
    res.json(data);
  }

  async addPrerequisite(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);
    const saved = await prerequisiteService.addPrerequisiteLink(req.body, {
      actorUsername,
      actorRole,
      ipAddress,
    });
    res.status(201).json(saved);
  }

  async removePrerequisite(req, res) {
    const actorUsername = req.client?.localUsername || req.session?.username || 'Administrator';
    const actorRole = req.client?.localRole || req.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);
    const removed = await prerequisiteService.removePrerequisiteLink(
      {
        courseCode: req.query?.courseCode,
        prereqCode: req.query?.prereqCode,
      },
      {
        actorUsername,
        actorRole,
        ipAddress,
      }
    );
    res.json(removed);
  }
}

export const adminController = new AdminController();
