import { courseCatalogRepository } from '../repositories/course-catalog.repository.mjs';
import { curriculumRepository } from '../repositories/curriculum.repository.mjs';
import { prerequisiteRepository } from '../repositories/prerequisite.repository.mjs';
import { auditService, AUDIT_ACTIONS } from './audit.service.mjs';
import { HttpError } from '../errors/http-error.mjs';

/**
 * Normalizes a university course code (e.g. "cs101", "CS-101", "  cs  101 ") -> "CS 101".
 */
export function normalizeCatalogCourseCode(raw) {
  if (!raw) return '';
  const trimmed = String(raw).trim().toUpperCase();
  const match = trimmed.match(/^([A-Z]{2,6})\s*-?\s*(\d{2,4}[A-Z]?)$/);
  if (match) {
    return `${match[1]} ${match[2]}`;
  }
  return trimmed.replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ');
}

export class CourseCatalogService {
  async listCourses({ search = '' } = {}) {
    const courses = await courseCatalogRepository.listCourses({ search });
    return {
      courses,
      total: courses.length,
    };
  }

  async getCourseByCode(rawCode) {
    const normalizedCode = normalizeCatalogCourseCode(rawCode);
    if (!normalizedCode) {
      throw HttpError.badRequest('Course code is required');
    }
    const found = await courseCatalogRepository.findByCode(normalizedCode);
    if (!found) {
      throw HttpError.notFound(`Course '${normalizedCode}' not found in catalog`);
    }
    return found;
  }

  async createCourse({ code, name, ects = 5, description = '' } = {}, actorContext = {}) {
    const normalizedCode = normalizeCatalogCourseCode(code);
    if (!normalizedCode || normalizedCode.length < 2) {
      throw HttpError.badRequest('Course code must be at least 2 characters');
    }

    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) {
      throw HttpError.badRequest('Course title must be at least 2 characters');
    }

    const parsedEcts = ects !== undefined && ects !== null ? Number(ects) : 5;
    if (!Number.isFinite(parsedEcts) || parsedEcts < 0 || parsedEcts > 30) {
      throw HttpError.badRequest('ECTS credits must be between 0 and 30');
    }

    // US6 QAT Scenario 2: Check uniqueness by normalized code & compact code ("CS 101" === "cs-101" === "cs101")
    const existingDirect = await courseCatalogRepository.findByCode(normalizedCode);
    if (existingDirect) {
      throw HttpError.badRequest('Course code must be unique');
    }

    const compactTarget = normalizedCode.replace(/[\s-]+/g, '');
    const allCourses = await courseCatalogRepository.listCourses();
    const existingCompact = allCourses.find(
      (c) => c.code.replace(/[\s-]+/g, '') === compactTarget
    );
    if (existingCompact) {
      throw HttpError.badRequest('Course code must be unique');
    }

    let created;
    try {
      created = await courseCatalogRepository.insertCourse({
        code: normalizedCode,
        name: cleanName,
        ects: Math.round(parsedEcts),
        description: String(description ?? '').trim(),
      });
    } catch (err) {
      if (err?.code === '23505') {
        throw HttpError.badRequest('Course code must be unique');
      }
      throw err;
    }

    // US6 Constraint: Immediately invalidate in-memory catalog & prerequisite caches
    curriculumRepository.clearCatalogCache();
    prerequisiteRepository.clearCache();

    await auditService.log({
      actorUsername: actorContext.actorUsername || 'Administrator',
      actorRole: actorContext.actorRole || 'Administrator',
      action: AUDIT_ACTIONS.COURSE_CREATED,
      targetType: 'course_catalog',
      targetId: created.code,
      status: 'SUCCESS',
      ipAddress: actorContext.ipAddress || '',
      details: {
        code: created.code,
        name: created.name,
        ects: created.ects,
      },
    });

    return created;
  }

  async updateCourse(rawCode, { name, ects, description = '' } = {}, actorContext = {}) {
    const normalizedCode = normalizeCatalogCourseCode(rawCode);
    if (!normalizedCode) {
      throw HttpError.badRequest('Course code is required');
    }

    let existing = await courseCatalogRepository.findByCode(normalizedCode);
    if (!existing) {
      const compactTarget = normalizedCode.replace(/[\s-]+/g, '');
      const allCourses = await courseCatalogRepository.listCourses();
      existing = allCourses.find((c) => c.code.replace(/[\s-]+/g, '') === compactTarget) || null;
    }
    if (!existing) {
      throw HttpError.notFound(`Course '${normalizedCode}' not found in catalog`);
    }

    const cleanName = String(name ?? '').trim();
    if (cleanName.length < 2) {
      throw HttpError.badRequest('Course title must be at least 2 characters');
    }

    const parsedEcts = Number(ects);
    if (!Number.isFinite(parsedEcts) || parsedEcts < 0 || parsedEcts > 30) {
      throw HttpError.badRequest('ECTS credits must be between 0 and 30');
    }

    const updated = await courseCatalogRepository.updateCourse(existing.code, {
      name: cleanName,
      ects: Math.round(parsedEcts),
      description: String(description ?? '').trim(),
    });

    // US6 Constraint: Immediately invalidate in-memory catalog & prerequisite caches
    curriculumRepository.clearCatalogCache();
    prerequisiteRepository.clearCache();

    await auditService.log({
      actorUsername: actorContext.actorUsername || 'Administrator',
      actorRole: actorContext.actorRole || 'Administrator',
      action: AUDIT_ACTIONS.COURSE_UPDATED,
      targetType: 'course_catalog',
      targetId: updated.code,
      status: 'SUCCESS',
      ipAddress: actorContext.ipAddress || '',
      details: {
        code: updated.code,
        name: updated.name,
        ects: updated.ects,
      },
    });

    return updated;
  }
}

export const courseCatalogService = new CourseCatalogService();
