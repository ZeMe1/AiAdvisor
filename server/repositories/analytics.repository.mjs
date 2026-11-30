import { pool } from '../db.mjs';
import { groupRepository } from './group.repository.mjs';
import { chatRepository } from './chat.repository.mjs';
import { curriculumRepository } from './curriculum.repository.mjs';

export class AnalyticsRepository {
  async recordEvent({
    username,
    eventType,
    courseCode = null,
    metadata = {},
    createdAt = null,
  } = {}) {
    const cleanUser = String(username || '').trim();
    const cleanType = String(eventType || '').trim();
    if (!cleanUser || !cleanType) return null;

    const cleanCode = courseCode ? String(courseCode).toUpperCase().trim().slice(0, 50) : null;
    const metaJson = JSON.stringify(metadata && typeof metadata === 'object' ? metadata : {});

    const { rows } = await pool.query(
      `INSERT INTO analytics_events (username, event_type, course_code, metadata, created_at)
       VALUES ($1, $2, $3, $4::jsonb, COALESCE($5::timestamptz, NOW()))
       RETURNING id, username, event_type, course_code, metadata, created_at`,
      [cleanUser, cleanType, cleanCode, metaJson, createdAt || null]
    );
    return rows[0] || null;
  }

  /**
   * Fire-and-forget wrapper used in controllers so analytics tracking never blocks or fails user requests.
   */
  recordEventSafe(payload) {
    if (!payload?.username || !payload?.eventType) return;
    this.recordEvent(payload).catch(() => {});
  }

  async purgeOlderThan(cutoffDate) {
    const cutoffIso = new Date(cutoffDate).toISOString();
    const { rows, rowCount } = await pool.query(
      `DELETE FROM analytics_events
       WHERE created_at < $1
       RETURNING id`,
      [cutoffIso]
    );
    return {
      deletedCount: rows?.length ?? rowCount ?? 0,
      cutoffDate: cutoffIso,
    };
  }

  /**
   * Fetches aggregated, privacy-safe datasets in parallel (no private chat message content or session secrets).
   */
  async fetchRawAnalyticsInputs() {
    const [
      usersRes,
      groups,
      membersRes,
      eventsRes,
      aiMessages,
      advisorMsgsRes,
      announcementsRes,
      plansRes,
      feedbackRes,
      studentCacheRes,
      presenceRes,
      sessionsRes,
      catalogMap,
    ] = await Promise.all([
      pool
        .query('SELECT id, username, display_name, role, is_blocked, created_at FROM users')
        .catch(() => ({ rows: [] })),
      groupRepository.listGroups().catch(() => []),
      pool
        .query('SELECT group_id, username, enrolled_at FROM group_members')
        .catch(() => ({ rows: [] })),
      pool
        .query(
          'SELECT id, username, event_type, course_code, metadata, created_at FROM analytics_events'
        )
        .catch(() => ({ rows: [] })),
      chatRepository.getAllMessages().catch(() => []),
      pool
        .query(
          'SELECT id, student_username, advisor_username, group_id, sender_username, created_at FROM advisor_messages'
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          'SELECT id, group_id, advisor_username, recipient_usernames, created_at FROM group_announcements'
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          'SELECT username, target_semester, courses, total_ects, is_approved, created_at, updated_at FROM student_semester_plans'
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          'SELECT id, username, course_code, is_interested, target_semester, created_at FROM recommendation_feedback'
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          'SELECT username, term, track, prog_track, approved_courses, cached_at FROM student_data_cache'
        )
        .catch(() => ({ rows: [] })),
      pool
        .query('SELECT username, last_seen_at, is_online FROM user_presence')
        .catch(() => ({ rows: [] })),
      pool
        .query('SELECT username, created_at, updated_at FROM sessions')
        .catch(() => ({ rows: [] })),
      curriculumRepository.getCatalogCourses().catch(() => new Map()),
    ]);

    return {
      users: usersRes.rows || [],
      groups: groups || [],
      groupMembers: membersRes.rows || [],
      events: eventsRes.rows || [],
      aiMessages: aiMessages || [],
      advisorMessages: advisorMsgsRes.rows || [],
      announcements: announcementsRes.rows || [],
      plans: plansRes.rows || [],
      feedback: feedbackRes.rows || [],
      studentCache: studentCacheRes.rows || [],
      presence: presenceRes.rows || [],
      sessions: sessionsRes.rows || [],
      catalogMap: catalogMap instanceof Map ? catalogMap : new Map(),
    };
  }
}

export const analyticsRepository = new AnalyticsRepository();
