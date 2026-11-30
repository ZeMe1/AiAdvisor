import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';
import EnglishDatePicker from '../shared/ui/EnglishDatePicker.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';

const SDU_COLORS = {
  navy: '#002B49',
  blue: '#0070BA',
  green: '#00A859',
  red: '#D9381E',
  border: '#C9D4E0',
  surface: '#F4F7FA',
  text: '#1C2733',
  subtext: '#334155',
};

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

  // --- US32: Group Progress Reports state ---
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(
    initialGroupId ? String(initialGroupId) : ''
  );
  const [semesterFilter, setSemesterFilter] = useState('current');
  const [reportPreview, setReportPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [exportingFormat, setExportingFormat] = useState(null);

  // --- US33 & US34: Audit Logs state ---
  const [auditAction, setAuditAction] = useState('all');
  const [auditStatus, setAuditStatus] = useState('all');
  const [auditActor, setAuditActor] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditData, setAuditData] = useState(null);
  const [loadingAudit, setLoadingAudit] = useState(true);

  // --- US34 & US35: System Health & Release Notes state ---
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

  const loadPreviewForGroup = useCallback(
    async (gid, sem = semesterFilter) => {
      if (!gid) return;
      try {
        setLoadingPreview(true);
        const res = await api.adminPreviewGroupReport(gid, sem || 'current');
        setReportPreview(res);
      } catch (err) {
        toast.error('Failed to preview group report: ' + (err?.message || 'Unknown error'));
      } finally {
        setLoadingPreview(false);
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* ================= SECTION 1: DEANERY GROUP PROGRESS REPORTS (US32) ================= */}
      <section
        style={{
          backgroundColor: '#FFFFFF',
          border: `1px solid ${SDU_COLORS.border}`,
          borderRadius: 8,
          padding: '1.1rem 1.2rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: SDU_COLORS.navy }}>
              Official Group Academic Progress Reports (CSV / PDF)
            </h3>
            <div style={{ fontSize: '12.5px', color: SDU_COLORS.subtext, marginTop: 2 }}>
              Generate printable SDU deanery summaries per student group. Every export is automatically recorded in the audit log.
            </div>
          </div>
          <span
            style={{
              backgroundColor: SDU_COLORS.navy,
              color: '#FFFFFF',
              fontSize: '11.5px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 999,
            }}
          >
            Deanery Approved Fields Only · Private Chats Excluded
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
            alignItems: 'end',
            padding: '0.9rem 1rem',
            backgroundColor: SDU_COLORS.surface,
            border: `1px solid ${SDU_COLORS.border}`,
            borderRadius: 8,
            marginBottom: '1rem',
          }}
        >
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: SDU_COLORS.navy,
                marginBottom: 4,
              }}
            >
              Student Group
            </label>
            <select
              value={selectedGroupId}
              onChange={handleGroupSelectChange}
              aria-label="Select Student Group for Report"
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: 6,
                border: `1px solid ${SDU_COLORS.border}`,
                color: SDU_COLORS.text,
                fontWeight: 600,
                backgroundColor: '#FFFFFF',
              }}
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
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: SDU_COLORS.navy,
                marginBottom: 4,
              }}
            >
              Semester / Term Label
            </label>
            <select
              value={semesterFilter}
              onChange={(e) => {
                const nextSem = e.target.value;
                setSemesterFilter(nextSem);
                if (selectedGroupId) loadPreviewForGroup(selectedGroupId, nextSem);
              }}
              aria-label="Report Semester"
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: 6,
                border: `1px solid ${SDU_COLORS.border}`,
                color: SDU_COLORS.text,
                fontWeight: 600,
                backgroundColor: '#FFFFFF',
              }}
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

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
              className="btn btn-primary"
              onClick={() => handleExport('csv')}
              disabled={!selectedGroupId || exportingFormat !== null}
              style={{ backgroundColor: SDU_COLORS.blue, borderColor: SDU_COLORS.blue }}
            >
              {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleExport('pdf')}
              disabled={!selectedGroupId || exportingFormat !== null}
              style={{ backgroundColor: SDU_COLORS.navy, borderColor: SDU_COLORS.navy }}
            >
              {exportingFormat === 'pdf' ? 'Generating PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>

        {/* Report Preview Table */}
        {loadingPreview ? (
          <div style={{ padding: '1.25rem', textAlign: 'center', color: SDU_COLORS.navy, fontWeight: 600 }}>
            Building group academic summary...
          </div>
        ) : reportPreview ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                padding: '0.7rem 0.9rem',
                backgroundColor: '#EBF5FF',
                border: `1px solid ${SDU_COLORS.blue}`,
                borderRadius: 6,
                marginBottom: '0.75rem',
                fontSize: '12.5px',
                color: SDU_COLORS.navy,
              }}
            >
              <div style={{ display: 'flex', gap: '1.1rem', flexWrap: 'wrap', fontWeight: 600 }}>
                <span>
                  Group: <b>{reportPreview.group?.name}</b>
                </span>
                <span>
                  Program: <b>{reportPreview.group?.program} (Y{reportPreview.group?.studyYear})</b>
                </span>
                <span>
                  Advisor: <b>{reportPreview.group?.advisorDisplayName}</b>
                </span>
                <span>
                  Semester: <b>{reportPreview.semester}</b>
                </span>
              </div>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontWeight: 700 }}>
                <span>Students: {reportPreview.summary?.studentCount ?? 0}</span>
                <span>Avg GPA: {reportPreview.summary?.averageGpaFormatted || 'N/A'}</span>
                <span>Avg Load: {reportPreview.summary?.averageSemesterLoadEcts ?? 0} ECTS</span>
              </div>
            </div>

            {reportPreview.students?.length === 0 ? (
              <div
                style={{
                  padding: '1.25rem',
                  textAlign: 'center',
                  backgroundColor: SDU_COLORS.surface,
                  borderRadius: 6,
                  color: SDU_COLORS.navy,
                  fontWeight: 600,
                }}
              >
                No students are currently enrolled in group {reportPreview.group?.name}. You can still export an official empty group sheet.
              </div>
            ) : (
              <div style={{ maxHeight: 300, overflowY: 'auto', overflowX: 'auto' }}>
                <table className="tbl" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Student Username</th>
                      <th>Full Name</th>
                      <th>Program & Year</th>
                      <th>GPA</th>
                      <th>Completed Credits (ECTS)</th>
                      <th>Semester Load (ECTS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportPreview.students.map((st) => (
                      <tr key={st.username}>
                        <td style={{ fontWeight: 700, color: SDU_COLORS.navy }}>{st.index}</td>
                        <td>
                          <b className="code">{st.username}</b>
                        </td>
                        <td style={{ fontWeight: 600, color: SDU_COLORS.text }}>{st.fullName}</td>
                        <td>
                          {st.program} · Year {st.studyYear}
                        </td>
                        <td style={{ fontWeight: 800, color: SDU_COLORS.navy }}>{st.gpaFormatted}</td>
                        <td style={{ fontWeight: 600 }}>{st.completedEcts} ECTS</td>
                        <td style={{ fontWeight: 600, color: SDU_COLORS.blue }}>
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
      </section>

      {/* ================= SECTION 2: SECURITY & ADMIN AUDIT TRAIL (US33 & US34) ================= */}
      <section
        style={{
          backgroundColor: '#FFFFFF',
          border: `1px solid ${SDU_COLORS.border}`,
          borderRadius: 8,
          padding: '1.1rem 1.2rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '0.9rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: SDU_COLORS.navy }}>
              Administrative & Security Audit Trail
            </h3>
            <div style={{ fontSize: '12.5px', color: SDU_COLORS.subtext, marginTop: 2 }}>
              Immutable log of administrative changes, deanery report exports, and blocked unauthorized chat access attempts (HTTP 403).
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                backgroundColor: SDU_COLORS.navy,
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 9px',
                borderRadius: 999,
              }}
            >
              Total: {auditSummary.total ?? 0}
            </span>
            <span
              style={{
                backgroundColor: SDU_COLORS.blue,
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 9px',
                borderRadius: 999,
              }}
            >
              Exports: {auditSummary.exportsCount ?? 0}
            </span>
            <span
              style={{
                backgroundColor: SDU_COLORS.red,
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 9px',
                borderRadius: 999,
              }}
            >
              Security 403 Denied: {auditSummary.securityDeniedCount ?? 0}
            </span>
          </div>
        </div>

        {/* Audit Filters */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.65rem',
            alignItems: 'end',
            padding: '0.85rem 1rem',
            backgroundColor: SDU_COLORS.surface,
            border: `1px solid ${SDU_COLORS.border}`,
            borderRadius: 8,
            marginBottom: '1rem',
          }}
        >
          <div style={{ minWidth: 210, flex: '1 1 210px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
              Event Category
            </label>
            <select
              value={auditAction}
              onChange={(e) => setAuditAction(e.target.value)}
              aria-label="Audit Event Category"
              style={{
                width: '100%',
                padding: '6px 9px',
                borderRadius: 6,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: '#FFFFFF',
                color: SDU_COLORS.text,
                fontWeight: 600,
              }}
            >
              {AUDIT_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 135 }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
              Status
            </label>
            <select
              value={auditStatus}
              onChange={(e) => setAuditStatus(e.target.value)}
              aria-label="Audit Status"
              style={{
                width: '100%',
                padding: '6px 9px',
                borderRadius: 6,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: '#FFFFFF',
                color: SDU_COLORS.text,
                fontWeight: 600,
              }}
            >
              <option value="all">All Statuses</option>
              <option value="SUCCESS">SUCCESS</option>
              <option value="DENIED">DENIED (403)</option>
            </select>
          </div>

          <div style={{ minWidth: 170, flex: '1 1 170px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
              Actor Username
            </label>
            <input
              value={auditActor}
              onChange={(e) => setAuditActor(e.target.value)}
              placeholder="Filter by username..."
              style={{
                width: '100%',
                padding: '6px 9px',
                borderRadius: 6,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: '#FFFFFF',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
              From Date
            </label>
            <EnglishDatePicker
              value={auditFrom}
              onChange={setAuditFrom}
              placeholder="Start date"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
              To Date
            </label>
            <EnglishDatePicker
              value={auditTo}
              onChange={setAuditTo}
              placeholder="End date"
            />
          </div>

          <div style={{ display: 'flex', gap: '0.45rem' }}>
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
          <div style={{ padding: '1.25rem', textAlign: 'center', color: SDU_COLORS.navy, fontWeight: 600 }}>
            Loading audit trail records...
          </div>
        ) : auditLogs.length === 0 ? (
          <div
            style={{
              padding: '1.5rem',
              textAlign: 'center',
              backgroundColor: SDU_COLORS.surface,
              borderRadius: 6,
              color: SDU_COLORS.navy,
              fontWeight: 600,
            }}
          >
            No audit log entries match the selected filters.
          </div>
        ) : (
          <div style={{ maxHeight: 380, overflowY: 'auto', overflowX: 'auto' }}>
            <table className="tbl" style={{ margin: 0 }}>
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
                  return (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '12px', fontWeight: 600, color: SDU_COLORS.subtext }}>
                        {formatEnglishDateTime(entry.createdAt)}
                      </td>
                      <td>
                        <b className="code">{entry.actorUsername}</b>
                        <div style={{ fontSize: '11px', color: SDU_COLORS.subtext }}>
                          {entry.actorRole}
                        </div>
                      </td>
                      <td>
                        <span
                          style={{
                            backgroundColor:
                              entry.category === 'security'
                                ? '#FEE2E2'
                                : entry.category === 'export'
                                ? '#EBF5FF'
                                : SDU_COLORS.surface,
                            color:
                              entry.category === 'security'
                                ? SDU_COLORS.red
                                : entry.category === 'export'
                                ? SDU_COLORS.blue
                                : SDU_COLORS.navy,
                            border: `1px solid ${
                              entry.category === 'security'
                                ? SDU_COLORS.red
                                : entry.category === 'export'
                                ? SDU_COLORS.blue
                                : SDU_COLORS.border
                            }`,
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 4,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: SDU_COLORS.text }}>
                        {entry.targetId || entry.targetType}
                      </td>
                      <td>
                        <span
                          style={{
                            backgroundColor: isDenied ? SDU_COLORS.red : SDU_COLORS.green,
                            color: '#FFFFFF',
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 999,
                          }}
                        >
                          {entry.status}
                        </span>
                      </td>
                      <td style={{ fontSize: '12px', fontFamily: 'monospace', color: SDU_COLORS.subtext }}>
                        {entry.ipAddress || '—'}
                      </td>
                      <td style={{ fontSize: '12px', color: SDU_COLORS.text, maxWidth: 290 }}>
                        {formatDetailsSummary(entry.details)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ================= SECTION 3: SYSTEM HEALTH, SECURITY POSTURE & RELEASE NOTES (US34 & US35) ================= */}
      <section
        style={{
          backgroundColor: '#FFFFFF',
          border: `1px solid ${SDU_COLORS.border}`,
          borderRadius: 8,
          padding: '1.1rem 1.2rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: SDU_COLORS.navy }}>
              System Health, Security Hardening & Release Overview
            </h3>
            <div style={{ fontSize: '12.5px', color: SDU_COLORS.subtext, marginTop: 2 }}>
              Live production diagnostics, OWASP security policy verification, data retention controls, and official release notes.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
              style={{ backgroundColor: SDU_COLORS.navy, borderColor: SDU_COLORS.navy }}
            >
              {runningCleanup ? 'Running Cleanup...' : 'Run Retention Cleanup'}
            </button>
          </div>
        </div>

        {overview && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.8rem',
              marginBottom: '1.15rem',
            }}
          >
            <div
              style={{
                padding: '0.8rem 0.95rem',
                borderRadius: 8,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: SDU_COLORS.surface,
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 700, color: SDU_COLORS.navy, textTransform: 'uppercase' }}>
                Platform & DB Health
              </div>
              <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    backgroundColor: health?.status === 'ok' ? SDU_COLORS.green : SDU_COLORS.red,
                    color: '#FFFFFF',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}
                >
                  {health?.status === 'ok' ? 'HEALTHY' : 'DEGRADED'}
                </span>
                <span style={{ fontWeight: 700, color: SDU_COLORS.navy, fontSize: '13px' }}>
                  v{health?.version || '1.7.0'}
                </span>
              </div>
              <div style={{ fontSize: '12px', color: SDU_COLORS.subtext, marginTop: 4 }}>
                DB: {health?.database} ({health?.dbLatencyMs ?? 0} ms) · Uptime: {formatUptime(health?.uptimeSeconds)}
              </div>
            </div>

            <div
              style={{
                padding: '0.8rem 0.95rem',
                borderRadius: 8,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: SDU_COLORS.surface,
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 700, color: SDU_COLORS.navy, textTransform: 'uppercase' }}>
                Auth & Brute-Force Policy
              </div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: SDU_COLORS.navy, marginTop: 4 }}>
                {posture?.authRateLimitPerMin ?? 10} req / min per IP
              </div>
              <div style={{ fontSize: '12px', color: SDU_COLORS.subtext, marginTop: 4 }}>
                HTTP 429 Lockout · Min {posture?.passwordPolicyMinLength ?? 8}-char alphanumeric policy
              </div>
            </div>

            <div
              style={{
                padding: '0.8rem 0.95rem',
                borderRadius: 8,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: SDU_COLORS.surface,
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 700, color: SDU_COLORS.navy, textTransform: 'uppercase' }}>
                OWASP & Transport Security
              </div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: SDU_COLORS.green, marginTop: 4 }}>
                Active & Enforced
              </div>
              <div style={{ fontSize: '12px', color: SDU_COLORS.subtext, marginTop: 4 }}>
                CSP · X-Frame DENY · nosniff · HSTS · {posture?.encryptionAtRest}
              </div>
            </div>

            <div
              style={{
                padding: '0.8rem 0.95rem',
                borderRadius: 8,
                border: `1px solid ${SDU_COLORS.border}`,
                backgroundColor: SDU_COLORS.surface,
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 700, color: SDU_COLORS.navy, textTransform: 'uppercase' }}>
                Data Privacy & Retention
              </div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: SDU_COLORS.blue, marginTop: 4 }}>
                {retention?.auditLogsDays ?? 365}-Day Log Retention
              </div>
              <div style={{ fontSize: '12px', color: SDU_COLORS.subtext, marginTop: 4 }}>
                Private chat ACL + 403 audit · CSV formula injection guard
              </div>
            </div>
          </div>
        )}

        {/* Official Release Notes Summary (US35) */}
        {releaseNotes && (
          <div
            style={{
              padding: '0.95rem 1.05rem',
              borderRadius: 8,
              border: `1px solid ${SDU_COLORS.border}`,
              backgroundColor: '#FAFCFF',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.65rem',
              }}
            >
              <strong style={{ fontSize: '14px', color: SDU_COLORS.navy }}>
                {releaseNotes.title}
              </strong>
              <span style={{ fontSize: '12px', fontWeight: 700, color: SDU_COLORS.blue }}>
                Release Target: {releaseNotes.releasedAt}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {(releaseNotes.highlights || []).map((block) => (
                <div key={block.sprint}>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 3 }}>
                    {block.sprint}
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '12.5px', color: SDU_COLORS.text }}>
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
