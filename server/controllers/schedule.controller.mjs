import { scheduleService } from '../services/schedule.service.mjs';
import { prerequisiteService } from '../services/prerequisite.service.mjs';
import { curriculumService } from '../services/curriculum.service.mjs';
import { recommendationService } from '../services/recommendation.service.mjs';
import { simulationService } from '../services/simulation.service.mjs';
import { planService } from '../services/plan.service.mjs';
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
    const sduCurriculum = await scheduleService.getCurriculum(req.client);
    const username = req.session?.username || req.client?.localUsername;
    const studentCompleted = sduCurriculum?.semesters?.flatMap((s) => s.courses) || [];

    const roadmapData = await curriculumService.getRoadmapCurriculumsForStudent(
      username,
      studentCompleted,
      sduCurriculum
    );
    res.json(roadmapData);
  }

  async getEligibility(req, res) {
    const sduCurriculum = await scheduleService.getCurriculum(req.client);
    const result = await prerequisiteService.evaluateCurriculum(sduCurriculum);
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
    const { code, mufSqId } = req.query;
    const data = await scheduleService.getSections(req.client, code, mufSqId);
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
}

export const scheduleController = new ScheduleController();
