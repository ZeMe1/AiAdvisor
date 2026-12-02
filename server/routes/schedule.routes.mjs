import { Router } from 'express';
import { scheduleController } from '../controllers/schedule.controller.mjs';
import { requireAuth } from '../middlewares/auth.middleware.mjs';
import { validateQuery, validateBody, validateParams } from '../middlewares/validate.mjs';
import { sectionsQuerySchema, searchQuerySchema, electivesBodySchema, simulationBodySchema } from '../schemas/schedule.schema.mjs';
import {
  parseTranscriptFileSchema,
  confirmTranscriptSchema,
  manualTranscriptEntrySchema,
  transcriptIdParamSchema,
} from '../schemas/sprint2.schema.mjs';
import { asyncHandler } from '../middlewares/error.middleware.mjs';

const router = Router();

router.use(requireAuth);

router.get('/me', asyncHandler((req, res) => scheduleController.getMe(req, res)));
router.get('/curriculum', asyncHandler((req, res) => scheduleController.getCurriculum(req, res)));
router.get('/roadmap', asyncHandler((req, res) => scheduleController.getRoadmap(req, res)));
router.get('/eligibility', asyncHandler((req, res) => scheduleController.getEligibility(req, res)));
router.get('/recommendations', asyncHandler((req, res) => scheduleController.getRecommendations(req, res)));
router.post('/recommendations/feedback', asyncHandler((req, res) => scheduleController.submitRecommendationFeedback(req, res)));
router.get('/simulation', asyncHandler((req, res) => scheduleController.getSimulation(req, res)));
router.post('/simulation', validateBody(simulationBodySchema), asyncHandler((req, res) => scheduleController.simulateWhatIf(req, res)));
router.post('/plan/generate', asyncHandler((req, res) => scheduleController.generatePlan(req, res)));
router.post('/plan/save', asyncHandler((req, res) => scheduleController.savePlan(req, res)));
router.get('/plan', asyncHandler((req, res) => scheduleController.getSavedPlan(req, res)));
router.get('/sections', validateQuery(sectionsQuerySchema), asyncHandler((req, res) => scheduleController.getSections(req, res)));
router.get('/search', validateQuery(searchQuerySchema), asyncHandler((req, res) => scheduleController.search(req, res)));
router.post('/electives', validateBody(electivesBodySchema), asyncHandler((req, res) => scheduleController.getElectives(req, res)));

// Cloudflare Edge SDU Bridge synchronization endpoints (ECDSA P-256 verified)
router.get('/bridge/context', asyncHandler((req, res) => scheduleController.getBridgeContext(req, res)));
router.post('/bridge/me', asyncHandler((req, res) => scheduleController.syncBridgeMe(req, res)));
router.post('/bridge/sections', asyncHandler((req, res) => scheduleController.syncBridgeSections(req, res)));
router.post('/bridge/electives', asyncHandler((req, res) => scheduleController.syncBridgeElectives(req, res)));

// Academic Progress & Transcript Management (US9 & US10)
router.get('/progress', asyncHandler((req, res) => scheduleController.getProgress(req, res)));
router.get(
  '/transcript/catalog-options',
  asyncHandler((req, res) => scheduleController.getTranscriptCatalogOptions(req, res))
);
router.post(
  '/transcript/parse',
  validateBody(parseTranscriptFileSchema),
  asyncHandler((req, res) => scheduleController.parseTranscript(req, res))
);
router.post(
  '/transcript/confirm',
  validateBody(confirmTranscriptSchema),
  asyncHandler((req, res) => scheduleController.confirmTranscript(req, res))
);
router.post(
  '/transcript/manual',
  validateBody(manualTranscriptEntrySchema),
  asyncHandler((req, res) => scheduleController.addManualTranscriptEntry(req, res))
);
router.delete(
  '/transcript/entries/:id',
  validateParams(transcriptIdParamSchema),
  asyncHandler((req, res) => scheduleController.deleteTranscriptEntry(req, res))
);
router.delete(
  '/transcript/uploads/:id',
  validateParams(transcriptIdParamSchema),
  asyncHandler((req, res) => scheduleController.deleteTranscriptUpload(req, res))
);

export default router;
