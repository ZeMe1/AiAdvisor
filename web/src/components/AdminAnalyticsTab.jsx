import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';

const PERIOD_OPTIONS = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '14d', label: 'Last 14 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'semester', label: 'Current Semester (120d)' },
];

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

function KpiCard({ title, primaryValue, badgeText, badgeColor, subtitle }) {
  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        border: `1px solid ${SDU_COLORS.border}`,
        borderTop: `3px solid ${badgeColor || SDU_COLORS.blue}`,
        borderRadius: 8,
        padding: '0.9rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '0.35rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span style={{ fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, textTransform: 'uppercase', letterSpacing: '0.02em' }}>
          {title}
        </span>
        {badgeText && (
          <span
            style={{
              backgroundColor: badgeColor || SDU_COLORS.navy,
              color: '#FFFFFF',
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {badgeText}
          </span>
        )}
      </div>
      <div style={{ fontSize: '26px', fontWeight: 800, color: SDU_COLORS.navy, lineHeight: 1.15 }}>
        {primaryValue}
      </div>
      {subtitle && (
        <div style={{ fontSize: '12px', fontWeight: 500, color: SDU_COLORS.subtext }}>
          {subtitle}
        </div>
      )}
    </div>
  );
}

export default function AdminAnalyticsTab({ onOpenGroupReport }) {
  const toast = useToast();

  const [period, setPeriod] = useState('14d');
  const [program, setProgram] = useState('all');
  const [group, setGroup] = useState('all');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredDayIdx, setHoveredDayIdx] = useState(null);

  const loadAnalytics = useCallback(
    async (overrides = {}) => {
      const nextPeriod = overrides.period ?? period;
      const nextProgram = overrides.program ?? program;
      const nextGroup = overrides.group ?? group;

      try {
        setLoading(true);
        setError('');
        // Secondary admin analytics call preserves session state on transient errors
        const res = await api.adminGetAnalytics({
          period: nextPeriod,
          program: nextProgram,
          group: nextGroup,
        });
        setData(res);
      } catch (err) {
        const msg = err?.message || 'Failed to load platform analytics';
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [period, program, group, toast]
  );

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleProgramChange = (e) => {
    const nextProg = e.target.value;
    setProgram(nextProg);
    setGroup('all');
  };

  const handleResetFilters = () => {
    setPeriod('14d');
    setProgram('all');
    setGroup('all');
  };

  const dailySeries = data?.dailySeries || [];
  const topCourses = data?.topCourses || [];
  const kpis = data?.kpis || {};
  const aiUsage = data?.aiUsage || {};
  const chatVolume = data?.chatVolume || {};
  const availablePrograms = data?.availablePrograms || [];
  const availableGroups = data?.availableGroups || [];

  const selectedGroupMeta = useMemo(() => {
    if (!group || group === 'all') return null;
    return (
      availableGroups.find(
        (g) => g.name.toLowerCase() === group.toLowerCase() || String(g.id) === String(group)
      ) || null
    );
  }, [availableGroups, group]);

  // SVG Chart Geometry
  const chartGeom = useMemo(() => {
    const width = 820;
    const height = 240;
    const padLeft = 42;
    const padRight = 18;
    const padTop = 20;
    const padBottom = 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxValRaw = dailySeries.reduce(
      (max, d) => Math.max(max, Number(d.dau) || 0, Number(d.registrations) || 0),
      0
    );
    const yMax = Math.max(4, Math.ceil(maxValRaw * 1.15));
    const yTicks = [0, Math.round(yMax * 0.25), Math.round(yMax * 0.5), Math.round(yMax * 0.75), yMax];
    const uniqueTicks = Array.from(new Set(yTicks)).sort((a, b) => a - b);

    const labelStep =
      dailySeries.length > 60
        ? 10
        : dailySeries.length > 30
        ? 5
        : dailySeries.length > 16
        ? 2
        : 1;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      yMax,
      yTicks: uniqueTicks,
      labelStep,
    };
  }, [dailySeries]);

  const maxCourseStudents = useMemo(() => {
    return Math.max(
      1,
      ...topCourses.map((c) => Math.max(Number(c.studentCount) || 0, Number(c.totalInteractions) || 0))
    );
  }, [topCourses]);

  const adoptionItems = useMemo(() => {
    const items = [
      {
        label: 'AI Recommendations & Study Plans',
        value: Number(aiUsage.recommendationsCount) || 0,
        detail: `${aiUsage.studyPlansSaved ?? 0} saved plans · ${aiUsage.feedbackSubmitted ?? 0} course ratings`,
        color: SDU_COLORS.blue,
      },
      {
        label: 'AI Academic Assistant Conversations',
        value: Number(aiUsage.assistantConversations) || 0,
        detail: `${aiUsage.uniqueStudentsUsingAi ?? 0} unique students · ${aiUsage.userPrompts ?? 0} prompts`,
        color: SDU_COLORS.navy,
      },
      {
        label: 'Direct Student ↔ Advisor Messages',
        value: Number(chatVolume.directMessages) || 0,
        detail: '1-to-1 private academic advising threads',
        color: SDU_COLORS.green,
      },
      {
        label: 'Group Channel Announcements',
        value: Number(chatVolume.groupAnnouncements) || 0,
        detail: 'Broadcast announcements sent by group advisors',
        color: '#0052CC',
      },
    ];
    const maxAdoption = Math.max(1, ...items.map((i) => i.value));
    return items.map((i) => ({
      ...i,
      pct: Math.round((i.value / maxAdoption) * 100),
    }));
  }, [aiUsage, chatVolume]);

  const hoveredDay = hoveredDayIdx !== null ? dailySeries[hoveredDayIdx] || null : null;

  return (
    <div>
      {/* Header & Privacy Assurance */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem',
          padding: '0.85rem 1rem',
          backgroundColor: SDU_COLORS.surface,
          border: `1px solid ${SDU_COLORS.border}`,
          borderRadius: 8,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', color: SDU_COLORS.navy }}>
            Platform Adoption & Academic Usage Analytics
          </h3>
          <div style={{ fontSize: '12.5px', color: SDU_COLORS.subtext, marginTop: '2px' }}>
            Real-time aggregated metrics across active users, course demand, AI recommendations, and advisor communication.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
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
            Aggregated Only · No Personal Browsing History
          </span>
        </div>
      </div>

      {/* Filter Controls */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
          marginBottom: '1.25rem',
          padding: '0.9rem 1rem',
          backgroundColor: '#FFFFFF',
          border: `1px solid ${SDU_COLORS.border}`,
          borderRadius: 8,
        }}
      >
        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
            Reporting Period
          </label>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            aria-label="Reporting Period"
            style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: `1px solid ${SDU_COLORS.border}`, color: SDU_COLORS.text, fontWeight: 600 }}
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
            Academic Program
          </label>
          <select
            value={program}
            onChange={handleProgramChange}
            aria-label="Academic Program"
            style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: `1px solid ${SDU_COLORS.border}`, color: SDU_COLORS.text, fontWeight: 600 }}
          >
            <option value="all">All Programs</option>
            {availablePrograms.map((prog) => (
              <option key={prog} value={prog}>
                {prog}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy, marginBottom: 4 }}>
            Student Group
          </label>
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            aria-label="Student Group"
            style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: `1px solid ${SDU_COLORS.border}`, color: SDU_COLORS.text, fontWeight: 600 }}
          >
            <option value="all">All Groups</option>
            {availableGroups.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name} ({g.program} · Y{g.studyYear})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => loadAnalytics()}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {(period !== '14d' || program !== 'all' || group !== 'all') && (
            <button
              type="button"
              className="btn"
              onClick={handleResetFilters}
              disabled={loading}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          style={{
            backgroundColor: '#FEE2E2',
            color: SDU_COLORS.red,
            border: `1px solid ${SDU_COLORS.red}`,
            borderRadius: 6,
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {/* Selected Group Academic Snapshot Banner (links directly to US32 Reports) */}
      {group !== 'all' && data?.groupAcademicSummary && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.85rem 1rem',
            marginBottom: '1.25rem',
            backgroundColor: '#EBF5FF',
            border: `1px solid ${SDU_COLORS.blue}`,
            borderRadius: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap', color: SDU_COLORS.navy }}>
            <span style={{ fontWeight: 800, fontSize: '14px' }}>
              Group Scope: {data.filters?.group}
            </span>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              Enrolled Students: <b>{data.groupAcademicSummary.studentCount}</b>
            </span>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              Avg GPA: <b>{data.groupAcademicSummary.averageGpaFormatted}</b>
            </span>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              Avg Completed: <b>{data.groupAcademicSummary.averageCompletedEcts} ECTS</b>
            </span>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              Avg Semester Load: <b>{data.groupAcademicSummary.averageSemesterLoadEcts} ECTS</b>
            </span>
          </div>
          {onOpenGroupReport && selectedGroupMeta && (
            <button
              type="button"
              className="btn btn-primary btn-mini"
              onClick={() => onOpenGroupReport(selectedGroupMeta.id)}
            >
              Export Group Report (CSV / PDF) →
            </button>
          )}
        </div>
      )}

      {loading && !data ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: SDU_COLORS.navy, fontWeight: 600 }}>
          Loading aggregated platform analytics...
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
              gap: '0.85rem',
              marginBottom: '1.35rem',
            }}
          >
            <KpiCard
              title="Active Users (DAU / MAU)"
              primaryValue={`${kpis.dauToday ?? 0} / ${kpis.monthlyActiveUsers ?? 0}`}
              badgeText={`Peak DAU: ${kpis.peakDau ?? 0}`}
              badgeColor={SDU_COLORS.blue}
              subtitle={`Avg ${kpis.averageDau ?? 0} daily · ${kpis.periodActiveUsers ?? 0} unique in period`}
            />
            <KpiCard
              title="Registrations"
              primaryValue={kpis.newRegistrations ?? 0}
              badgeText={`Total: ${kpis.totalRegisteredUsers ?? 0}`}
              badgeColor={SDU_COLORS.green}
              subtitle="New user accounts created in selected period"
            />
            <KpiCard
              title="User Retention Rate"
              primaryValue={`${kpis.retentionRate ?? 0}%`}
              badgeText={`${kpis.returningUsers ?? 0} Returning`}
              badgeColor={SDU_COLORS.navy}
              subtitle="Multi-day active cohort retention in period"
            />
            <KpiCard
              title="AI Recommendations"
              primaryValue={aiUsage.recommendationsCount ?? 0}
              badgeText={`${aiUsage.studyPlansSaved ?? 0} Saved Plans`}
              badgeColor={SDU_COLORS.blue}
              subtitle={`${aiUsage.feedbackSubmitted ?? 0} student course feedback ratings`}
            />
            <KpiCard
              title="Assistant Conversations"
              primaryValue={aiUsage.assistantConversations ?? 0}
              badgeText={`${aiUsage.uniqueStudentsUsingAi ?? 0} Students`}
              badgeColor={SDU_COLORS.navy}
              subtitle={`${aiUsage.userPrompts ?? 0} academic prompts answered`}
            />
            <KpiCard
              title="Advisor & Group Chats"
              primaryValue={chatVolume.totalMessages ?? 0}
              badgeText={`${chatVolume.groupAnnouncements ?? 0} Broadcasts`}
              badgeColor={SDU_COLORS.green}
              subtitle={`${chatVolume.directMessages ?? 0} direct messages exchanged`}
            />
          </div>

          {/* Chart 1: Daily Active Users & Registrations Trend */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU_COLORS.border}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
              marginBottom: '1.35rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.75rem',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', color: SDU_COLORS.navy }}>
                  Daily Active Users (Unique DAU) & Registrations Trend
                </h3>
                <div style={{ fontSize: '12px', color: SDU_COLORS.subtext }}>
                  Each active student is counted strictly once per UTC calendar day regardless of session count.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '12px', fontWeight: 700, color: SDU_COLORS.navy }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SDU_COLORS.blue, display: 'inline-block' }} />
                  Unique Daily Active Users
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SDU_COLORS.green, display: 'inline-block' }} />
                  New Registrations
                </span>
              </div>
            </div>

            {hoveredDay && (
              <div
                style={{
                  display: 'inline-flex',
                  gap: '1rem',
                  padding: '4px 10px',
                  marginBottom: '0.5rem',
                  borderRadius: 6,
                  backgroundColor: SDU_COLORS.surface,
                  border: `1px solid ${SDU_COLORS.border}`,
                  fontSize: '12px',
                  fontWeight: 700,
                  color: SDU_COLORS.navy,
                }}
              >
                <span>Date: {hoveredDay.label} ({hoveredDay.date})</span>
                <span style={{ color: SDU_COLORS.blue }}>Unique DAU: {hoveredDay.dau}</span>
                <span style={{ color: SDU_COLORS.green }}>Registrations: {hoveredDay.registrations}</span>
              </div>
            )}

            <div style={{ width: '100%', overflowX: 'auto' }}>
              <svg
                viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                style={{ width: '100%', minWidth: 560, height: 'auto', display: 'block' }}
                role="img"
                aria-label="Daily Active Users and Registrations Chart"
              >
                {/* Horizontal gridlines & Y ticks */}
                {chartGeom.yTicks.map((tick) => {
                  const y =
                    chartGeom.padTop +
                    chartGeom.plotH -
                    (tick / chartGeom.yMax) * chartGeom.plotH;
                  return (
                    <g key={tick}>
                      <line
                        x1={chartGeom.padLeft}
                        y1={y}
                        x2={chartGeom.width - chartGeom.padRight}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeWidth="1"
                      />
                      <text
                        x={chartGeom.padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize="11"
                        fontWeight="600"
                        fill={SDU_COLORS.navy}
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* Bars per day */}
                {dailySeries.map((day, idx) => {
                  const slotW = chartGeom.plotW / Math.max(1, dailySeries.length);
                  const centerX = chartGeom.padLeft + slotW * idx + slotW / 2;
                  const barW = Math.max(3, Math.min(18, slotW * 0.36));

                  const dauH = ((Number(day.dau) || 0) / chartGeom.yMax) * chartGeom.plotH;
                  const regH =
                    ((Number(day.registrations) || 0) / chartGeom.yMax) * chartGeom.plotH;

                  const dauY = chartGeom.padTop + chartGeom.plotH - dauH;
                  const regY = chartGeom.padTop + chartGeom.plotH - regH;
                  const showLabel =
                    idx % chartGeom.labelStep === 0 || idx === dailySeries.length - 1;

                  return (
                    <g
                      key={day.date}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <rect
                        x={chartGeom.padLeft + slotW * idx}
                        y={chartGeom.padTop}
                        width={slotW}
                        height={chartGeom.plotH}
                        fill={hoveredDayIdx === idx ? 'rgba(0, 112, 186, 0.06)' : 'transparent'}
                      />
                      <rect
                        x={centerX - barW - 1}
                        y={dauY}
                        width={barW}
                        height={Math.max(dauH, day.dau > 0 ? 2 : 0)}
                        rx="2"
                        fill={SDU_COLORS.blue}
                      >
                        <title>{`${day.label} (${day.date}): ${day.dau} Unique DAU`}</title>
                      </rect>
                      <rect
                        x={centerX + 1}
                        y={regY}
                        width={barW}
                        height={Math.max(regH, day.registrations > 0 ? 2 : 0)}
                        rx="2"
                        fill={SDU_COLORS.green}
                      >
                        <title>{`${day.label} (${day.date}): ${day.registrations} Registrations`}</title>
                      </rect>

                      {showLabel && (
                        <text
                          x={centerX}
                          y={chartGeom.height - 14}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="600"
                          fill={SDU_COLORS.navy}
                        >
                          {day.label}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Baseline */}
                <line
                  x1={chartGeom.padLeft}
                  y1={chartGeom.padTop + chartGeom.plotH}
                  x2={chartGeom.width - chartGeom.padRight}
                  y2={chartGeom.padTop + chartGeom.plotH}
                  stroke={SDU_COLORS.navy}
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          </div>

          {/* Bottom 2-Column Grid: Top-10 Popular Courses + Module Adoption */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
              gap: '1.15rem',
            }}
          >
            {/* Top-10 Popular Courses */}
            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU_COLORS.border}`,
                borderRadius: 8,
                padding: '1rem 1.15rem',
              }}
            >
              <div style={{ marginBottom: '0.85rem' }}>
                <h3 style={{ margin: 0, fontSize: '15px', color: SDU_COLORS.navy }}>
                  Top-10 Popular Courses
                </h3>
                <div style={{ fontSize: '12px', color: SDU_COLORS.subtext }}>
                  Ranked by unique students across saved study plans, SDU registrations, likes, and section views.
                </div>
              </div>

              {topCourses.length === 0 ? (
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
                  No course selection or view data recorded for the selected filter yet.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="tbl" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Course</th>
                        <th>Demand</th>
                        <th>Students</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topCourses.map((course, idx) => {
                        const metricVal = Math.max(course.studentCount, course.totalInteractions);
                        const barPct = Math.max(8, Math.round((metricVal / maxCourseStudents) * 100));
                        return (
                          <tr key={course.code}>
                            <td style={{ fontWeight: 700, color: SDU_COLORS.navy }}>{idx + 1}</td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    backgroundColor: SDU_COLORS.navy,
                                    color: '#FFFFFF',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 6px',
                                    borderRadius: 4,
                                  }}
                                >
                                  {course.code}
                                </span>
                                <span style={{ fontWeight: 600, color: SDU_COLORS.text }}>
                                  {course.name}
                                </span>
                                <span style={{ fontSize: '11.5px', fontWeight: 600, color: SDU_COLORS.subtext }}>
                                  ({course.ects} ECTS)
                                </span>
                              </div>
                            </td>
                            <td style={{ minWidth: 110 }}>
                              <div
                                style={{
                                  width: '100%',
                                  height: 9,
                                  backgroundColor: '#E2E8F0',
                                  borderRadius: 999,
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  style={{
                                    width: `${barPct}%`,
                                    height: '100%',
                                    backgroundColor: SDU_COLORS.blue,
                                    borderRadius: 999,
                                  }}
                                />
                              </div>
                              <div style={{ fontSize: '11px', color: SDU_COLORS.subtext, marginTop: 2 }}>
                                Plans: {course.plannedCount} · Likes: {course.interestedCount} · Views: {course.viewsCount}
                              </div>
                            </td>
                            <td style={{ fontWeight: 800, color: SDU_COLORS.navy, textAlign: 'right' }}>
                              {course.studentCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* AI & Communication Adoption Breakdown */}
            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU_COLORS.border}`,
                borderRadius: 8,
                padding: '1rem 1.15rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', color: SDU_COLORS.navy }}>
                  AI & Advising Engagement Breakdown
                </h3>
                <div style={{ fontSize: '12px', color: SDU_COLORS.subtext, marginBottom: '1rem' }}>
                  Activity distribution across AI advising modules and human advisor channels in the selected window.
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                  {adoptionItems.map((item) => (
                    <div key={item.label}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'baseline',
                          marginBottom: 4,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: '13px', color: SDU_COLORS.navy }}>
                          {item.label}
                        </span>
                        <span style={{ fontWeight: 800, fontSize: '15px', color: item.color }}>
                          {item.value}
                        </span>
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: 10,
                          backgroundColor: '#E2E8F0',
                          borderRadius: 999,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${item.value > 0 ? Math.max(6, item.pct) : 0}%`,
                            height: '100%',
                            backgroundColor: item.color,
                            borderRadius: 999,
                          }}
                        />
                      </div>
                      <div style={{ fontSize: '11.5px', color: SDU_COLORS.subtext, marginTop: 3 }}>
                        {item.detail}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  marginTop: '1.25rem',
                  padding: '0.75rem 0.9rem',
                  backgroundColor: SDU_COLORS.surface,
                  borderRadius: 6,
                  border: `1px solid ${SDU_COLORS.border}`,
                  fontSize: '12px',
                  color: SDU_COLORS.navy,
                  fontWeight: 600,
                }}
              >
                Active Scope:{' '}
                <b>
                  {data?.filters?.program !== 'all' ? data?.filters?.program : 'All Programs'} ·{' '}
                  {data?.filters?.group !== 'all' ? data?.filters?.group : 'All Groups'} ·{' '}
                  {PERIOD_OPTIONS.find((p) => p.value === (data?.filters?.period || period))?.label || period}
                </b>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
