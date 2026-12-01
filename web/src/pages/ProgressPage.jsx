import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';
import { clearRecommendationsCache } from './RecommendationsPage.jsx';

const SDU = {
  navy: '#002B49',
  blue: '#0070BA',
  green: '#00A859',
  red: '#D9381E',
  border: '#C9D4E0',
  surface: '#F4F7FA',
  text: '#1C2733',
  subtext: '#2D3B4E',
};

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
          padding: '1.5rem',
          textAlign: 'center',
          backgroundColor: SDU.surface,
          border: `1px dashed ${SDU.border}`,
          borderRadius: 8,
          color: SDU.navy,
          fontWeight: 600,
        }}
      >
        No graded semesters yet. Upload your transcript or add completed courses below to visualize your GPA trend.
      </div>
    );
  }

  const width = Math.max(580, gradedSemesters.length * 115 + 110);
  const height = 240;
  const padLeft = 52;
  const padRight = 36;
  const padTop = 28;
  const padBottom = 52;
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
    <div style={{ overflowX: 'auto' }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Semester GPA Trend Chart"
        style={{ display: 'block', minWidth: width }}
      >
        {/* Horizontal GPA scale lines (0.0 to 4.0) */}
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = yForGpa(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={tick === 0 ? SDU.navy : '#E2E8F0'}
                strokeWidth={tick === 0 ? 1.4 : 1}
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fontWeight="700"
                fill={SDU.navy}
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Cumulative GPA dashed reference line */}
        {cumY !== null && (
          <g>
            <line
              x1={padLeft}
              y1={cumY}
              x2={width - padRight}
              y2={cumY}
              stroke={SDU.green}
              strokeWidth="1.8"
              strokeDasharray="6 4"
            />
            <rect
              x={width - padRight - 106}
              y={Math.max(4, cumY - 18)}
              width={104}
              height={16}
              rx={4}
              fill="#E6F7EF"
              stroke={SDU.green}
              strokeWidth="1"
            />
            <text
              x={width - padRight - 54}
              y={Math.max(15, cumY - 7)}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="800"
              fill={SDU.green}
            >
              Cum GPA: {Number(cumulativeGpa).toFixed(2)}
            </text>
          </g>
        )}

        {/* Shaded area under GPA curve */}
        {areaPath && <path d={areaPath} fill="rgba(0, 112, 186, 0.10)" />}

        {/* Trend polyline */}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke={SDU.blue}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {/* Semester data points & labels */}
        {points.map((pt) => (
          <g key={pt.semester}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={6}
              fill="#FFFFFF"
              stroke={SDU.blue}
              strokeWidth="3"
            />
            <rect
              x={pt.x - 22}
              y={pt.y - 25}
              width={44}
              height={16}
              rx={4}
              fill={SDU.navy}
            />
            <text
              x={pt.x}
              y={pt.y - 14}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="800"
              fill="#FFFFFF"
            >
              {pt.gpaFormatted}
            </text>
            <text
              x={pt.x}
              y={height - 26}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="800"
              fill={SDU.navy}
            >
              Sem {pt.semester}
            </text>
            <text
              x={pt.x}
              y={height - 11}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill={SDU.subtext}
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
  const transcriptSectionRef = useRef(null);
  const manualFormRef = useRef(null);
  const fileInputRef = useRef(null);

  const [progressData, setProgressData] = useState(null);
  const [catalogOptions, setCatalogOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Semester breakdown accordion
  const [expandedSemesters, setExpandedSemesters] = useState({});

  // US9: Transcript file upload & preview mapping state
  const [parsingFile, setParsingFile] = useState(false);
  const [unrecognizedBanner, setUnrecognizedBanner] = useState('');
  const [previewState, setPreviewState] = useState(null); // { filename, fileType, rows: [] }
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

      // Auto-expand graded semesters on initial load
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

  useEffect(() => {
    if (initialSection === 'transcript' && !loading && transcriptSectionRef.current) {
      transcriptSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialSection, loading]);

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

  return (
    <main className="page" style={{ maxWidth: 1140, margin: '0 auto' }}>
      {/* Top Page Header */}
      <section className="card" style={{ borderTop: `4px solid ${SDU.navy}` }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '22px', color: SDU.navy }}>
              Academic Progress & My Transcript
            </h1>
            <p style={{ margin: '0.3rem 0 0 0', fontSize: '13px', color: SDU.subtext, fontWeight: 500 }}>
              Program: <b style={{ color: SDU.navy }}>{progressData?.program || 'General Program'}</b> ·
              ECTS-Weighted Official University GPA Formula
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={() =>
                transcriptSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              Upload / Edit Transcript
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/recommendations')}
            >
              AI Recommendations →
            </button>
          </div>
        </div>
      </section>

      {loadError && (
        <section
          className="card"
          style={{
            backgroundColor: '#FDE8E8',
            borderColor: SDU.red,
            color: SDU.red,
            fontWeight: 700,
          }}
        >
          ⚠ {loadError}
        </section>
      )}

      {loading ? (
        <section className="card">
          <p style={{ color: SDU.navy, fontWeight: 600 }}>Loading academic progress dashboard...</p>
        </section>
      ) : (
        <>
          {/* ==================== BLOCK 1: GPA & DEGREE PROGRESS DASHBOARD (US10) ==================== */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.9rem',
              marginBottom: '1rem',
            }}
          >
            {/* Cumulative GPA KPI */}
            <div
              className="card"
              style={{
                margin: 0,
                borderTop: `3px solid ${SDU.blue}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: SDU.navy, textTransform: 'uppercase' }}>
                  Cumulative GPA
                </span>
                <span
                  style={{
                    backgroundColor: SDU.navy,
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}
                >
                  4.00 Scale
                </span>
              </div>
              <div style={{ fontSize: '34px', fontWeight: 800, color: SDU.navy, margin: '0.4rem 0' }}>
                {progressData?.cumulativeGpaFormatted || '0.00'}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: SDU.subtext }}>
                Weighted strictly by course ECTS credits
              </div>
            </div>

            {/* Completed Credits KPI */}
            <div
              className="card"
              style={{
                margin: 0,
                borderTop: `3px solid ${SDU.green}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: SDU.navy, textTransform: 'uppercase' }}>
                  Completed Credits
                </span>
                <span
                  style={{
                    backgroundColor: SDU.green,
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}
                >
                  {deg.completionPercent}%
                </span>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: SDU.navy, margin: '0.4rem 0' }}>
                {deg.completedEcts}{' '}
                <span style={{ fontSize: '15px', fontWeight: 700, color: SDU.subtext }}>
                  / {deg.requiredEcts} ECTS
                </span>
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: SDU.subtext }}>
                {deg.remainingEcts} ECTS remaining for graduation
              </div>
            </div>

            {/* Current & Planned Load KPI */}
            <div
              className="card"
              style={{
                margin: 0,
                borderTop: `3px solid ${SDU.navy}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: '12px', fontWeight: 800, color: SDU.navy, textTransform: 'uppercase' }}>
                Active & Planned Load
              </span>
              <div style={{ fontSize: '28px', fontWeight: 800, color: SDU.navy, margin: '0.4rem 0' }}>
                {deg.inProgressEcts + deg.plannedEcts}{' '}
                <span style={{ fontSize: '15px', fontWeight: 700, color: SDU.subtext }}>ECTS</span>
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: SDU.subtext }}>
                {deg.inProgressEcts} in progress · {deg.plannedEcts} in study plan
              </div>
            </div>

            {/* Semesters Completed KPI */}
            <div
              className="card"
              style={{
                margin: 0,
                borderTop: `3px solid ${SDU.blue}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: '12px', fontWeight: 800, color: SDU.navy, textTransform: 'uppercase' }}>
                Semesters Completed
              </span>
              <div style={{ fontSize: '28px', fontWeight: 800, color: SDU.navy, margin: '0.4rem 0' }}>
                {progressData?.completedSemestersCount || 0}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: SDU.subtext }}>
                Synced with AI Recommendations & Eligibility
              </div>
            </div>
          </section>

          {/* Degree Credits Progress Bar Card */}
          <section className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.6rem',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '16px', color: SDU.navy }}>
                Degree Credits Completion Progress
              </h2>
              <span style={{ fontSize: '13px', fontWeight: 800, color: SDU.navy }}>
                {deg.completedEcts} of {deg.requiredEcts} ECTS ({deg.completionPercent}%)
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={deg.completionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Degree Credits Progress Bar"
              style={{
                width: '100%',
                height: 20,
                backgroundColor: '#E2E8F0',
                borderRadius: 999,
                overflow: 'hidden',
                border: `1px solid ${SDU.border}`,
              }}
            >
              <div
                style={{
                  width: `${deg.completionPercent}%`,
                  height: '100%',
                  background: `linear-gradient(90deg, ${SDU.blue} 0%, ${SDU.green} 100%)`,
                  transition: 'width 0.35s ease',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginTop: '0.55rem',
                fontSize: '12px',
                fontWeight: 600,
                color: SDU.subtext,
              }}
            >
              <span>Completed: {deg.completedEcts} ECTS</span>
              <span>In Progress: {deg.inProgressEcts} ECTS</span>
              <span>Approved Study Plan: {deg.plannedEcts} ECTS</span>
              <span>Remaining: {deg.remainingEcts} ECTS</span>
            </div>
          </section>

          {/* SVG Semester GPA Trend Chart */}
          <section className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.75rem',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '16px', color: SDU.navy }}>
                  GPA per Semester Trend
                </h2>
                <div style={{ fontSize: '12px', color: SDU.subtext, marginTop: 2 }}>
                  Recalculates automatically whenever transcript grades are uploaded, added, or removed.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.9rem', fontSize: '12px', fontWeight: 700 }}>
                <span style={{ color: SDU.blue }}>● Semester GPA</span>
                <span style={{ color: SDU.green }}>-- Cumulative GPA</span>
              </div>
            </div>

            <SemesterGpaTrendSvg
              semesterTrend={progressData?.semesterTrend || []}
              cumulativeGpa={progressData?.cumulativeGpa ?? null}
            />
          </section>

          {/* Semester-by-Semester Course Breakdown */}
          {(progressData?.semesterTrend || []).length > 0 && (
            <section className="card">
              <h2 style={{ margin: '0 0 0.85rem 0', fontSize: '16px', color: SDU.navy }}>
                Academic Performance by Semester
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {progressData.semesterTrend.map((sem) => {
                  const isOpen = Boolean(expandedSemesters[sem.semester]);
                  return (
                    <div
                      key={sem.semester}
                      style={{
                        border: `1px solid ${SDU.border}`,
                        borderRadius: 8,
                        overflow: 'hidden',
                        backgroundColor: '#FFFFFF',
                      }}
                    >
                      <button
                        type="button"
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
                          gap: '0.5rem',
                          padding: '0.75rem 1rem',
                          backgroundColor: SDU.surface,
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <strong style={{ fontSize: '14px', color: SDU.navy }}>
                            {isOpen ? '▾' : '▸'} {sem.label}
                          </strong>
                          <span
                            style={{
                              backgroundColor: '#FFFFFF',
                              border: `1px solid ${SDU.border}`,
                              color: SDU.navy,
                              fontSize: '11.5px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                            }}
                          >
                            {sem.completedEcts} ECTS Completed
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span
                            style={{
                              backgroundColor: sem.gpa !== null ? SDU.navy : '#E2E8F0',
                              color: sem.gpa !== null ? '#FFFFFF' : SDU.navy,
                              fontSize: '12px',
                              fontWeight: 800,
                              padding: '3px 10px',
                              borderRadius: 999,
                            }}
                          >
                            Semester GPA: {sem.gpaFormatted}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div style={{ overflowX: 'auto', padding: '0.5rem 0.85rem 0.85rem' }}>
                          <table className="tbl" style={{ margin: 0 }}>
                            <thead>
                              <tr>
                                <th>Code</th>
                                <th>Course Title</th>
                                <th>ECTS</th>
                                <th>Grade</th>
                                <th>Status</th>
                                <th>Source</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sem.courses.map((c, idx) => (
                                <tr key={`${c.code}-${idx}`}>
                                  <td>
                                    <b className="code" style={{ color: SDU.navy }}>{c.code}</b>
                                  </td>
                                  <td style={{ fontWeight: 500, color: SDU.text }}>{c.name}</td>
                                  <td>{c.ects} ECTS</td>
                                  <td>
                                    <strong
                                      style={{
                                        color:
                                          c.status === 'failed'
                                            ? SDU.red
                                            : c.status === 'passed'
                                            ? SDU.green
                                            : SDU.navy,
                                      }}
                                    >
                                      {c.grade || '—'}
                                    </strong>
                                  </td>
                                  <td>
                                    <span
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        padding: '2px 8px',
                                        borderRadius: 999,
                                        backgroundColor:
                                          c.status === 'passed'
                                            ? '#E6F7EF'
                                            : c.status === 'failed'
                                            ? '#FDE8E8'
                                            : c.status === 'taken'
                                            ? '#EBF5FF'
                                            : SDU.surface,
                                        color:
                                          c.status === 'passed'
                                            ? SDU.green
                                            : c.status === 'failed'
                                            ? SDU.red
                                            : c.status === 'taken'
                                            ? SDU.blue
                                            : SDU.subtext,
                                      }}
                                    >
                                      {c.status === 'passed'
                                        ? 'Completed'
                                        : c.status === 'failed'
                                        ? 'Failed'
                                        : c.status === 'taken'
                                        ? 'In Progress'
                                        : 'Upcoming'}
                                    </span>
                                  </td>
                                  <td>
                                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: SDU.subtext }}>
                                      {c.source === 'transcript' ? 'Uploaded Transcript' : 'SDU Portal'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* ==================== BLOCK 2: MY TRANSCRIPT — UPLOAD & MANUAL ENTRY (US9) ==================== */}
          <section
            ref={transcriptSectionRef}
            className="card"
            style={{ borderTop: `4px solid ${SDU.blue}` }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '1rem',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: SDU.navy }}>
                  My Transcript — Upload File or Add Grades Manually
                </h2>
                <div style={{ fontSize: '12.5px', color: SDU.subtext, marginTop: 3 }}>
                  Your transcript records are strictly private to your account and can be deleted at any time.
                </div>
              </div>
            </div>

            {/* File Upload Box */}
            <div
              style={{
                backgroundColor: SDU.surface,
                border: `1.5px dashed ${SDU.blue}`,
                borderRadius: 8,
                padding: '1.1rem',
                marginBottom: '1.15rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <strong style={{ fontSize: '14px', color: SDU.navy }}>
                    Upload Official Transcript (PDF / XLSX / CSV)
                  </strong>
                  <div style={{ fontSize: '12px', color: SDU.subtext, marginTop: 3 }}>
                    Automatically extracts course codes, credits, and letter/numeric grades for review before saving.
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
                    style={{ cursor: parsingFile ? 'wait' : 'pointer', display: 'inline-block' }}
                  >
                    {parsingFile ? 'Analyzing File...' : 'Select Transcript File'}
                  </label>
                </div>
              </div>

              {/* Unrecognized / Scanned Image File Banner (US9 QAT Scenario 2) */}
              {unrecognizedBanner && (
                <div
                  role="alert"
                  style={{
                    marginTop: '0.9rem',
                    backgroundColor: '#FDE8E8',
                    border: `1px solid ${SDU.red}`,
                    borderRadius: 6,
                    padding: '0.8rem 1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ color: SDU.red, fontWeight: 800, fontSize: '13.5px' }}>
                    ⚠ {unrecognizedBanner}
                  </div>
                  <button
                    type="button"
                    className="btn btn-mini btn-primary"
                    onClick={() =>
                      manualFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                  >
                    Enter Completed Courses Manually ↓
                  </button>
                </div>
              )}
            </div>

            {/* Recognition & Manual Mapping Preview (Before Confirmation) */}
            {previewState && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: `2px solid ${SDU.blue}`,
                  borderRadius: 8,
                  padding: '1rem',
                  marginBottom: '1.25rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '15px', color: SDU.navy }}>
                      Review Recognized Courses — {previewState.filename}
                    </h3>
                    <div style={{ fontSize: '12px', color: SDU.subtext, marginTop: 2 }}>
                      Verify recognized grades and map any unmatched rows to an official catalog course before saving.
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    {unmappedPreviewCount > 0 ? (
                      <span
                        style={{
                          backgroundColor: '#FDE8E8',
                          color: SDU.red,
                          border: `1px solid ${SDU.red}`,
                          fontSize: '11.5px',
                          fontWeight: 800,
                          padding: '3px 9px',
                          borderRadius: 999,
                        }}
                      >
                        {unmappedPreviewCount} Unmapped Row(s)
                      </span>
                    ) : (
                      <span
                        style={{
                          backgroundColor: '#E6F7EF',
                          color: SDU.green,
                          border: `1px solid ${SDU.green}`,
                          fontSize: '11.5px',
                          fontWeight: 800,
                          padding: '3px 9px',
                          borderRadius: 999,
                        }}
                      >
                        All Rows Matched ✓
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ overflowX: 'auto', marginBottom: '0.9rem' }}>
                  <table className="tbl" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th>Detected in File</th>
                        <th>Status</th>
                        <th>Catalog Course Mapping *</th>
                        <th>Semester</th>
                        <th>Grade</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewState.rows.map((row) => {
                        const isMappedNow = Boolean(row.selectedCode);
                        return (
                          <tr key={row.id}>
                            <td>
                              <b className="code" style={{ color: SDU.navy }}>{row.rawCode}</b>{' '}
                              <span style={{ fontSize: '12.5px', color: SDU.subtext }}>
                                {row.detectedName}
                              </span>
                            </td>
                            <td>
                              <span
                                style={{
                                  backgroundColor: isMappedNow ? '#E6F7EF' : '#FDE8E8',
                                  color: isMappedNow ? SDU.green : SDU.red,
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {isMappedNow ? 'Matched' : 'Map Required'}
                              </span>
                            </td>
                            <td style={{ minWidth: 250 }}>
                              <select
                                value={row.selectedCode}
                                onChange={(e) =>
                                  updatePreviewRow(row.id, { selectedCode: e.target.value })
                                }
                                style={{
                                  width: '100%',
                                  padding: '0.4rem',
                                  borderColor: isMappedNow ? SDU.border : SDU.red,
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
                                value={row.semester}
                                onChange={(e) =>
                                  updatePreviewRow(row.id, { semester: Number(e.target.value) })
                                }
                                style={{ padding: '0.4rem' }}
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
                                value={row.grade}
                                onChange={(e) => updatePreviewRow(row.id, { grade: e.target.value })}
                                style={{ padding: '0.4rem', fontWeight: 700 }}
                              >
                                {GRADE_OPTIONS.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-danger btn-mini"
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

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={confirmingTranscript}
                    onClick={() => setPreviewState(null)}
                  >
                    Discard Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={confirmingTranscript || unmappedPreviewCount > 0}
                    onClick={handleConfirmPreview}
                  >
                    {confirmingTranscript
                      ? 'Saving to Profile...'
                      : `Confirm & Save to Profile (${previewState.rows.length})`}
                  </button>
                </div>
              </div>
            )}

            {/* Manual Course Entry Form */}
            <div
              ref={manualFormRef}
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU.border}`,
                borderRadius: 8,
                padding: '1rem',
                marginBottom: '1.25rem',
              }}
            >
              <h3 style={{ margin: '0 0 0.7rem 0', fontSize: '15px', color: SDU.navy }}>
                Add Completed Course Manually
              </h3>

              <form
                onSubmit={handleManualSubmit}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: '0.75rem',
                  alignItems: 'end',
                }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                    Filter Catalog
                  </label>
                  <input
                    type="text"
                    placeholder="Type code or title (e.g. CS 101)..."
                    value={manualFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualFilter(val);
                      const q = val.trim().toLowerCase();
                      if (q) {
                        const firstHit = catalogOptions.find(
                          (c) =>
                            c.code.toLowerCase().includes(q) ||
                            c.code.toLowerCase().replace(/[\s-]+/g, '').includes(q.replace(/[\s-]+/g, '')) ||
                            c.name.toLowerCase().includes(q)
                        );
                        if (firstHit) setManualCode(firstHit.code);
                      }
                    }}
                    style={{ width: '100%' }}
                  />
                </div>

                <div style={{ gridColumn: 'span 2' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                    Catalog Course *
                  </label>
                  <select
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    style={{ width: '100%', padding: '0.48rem' }}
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
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                    Semester
                  </label>
                  <select
                    value={manualSemester}
                    onChange={(e) => setManualSemester(Number(e.target.value))}
                    style={{ width: '100%', padding: '0.48rem' }}
                  >
                    {SEMESTER_OPTIONS.map((semNo) => (
                      <option key={semNo} value={semNo}>
                        Semester {semNo}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                    Final Grade
                  </label>
                  <select
                    value={manualGrade}
                    onChange={(e) => setManualGrade(e.target.value)}
                    style={{ width: '100%', padding: '0.48rem', fontWeight: 700 }}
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
                    {addingManual ? 'Saving...' : 'Add Grade'}
                  </button>
                </div>
              </form>
            </div>

            {/* Uploaded Transcript Files History */}
            {(progressData?.transcriptUploads || []).length > 0 && (
              <div style={{ marginBottom: '1.2rem' }}>
                <h3 style={{ margin: '0 0 0.6rem 0', fontSize: '14.5px', color: SDU.navy }}>
                  Uploaded Transcript Files ({progressData.transcriptUploads.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {progressData.transcriptUploads.map((up) => (
                    <div
                      key={up.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        padding: '0.6rem 0.85rem',
                        backgroundColor: SDU.surface,
                        border: `1px solid ${SDU.border}`,
                        borderRadius: 6,
                      }}
                    >
                      <div>
                        <strong style={{ color: SDU.navy, fontSize: '13.5px' }}>{up.filename}</strong>
                        <span style={{ marginLeft: 10, fontSize: '12px', color: SDU.subtext, fontWeight: 600 }}>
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
                        className="btn btn-danger btn-mini"
                        onClick={() => promptDeleteUpload(up)}
                      >
                        Delete Upload
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Saved Transcript Entries Table */}
            <div>
              <h3 style={{ margin: '0 0 0.6rem 0', fontSize: '14.5px', color: SDU.navy }}>
                Saved Transcript Grade Records ({(progressData?.transcriptEntries || []).length})
              </h3>

              {(progressData?.transcriptEntries || []).length === 0 ? (
                <p style={{ color: SDU.subtext, fontSize: '13px', margin: 0 }}>
                  No custom transcript entries saved yet. Upload a PDF/XLSX transcript or add completed courses manually above.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="tbl" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th>Semester</th>
                        <th>Code</th>
                        <th>Course Title</th>
                        <th>ECTS</th>
                        <th>Grade</th>
                        <th>Source</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {progressData.transcriptEntries.map((entry) => (
                        <tr key={entry.id}>
                          <td style={{ fontWeight: 700, color: SDU.navy }}>Sem {entry.semester}</td>
                          <td>
                            <b className="code" style={{ color: SDU.navy }}>{entry.courseCode}</b>
                          </td>
                          <td style={{ color: SDU.text, fontWeight: 500 }}>{entry.courseName}</td>
                          <td>{entry.ects} ECTS</td>
                          <td>
                            <span
                              style={{
                                backgroundColor:
                                  entry.grade === 'F' || entry.grade === 'FX' ? '#FDE8E8' : '#E6F7EF',
                                color:
                                  entry.grade === 'F' || entry.grade === 'FX' ? SDU.red : SDU.green,
                                fontWeight: 800,
                                fontSize: '12px',
                                padding: '2px 8px',
                                borderRadius: 6,
                              }}
                            >
                              {entry.grade}
                            </span>
                          </td>
                          <td style={{ fontSize: '12px', color: SDU.subtext, fontWeight: 600 }}>
                            {entry.source === 'upload' ? 'Uploaded File' : 'Manual Entry'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-mini"
                              onClick={() => promptDeleteEntry(entry)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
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
    </main>
  );
}
