import { Router } from 'express';
import { adminController } from '../controllers/admin.controller.mjs';
import { requireAdmin } from '../middlewares/auth.middleware.mjs';
import { validateBody, validateQuery, validateParams } from '../middlewares/validate.mjs';
import { updateRoleSchema, blockUserSchema } from '../schemas/user.schema.mjs';
import { createGroupSchema, assignAdvisorSchema, enrollStudentSchema } from '../schemas/group.schema.mjs';
import { recommendationConfigSchema } from '../schemas/recommendation-config.schema.mjs';
import { guardrailConfigSchema } from '../schemas/guardrail-config.schema.mjs';
import { flagAssistantLogSchema } from '../schemas/assistant-logs.schema.mjs';
import {
  analyticsQuerySchema,
  previewReportQuerySchema,
  exportReportQuerySchema,
  groupIdParamSchema,
  auditLogsQuerySchema,
} from '../schemas/sprint7.schema.mjs';
import {
  coursesQuerySchema,
  courseCodeParamSchema,
  createCourseSchema,
  updateCourseSchema,
  prerequisitesQuerySchema,
  addPrerequisiteSchema,
  deletePrerequisiteQuerySchema,
} from '../schemas/sprint2.schema.mjs';
import { asyncHandler } from '../middlewares/error.middleware.mjs';

const router = Router();

router.use(requireAdmin);

// User Management
router.get('/users', asyncHandler((req, res) => adminController.listUsers(req, res)));
router.put('/users/:username/role', validateBody(updateRoleSchema), asyncHandler((req, res) => adminController.updateRole(req, res)));
router.put('/users/:username/block', validateBody(blockUserSchema), asyncHandler((req, res) => adminController.blockUser(req, res)));

// Group & Advisor Management (US13)
router.get('/groups', asyncHandler((req, res) => adminController.listGroups(req, res)));
router.post('/groups', validateBody(createGroupSchema), asyncHandler((req, res) => adminController.createGroup(req, res)));
router.delete('/groups/:id', asyncHandler((req, res) => adminController.deleteGroup(req, res)));
router.put('/groups/:id/advisor', validateBody(assignAdvisorSchema), asyncHandler((req, res) => adminController.assignAdvisor(req, res)));

// Group Students Enrollment (US13)
router.get('/groups/:id/members', asyncHandler((req, res) => adminController.listGroupMembers(req, res)));
router.post('/groups/:id/members', validateBody(enrollStudentSchema), asyncHandler((req, res) => adminController.enrollStudent(req, res)));
router.delete('/groups/:id/members/:username', asyncHandler((req, res) => adminController.removeStudent(req, res)));

// Curriculum Management (US14)
router.get('/curriculums', asyncHandler((req, res) => adminController.listCurriculums(req, res)));
router.post('/curriculums/preview', asyncHandler((req, res) => adminController.previewCurriculum(req, res)));
router.post('/curriculums', asyncHandler((req, res) => adminController.importCurriculum(req, res)));
router.get('/curriculums/:id', asyncHandler((req, res) => adminController.getCurriculum(req, res)));
router.patch('/curriculums/:id/publish', asyncHandler((req, res) => adminController.setCurriculumPublished(req, res)));
router.delete('/curriculums/:id', asyncHandler((req, res) => adminController.deleteCurriculum(req, res)));
router.get('/curriculums/:id/students', asyncHandler((req, res) => adminController.listCurriculumStudents(req, res)));
router.post('/curriculums/:id/students', asyncHandler((req, res) => adminController.assignCurriculumStudent(req, res)));
router.delete('/curriculums/:id/students/:username', asyncHandler((req, res) => adminController.removeCurriculumStudent(req, res)));

// Recommendation Engine Configuration (US20)
router.get('/recommendations/config', asyncHandler((req, res) => adminController.getRecommendationConfig(req, res)));
router.put('/recommendations/config', validateBody(recommendationConfigSchema), asyncHandler((req, res) => adminController.updateRecommendationConfig(req, res)));
router.post('/recommendations/config/reset', asyncHandler((req, res) => adminController.resetRecommendationConfig(req, res)));

// AI Assistant Guardrails Configuration (US24)
router.get('/guardrails/config', asyncHandler((req, res) => adminController.getGuardrailConfig(req, res)));
router.put('/guardrails/config', validateBody(guardrailConfigSchema), asyncHandler((req, res) => adminController.updateGuardrailConfig(req, res)));
router.post('/guardrails/config/reset', asyncHandler((req, res) => adminController.resetGuardrailConfig(req, res)));

// Assistant Conversation Logs & ML Review Queue (US25)
router.get('/assistant-logs', asyncHandler((req, res) => adminController.getAssistantLogs(req, res)));
router.post('/assistant-logs/:messageId/flag', validateBody(flagAssistantLogSchema), asyncHandler((req, res) => adminController.flagAssistantLog(req, res)));
router.delete('/assistant-logs/:messageId/flag', asyncHandler((req, res) => adminController.removeAssistantLogFlag(req, res)));
router.post('/assistant-logs/purge', asyncHandler((req, res) => adminController.purgeAssistantLogs(req, res)));

// Platform Analytics, Group Progress Reports, Audit Trail & System Health (US31-US35)
router.get(
  '/analytics',
  validateQuery(analyticsQuerySchema),
  asyncHandler((req, res) => adminController.getAnalytics(req, res))
);
router.get(
  '/reports/groups/:id/preview',
  validateParams(groupIdParamSchema),
  validateQuery(previewReportQuerySchema),
  asyncHandler((req, res) => adminController.previewGroupReport(req, res))
);
router.get(
  '/reports/groups/:id/export',
  validateParams(groupIdParamSchema),
  validateQuery(exportReportQuerySchema),
  asyncHandler((req, res) => adminController.exportGroupReport(req, res))
);
router.get(
  '/audit-logs',
  validateQuery(auditLogsQuerySchema),
  asyncHandler((req, res) => adminController.getAuditLogs(req, res))
);
router.get(
  '/system/overview',
  asyncHandler((req, res) => adminController.getSystemOverview(req, res))
);
router.post(
  '/system/retention-cleanup',
  asyncHandler((req, res) => adminController.runRetentionCleanup(req, res))
);

// Course Catalog & Prerequisite DAG Management (US6 & US7)
router.get(
  '/courses',
  validateQuery(coursesQuerySchema),
  asyncHandler((req, res) => adminController.listCourses(req, res))
);
router.post(
  '/courses',
  validateBody(createCourseSchema),
  asyncHandler((req, res) => adminController.createCourse(req, res))
);
router.put(
  '/courses/:code',
  validateParams(courseCodeParamSchema),
  validateBody(updateCourseSchema),
  asyncHandler((req, res) => adminController.updateCourse(req, res))
);
router.get(
  '/prerequisites',
  validateQuery(prerequisitesQuerySchema),
  asyncHandler((req, res) => adminController.getPrerequisites(req, res))
);
router.post(
  '/prerequisites',
  validateBody(addPrerequisiteSchema),
  asyncHandler((req, res) => adminController.addPrerequisite(req, res))
);
router.delete(
  '/prerequisites',
  validateQuery(deletePrerequisiteQuerySchema),
  asyncHandler((req, res) => adminController.removePrerequisite(req, res))
);

export default router;
