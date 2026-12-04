import { scheduleService } from '../services/schedule.service.mjs';
import { sduBridgeService } from '../services/sdu-bridge.service.mjs';
import { prerequisiteService } from '../services/prerequisite.service.mjs';
import { curriculumService } from '../services/curriculum.service.mjs';
import { recommendationService } from '../services/recommendation.service.mjs';
import { simulationService } from '../services/simulation.service.mjs';
import { planService } from '../services/plan.service.mjs';
import { transcriptService } from '../services/transcript.service.mjs';
import { academicProgressService } from '../services/academic-progress.service.mjs';
import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { prerequisiteRepository } from '../repositories/prerequisite.repository.mjs';
import { analyticsRepository } from '../repositories/analytics.repository.mjs';

export class ScheduleController {
  async getMe(req, res) {
    const forceRefresh = req.query.refresh === '1';
    const data = await scheduleService.getMe(req.client, forceRefresh);
    const username = req.client?.localUsername || req.session?.username;
    if (data && username && (!data.user || !data.user.username)) {
      data.user = { ...(data.user || {}), username };
    }
    if (username) {
      analyticsRepository.recordEventSafe({ username, eventType: 'portal_active' });
    }
    res.json(data);
  }

  async getCurriculum(req, res) {
    const data = await scheduleService.getCurriculum(req.client);
    res.json(data);
  }

  async getRoadmap(req, res) {
    const username = req.session?.username || req.client?.localUsername;
    const mergedCurriculum = await transcriptService.resolveCurriculumWithTranscript(
      req.client,
      username,
      { includeCatalogScaffold: false, allowEmptyFallback: false }
    );
    const studentCompleted = mergedCurriculum?.semesters?.flatMap((s) => s.courses) || [];

    const roadmapData = await curriculumService.getRoadmapCurriculumsForStudent(
      username,
      studentCompleted,
      mergedCurriculum
    );
    res.json(roadmapData);
  }

  async getEligibility(req, res) {
    const username = req.session?.username || req.client?.localUsername;
    const mergedCurriculum = await transcriptService.resolveCurriculumWithTranscript(
      req.client,
      username,
      { includeCatalogScaffold: false, allowEmptyFallback: true }
    );
    const [result, catalogCourses, rules] = await Promise.all([
      prerequisiteService.evaluateCurriculum(mergedCurriculum),
      courseCatalogRepository.listCourses().catch(() => []),
      prerequisiteRepository.getAllPrerequisites().catch(() => []),
    ]);

    // Ensure catalog courses not yet listed in SDU curriculum also report accurate eligibility
    if (Array.isArray(catalogCourses) && catalogCourses.length > 0) {
      const completedMap = new Map();
      for (const c of mergedCurriculum?.semesters?.flatMap((s) => s.courses || []) || []) {
        if (!c?.code) continue;
        const codeKey = c.code.toUpperCase().trim();
        const existing = completedMap.get(codeKey);
        const isPassed = c.status === 'passed';
        const isPosGrade = c.grade && c.grade !== 'F' && c.grade !== 'FX';
        if (!existing || isPassed || (existing.status !== 'passed' && isPosGrade)) {
          completedMap.set(codeKey, c);
        }
      }

      for (const cat of catalogCourses) {
        const codeKey = cat.code.toUpperCase().trim();
        if (result.courses[codeKey]) continue;
        const check = prerequisiteService.checkCourseEligibility(codeKey, completedMap, rules);
        result.courses[codeKey] = {
          name: cat.name,
          currentStatus: 'not_taken',
          currentGrade: null,
          ...check,
        };
      }
    }

    res.json(result);
  }

  async getRecommendations(req, res) {
    const data = await recommendationService.getRecommendations(req.client);
    const username = req.client?.localUsername || req.session?.username;
    if (username) {
      analyticsRepository.recordEventSafe({ username, eventType: 'ai_recommendation' });
    }
    res.json(data);
  }

  async submitRecommendationFeedback(req, res) {
    const { courseCode, isInterested, targetSemester } = req.body;
    const result = await recommendationService.submitFeedback(req.client, {
      courseCode,
      isInterested,
      targetSemester,
    });
    res.json(result);
  }

  async getSections(req, res) {
    const { code, mufSqId, refresh, cacheOnly } = req.query;
    const data = await scheduleService.getSections(req.client, code, mufSqId, {
      forceRefresh: refresh === '1',
      cacheOnly: cacheOnly === '1',
    });
    const username = req.client?.localUsername || req.session?.username;
    if (username && code && !data?.cacheMiss) {
      analyticsRepository.recordEventSafe({
        username,
        eventType: 'course_view',
        courseCode: code,
      });
    }
    res.json(data);
  }

  async getBridgeContext(req, res) {
    const code = String(req.query.code || '').trim();
    const ctx = await sduBridgeService.getBridgeContext(req.session, code);
    res.json(ctx);
  }

  async syncBridgeMe(req, res) {
    const data = await sduBridgeService.ingestMeEnvelope(req.session, req.body || {});
    res.json(data);
  }

  async syncBridgeSections(req, res) {
    const data = await sduBridgeService.ingestSectionsEnvelope(req.session, req.body || {});
    res.json(data);
  }

  async syncBridgeElectives(req, res) {
    const data = await sduBridgeService.ingestElectivesEnvelope(req.session, req.body || {});
    res.json(data);
  }

  async search(req, res) {
    const { code } = req.query;
    const data = await scheduleService.searchCourse(req.client, code);
    const username = req.client?.localUsername || req.session?.username;
    if (username && code) {
      analyticsRepository.recordEventSafe({
        username,
        eventType: 'course_view',
        courseCode: code,
      });
    }
    res.json(data);
  }

  async getElectives(req, res) {
    const data = await scheduleService.getElectives(req.client, req.body);
    if (Array.isArray(data?.courses) && data.courses.some((c) => !c.name || c.ects == null)) {
      const catalog = await courseCatalogRepository.listCourses().catch(() => []);
      const byCode = new Map(catalog.map((c) => [String(c.code).toUpperCase().trim(), c]));
      data.courses = data.courses.map((c) => {
        const hit = byCode.get(String(c.code || '').toUpperCase().trim());
        if (!hit) return c;
        return {
          ...c,
          name: c.name || hit.name,
          ects: c.ects ?? hit.ects,
          credits: c.credits ?? (hit.ects >= 5 ? 3 : hit.ects >= 3 ? 2 : 1),
        };
      });
    }
    res.json(data);
  }

  async simulateWhatIf(req, res) {
    const { targetEctsPerSemester, numSemesters } = req.body || {};
    const result = await simulationService.simulateWhatIf(req.client, {
      targetEctsPerSemester,
      numSemesters,
    });
    res.json(result);
  }

  async getSimulation(req, res) {
    const { targetEctsPerSemester, numSemesters } = req.query || {};
    const result = await simulationService.simulateWhatIf(req.client, {
      targetEctsPerSemester: targetEctsPerSemester ? Number(targetEctsPerSemester) : 21,
      numSemesters: numSemesters ? Number(numSemesters) : 2,
    });
    res.json(result);
  }

  async generatePlan(req, res) {
    const { targetSemester, maxEcts } = req.body || {};
    const result = await planService.generatePersonalizedPlan(req.client, {
      targetSemester,
      maxEcts,
    });
    const username = req.client?.localUsername || req.session?.username;
    if (username) {
      analyticsRepository.recordEventSafe({ username, eventType: 'study_plan_generated' });
    }
    res.json(result);
  }

  async savePlan(req, res) {
    const { targetSemester, courses, totalEcts } = req.body || {};
    const result = await planService.saveApprovedPlan(req.client, {
      targetSemester,
      courses,
      totalEcts,
    });
    res.json(result);
  }

  async getSavedPlan(req, res) {
    const { targetSemester } = req.query || {};
    const result = await planService.getApprovedPlan(req.client, targetSemester);
    res.json(result);
  }

  // --- Sprint 2: Academic Progress & Transcript Upload/Management (US9 & US10) ---
  async getProgress(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await academicProgressService.getStudentProgress(req.client, username);
    res.json(data);
  }

  async getTranscriptCatalogOptions(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.getCatalogOptions(username, req.client);
    res.json(data);
  }

  async parseTranscript(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.previewTranscriptUpload(username, req.body, req.client);
    res.json(data);
  }

  async confirmTranscript(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.confirmTranscript(username, req.body, req.client);
    res.json(data);
  }

  async addManualTranscriptEntry(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.addManualEntry(username, req.body, req.client);
    res.json(data);
  }

  async deleteTranscriptEntry(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.deleteEntry(username, req.params.id);
    res.json(data);
  }

  async deleteTranscriptUpload(req, res) {
    const username = req.client?.localUsername || req.session?.username;
    const data = await transcriptService.deleteUpload(username, req.params.id);
    res.json(data);
  }
}

export const scheduleController = new ScheduleController();
