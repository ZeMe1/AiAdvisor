import { prerequisiteRepository } from '../repositories/prerequisite.repository.mjs';
import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { curriculumRepository } from '../repositories/curriculum.repository.mjs';
import { normalizeCatalogCourseCode } from './course-catalog.service.mjs';
import { auditService, AUDIT_ACTIONS } from './audit.service.mjs';
import { HttpError } from '../errors/http-error.mjs';

export const GRADE_POINTS = {
  'A': 4.0,
  'A-': 3.67,
  'B+': 3.33,
  'B': 3.0,
  'B-': 2.67,
  'C+': 2.33,
  'C': 2.0,
  'C-': 1.67,
  'D+': 1.33,
  'D': 1.0,
  'FX': 0.0,
  'F': 0.0,
  'I': 0.0,
  'NA': 0.0,
};

const VALID_MIN_GRADES = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D']);
const VALID_LINK_TYPES = new Set(['prerequisite', 'corequisite']);

export function isGradeSatisfied(studentGrade, minGrade = 'D') {
  if (!studentGrade) return false;
  const sPts = GRADE_POINTS[studentGrade.toUpperCase().trim()];
  const reqPts = GRADE_POINTS[minGrade.toUpperCase().trim()] ?? 1.0;
  if (sPts === undefined) return false;
  return sPts >= reqPts;
}

export class PrerequisiteService {
  /**
   * Detects whether adding a dependency `courseCode` -> `prereqCode` (courseCode requires prereqCode)
   * introduces a cycle in the directed acyclic graph (DAG) in O(V + E) time using DFS.
   */
  detectCircularDependency(courseCode, prereqCode, existingRules = []) {
    const target = normalizeCatalogCourseCode(courseCode);
    const required = normalizeCatalogCourseCode(prereqCode);

    if (!target || !required) {
      return { hasCycle: false, cyclePath: [] };
    }

    if (target === required) {
      return {
        hasCycle: true,
        cyclePath: [target, required],
      };
    }

    // Build adjacency list: X -> [courses that X depends on]
    const dependsOn = new Map();
    for (const r of existingRules || []) {
      const fromCourse = normalizeCatalogCourseCode(r.course_code || r.courseCode);
      const toReq = normalizeCatalogCourseCode(
        r.prereq_course_code || r.prereq_code || r.prereqCourseCode || r.prereqCode
      );
      if (!fromCourse || !toReq) continue;
      // Ignore the exact edge being updated in place
      if (fromCourse === target && toReq === required) continue;
      if (!dependsOn.has(fromCourse)) dependsOn.set(fromCourse, []);
      dependsOn.get(fromCourse).push(toReq);
    }

    // Adding `target -> required` creates a cycle iff `required` can already reach `target`
    const visited = new Set();
    const path = [];

    const dfs = (curr) => {
      path.push(curr);
      if (curr === target) {
        return true;
      }
      visited.add(curr);
      const neighbors = dependsOn.get(curr) || [];
      for (const next of neighbors) {
        if (!visited.has(next)) {
          if (dfs(next)) return true;
        }
      }
      path.pop();
      return false;
    };

    if (dfs(required)) {
      return {
        hasCycle: true,
        cyclePath: [target, ...path],
      };
    }

    return {
      hasCycle: false,
      cyclePath: [],
    };
  }

  /**
   * Adds or updates a prerequisite/corequisite link after validating catalog membership and DAG acyclicity (US7).
   * Does NOT alter or invalidate already approved student study plans in student_semester_plans.
   */
  async addPrerequisiteLink(
    { courseCode, prereqCode, minGrade = 'D', type = 'prerequisite' } = {},
    actorContext = {}
  ) {
    const targetCourse = normalizeCatalogCourseCode(courseCode);
    const requiredCourse = normalizeCatalogCourseCode(prereqCode);

    if (!targetCourse || !requiredCourse) {
      throw HttpError.badRequest('Both target course code and required course code are required');
    }

    const cleanGrade = String(minGrade || 'D').toUpperCase().trim();
    if (!VALID_MIN_GRADES.has(cleanGrade)) {
      throw HttpError.badRequest(`Invalid minimum grade '${cleanGrade}'. Allowed: A through D.`);
    }

    const cleanType = String(type || 'prerequisite').toLowerCase().trim();
    if (!VALID_LINK_TYPES.has(cleanType)) {
      throw HttpError.badRequest(`Invalid link type '${cleanType}'. Allowed: prerequisite or corequisite.`);
    }

    // Immediate self-dependency guard
    if (targetCourse === requiredCourse) {
      throw HttpError.badRequest(
        `Circular dependency detected: ${targetCourse} -> ${requiredCourse}`
      );
    }

    // Verify both courses exist in the catalog
    const [targetExists, requiredExists] = await Promise.all([
      curriculumRepository.isCourseInCatalog(targetCourse),
      curriculumRepository.isCourseInCatalog(requiredCourse),
    ]);
    if (!targetExists) {
      throw HttpError.badRequest(`Course '${targetCourse}' does not exist in the course catalog`);
    }
    if (!requiredExists) {
      throw HttpError.badRequest(`Course '${requiredCourse}' does not exist in the course catalog`);
    }

    // DFS cycle check across the full DAG
    const existingRules = await prerequisiteRepository.getAllPrerequisites();
    const cycleCheck = this.detectCircularDependency(targetCourse, requiredCourse, existingRules);
    if (cycleCheck.hasCycle) {
      throw HttpError.badRequest(
        `Circular dependency detected: ${cycleCheck.cyclePath.join(' -> ')}`
      );
    }

    const saved = await prerequisiteRepository.addPrerequisite(
      targetCourse,
      requiredCourse,
      cleanGrade,
      cleanType
    );
    curriculumRepository.clearCatalogCache();

    await auditService.log({
      actorUsername: actorContext.actorUsername || 'Administrator',
      actorRole: actorContext.actorRole || 'Administrator',
      action: AUDIT_ACTIONS.PREREQUISITE_SAVED,
      targetType: 'prerequisite',
      targetId: `${targetCourse} -> ${requiredCourse}`,
      status: 'SUCCESS',
      ipAddress: actorContext.ipAddress || '',
      details: {
        courseCode: targetCourse,
        prereqCode: requiredCourse,
        minGrade: cleanGrade,
        type: cleanType,
      },
    });

    return {
      id: saved?.id ?? null,
      courseCode: targetCourse,
      prereqCode: requiredCourse,
      course_code: targetCourse,
      prereq_course_code: requiredCourse,
      minGrade: cleanGrade,
      min_grade: cleanGrade,
      type: cleanType,
    };
  }

  /**
   * Removes an existing prerequisite/corequisite link (US7).
   */
  async removePrerequisiteLink({ courseCode, prereqCode } = {}, actorContext = {}) {
    const targetCourse = normalizeCatalogCourseCode(courseCode);
    const requiredCourse = normalizeCatalogCourseCode(prereqCode);

    if (!targetCourse || !requiredCourse) {
      throw HttpError.badRequest('Both courseCode and prereqCode are required');
    }

    const removed = await prerequisiteRepository.removePrerequisite(targetCourse, requiredCourse);
    if (!removed) {
      throw HttpError.notFound(
        `Prerequisite link '${targetCourse} -> ${requiredCourse}' not found`
      );
    }

    curriculumRepository.clearCatalogCache();

    await auditService.log({
      actorUsername: actorContext.actorUsername || 'Administrator',
      actorRole: actorContext.actorRole || 'Administrator',
      action: AUDIT_ACTIONS.PREREQUISITE_DELETED,
      targetType: 'prerequisite',
      targetId: `${targetCourse} -> ${requiredCourse}`,
      status: 'SUCCESS',
      ipAddress: actorContext.ipAddress || '',
      details: {
        courseCode: targetCourse,
        prereqCode: requiredCourse,
      },
    });

    return {
      deleted: true,
      link: {
        id: removed.id ?? null,
        courseCode: removed.course_code,
        prereqCode: removed.prereq_course_code,
        minGrade: removed.min_grade,
        type: removed.type,
      },
    };
  }

  /**
   * Builds the DAG representation (nodes with topological levels, directed edges, links, and stats)
   * for Admin UI visualization & cycle diagnostics (US7).
   */
  async getPrerequisiteGraph({ search = '' } = {}) {
    const [allRules, catalogCourses] = await Promise.all([
      prerequisiteRepository.getAllPrerequisites(),
      courseCatalogRepository.listCourses(),
    ]);

    const catalogByCode = new Map();
    for (const c of catalogCourses || []) {
      catalogByCode.set(c.code.toUpperCase(), c);
    }

    // Visual edges flow chronologically left-to-right: prereq (from) -> target course (to)
    const allEdges = (allRules || []).map((r, idx) => {
      const from = normalizeCatalogCourseCode(r.prereq_course_code || r.prereq_code);
      const to = normalizeCatalogCourseCode(r.course_code);
      return {
        id: r.id != null ? Number(r.id) : idx + 1,
        from,
        to,
        courseCode: to,
        prereqCode: from,
        minGrade: String(r.min_grade || 'D').toUpperCase().trim(),
        type: String(r.type || 'prerequisite').toLowerCase().trim(),
      };
    });

    let activeEdges = allEdges;
    const trimmedSearch = String(search || '').trim().toLowerCase();

    if (trimmedSearch) {
      const compactSearch = trimmedSearch.replace(/[\s-]+/g, '');
      const forwardAdj = new Map();
      const reverseAdj = new Map();
      const allCodes = new Set();

      for (const e of allEdges) {
        allCodes.add(e.from);
        allCodes.add(e.to);
        if (!forwardAdj.has(e.from)) forwardAdj.set(e.from, []);
        forwardAdj.get(e.from).push(e.to);
        if (!reverseAdj.has(e.to)) reverseAdj.set(e.to, []);
        reverseAdj.get(e.to).push(e.from);
      }

      const seedNodes = new Set();
      for (const code of allCodes) {
        const cat = catalogByCode.get(code);
        const codeLower = code.toLowerCase();
        const codeCompact = codeLower.replace(/[\s-]+/g, '');
        const nameLower = String(cat?.name || '').toLowerCase();
        if (
          codeLower.includes(trimmedSearch) ||
          (compactSearch.length > 0 && codeCompact.includes(compactSearch)) ||
          nameLower.includes(trimmedSearch)
        ) {
          seedNodes.add(code);
        }
      }

      // Collect full connected ancestor + descendant chains for matching seed courses
      const reachable = new Set(seedNodes);
      const queueUp = [...seedNodes];
      while (queueUp.length > 0) {
        const curr = queueUp.shift();
        for (const prev of reverseAdj.get(curr) || []) {
          if (!reachable.has(prev)) {
            reachable.add(prev);
            queueUp.push(prev);
          }
        }
      }
      const queueDown = [...seedNodes];
      while (queueDown.length > 0) {
        const curr = queueDown.shift();
        for (const next of forwardAdj.get(curr) || []) {
          if (!reachable.has(next)) {
            reachable.add(next);
            queueDown.push(next);
          }
        }
      }

      activeEdges = allEdges.filter((e) => reachable.has(e.from) && reachable.has(e.to));
    }

    // Collect participating nodes & compute topological levels via Kahn's algorithm
    const nodeSet = new Set();
    const inDegree = new Map();
    const outDegree = new Map();
    const outgoing = new Map();

    for (const e of activeEdges) {
      nodeSet.add(e.from);
      nodeSet.add(e.to);
    }

    for (const code of nodeSet) {
      inDegree.set(code, 0);
      outDegree.set(code, 0);
      outgoing.set(code, []);
    }

    for (const e of activeEdges) {
      inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
      outDegree.set(e.from, (outDegree.get(e.from) || 0) + 1);
      outgoing.get(e.from).push(e.to);
    }

    const workingInDegree = new Map(inDegree);
    const levelMap = new Map();
    const queue = [];

    for (const [code, deg] of workingInDegree.entries()) {
      if (deg === 0) {
        levelMap.set(code, 0);
        queue.push(code);
      }
    }

    queue.sort((a, b) => a.localeCompare(b));

    let processedCount = 0;
    while (queue.length > 0) {
      const u = queue.shift();
      processedCount++;
      const uLevel = levelMap.get(u) || 0;
      for (const v of outgoing.get(u) || []) {
        levelMap.set(v, Math.max(levelMap.get(v) || 0, uLevel + 1));
        const nextDeg = (workingInDegree.get(v) || 0) - 1;
        workingInDegree.set(v, nextDeg);
        if (nextDeg === 0) {
          queue.push(v);
        }
      }
    }

    const isDagValid = processedCount === nodeSet.size;
    let maxLevel = 0;
    for (const lvl of levelMap.values()) {
      if (lvl > maxLevel) maxLevel = lvl;
    }

    const nodes = Array.from(nodeSet)
      .map((code) => {
        const cat = catalogByCode.get(code);
        const level = levelMap.has(code) ? levelMap.get(code) : maxLevel + 1;
        return {
          code,
          name: cat?.name || code,
          ects: cat?.ects ?? 5,
          level,
          inDegree: inDegree.get(code) || 0,
          outDegree: outDegree.get(code) || 0,
        };
      })
      .sort((a, b) => a.level - b.level || a.code.localeCompare(b.code));

    const links = activeEdges.map((e) => {
      const targetCat = catalogByCode.get(e.courseCode);
      const reqCat = catalogByCode.get(e.prereqCode);
      return {
        id: e.id,
        courseCode: e.courseCode,
        courseName: targetCat?.name || e.courseCode,
        prereqCode: e.prereqCode,
        prereqName: reqCat?.name || e.prereqCode,
        minGrade: e.minGrade,
        type: e.type,
      };
    });

    const prerequisiteCount = activeEdges.filter((e) => e.type !== 'corequisite').length;
    const corequisiteCount = activeEdges.filter((e) => e.type === 'corequisite').length;

    return {
      links,
      nodes,
      edges: activeEdges,
      stats: {
        totalLinks: activeEdges.length,
        prerequisiteCount,
        corequisiteCount,
        connectedCoursesCount: nodes.length,
        maxDepth: nodes.length > 0 ? Math.max(...nodes.map((n) => n.level)) + 1 : 0,
        isDagValid,
      },
    };
  }

  /**
   * Проверка доступности одного курса относительно списка пройденных предметов студента.
   * @param {string} courseCode
   * @param {Map<string, { status: string, grade: string|null }>} completedCoursesMap
   * @param {Array<{ prereq_course_code: string, min_grade: string, type: string }>} rules
   */
  checkCourseEligibility(courseCode, completedCoursesMap, rules = []) {
    const code = courseCode.toUpperCase().trim();
    const courseRules = rules.filter(
      (r) =>
        r.course_code?.toUpperCase().trim() === code ||
        r.courseCode?.toUpperCase().trim() === code
    );

    if (courseRules.length === 0) {
      return {
        eligible: true,
        status: 'eligible',
        missingPrerequisites: [],
        reason: null,
      };
    }

    const missingPrerequisites = [];
    let hasCorequisiteInProgress = false;

    for (const rule of courseRules) {
      const prereqCode = (
        rule.prereq_course_code ||
        rule.prereq_code ||
        rule.prereqCourseCode ||
        rule.prereqCode
      )
        .toUpperCase()
        .trim();
      const minGrade = (rule.min_grade || rule.minGrade || 'D').toUpperCase().trim();
      const isCoreq = (rule.type || 'prerequisite').toLowerCase() === 'corequisite';

      const studentCourse = completedCoursesMap.get(prereqCode);

      if (!studentCourse) {
        missingPrerequisites.push({
          code: prereqCode,
          minGrade,
          type: isCoreq ? 'corequisite' : 'prerequisite',
          reason: `Course ${prereqCode} is not completed`,
        });
        continue;
      }

      // Проверка пересдачи (retake): если студент пересдал курс и имеет статус passed
      const isPassedStatus = studentCourse.status === 'passed';
      const grade = studentCourse.grade ? studentCourse.grade.toUpperCase().trim() : null;

      if (studentCourse.status === 'failed' || grade === 'F' || grade === 'FX') {
        missingPrerequisites.push({
          code: prereqCode,
          minGrade,
          type: isCoreq ? 'corequisite' : 'prerequisite',
          reason: `Course ${prereqCode} was failed (Grade: ${grade || 'F'})`,
        });
        continue;
      }

      if (isCoreq && (studentCourse.status === 'taken' || grade === 'IP')) {
        hasCorequisiteInProgress = true;
        continue;
      }

      // Если есть конкретная оценка, проверяем соответствие минимальному баллу
      if (grade && !isGradeSatisfied(grade, minGrade)) {
        missingPrerequisites.push({
          code: prereqCode,
          minGrade,
          type: isCoreq ? 'corequisite' : 'prerequisite',
          reason: `Grade ${grade} in ${prereqCode} is below required minimum ${minGrade}`,
        });
        continue;
      }

      if (
        !isPassedStatus &&
        grade !== 'IP' &&
        (!grade || (GRADE_POINTS[grade] ?? 0) < (GRADE_POINTS[minGrade] ?? 1.0))
      ) {
        missingPrerequisites.push({
          code: prereqCode,
          minGrade,
          type: isCoreq ? 'corequisite' : 'prerequisite',
          reason: `Course ${prereqCode} is not passed`,
        });
      }
    }

    if (missingPrerequisites.length > 0) {
      const missingNames = missingPrerequisites
        .map((m) => `${m.code} (min ${m.minGrade})`)
        .join(', ');
      return {
        eligible: false,
        status: 'not_eligible',
        missingPrerequisites,
        reason: `Missing prerequisites: ${missingNames}`,
      };
    }

    if (hasCorequisiteInProgress) {
      return {
        eligible: true,
        status: 'corequisite',
        missingPrerequisites: [],
        reason: 'Eligible concurrently with corequisite course',
      };
    }

    return {
      eligible: true,
      status: 'eligible',
      missingPrerequisites: [],
      reason: null,
    };
  }

  /**
   * Оценка доступности для всего куррикулума студента.
   * Выполняется за O(N) в памяти (< 10 мс).
   */
  async evaluateCurriculum(curriculum, customRules = null) {
    const rules = customRules || (await prerequisiteRepository.getAllPrerequisites());

    const allCourses = curriculum?.semesters?.flatMap((s) => s.courses) ?? [];

    // Строим карту завершенных студентом предметов с учетом правила пересдач (retakes)
    const completedCoursesMap = new Map();
    for (const c of allCourses) {
      if (!c.code) continue;
      const codeKey = c.code.toUpperCase().trim();
      const existing = completedCoursesMap.get(codeKey);

      // Если курс сдан (passed) или имеет положительную оценку, он перекрывает старый неуспешный результат
      const isPassed = c.status === 'passed';
      const isPositiveGrade = c.grade && c.grade !== 'F' && c.grade !== 'FX';

      if (!existing) {
        completedCoursesMap.set(codeKey, c);
      } else if (isPassed || (existing.status !== 'passed' && isPositiveGrade)) {
        completedCoursesMap.set(codeKey, c);
      }
    }

    const coursesEligibility = {};
    let eligibleCount = 0;
    let notEligibleCount = 0;

    for (const c of allCourses) {
      if (!c.code) continue;
      const codeKey = c.code.toUpperCase().trim();
      const result = this.checkCourseEligibility(codeKey, completedCoursesMap, rules);
      coursesEligibility[codeKey] = {
        name: c.name,
        currentStatus: c.status,
        currentGrade: c.grade,
        ...result,
      };

      if (result.eligible) eligibleCount++;
      else notEligibleCount++;
    }

    return {
      summary: {
        totalEvaluated: allCourses.length,
        eligibleCount,
        notEligibleCount,
      },
      courses: coursesEligibility,
    };
  }
}

export const prerequisiteService = new PrerequisiteService();
