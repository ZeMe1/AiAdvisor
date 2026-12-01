import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';
import EnglishDatePicker from '../../shared/ui/EnglishDatePicker.jsx';

function formatEnDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

export default function AdminAssistantLogsTab() {
  const toast = useToast();

  const [logsData, setLogsData] = useState(null);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logGroupFilter, setLogGroupFilter] = useState('all');
  const [logPeriodFilter, setLogPeriodFilter] = useState('all');
  const [logStatusFilter, setLogStatusFilter] = useState('all');
  const [logFromDate, setLogFromDate] = useState('');
  const [logToDate, setLogToDate] = useState('');
  const [flagComments, setFlagComments] = useState({});
  const [flaggingMsgId, setFlaggingMsgId] = useState(null);
  const [purgingLogs, setPurgingLogs] = useState(false);
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);

  const loadAssistantLogs = useCallback(
    async (overrides = null) => {
      const params = {
        group: overrides?.group ?? logGroupFilter,
        period: overrides?.period ?? logPeriodFilter,
        status: overrides?.status ?? logStatusFilter,
        from: overrides?.from ?? logFromDate,
        to: overrides?.to ?? logToDate,
      };
      try {
        setLoadingLogs(true);
        const data = await api.adminGetAssistantLogs(params);
        setLogsData(data);
      } catch (e) {
        toast.error('Failed to load assistant logs: ' + e.message);
      } finally {
        setLoadingLogs(false);
      }
    },
    [logGroupFilter, logPeriodFilter, logStatusFilter, logFromDate, logToDate, toast]
  );

  useEffect(() => {
    loadAssistantLogs();
  }, [loadAssistantLogs]);

  const handleFlagAssistantAnswer = async (messageId, status, existingComment = '') => {
    const comment = (flagComments[messageId] ?? existingComment ?? '').trim();
    try {
      setFlaggingMsgId(messageId);
      await api.adminFlagAssistantLog(messageId, { status, comment });
      toast.success(
        status === 'wrong'
          ? 'Flagged as wrong in ML Review Queue'
          : status === 'resolved'
            ? 'Marked as resolved in ML Review Queue'
            : 'Marked as helpful'
      );
      await loadAssistantLogs();
    } catch (e) {
      toast.error('Failed to update flag: ' + e.message);
    } finally {
      setFlaggingMsgId(null);
    }
  };

  const handleRemoveAssistantFlag = async (messageId) => {
    try {
      setFlaggingMsgId(messageId);
      await api.adminRemoveAssistantLogFlag(messageId);
      setFlagComments((prev) => {
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
      toast.success('Flag removed from ML Review Queue');
      await loadAssistantLogs();
    } catch (e) {
      toast.error('Failed to remove flag: ' + e.message);
    } finally {
      setFlaggingMsgId(null);
    }
  };

  const handleResetLogFilters = () => {
    setLogGroupFilter('all');
    setLogPeriodFilter('all');
    setLogStatusFilter('all');
    setLogFromDate('');
    setLogToDate('');
    loadAssistantLogs({ group: 'all', period: 'all', status: 'all', from: '', to: '' });
  };

  const handleConfirmPurge = async () => {
    setConfirmPurgeOpen(false);
    try {
      setPurgingLogs(true);
      const res = await api.adminPurgeAssistantLogs();
      toast.success(`Retention cleanup complete: ${res.deletedCount} expired message(s) deleted`);
      await loadAssistantLogs();
    } catch (e) {
      toast.error('Failed to run retention cleanup: ' + e.message);
    } finally {
      setPurgingLogs(false);
    }
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Assistant Logs & ML Review Queue</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Review anonymized student prompts, guardrail refusals, and flagged answers
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="pill pill-accent">Anonymized View</span>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={purgingLogs}
            onClick={() => setConfirmPurgeOpen(true)}
          >
            {purgingLogs ? 'Cleaning…' : 'Purge Old Logs (>365d)'}
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="kpi-grid-4">
        <div className="card" style={{ padding: 16 }}>
          <div className="t-meta">Conversations / Day</div>
          <div className="t-kpi" style={{ marginTop: 4 }}>
            {logsData?.metrics?.conversationsPerDay ?? 0}
          </div>
          <div className="t-meta">
            {logsData?.metrics?.totalConversations ?? 0} total in current filter
          </div>
        </div>

        <div className="card" style={{ padding: 16 }}>
          <div className="t-meta">Refusal Rate</div>
          <div className="t-kpi" style={{ marginTop: 4 }}>
            {logsData?.metrics?.refusalRate ?? 0}%
          </div>
          <div className="t-meta">
            {logsData?.metrics?.refusalCount ?? 0} guardrail refusals
          </div>
        </div>

        <div className="card" style={{ padding: 16 }}>
          <div className="t-meta">Flagged Answers</div>
          <div className="t-kpi" style={{ marginTop: 4 }}>
            {logsData?.metrics?.flaggedCount ?? 0}
          </div>
          <div className="t-meta">
            {logsData?.metrics?.wrongCount ?? 0} wrong · {logsData?.metrics?.helpfulCount ?? 0}{' '}
            helpful · {logsData?.metrics?.resolvedCount ?? 0} done
          </div>
        </div>

        <div className="card" style={{ padding: 16 }}>
          <div className="t-meta">Retention Policy</div>
          <div className="t-kpi" style={{ marginTop: 4 }}>
            {logsData?.metrics?.retentionDays ?? 365}d
          </div>
          <div className="t-meta">Auto-purged after 1 academic year</div>
        </div>
      </div>

      {/* Filters Card */}
      <section className="card">
        <div
          className="card-body"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'flex-end',
          }}
        >
          <div>
            <label className="t-label">Student Group</label>
            <select
              className="sel"
              value={logGroupFilter}
              onChange={(e) => {
                const next = e.target.value;
                setLogGroupFilter(next);
                loadAssistantLogs({ group: next });
              }}
            >
              <option value="all">All Groups</option>
              <option value="Unassigned">Unassigned</option>
              {(logsData?.availableGroups || []).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="t-label">Period</label>
            <div className="seg">
              {[
                ['all', 'All'],
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', '30 Days'],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`seg-btn ${logPeriodFilter === val ? 'active' : ''}`}
                  onClick={() => {
                    setLogPeriodFilter(val);
                    loadAssistantLogs({ period: val });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="t-label">Status</label>
            <select
              className="sel"
              value={logStatusFilter}
              onChange={(e) => {
                const next = e.target.value;
                setLogStatusFilter(next);
                loadAssistantLogs({ status: next });
              }}
            >
              <option value="all">All Statuses</option>
              <option value="flagged">Flagged Only</option>
              <option value="wrong">Flagged as Wrong</option>
              <option value="helpful">Marked Helpful</option>
              <option value="resolved">Resolved (Done)</option>
              <option value="unflagged">Unflagged</option>
            </select>
          </div>

          <div>
            <label className="t-label">From Date</label>
            <EnglishDatePicker
              value={logFromDate}
              placeholder="YYYY-MM-DD"
              onChange={(next) => {
                setLogFromDate(next);
                loadAssistantLogs({ from: next });
              }}
            />
          </div>

          <div>
            <label className="t-label">To Date</label>
            <EnglishDatePicker
              value={logToDate}
              placeholder="YYYY-MM-DD"
              onChange={(next) => {
                setLogToDate(next);
                loadAssistantLogs({ to: next });
              }}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => loadAssistantLogs()}
            disabled={loadingLogs}
          >
            {loadingLogs ? 'Loading…' : 'Apply'}
          </button>

          <button
            type="button"
            className="btn"
            onClick={handleResetLogFilters}
            disabled={loadingLogs}
          >
            Reset
          </button>
        </div>
      </section>

      {/* Anonymized Conversation Stream */}
      {loadingLogs && !logsData ? (
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Loading anonymized conversation logs…</span>
          </div>
        </section>
      ) : (logsData?.logs || []).length === 0 ? (
        <section className="card">
          <div className="card-body" style={{ textAlign: 'center', padding: 26 }}>
            <span className="t-meta">No assistant conversations match the selected filters.</span>
          </div>
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(logsData?.logs || []).map((entry) => {
            const commentVal = flagComments[entry.messageId] ?? entry.mlComment ?? '';
            return (
              <section key={entry.messageId} className="card">
                <div className="card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600 }}>{entry.anonymousStudentId}</span>
                    <span className="pill pill-neutral">Group: {entry.group}</span>
                    {entry.wasRefusal && (
                      <span className="pill pill-warn">Guardrail Refusal</span>
                    )}
                    {entry.flagStatus === 'wrong' && (
                      <span className="pill pill-err">Flagged: Wrong</span>
                    )}
                    {entry.flagStatus === 'helpful' && (
                      <span className="pill pill-ok">Helpful</span>
                    )}
                    {entry.flagStatus === 'resolved' && (
                      <span className="pill pill-neutral">Resolved</span>
                    )}
                  </div>
                  <span className="t-meta">{formatEnDateTime(entry.createdAt)}</span>
                </div>

                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <strong>Prompt:</strong> {entry.question}
                  </div>
                  <div
                    style={{
                      padding: '10px 12px',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border)',
                      borderRadius: 7,
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    <strong>Answer:</strong>{'\n'}
                    {entry.answer}
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      className="inp"
                      type="text"
                      placeholder="Comment for ML review team..."
                      value={commentVal}
                      onChange={(e) =>
                        setFlagComments((prev) => ({
                          ...prev,
                          [entry.messageId]: e.target.value,
                        }))
                      }
                      style={{ flex: '1 1 240px' }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={flaggingMsgId === entry.messageId}
                      onClick={() =>
                        handleFlagAssistantAnswer(entry.messageId, 'wrong', entry.mlComment)
                      }
                    >
                      {entry.flagStatus === 'wrong' ? 'Flagged Wrong' : 'Flag as Wrong'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={flaggingMsgId === entry.messageId}
                      onClick={() =>
                        handleFlagAssistantAnswer(entry.messageId, 'helpful', entry.mlComment)
                      }
                    >
                      {entry.flagStatus === 'helpful' ? 'Marked Helpful' : 'Helpful'}
                    </button>
                    {entry.flagStatus && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={flaggingMsgId === entry.messageId}
                        onClick={() => handleRemoveAssistantFlag(entry.messageId)}
                      >
                        Clear Flag
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ML Review Queue Card */}
      <section className="card">
        <div className="card-head">
          <h2 className="t-section">
            ML Review Queue ({(logsData?.mlReviewQueue || []).length})
          </h2>
          <span className="t-meta">Flagged assistant answers queued for quality review</span>
        </div>

        {(logsData?.mlReviewQueue || []).length === 0 ? (
          <div className="card-body">
            <span className="t-meta">No answers have been flagged yet.</span>
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Student (Anon)</th>
                  <th>Group</th>
                  <th>Status</th>
                  <th>ML Team Comment</th>
                  <th>Prompt Snippet</th>
                  <th>Reviewed</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(logsData?.mlReviewQueue || []).map((q) => (
                  <tr
                    key={q.messageId}
                    style={{ opacity: q.flagStatus === 'resolved' ? 0.7 : 1 }}
                  >
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
                      {q.anonymousStudentId}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{q.group}</td>
                    <td>
                      {q.flagStatus === 'wrong' ? (
                        <span className="pill pill-err">Wrong</span>
                      ) : q.flagStatus === 'helpful' ? (
                        <span className="pill pill-ok">Helpful</span>
                      ) : (
                        <span className="pill pill-neutral">Resolved</span>
                      )}
                    </td>
                    <td>{q.mlComment || '—'}</td>
                    <td className="t-meta">
                      {q.question.length > 70 ? `${q.question.slice(0, 70)}…` : q.question}
                    </td>
                    <td className="t-meta" style={{ whiteSpace: 'nowrap' }}>
                      {formatEnDateTime(q.reviewedAt || q.createdAt)}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {q.flagStatus !== 'resolved' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={flaggingMsgId === q.messageId}
                            onClick={() =>
                              handleFlagAssistantAnswer(q.messageId, 'resolved', q.mlComment)
                            }
                          >
                            Mark Done
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={flaggingMsgId === q.messageId}
                          onClick={() => handleRemoveAssistantFlag(q.messageId)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        isOpen={confirmPurgeOpen}
        title="Run 365-Day Log Retention Cleanup"
        message="Delete all assistant conversation logs older than 1 academic year (365 days)?"
        confirmText="Run Cleanup"
        isDanger
        onConfirm={handleConfirmPurge}
        onCancel={() => setConfirmPurgeOpen(false)}
      />
    </div>
  );
}
