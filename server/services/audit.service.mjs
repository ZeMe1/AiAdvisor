import { auditRepository } from '../repositories/audit.repository.mjs';

export const AUDIT_RETENTION_DAYS = 365;

export const AUDIT_ACTIONS = Object.freeze({
  REPORT_EXPORT_CSV: 'REPORT_EXPORT_CSV',
  REPORT_EXPORT_PDF: 'REPORT_EXPORT_PDF',
  UNAUTHORIZED_CHAT_ACCESS: 'UNAUTHORIZED_CHAT_ACCESS',
  USER_ROLE_UPDATED: 'USER_ROLE_UPDATED',
  USER_BLOCK_CHANGED: 'USER_BLOCK_CHANGED',
  GROUP_CREATED: 'GROUP_CREATED',
  GROUP_DELETED: 'GROUP_DELETED',
  GROUP_ADVISOR_ASSIGNED: 'GROUP_ADVISOR_ASSIGNED',
  GROUP_STUDENT_ENROLLED: 'GROUP_STUDENT_ENROLLED',
  GROUP_STUDENT_REMOVED: 'GROUP_STUDENT_REMOVED',
  CURRICULUM_IMPORTED: 'CURRICULUM_IMPORTED',
  CURRICULUM_PUBLISH_CHANGED: 'CURRICULUM_PUBLISH_CHANGED',
  CURRICULUM_DELETED: 'CURRICULUM_DELETED',
  COURSE_CREATED: 'COURSE_CREATED',
  COURSE_UPDATED: 'COURSE_UPDATED',
  PREREQUISITE_SAVED: 'PREREQUISITE_SAVED',
  PREREQUISITE_DELETED: 'PREREQUISITE_DELETED',
  RECOMMENDATION_CONFIG_UPDATED: 'RECOMMENDATION_CONFIG_UPDATED',
  RECOMMENDATION_CONFIG_RESET: 'RECOMMENDATION_CONFIG_RESET',
  GUARDRAIL_CONFIG_UPDATED: 'GUARDRAIL_CONFIG_UPDATED',
  GUARDRAIL_CONFIG_RESET: 'GUARDRAIL_CONFIG_RESET',
  ASSISTANT_LOG_FLAGGED: 'ASSISTANT_LOG_FLAGGED',
  ASSISTANT_LOG_UNFLAGGED: 'ASSISTANT_LOG_UNFLAGGED',
  DATA_RETENTION_CLEANUP: 'DATA_RETENTION_CLEANUP',
});

const FORBIDDEN_DETAIL_KEYS =
  /^(password|password_hash|passwd|pwd|secret|token|cookie|sdu_jar|content|message|messages|rawcourses|filebase64)$/i;

export function classifyAuditAction(action = '') {
  const upper = String(action || '').toUpperCase();
  if (upper.startsWith('REPORT_EXPORT')) return 'export';
  if (upper.startsWith('UNAUTHORIZED_')) return 'security';
  if (upper.startsWith('USER_')) return 'user';
  if (upper.startsWith('GROUP_')) return 'group';
  if (
    upper.startsWith('CURRICULUM_') ||
    upper.startsWith('COURSE_') ||
    upper.startsWith('PREREQUISITE_')
  ) {
    return 'curriculum';
  }
  if (upper.includes('CONFIG_') || upper.startsWith('ASSISTANT_LOG_')) return 'ai_policy';
  if (upper.includes('RETENTION') || upper.includes('CLEANUP')) return 'maintenance';
  return 'system';
}

export function extractRequestIp(req) {
  if (!req) return '';
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0] || '').split(',')[0].trim();
  }
  return String(req.ip || req.socket?.remoteAddress || '').trim();
}

export class AuditService {
  /**
   * Strips any credentials, session cookies, raw file payloads, or private chat message bodies
   * before persisting metadata into audit_logs.
   */
  sanitizeDetails(input, depth = 0) {
    if (!input || typeof input !== 'object' || depth > 3) {
      return {};
    }
    if (Array.isArray(input)) {
      return input.slice(0, 25).map((item) =>
        item && typeof item === 'object' ? this.sanitizeDetails(item, depth + 1) : item
      );
    }

    const clean = {};
    for (const [key, val] of Object.entries(input)) {
      if (FORBIDDEN_DETAIL_KEYS.test(key)) continue;
      if (val === undefined) continue;
      if (val && typeof val === 'object') {
        clean[key] = Array.isArray(val)
          ? val.slice(0, 25).map((v) => (v && typeof v === 'object' ? this.sanitizeDetails(v, depth + 1) : v))
          : this.sanitizeDetails(val, depth + 1);
      } else if (typeof val === 'string') {
        clean[key] = val.length > 300 ? `${val.slice(0, 297)}...` : val;
      } else {
        clean[key] = val;
      }
    }
    return clean;
  }

  normalizeEntry(row) {
    if (!row) return null;
    let parsedDetails = {};
    if (typeof row.details === 'string') {
      try {
        parsedDetails = JSON.parse(row.details);
      } catch {
        parsedDetails = {};
      }
    } else if (row.details && typeof row.details === 'object') {
      parsedDetails = row.details;
    }

    const createdAt = row.created_at
      ? new Date(row.created_at).toISOString()
      : new Date().toISOString();

    return {
      id: Number(row.id),
      actorUsername: row.actor_username,
      actorRole: row.actor_role || 'System',
      action: row.action,
      category: classifyAuditAction(row.action),
      targetType: row.target_type,
      targetId: row.target_id || '',
      status: row.status || 'SUCCESS',
      ipAddress: row.ip_address || '',
      details: parsedDetails,
      createdAt,
    };
  }

  /**
   * Fail-safe audit recorder: never throws into business or security flows.
   */
  async log({
    actorUsername = 'System',
    actorRole = 'System',
    action,
    targetType = 'system',
    targetId = '',
    status = 'SUCCESS',
    ipAddress = '',
    details = {},
    createdAt = null,
  } = {}) {
    if (!action) return null;
    try {
      const safeDetails = this.sanitizeDetails(details);
      const saved = await auditRepository.insertLog({
        actorUsername,
        actorRole,
        action,
        targetType,
        targetId,
        status,
        ipAddress,
        details: safeDetails,
        createdAt,
      });
      return this.normalizeEntry(saved);
    } catch (err) {
      console.warn('[auditService] Failed to persist audit log:', err?.message || err);
      return null;
    }
  }

  async logFromRequest(
    req,
    { action, targetType = 'system', targetId = '', status = 'SUCCESS', details = {} } = {}
  ) {
    const actorUsername =
      req?.client?.localUsername || req?.session?.username || 'Administrator';
    const actorRole =
      req?.client?.localRole || req?.session?.role || 'Administrator';
    const ipAddress = extractRequestIp(req);

    return this.log({
      actorUsername,
      actorRole,
      action,
      targetType,
      targetId,
      status,
      ipAddress,
      details,
    });
  }

  async getAuditLogs({
    action = 'all',
    status = 'all',
    actor = '',
    from = '',
    to = '',
    limit = 100,
  } = {}) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const fetchPoolSize = Math.max(400, safeLimit * 4);
    const rawRows = await auditRepository.listLogs(fetchPoolSize);
    const allNormalized = (rawRows || []).map((r) => this.normalizeEntry(r)).filter(Boolean);

    const actionFilter = action && String(action).toLowerCase() !== 'all'
      ? String(action).trim().toUpperCase()
      : null;
    const statusFilter = status && String(status).toLowerCase() !== 'all'
      ? String(status).trim().toUpperCase()
      : null;
    const actorFilter = actor ? String(actor).trim().toLowerCase() : null;

    let minMs = null;
    let maxMs = null;
    if (from) {
      const parsedFrom = new Date(from).getTime();
      if (!Number.isNaN(parsedFrom)) minMs = parsedFrom;
    }
    if (to) {
      const trimmedTo = String(to).trim();
      const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmedTo);
      const parsedTo = new Date(isDateOnly ? `${trimmedTo}T23:59:59.999Z` : trimmedTo).getTime();
      if (!Number.isNaN(parsedTo)) maxMs = parsedTo;
    }

    const filtered = allNormalized.filter((entry) => {
      if (actionFilter) {
        if (actionFilter === 'EXPORTS' && entry.category !== 'export') return false;
        else if (actionFilter === 'SECURITY' && entry.category !== 'security') return false;
        else if (
          actionFilter !== 'EXPORTS' &&
          actionFilter !== 'SECURITY' &&
          entry.action.toUpperCase() !== actionFilter &&
          entry.category.toUpperCase() !== actionFilter
        ) {
          return false;
        }
      }

      if (statusFilter && entry.status.toUpperCase() !== statusFilter) {
        return false;
      }

      if (actorFilter && !entry.actorUsername.toLowerCase().includes(actorFilter)) {
        return false;
      }

      const ts = new Date(entry.createdAt).getTime();
      if (minMs !== null && ts < minMs) return false;
      if (maxMs !== null && ts > maxMs) return false;

      return true;
    });

    const summary = {
      total: filtered.length,
      exportsCount: filtered.filter((e) => e.category === 'export').length,
      securityDeniedCount: filtered.filter(
        (e) => e.status === 'DENIED' || e.category === 'security'
      ).length,
      adminMutationsCount: filtered.filter(
        (e) => e.category !== 'export' && e.category !== 'security'
      ).length,
    };

    return {
      summary,
      logs: filtered.slice(0, safeLimit),
      availableActions: Object.values(AUDIT_ACTIONS),
      retentionDays: AUDIT_RETENTION_DAYS,
    };
  }

  async purgeExpiredLogs(retentionDays = AUDIT_RETENTION_DAYS) {
    const days = Math.max(1, Number(retentionDays) || AUDIT_RETENTION_DAYS);
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await auditRepository.purgeOlderThan(cutoff);
    return {
      retentionDays: days,
      deletedCount: result.deletedCount,
      cutoffDate: result.cutoffDate,
    };
  }
}

export const auditService = new AuditService();
