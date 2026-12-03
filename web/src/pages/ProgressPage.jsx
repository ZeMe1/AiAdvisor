import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';
import { DashboardSkeleton } from '../shared/ui/Skeleton.jsx';
import { clearRecommendationsCache } from '../shared/recommendationsCache.js';

const GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'FX', 'F', 'P'];
const SEMESTER_OPTIONS = Array.from({ length: 12 }, (_, idx) => idx + 1);

function SemesterGpaTrendSvg({ semesterTrend = [], cumulativeGpa = null }) {
  const gradedSemesters = useMemo(
    () => (semesterTrend || []).filter((s) => s.gpa !== null && Number.isFinite(Number(s.gpa))),
    [semesterTrend]
  );

  if (gradedSemesters.length === 0) {
    return (
      <div
        style={{
          padding: 24,
          textAlign: 'center',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 8,
        }}
      >
        <span className="t-meta">
          No graded semesters yet. Switch to Transcript & Manual Entry to upload your transcript or add completed courses.
        </span>
      </div>
    );
  }

  const width = Math.max(600, gradedSemesters.length * 115 + 110);
  const height = 210;
  const padLeft = 44;
  const padRight = 32;
  const padTop = 26;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yForGpa = (val) => {
    const clamped = Math.max(0, Math.min(4, Number(val) || 0));
    return padTop + plotH - (clamped / 4.0) * plotH;
  };

  const xForIndex = (idx) => {
    if (gradedSemesters.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (gradedSemesters.length - 1)) * plotW;
  };

  const points = gradedSemesters.map((s, idx) => ({
    ...s,
    x: xForIndex(idx),
    y: yForGpa(s.gpa),
  }));

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `M ${points[0].x} ${yForGpa(0)} L ${points
          .map((p) => `${p.x} ${p.y}`)
          .join(' L ')} L ${points[points.length - 1].x} ${yForGpa(0)} Z`
      : null;

  const cumY = cumulativeGpa !== null ? yForGpa(cumulativeGpa) : null;

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Semester GPA Trend Chart"
        style={{ width: '100%', minWidth: 520, height: 'auto', display: 'block' }}
      >
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = yForGpa(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={tick === 0 ? '#CBD5E1' : '#E2E8F0'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fontWeight="500"
                fill="#64748B"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {cumY !== null && (
          <line
            x1={padLeft}
            y1={cumY}
            x2={width - padRight}
            y2={cumY}
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
        )}

        {areaPath && <path d={areaPath} fill="rgba(15, 76, 129, 0.07)" />}

        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#0F4C81"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {points.map((pt) => (
          <g key={pt.semester}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={4.5}
              fill="#FFFFFF"
              stroke="#0F4C81"
              strokeWidth="2.2"
            />
            <text
              x={pt.x}
              y={pt.y - 10}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fill="#111827"
            >
              {pt.gpaFormatted}
            </text>
            <text
              x={pt.x}
              y={height - 22}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="500"
              fill="#111827"
            >
              Sem {pt.semester}
            </text>
            <text
              x={pt.x}
              y={height - 8}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="400"
              fill="#64748B"
            >
              {pt.completedEcts} ECTS
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function ProgressPage({ initialSection = 'dashboard' }) {
  const navigate = useNavigate();
  const toast = useToast();
  const manualFormRef = useRef(null);
  const fileInputRef = useRef(null);

  const [activeView, setActiveView] = useState(
    initialSection === 'transcript' ? 'transcript' : 'overview'
  );
  const [progressData, setProgressData] = useState(null);
  const [catalogOptions, setCatalogOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [expandedSemesters, setExpandedSemesters] = useState({});

  // US9: Transcript file upload & preview mapping state
  const [parsingFile, setParsingFile] = useState(false);
  const [unrecognizedBanner, setUnrecognizedBanner] = useState('');
  const [previewState, setPreviewState] = useState(null);
  const [confirmingTranscript, setConfirmingTranscript] = useState(false);

  // US9: Manual completed course entry state
  const [manualFilter, setManualFilter] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualGrade, setManualGrade] = useState('A');
  const [manualSemester, setManualSemester] = useState(1);
  const [addingManual, setAddingManual] = useState(false);

  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Delete',
    onConfirm: () => {},
  });

  useEffect(() => {
    setActiveView(initialSection === 'transcript' ? 'transcript' : 'overview');
  }, [initialSection]);

  const loadProgressData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setLoadError('');
      const [progRes, catRes] = await Promise.all([
        api.progress(),
        api.transcriptCatalogOptions(),
      ]);
      setProgressData(progRes);
      const opts = Array.isArray(catRes?.courses) ? catRes.courses : [];
      setCatalogOptions(opts);
      setManualCode((prev) => prev || opts[0]?.code || '');

      if (!silent && Array.isArray(progRes?.semesterTrend)) {
        const nextExpanded = {};
        for (const s of progRes.semesterTrend) {
          if (s.hasGrades) nextExpanded[s.semester] = true;
        }
        setExpandedSemesters(nextExpanded);
      }
    } catch (err) {
      setLoadError(err.message || 'Failed to load academic progress');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProgressData(false);
  }, [loadProgressData]);

  const syncDownstreamAcademicState = useCallback(async () => {
    clearRecommendationsCache?.();
    await Promise.all([
      loadProgressData(true),
      useScheduleStore.getState().loadEligibility?.(),
    ]);
  }, [loadProgressData]);

  const filteredManualOptions = useMemo(() => {
    const q = manualFilter.trim().toLowerCase();
    if (!q) return catalogOptions;
    const qCompact = q.replace(/[\s-]+/g, '');
    return catalogOptions.filter((c) => {
      const codeLower = c.code.toLowerCase();
      const codeCompact = codeLower.replace(/[\s-]+/g, '');
      return (
        codeLower.includes(q) ||
        (qCompact.length > 0 && codeCompact.includes(qCompact)) ||
        c.name.toLowerCase().includes(q)
      );
    });
  }, [catalogOptions, manualFilter]);

  function handleTranscriptFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUnrecognizedBanner('');
    setPreviewState(null);
    setParsingFile(true);

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const base64 = String(ev.target?.result || '');
        const res = await api.parseTranscript(file.name, base64);

        if (Array.isArray(res?.catalogOptions) && res.catalogOptions.length > 0) {
          setCatalogOptions(res.catalogOptions);
        }

        if (!res?.recognized || !Array.isArray(res.rows) || res.rows.length === 0) {
          const msg = res?.message || 'Could not recognize the file';
          setUnrecognizedBanner(msg);
          toast.warn(msg);
          return;
        }

        setPreviewState({
          filename: res.filename || file.name,
          fileType: res.fileType || 'pdf',
          rows: res.rows.map((r, idx) => ({
            id: `${idx}-${r.rawCode}`,
            rawCode: r.rawCode,
            detectedName: r.detectedName,
            isMatched: Boolean(r.isMatched),
            selectedCode: r.matchedCourseCode || '',
            grade: r.normalizedGrade || 'C',
            semester: Number(r.semester) || 1,
            ects: r.ects || 5,
          })),
        });
        toast.info(`Recognized ${res.rows.length} course row(s) from ${file.name}`);
      } catch (err) {
        setUnrecognizedBanner(err.message || 'Could not recognize the file');
        toast.error('Transcript parsing failed: ' + err.message);
      } finally {
        setParsingFile(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setParsingFile(false);
      setUnrecognizedBanner('Could not recognize the file');
    };
    reader.readAsDataURL(file);
  }

  function updatePreviewRow(rowId, patch) {
    setPreviewState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
      };
    });
  }

  function removePreviewRow(rowId) {
    setPreviewState((prev) => {
      if (!prev) return prev;
      const nextRows = prev.rows.filter((r) => r.id !== rowId);
      return nextRows.length > 0 ? { ...prev, rows: nextRows } : null;
    });
  }

  const unmappedPreviewCount = useMemo(() => {
    if (!previewState?.rows) return 0;
    return previewState.rows.filter((r) => !r.selectedCode).length;
  }, [previewState]);

  async function handleConfirmPreview() {
    if (!previewState || previewState.rows.length === 0) return;
    if (unmappedPreviewCount > 0) {
      toast.error('Please map all unrecognized rows to a catalog course or remove them before saving.');
      return;
    }

    try {
      setConfirmingTranscript(true);
      const payload = {
        filename: previewState.filename,
        fileType: previewState.fileType,
        courses: previewState.rows.map((r) => ({
          code: r.selectedCode,
          grade: r.grade,
          semester: Number(r.semester) || 1,
        })),
      };
      const res = await api.confirmTranscript(payload);
      setPreviewState(null);
      toast.success(`Saved ${res.savedCount} completed course(s) to your academic profile`);
      await syncDownstreamAcademicState();
    } catch (err) {
      toast.error(err.message || 'Failed to save transcript');
    } finally {
      setConfirmingTranscript(false);
    }
  }

  async function handleManualSubmit(e) {
    e.preventDefault();
    if (!manualCode) {
      toast.error('Please select a course from the catalog');
      return;
    }

    try {
      setAddingManual(true);
      const res = await api.addManualTranscriptEntry({
        code: manualCode,
        grade: manualGrade,
        semester: Number(manualSemester) || 1,
      });
      setUnrecognizedBanner('');
      toast.success(
        `Added ${res.entry.courseCode} (Grade ${res.entry.grade}, Semester ${res.entry.semester})`
      );
      await syncDownstreamAcademicState();
    } catch (err) {
      toast.error(err.message || 'Failed to add completed course');
    } finally {
      setAddingManual(false);
    }
  }

  function promptDeleteEntry(entry) {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Transcript Grade',
      message: `Remove ${entry.courseCode} (${entry.courseName}, Grade ${entry.grade}) from your uploaded transcript records?`,
      confirmText: 'Delete Entry',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.deleteTranscriptEntry(entry.id);
          toast.success(`Removed ${entry.courseCode} from transcript`);
          await syncDownstreamAcademicState();
        } catch (err) {
          toast.error('Failed to delete entry: ' + err.message);
        }
      },
    });
  }

  function promptDeleteUpload(upload) {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Uploaded Transcript File',
      message: `Delete uploaded transcript "${upload.filename}" and all ${upload.rowsCount} course record(s) imported from it?`,
      confirmText: 'Delete Transcript',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.deleteTranscriptUpload(upload.id);
          toast.success(`Deleted transcript "${upload.filename}"`);
          await syncDownstreamAcademicState();
        } catch (err) {
          toast.error('Failed to delete transcript upload: ' + err.message);
        }
      },
    });
  }

  const deg = progressData?.degreeProgress || {
    completedEcts: 0,
    inProgressEcts: 0,
    plannedEcts: 0,
    remainingEcts: 240,
    requiredEcts: 240,
    completionPercent: 0,
  };

  const retakesPendingCount = useMemo(() => {
    let count = 0;
    for (const sem of progressData?.semesterTrend || []) {
      for (const c of sem.courses || []) {
        if (c.status === 'failed') count += 1;
      }
    }
    return count;
  }, [progressData]);

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Academic Progress</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Program: <strong style={{ color: 'var(--text-primary)' }}>{progressData?.program || 'General Program'}</strong>
            {' · '}ECTS-Weighted Official University GPA
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="seg">
            <button
              type="button"
              className={`seg-btn ${activeView === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveView('overview')}
            >
              Progress Overview
            </button>
            <button
              type="button"
              className={`seg-btn ${activeView === 'transcript' ? 'active' : ''}`}
              onClick={() => setActiveView('transcript')}
            >
              Transcript & Manual Entry
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/recommendations')}
          >
            Recommendations <span className="cta-arrow">→</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="alert alert-err">
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <DashboardSkeleton kpis={4} showChart rows={4} />
      ) : activeView === 'overview' ? (
        <>
          {/* 4 Clean Full-Width KPI Cards */}
          <div className="kpi-grid-4">
            <div className="card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="t-meta">Cumulative GPA</span>
                <span className="pill pill-neutral">4.00 Scale</span>
              </div>
              <div className="t-kpi" style={{ margin: '8px 0 4px' }}>
                {progressData?.cumulativeGpaFormatted || '0.00'}
              </div>
              <div className="t-meta">Weighted strictly by course ECTS</div>
            </div>

            <div className="card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="t-meta">Degree Completion</span>
                <span className="pill pill-ok">{deg.completionPercent}%</span>
              </div>
              <div className="t-kpi" style={{ margin: '8px 0 6px' }}>
                {deg.completedEcts}{' '}
                <span className="t-meta">/ {deg.requiredEcts} ECTS</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={deg.completionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Degree Credits Progress Bar"
                style={{
                  width: '100%',
                  height: 6,
                  background: 'var(--bg-muted)',
                  borderRadius: 999,
                  overflow: 'hidden',
                  marginBottom: 5,
                }}
              >
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${deg.completionPercent}%`,
                    height: '100%',
                    background: 'var(--accent)',
                  }}
                />
              </div>
              <div className="t-meta">{deg.remainingEcts} ECTS remaining</div>
            </div>

            <div className="card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="t-meta">Active & Planned Load</span>
                <span className="pill pill-accent">Semesters: {progressData?.completedSemestersCount || 0}</span>
              </div>
              <div className="t-kpi" style={{ margin: '8px 0 4px' }}>
                {deg.inProgressEcts + deg.plannedEcts}{' '}
                <span className="t-meta">ECTS</span>
              </div>
              <div className="t-meta">
                {deg.inProgressEcts} in progress · {deg.plannedEcts} in study plan
              </div>
            </div>

            <div className="card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="t-meta">Retakes Pending</span>
                {retakesPendingCount > 0 ? (
                  <span className="pill pill-warn">Action Needed</span>
                ) : (
                  <span className="pill pill-ok">Clear</span>
                )}
              </div>
              <div className="t-kpi" style={{ margin: '8px 0 4px' }}>
                {retakesPendingCount}
              </div>
              <div className="t-meta">
                {retakesPendingCount > 0
                  ? 'Prioritized first in study plan'
                  : 'No failed courses pending retake'}
              </div>
            </div>
          </div>

          {/* Full-Width SVG GPA Trend Card */}
          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="t-section">GPA Trend by Semester</h2>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Recalculates automatically when transcript grades are uploaded or updated
                </div>
              </div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="t-meta">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span className="dot" style={{ background: 'var(--accent)' }} />
                  Semester GPA
                </span>
                <span>
                  - - Cumulative GPA ({progressData?.cumulativeGpaFormatted || '0.00'})
                </span>
              </div>
            </div>
            <div className="card-body">
              <SemesterGpaTrendSvg
                semesterTrend={progressData?.semesterTrend || []}
                cumulativeGpa={progressData?.cumulativeGpa ?? null}
              />
            </div>
          </section>

          {/* Semester Performance Breakdown */}
          {(progressData?.semesterTrend || []).length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2 className="t-section">Academic Performance by Semester</h2>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setActiveView('transcript')}
                >
                  Upload / Edit Transcript
                </button>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {progressData.semesterTrend.map((sem) => {
                  const isOpen = Boolean(expandedSemesters[sem.semester]);
                  return (
                    <div
                      key={sem.semester}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        className="accordion-trigger"
                        onClick={() =>
                          setExpandedSemesters((prev) => ({
                            ...prev,
                            [sem.semester]: !prev[sem.semester],
                          }))
                        }
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '10px 16px',
                          background: 'var(--bg-subtle)',
                          border: 'none',
                          borderBottom: isOpen ? '1px solid var(--border)' : 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className={`accordion-chevron ${isOpen ? 'is-open' : ''}`}>▸</span>
                            <span>{sem.label}</span>
                          </span>
                          <span className="t-meta">{sem.completedEcts} ECTS completed</span>
                        </div>
                        <span className="pill pill-neutral">
                          Sem GPA: {sem.gpaFormatted}
                        </span>
                      </button>

                      <div className={`accordion-panel ${isOpen ? 'is-open' : ''}`}>
                        <div className="accordion-inner">
                          <div className="tbl-wrap">
                            <table className="tbl">
                              <thead>
                                <tr>
                                  <th style={{ width: 120 }}>Code</th>
                                  <th>Course Title</th>
                                  <th style={{ width: 85 }}>ECTS</th>
                                  <th style={{ width: 80 }}>Grade</th>
                                  <th style={{ width: 120 }}>Status</th>
                                  <th style={{ width: 150 }}>Source</th>
                                </tr>
                              </thead>
                              <tbody>
                                {sem.courses.map((c, idx) => (
                                  <tr key={`${c.code}-${idx}`}>
                                    <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{c.code}</td>
                                    <td>{c.name}</td>
                                    <td>{c.ects} ECTS</td>
                                    <td style={{ fontWeight: 500 }}>{c.grade || '—'}</td>
                                    <td>
                                      {c.status === 'passed' ? (
                                        <span className="pill pill-ok">Completed</span>
                                      ) : c.status === 'failed' ? (
                                        <span className="pill pill-err">Failed</span>
                                      ) : c.status === 'taken' ? (
                                        <span className="pill pill-warn">In Progress</span>
                                      ) : (
                                        <span className="pill pill-neutral">Upcoming</span>
                                      )}
                                    </td>
                                    <td className="t-meta">
                                      {c.source === 'transcript' ? 'Uploaded Transcript' : 'SDU Portal'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        /* ==================== TRANSCRIPT UPLOAD & MANUAL ENTRY TAB ==================== */
        <>
          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="t-section">Official Transcript Upload (PDF / XLSX / CSV)</h2>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Extracts course codes, credits, and grades for catalog mapping review before saving
                </div>
              </div>

              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv"
                  onChange={handleTranscriptFileChange}
                  disabled={parsingFile}
                  id="transcript-upload-input"
                  style={{ display: 'none' }}
                />
                <label
                  htmlFor="transcript-upload-input"
                  className="btn btn-primary"
                  style={{ cursor: parsingFile ? 'wait' : 'pointer' }}
                >
                  {parsingFile ? 'Analyzing File…' : 'Upload Transcript'}
                </label>
              </div>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="t-meta">
                Transcript records are private to your account and immediately update GPA, eligibility, and course recommendations.
              </div>

              {unrecognizedBanner && (
                <div role="alert" className="alert alert-err">
                  <span>{unrecognizedBanner}</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      manualFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                  >
                    Enter Courses Manually ↓
                  </button>
                </div>
              )}

              {previewState && (
                <div
                  style={{
                    border: '1px solid var(--accent-border)',
                    borderRadius: 8,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      padding: '10px 16px',
                      background: 'var(--accent-soft)',
                      borderBottom: '1px solid var(--accent-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--accent)' }}>
                      Review Recognized Courses — {previewState.filename}
                    </span>
                    {unmappedPreviewCount > 0 ? (
                      <span className="pill pill-err">{unmappedPreviewCount} Unmapped Row(s)</span>
                    ) : (
                      <span className="pill pill-ok">All Rows Matched</span>
                    )}
                  </div>

                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Detected in File</th>
                          <th style={{ width: 120 }}>Status</th>
                          <th>Catalog Course Mapping</th>
                          <th style={{ width: 120 }}>Semester</th>
                          <th style={{ width: 100 }}>Grade</th>
                          <th style={{ width: 90, textAlign: 'right' }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewState.rows.map((row) => {
                          const isMappedNow = Boolean(row.selectedCode);
                          return (
                            <tr key={row.id}>
                              <td>
                                <span style={{ fontWeight: 500, color: 'var(--accent)' }}>{row.rawCode}</span>{' '}
                                <span className="t-meta">{row.detectedName}</span>
                              </td>
                              <td>
                                {isMappedNow ? (
                                  <span className="pill pill-ok">Matched</span>
                                ) : (
                                  <span className="pill pill-err">Map Required</span>
                                )}
                              </td>
                              <td style={{ minWidth: 250 }}>
                                <select
                                  className="sel"
                                  value={row.selectedCode}
                                  onChange={(e) =>
                                    updatePreviewRow(row.id, { selectedCode: e.target.value })
                                  }
                                  style={{
                                    width: '100%',
                                    borderColor: isMappedNow ? undefined : 'var(--err-dot)',
                                  }}
                                >
                                  <option value="">-- Map to Catalog Course --</option>
                                  {catalogOptions.map((opt) => (
                                    <option key={opt.code} value={opt.code}>
                                      {opt.code} — {opt.name} ({opt.ects} ECTS)
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="sel"
                                  value={row.semester}
                                  onChange={(e) =>
                                    updatePreviewRow(row.id, { semester: Number(e.target.value) })
                                  }
                                  style={{ width: '100%' }}
                                >
                                  {SEMESTER_OPTIONS.map((semNo) => (
                                    <option key={semNo} value={semNo}>
                                      Sem {semNo}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="sel"
                                  value={row.grade}
                                  onChange={(e) => updatePreviewRow(row.id, { grade: e.target.value })}
                                  style={{ width: '100%' }}
                                >
                                  {GRADE_OPTIONS.map((g) => (
                                    <option key={g} value={g}>
                                      {g}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-danger"
                                  onClick={() => removePreviewRow(row.id)}
                                >
                                  Omit
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div
                    style={{
                      padding: '10px 16px',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={confirmingTranscript}
                      onClick={() => setPreviewState(null)}
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={confirmingTranscript || unmappedPreviewCount > 0}
                      onClick={handleConfirmPreview}
                    >
                      {confirmingTranscript
                        ? 'Saving…'
                        : `Confirm & Save to Profile (${previewState.rows.length})`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Manual Course Entry Card */}
          <section ref={manualFormRef} className="card">
            <div className="card-head">
              <h2 className="t-section">Manual Course Entry</h2>
              <span className="t-meta">Add completed catalog courses and final grades</span>
            </div>

            <div className="card-body">
              <form
                onSubmit={handleManualSubmit}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: 12,
                  alignItems: 'end',
                }}
              >
                <div>
                  <label className="t-label">Filter Catalog</label>
                  <input
                    className="inp"
                    type="text"
                    placeholder="Type code or title..."
                    value={manualFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualFilter(val);
                      const q = val.trim().toLowerCase();
                      if (q) {
                        const firstHit = catalogOptions.find(
                          (c) =>
                            c.code.toLowerCase().includes(q) ||
                            c.code
                              .toLowerCase()
                              .replace(/[\s-]+/g, '')
                              .includes(q.replace(/[\s-]+/g, '')) ||
                            c.name.toLowerCase().includes(q)
                        );
                        if (firstHit) setManualCode(firstHit.code);
                      }
                    }}
                    style={{ width: '100%' }}
                  />
                </div>

                <div style={{ gridColumn: 'span 2' }}>
                  <label className="t-label">Catalog Course</label>
                  <select
                    className="sel"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    <option value="">Select course...</option>
                    {filteredManualOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.code} — {opt.name} ({opt.ects} ECTS)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="t-label">Semester</label>
                  <select
                    className="sel"
                    value={manualSemester}
                    onChange={(e) => setManualSemester(Number(e.target.value))}
                    style={{ width: '100%' }}
                  >
                    {SEMESTER_OPTIONS.map((semNo) => (
                      <option key={semNo} value={semNo}>
                        Semester {semNo}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="t-label">Final Grade</label>
                  <select
                    className="sel"
                    value={manualGrade}
                    onChange={(e) => setManualGrade(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={addingManual || !manualCode}
                    style={{ width: '100%' }}
                  >
                    {addingManual ? 'Saving…' : 'Save Entry'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          {/* Saved Transcript Uploads & Grade Records */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">
                Saved Transcript Records ({(progressData?.transcriptEntries || []).length})
              </h2>
              {(progressData?.transcriptUploads || []).length > 0 && (
                <span className="t-meta">
                  {progressData.transcriptUploads.length} uploaded file(s)
                </span>
              )}
            </div>

            {(progressData?.transcriptUploads || []).length > 0 && (
              <div
                style={{
                  padding: '12px 18px',
                  borderBottom: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {progressData.transcriptUploads.map((up) => (
                  <div
                    key={up.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 500 }}>{up.filename}</span>
                      <span className="t-meta" style={{ marginLeft: 8 }}>
                        {up.fileType.toUpperCase()} · {up.rowsCount} course(s) ·{' '}
                        {new Date(up.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => promptDeleteUpload(up)}
                    >
                      Delete Upload
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(progressData?.transcriptEntries || []).length === 0 ? (
              <div className="card-body">
                <span className="t-meta">
                  No custom transcript entries saved yet. Upload a PDF/XLSX transcript or add completed courses manually above.
                </span>
              </div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 95 }}>Semester</th>
                      <th style={{ width: 120 }}>Code</th>
                      <th>Course Title</th>
                      <th style={{ width: 90 }}>ECTS</th>
                      <th style={{ width: 90 }}>Grade</th>
                      <th style={{ width: 150 }}>Source</th>
                      <th style={{ width: 100, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {progressData.transcriptEntries.map((entry) => {
                      const isFail = entry.grade === 'F' || entry.grade === 'FX';
                      return (
                        <tr key={entry.id}>
                          <td className="t-meta">Sem {entry.semester}</td>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {entry.courseCode}
                          </td>
                          <td>{entry.courseName}</td>
                          <td>{entry.ects} ECTS</td>
                          <td>
                            <span className={`pill ${isFail ? 'pill-err' : 'pill-ok'}`}>
                              {entry.grade}
                            </span>
                          </td>
                          <td className="t-meta">
                            {entry.source === 'upload' ? 'Uploaded File' : 'Manual Entry'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => promptDeleteEntry(entry)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        isDanger
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
