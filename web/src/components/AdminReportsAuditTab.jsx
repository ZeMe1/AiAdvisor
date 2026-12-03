import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';
import EnglishDatePicker from '../shared/ui/EnglishDatePicker.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';

const AUDIT_FILTER_OPTIONS = [
  { value: 'all', label: 'All Events' },
  { value: 'exports', label: 'Report Exports (CSV & PDF)' },
  { value: 'security', label: 'Security: Unauthorized Chat Access (403)' },
  { value: 'user', label: 'User & Role Changes' },
  { value: 'group', label: 'Group & Enrollment Changes' },
  { value: 'curriculum', label: 'Curriculum Imports & Publishing' },
  { value: 'ai_policy', label: 'AI & Recommendation Policies' },
  { value: 'maintenance', label: 'Data Retention Cleanup' },
];

function formatEnglishDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function formatUptime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function formatDetailsSummary(details) {
  if (!details || typeof details !== 'object') return '—';
  const entries = Object.entries(details).filter(
    ([, v]) => v !== null && v !== undefined && v !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .map(([k, v]) => {
      const formattedVal = Array.isArray(v)
        ? v.join(', ')
        : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);
      return `${k}: ${formattedVal}`;
    })
    .join(' · ');
}

export default function AdminReportsAuditTab({ initialGroupId = null }) {
  const toast = useToast();

  // US32: Group Progress Reports state
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(
    initialGroupId ? String(initialGroupId) : ''
  );
  const [semesterFilter, setSemesterFilter] = useState('current');
  const [reportPreview, setReportPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [exportingFormat, setExportingFormat] = useState(null);

  // US33 & US34: Audit Logs state
  const [auditAction, setAuditAction] = useState('all');
  const [auditStatus, setAuditStatus] = useState('all');
  const [auditActor, setAuditActor] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditData, setAuditData] = useState(null);
  const [loadingAudit, setLoadingAudit] = useState(true);

  // US34 & US35: System Health & Release Notes state
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [confirmCleanupOpen, setConfirmCleanupOpen] = useState(false);

  const loadAuditLogs = useCallback(
    async (overrides = {}) => {
      try {
        setLoadingAudit(true);
        const res = await api.adminGetAuditLogs({
          action: overrides.action ?? auditAction,
          status: overrides.status ?? auditStatus,
          actor: overrides.actor ?? auditActor,
          from: overrides.from ?? auditFrom,
          to: overrides.to ?? auditTo,
          limit: 100,
        });
        setAuditData(res);
      } catch (err) {
        toast.error('Failed to load audit logs: ' + (err?.message || 'Unknown error'));
      } finally {
        setLoadingAudit(false);
      }
    },
    [auditAction, auditStatus, auditActor, auditFrom, auditTo, toast]
  );

  const loadSystemOverview = useCallback(async () => {
    try {
      setLoadingOverview(true);
      const res = await api.adminGetSystemOverview();
      setOverview(res);
    } catch (err) {
      toast.error('Failed to load system status: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoadingOverview(false);
    }
  }, [toast]);

  const previewReqIdRef = useRef(0);

  const loadPreviewForGroup = useCallback(
    async (gid, sem = semesterFilter) => {
      if (!gid) return;
      const reqId = ++previewReqIdRef.current;
      try {
        setLoadingPreview(true);
        const res = await api.adminPreviewGroupReport(gid, sem || 'current');
        if (reqId !== previewReqIdRef.current) return;
        setReportPreview(res);
      } catch (err) {
        if (reqId !== previewReqIdRef.current) return;
        toast.error('Failed to preview group report: ' + (err?.message || 'Unknown error'));
      } finally {
        if (reqId === previewReqIdRef.current) {
          setLoadingPreview(false);
        }
      }
    },
    [semesterFilter, toast]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await api.adminGetGroups();
        if (!active) return;
        const arr = Array.isArray(list) ? list : [];
        setGroups(arr);
        const defaultId =
          initialGroupId && arr.some((g) => String(g.id) === String(initialGroupId))
            ? String(initialGroupId)
            : arr[0]
            ? String(arr[0].id)
            : '';
        if (defaultId) {
          setSelectedGroupId(defaultId);
          loadPreviewForGroup(defaultId, 'current');
        }
      } catch (err) {
        if (active) toast.error('Failed to load student groups: ' + err.message);
      }
    })();
    loadSystemOverview();
    return () => {
      active = false;
    };
  }, [initialGroupId, loadPreviewForGroup, loadSystemOverview, toast]);

  useEffect(() => {
    if (initialGroupId && String(initialGroupId) !== String(selectedGroupId)) {
      setSelectedGroupId(String(initialGroupId));
      loadPreviewForGroup(String(initialGroupId), semesterFilter);
    }
  }, [initialGroupId, selectedGroupId, semesterFilter, loadPreviewForGroup]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const handleGroupSelectChange = (e) => {
    const gid = e.target.value;
    setSelectedGroupId(gid);
    if (gid) {
      loadPreviewForGroup(gid, semesterFilter);
    } else {
      setReportPreview(null);
    }
  };

  const handleExport = async (format) => {
    if (!selectedGroupId) {
      toast.warn('Please select a student group first');
      return;
    }
    try {
      setExportingFormat(format);
      const { blob, filename } = await api.adminExportGroupReport(selectedGroupId, {
        format,
        semester: semesterFilter || 'current',
      });
      const fallbackName = `SDU_Progress_Report_${selectedGroupId}.${format}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || fallbackName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const groupLabel =
        groups.find((g) => String(g.id) === String(selectedGroupId))?.name ||
        `Group #${selectedGroupId}`;
      toast.success(
        `Exported official ${format.toUpperCase()} progress report for ${groupLabel}`
      );
      await loadAuditLogs();
    } catch (err) {
      toast.error(`Failed to export ${format.toUpperCase()} report: ${err?.message || 'Error'}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleResetAuditFilters = () => {
    setAuditAction('all');
    setAuditStatus('all');
    setAuditActor('');
    setAuditFrom('');
    setAuditTo('');
    loadAuditLogs({
      action: 'all',
      status: 'all',
      actor: '',
      from: '',
      to: '',
    });
  };

  const handleRunCleanupConfirm = async () => {
    setConfirmCleanupOpen(false);
    try {
      setRunningCleanup(true);
      const res = await api.adminRunRetentionCleanup();
      const p = res?.purged || {};
      toast.success(
        `Retention cleanup completed (purged ${p.assistantMessages || 0} chat logs, ${p.auditLogs || 0} audit entries, ${p.analyticsEvents || 0} old events, and expired caches).`
      );
      await Promise.all([loadAuditLogs(), loadSystemOverview()]);
    } catch (err) {
      toast.error('Retention cleanup failed: ' + (err?.message || 'Unknown error'));
    } finally {
      setRunningCleanup(false);
    }
  };

  const auditLogs = auditData?.logs || [];
  const auditSummary = auditData?.summary || {};
  const health = overview?.health || null;
  const posture = overview?.securityPosture || null;
  const retention = overview?.retentionPolicy || null;
  const releaseNotes = overview?.releaseNotes || null;

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="t-page">Deanery Reports, Security Audit &amp; System Health</h1>
        <span className="pill pill-neutral">
          Deanery Approved Fields Only · Private Chats Excluded
        </span>
      </div>

      {/* Section 1: Deanery Group Progress Reports (US32) */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="t-card-title">
              Official Group Academic Progress Reports (CSV / PDF)
            </h2>
            <div className="t-meta" style={{ marginTop: 2 }}>
              Generate printable SDU deanery summaries per student group. Every export is logged in
              the audit trail.
            </div>
          </div>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 12,
              alignItems: 'end',
              padding: 14,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
          >
            <div>
              <label className="t-label">Student Group</label>
              <select
                className="sel"
                value={selectedGroupId}
                onChange={handleGroupSelectChange}
                aria-label="Select Student Group for Report"
                style={{ width: '100%' }}
              >
                {groups.length === 0 && <option value="">No groups available</option>}
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name} — {g.program} (Year {g.study_year})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="t-label">Semester / Term Label</label>
              <select
                className="sel"
                value={semesterFilter}
                onChange={(e) => {
                  const nextSem = e.target.value;
                  setSemesterFilter(nextSem);
                  if (selectedGroupId) loadPreviewForGroup(selectedGroupId, nextSem);
                }}
                aria-label="Report Semester"
                style={{ width: '100%' }}
              >
                <option value="current">Current Active Semester</option>
                <option value="2026 - 2027 Fall">2026 - 2027 Fall</option>
                <option value="2026 - 2027 Spring">2026 - 2027 Spring</option>
                <option value="1">Semester 1</option>
                <option value="2">Semester 2</option>
                <option value="3">Semester 3</option>
                <option value="4">Semester 4</option>
                <option value="5">Semester 5</option>
                <option value="6">Semester 6</option>
                <option value="7">Semester 7</option>
                <option value="8">Semester 8</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={() => loadPreviewForGroup(selectedGroupId, semesterFilter)}
                disabled={!selectedGroupId || loadingPreview}
              >
                {loadingPreview ? 'Loading...' : 'Preview'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => handleExport('csv')}
                disabled={!selectedGroupId || exportingFormat !== null}
              >
                {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleExport('pdf')}
                disabled={!selectedGroupId || exportingFormat !== null}
              >
                {exportingFormat === 'pdf' ? 'Generating PDF...' : 'Export PDF'}
              </button>
            </div>
          </div>

          {loadingPreview ? (
            <div className="t-meta" style={{ textAlign: 'center', padding: 18 }}>
              Building group academic summary...
            </div>
          ) : reportPreview ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="alert alert-info">
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <span>
                    Group: <strong>{reportPreview.group?.name}</strong>
                  </span>
                  <span>
                    Program:{' '}
                    <strong>
                      {reportPreview.group?.program} (Y{reportPreview.group?.studyYear})
                    </strong>
                  </span>
                  <span>
                    Advisor: <strong>{reportPreview.group?.advisorDisplayName}</strong>
                  </span>
                  <span>
                    Semester: <strong>{reportPreview.semester}</strong>
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontWeight: 500 }}>
                  <span>Students: {reportPreview.summary?.studentCount ?? 0}</span>
                  <span>Avg GPA: {reportPreview.summary?.averageGpaFormatted || 'N/A'}</span>
                  <span>Avg Load: {reportPreview.summary?.averageSemesterLoadEcts ?? 0} ECTS</span>
                </div>
              </div>

              {reportPreview.students?.length === 0 ? (
                <div
                  style={{
                    padding: 18,
                    textAlign: 'center',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    color: 'var(--text-secondary)',
                  }}
                >
                  No students are currently enrolled in group {reportPreview.group?.name}. You can
                  still export an official empty group sheet.
                </div>
              ) : (
                <div className="tbl-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Student Username</th>
                        <th>Full Name</th>
                        <th>Program &amp; Year</th>
                        <th>GPA</th>
                        <th>Completed Credits (ECTS)</th>
                        <th>Semester Load (ECTS)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportPreview.students.map((st) => (
                        <tr key={st.username}>
                          <td className="t-meta" style={{ fontWeight: 500 }}>
                            {st.index}
                          </td>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{st.username}</td>
                          <td style={{ fontWeight: 500 }}>{st.fullName}</td>
                          <td>
                            {st.program} · Year {st.studyYear}
                          </td>
                          <td style={{ fontWeight: 600 }}>{st.gpaFormatted}</td>
                          <td>{st.completedEcts} ECTS</td>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {st.semesterLoadEcts} ECTS
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </section>

      {/* Section 2: Administrative & Security Audit Trail (US33 & US34) */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="t-card-title">Administrative &amp; Security Audit Trail</h2>
            <div className="t-meta" style={{ marginTop: 2 }}>
              Immutable log of administrative changes, deanery report exports, and blocked
              unauthorized chat access attempts (HTTP 403).
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="pill pill-neutral">Total: {auditSummary.total ?? 0}</span>
            <span className="pill pill-accent">Exports: {auditSummary.exportsCount ?? 0}</span>
            <span className="pill pill-err">
              403 Denied: {auditSummary.securityDeniedCount ?? 0}
            </span>
          </div>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'end',
              padding: 14,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
          >
            <div style={{ minWidth: 210, flex: '1 1 210px' }}>
              <label className="t-label">Event Category</label>
              <select
                className="sel"
                value={auditAction}
                onChange={(e) => setAuditAction(e.target.value)}
                aria-label="Audit Event Category"
                style={{ width: '100%' }}
              >
                {AUDIT_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ minWidth: 140 }}>
              <label className="t-label">Status</label>
              <select
                className="sel"
                value={auditStatus}
                onChange={(e) => setAuditStatus(e.target.value)}
                aria-label="Audit Status"
                style={{ width: '100%' }}
              >
                <option value="all">All Statuses</option>
                <option value="SUCCESS">SUCCESS</option>
                <option value="DENIED">DENIED (403)</option>
              </select>
            </div>

            <div style={{ minWidth: 170, flex: '1 1 170px' }}>
              <label className="t-label">Actor Username</label>
              <input
                className="inp"
                value={auditActor}
                onChange={(e) => setAuditActor(e.target.value)}
                placeholder="Filter by username..."
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label className="t-label">From Date</label>
              <EnglishDatePicker
                value={auditFrom}
                onChange={setAuditFrom}
                placeholder="Start date"
              />
            </div>

            <div>
              <label className="t-label">To Date</label>
              <EnglishDatePicker value={auditTo} onChange={setAuditTo} placeholder="End date" />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => loadAuditLogs()}
                disabled={loadingAudit}
              >
                {loadingAudit ? 'Loading...' : 'Refresh'}
              </button>
              {(auditAction !== 'all' ||
                auditStatus !== 'all' ||
                auditActor ||
                auditFrom ||
                auditTo) && (
                <button
                  type="button"
                  className="btn"
                  onClick={handleResetAuditFilters}
                  disabled={loadingAudit}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {loadingAudit && !auditData ? (
            <div className="t-meta" style={{ textAlign: 'center', padding: 18 }}>
              Loading audit trail records...
            </div>
          ) : auditLogs.length === 0 ? (
            <div
              style={{
                padding: 22,
                textAlign: 'center',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                color: 'var(--text-secondary)',
              }}
            >
              No audit log entries match the selected filters.
            </div>
          ) : (
            <div className="tbl-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Status</th>
                    <th>IP Address</th>
                    <th>Metadata Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((entry) => {
                    const isDenied = entry.status === 'DENIED' || entry.status === 'FAILURE';
                    const actionPill =
                      entry.category === 'security'
                        ? 'pill-err'
                        : entry.category === 'export'
                        ? 'pill-accent'
                        : 'pill-neutral';

                    return (
                      <tr key={entry.id}>
                        <td className="t-meta" style={{ whiteSpace: 'nowrap' }}>
                          {formatEnglishDateTime(entry.createdAt)}
                        </td>
                        <td>
                          <div style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {entry.actorUsername}
                          </div>
                          <div className="t-meta">{entry.actorRole}</div>
                        </td>
                        <td>
                          <span className={`pill ${actionPill}`}>{entry.action}</span>
                        </td>
                        <td style={{ fontWeight: 500 }}>{entry.targetId || entry.targetType}</td>
                        <td>
                          <span className={`pill ${isDenied ? 'pill-err' : 'pill-ok'}`}>
                            {entry.status}
                          </span>
                        </td>
                        <td className="t-meta" style={{ whiteSpace: 'nowrap' }}>
                          {entry.ipAddress || '—'}
                        </td>
                        <td className="t-meta" style={{ maxWidth: 300 }}>
                          {formatDetailsSummary(entry.details)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: System Health, Security Posture & Release Notes (US34 & US35) */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="t-card-title">
              System Health, Security Hardening &amp; Release Overview
            </h2>
            <div className="t-meta" style={{ marginTop: 2 }}>
              Live production diagnostics, OWASP security policy verification, data retention
              controls, and official release notes.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={loadSystemOverview}
              disabled={loadingOverview}
            >
              {loadingOverview ? 'Checking...' : 'Check Health'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setConfirmCleanupOpen(true)}
              disabled={runningCleanup}
            >
              {runningCleanup ? 'Running Cleanup...' : 'Run Retention Cleanup'}
            </button>
          </div>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {overview && (
            <div className="kpi-grid-4">
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="t-meta" style={{ fontWeight: 500 }}>
                  Platform &amp; DB Health
                </div>
                <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`pill ${health?.status === 'ok' ? 'pill-ok' : 'pill-err'}`}>
                    {health?.status === 'ok' ? 'Healthy' : 'Degraded'}
                  </span>
                  <span style={{ fontWeight: 600 }}>v{health?.version || '1.7.0'}</span>
                </div>
                <div className="t-meta" style={{ marginTop: 6 }}>
                  DB: {health?.database} ({health?.dbLatencyMs ?? 0} ms) · Uptime:{' '}
                  {formatUptime(health?.uptimeSeconds)}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="t-meta" style={{ fontWeight: 500 }}>
                  Auth &amp; Brute-Force Policy
                </div>
                <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>
                  {posture?.authRateLimitPerMin ?? 10} req / min per IP
                </div>
                <div className="t-meta" style={{ marginTop: 6 }}>
                  HTTP 429 Lockout · Min {posture?.passwordPolicyMinLength ?? 8}-char alphanumeric
                  policy
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="t-meta" style={{ fontWeight: 500 }}>
                  OWASP &amp; Transport Security
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className="pill pill-ok">Active &amp; Enforced</span>
                </div>
                <div className="t-meta" style={{ marginTop: 6 }}>
                  CSP · X-Frame DENY · nosniff · HSTS · {posture?.encryptionAtRest}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="t-meta" style={{ fontWeight: 500 }}>
                  Data Privacy &amp; Retention
                </div>
                <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>
                  {retention?.auditLogsDays ?? 365}-Day Log Retention
                </div>
                <div className="t-meta" style={{ marginTop: 6 }}>
                  Private chat ACL + 403 audit · CSV formula injection guard
                </div>
              </div>
            </div>
          )}

          {releaseNotes && (
            <div
              style={{
                padding: '14px 16px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                <strong style={{ fontSize: 14 }}>{releaseNotes.title}</strong>
                <span className="pill pill-accent">Release Target: {releaseNotes.releasedAt}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(releaseNotes.highlights || []).map((block) => (
                  <div key={block.sprint}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                      {block.sprint}
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {(block.items || []).map((line, idx) => (
                        <li key={idx} style={{ marginBottom: 2 }}>
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        isOpen={confirmCleanupOpen}
        title="Run Platform Data Retention Cleanup"
        message="Purge expired SDU cache entries and remove assistant, audit, and analytics logs older than 365 days? Active sessions and current academic data are preserved."
        confirmText="Run Cleanup"
        isDanger={false}
        onConfirm={handleRunCleanupConfirm}
        onCancel={() => setConfirmCleanupOpen(false)}
      />
    </div>
  );
}
