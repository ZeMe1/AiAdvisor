import { pool } from '../db.mjs';

export class AuditRepository {
  async insertLog({
    actorUsername,
    actorRole = 'System',
    action,
    targetType,
    targetId = '',
    status = 'SUCCESS',
    ipAddress = '',
    details = {},
    createdAt = null,
  }) {
    const cleanActor = String(actorUsername || 'System').trim() || 'System';
    const cleanRole = String(actorRole || 'System').trim() || 'System';
    const cleanAction = String(action || '').trim();
    const cleanTargetType = String(targetType || 'system').trim();
    const cleanTargetId = String(targetId ?? '').trim();
    const cleanStatus = String(status || 'SUCCESS').trim().toUpperCase();
    const cleanIp = String(ipAddress ?? '').trim().slice(0, 100);
    const detailsJson = JSON.stringify(details && typeof details === 'object' ? details : {});

    const { rows } = await pool.query(
      `INSERT INTO audit_logs (actor_username, actor_role, action, target_type, target_id, status, ip_address, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, COALESCE($9::timestamptz, NOW()))
       RETURNING id, actor_username, actor_role, action, target_type, target_id, status, ip_address, details, created_at`,
      [
        cleanActor,
        cleanRole,
        cleanAction,
        cleanTargetType,
        cleanTargetId,
        cleanStatus,
        cleanIp,
        detailsJson,
        createdAt || null,
      ]
    );
    return rows[0] || null;
  }

  async listLogs(limit = 300) {
    const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 300));
    const { rows } = await pool.query(
      `SELECT id, actor_username, actor_role, action, target_type, target_id, status, ip_address, details, created_at
       FROM audit_logs
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [safeLimit]
    );
    return rows || [];
  }

  async purgeOlderThan(cutoffDate) {
    const cutoffIso = new Date(cutoffDate).toISOString();
    const { rows, rowCount } = await pool.query(
      `DELETE FROM audit_logs
       WHERE created_at < $1
       RETURNING id`,
      [cutoffIso]
    );
    return {
      deletedCount: rows?.length ?? rowCount ?? 0,
      cutoffDate: cutoffIso,
    };
  }
}

export const auditRepository = new AuditRepository();
