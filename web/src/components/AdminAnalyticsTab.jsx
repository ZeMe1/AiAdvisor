import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';
import { DashboardSkeleton } from '../shared/ui/Skeleton.jsx';

const PERIOD_OPTIONS = [
  { value: '7d', short: '7d', label: 'Last 7 Days' },
  { value: '14d', short: '14d', label: 'Last 14 Days' },
  { value: '30d', short: '30d', label: 'Last 30 Days' },
  { value: '90d', short: '90d', label: 'Last 90 Days' },
  { value: 'semester', short: 'Semester', label: 'Current Semester (120d)' },
];

const CHART_COLORS = {
  accent: '#0F4C81',
  ok: '#16A34A',
  grid: '#E2E8F0',
  axis: '#CBD5E1',
  textPrimary: '#111827',
  textSecondary: '#64748B',
};

function KpiCard({ title, primaryValue, pillText, pillTone = 'pill-neutral', subtitle }) {
  return (
    <div
      className="card"
      style={{
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 6,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span className="t-meta" style={{ fontWeight: 500 }}>
          {title}
        </span>
        {pillText && <span className={`pill ${pillTone}`}>{pillText}</span>}
      </div>
      <div className="t-kpi" style={{ fontSize: 22, lineHeight: '28px' }}>
        {primaryValue}
      </div>
      {subtitle && <div className="t-meta">{subtitle}</div>}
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
    const yTicks = [
      0,
      Math.round(yMax * 0.25),
      Math.round(yMax * 0.5),
      Math.round(yMax * 0.75),
      yMax,
    ];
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
      ...topCourses.map((c) =>
        Math.max(Number(c.studentCount) || 0, Number(c.totalInteractions) || 0)
      )
    );
  }, [topCourses]);

  const adoptionItems = useMemo(() => {
    const items = [
      {
        label: 'AI Recommendations & Study Plans',
        value: Number(aiUsage.recommendationsCount) || 0,
        detail: `${aiUsage.studyPlansSaved ?? 0} saved plans · ${aiUsage.feedbackSubmitted ?? 0} course ratings`,
        color: CHART_COLORS.accent,
      },
      {
        label: 'AI Academic Assistant Conversations',
        value: Number(aiUsage.assistantConversations) || 0,
        detail: `${aiUsage.uniqueStudentsUsingAi ?? 0} unique students · ${aiUsage.userPrompts ?? 0} prompts`,
        color: CHART_COLORS.accent,
      },
      {
        label: 'Direct Student to Advisor Messages',
        value: Number(chatVolume.directMessages) || 0,
        detail: '1-to-1 private academic advising threads',
        color: CHART_COLORS.ok,
      },
      {
        label: 'Group Channel Announcements',
        value: Number(chatVolume.groupAnnouncements) || 0,
        detail: 'Broadcast announcements sent by group advisors',
        color: CHART_COLORS.ok,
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
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 className="t-page">Platform Analytics</h1>
          <span className="pill pill-neutral">
            Aggregated Only · No Personal Browsing History
          </span>
        </div>

        <div className="seg" role="group" aria-label="Reporting Period">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`seg-btn${period === opt.value ? ' active' : ''}`}
              onClick={() => setPeriod(opt.value)}
              title={opt.label}
            >
              {opt.short}
            </button>
          ))}
        </div>
      </div>

      <section className="card">
        <div
          className="card-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <div>
            <label className="t-label">Reporting Period</label>
            <select
              className="sel"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              aria-label="Reporting Period Select"
              style={{ width: '100%' }}
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="t-label">Academic Program</label>
            <select
              className="sel"
              value={program}
              onChange={handleProgramChange}
              aria-label="Academic Program"
              style={{ width: '100%' }}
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
            <label className="t-label">Student Group</label>
            <select
              className="sel"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              aria-label="Student Group"
              style={{ width: '100%' }}
            >
              <option value="all">All Groups</option>
              {availableGroups.map((g) => (
                <option key={g.id} value={g.name}>
                  {g.name} ({g.program} · Y{g.studyYear})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
      </section>

      {error && <div className="alert alert-err">{error}</div>}

      {group !== 'all' && data?.groupAcademicSummary && (
        <div className="alert alert-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>Group Scope: {data.filters?.group}</span>
            <span>
              Enrolled Students: <strong>{data.groupAcademicSummary.studentCount}</strong>
            </span>
            <span>
              Avg GPA: <strong>{data.groupAcademicSummary.averageGpaFormatted}</strong>
            </span>
            <span>
              Avg Completed: <strong>{data.groupAcademicSummary.averageCompletedEcts} ECTS</strong>
            </span>
            <span>
              Avg Semester Load:{' '}
              <strong>{data.groupAcademicSummary.averageSemesterLoadEcts} ECTS</strong>
            </span>
          </div>
          {onOpenGroupReport && selectedGroupMeta && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onOpenGroupReport(selectedGroupMeta.id)}
            >
              Export Group Report (CSV / PDF) →
            </button>
          )}
        </div>
      )}

      {loading && !data ? (
        <DashboardSkeleton kpis={4} showChart rows={4} />
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 14,
            }}
          >
            <KpiCard
              title="Active Users (DAU / MAU)"
              primaryValue={`${kpis.dauToday ?? 0} / ${kpis.monthlyActiveUsers ?? 0}`}
              pillText={`Peak: ${kpis.peakDau ?? 0}`}
              pillTone="pill-accent"
              subtitle={`Avg ${kpis.averageDau ?? 0} daily · ${kpis.periodActiveUsers ?? 0} unique in period`}
            />
            <KpiCard
              title="Registrations"
              primaryValue={kpis.newRegistrations ?? 0}
              pillText={`Total: ${kpis.totalRegisteredUsers ?? 0}`}
              pillTone="pill-ok"
              subtitle="New user accounts created in selected period"
            />
            <KpiCard
              title="User Retention Rate"
              primaryValue={`${kpis.retentionRate ?? 0}%`}
              pillText={`${kpis.returningUsers ?? 0} Returning`}
              pillTone="pill-neutral"
              subtitle="Multi-day active cohort retention in period"
            />
            <KpiCard
              title="AI Recommendations"
              primaryValue={aiUsage.recommendationsCount ?? 0}
              pillText={`${aiUsage.studyPlansSaved ?? 0} Plans`}
              pillTone="pill-accent"
              subtitle={`${aiUsage.feedbackSubmitted ?? 0} student course feedback ratings`}
            />
            <KpiCard
              title="Assistant Conversations"
              primaryValue={aiUsage.assistantConversations ?? 0}
              pillText={`${aiUsage.uniqueStudentsUsingAi ?? 0} Students`}
              pillTone="pill-neutral"
              subtitle={`${aiUsage.userPrompts ?? 0} academic prompts answered`}
            />
            <KpiCard
              title="Advisor & Group Chats"
              primaryValue={chatVolume.totalMessages ?? 0}
              pillText={`${chatVolume.groupAnnouncements ?? 0} Broadcasts`}
              pillTone="pill-ok"
              subtitle={`${chatVolume.directMessages ?? 0} direct messages exchanged`}
            />
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="t-card-title">
                  Daily Active Users (Unique DAU) &amp; Registrations Trend
                </h2>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Each active student is counted once per UTC calendar day regardless of session
                  count.
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  fontSize: 12,
                  fontWeight: 500,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: CHART_COLORS.accent,
                      display: 'inline-block',
                    }}
                  />
                  Unique Daily Active Users
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: CHART_COLORS.ok,
                      display: 'inline-block',
                    }}
                  />
                  New Registrations
                </span>
              </div>
            </div>

            <div className="card-body">
              {hoveredDay && (
                <div
                  style={{
                    display: 'inline-flex',
                    gap: 14,
                    padding: '4px 10px',
                    marginBottom: 10,
                    borderRadius: 6,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  <span>
                    Date: {hoveredDay.label} ({hoveredDay.date})
                  </span>
                  <span style={{ color: 'var(--accent)' }}>Unique DAU: {hoveredDay.dau}</span>
                  <span style={{ color: 'var(--ok-text)' }}>
                    Registrations: {hoveredDay.registrations}
                  </span>
                </div>
              )}

              <div style={{ width: '100%', overflowX: 'auto' }}>
                <svg
                  viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                  style={{ width: '100%', minWidth: 560, height: 'auto', display: 'block' }}
                  role="img"
                  aria-label="Daily Active Users and Registrations Chart"
                >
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
                          stroke={CHART_COLORS.grid}
                          strokeWidth="1"
                        />
                        <text
                          x={chartGeom.padLeft - 8}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="11"
                          fontWeight="500"
                          fill={CHART_COLORS.textSecondary}
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}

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
                          fill={hoveredDayIdx === idx ? 'rgba(15, 76, 129, 0.06)' : 'transparent'}
                        />
                        <rect
                          className="chart-bar-rect"
                          x={centerX - barW - 1}
                          y={dauY}
                          width={barW}
                          height={Math.max(dauH, day.dau > 0 ? 2 : 0)}
                          rx="2"
                          fill={CHART_COLORS.accent}
                        >
                          <title>{`${day.label} (${day.date}): ${day.dau} Unique DAU`}</title>
                        </rect>
                        <rect
                          className="chart-bar-rect"
                          x={centerX + 1}
                          y={regY}
                          width={barW}
                          height={Math.max(regH, day.registrations > 0 ? 2 : 0)}
                          rx="2"
                          fill={CHART_COLORS.ok}
                        >
                          <title>{`${day.label} (${day.date}): ${day.registrations} Registrations`}</title>
                        </rect>

                        {showLabel && (
                          <text
                            x={centerX}
                            y={chartGeom.height - 14}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="500"
                            fill={CHART_COLORS.textSecondary}
                          >
                            {day.label}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  <line
                    x1={chartGeom.padLeft}
                    y1={chartGeom.padTop + chartGeom.plotH}
                    x2={chartGeom.width - chartGeom.padRight}
                    y2={chartGeom.padTop + chartGeom.plotH}
                    stroke={CHART_COLORS.axis}
                    strokeWidth="1"
                  />
                </svg>
              </div>
            </div>
          </section>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
              gap: 18,
              alignItems: 'start',
            }}
          >
            <section className="card">
              <div className="card-head">
                <div>
                  <h2 className="t-card-title">Top-10 Popular Courses</h2>
                  <div className="t-meta" style={{ marginTop: 2 }}>
                    Ranked by unique students across saved study plans, SDU registrations, likes,
                    and section views.
                  </div>
                </div>
              </div>

              {topCourses.length === 0 ? (
                <div className="card-body t-meta" style={{ textAlign: 'center', padding: 24 }}>
                  No course selection or view data recorded for the selected filter yet.
                </div>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Course</th>
                        <th>Demand</th>
                        <th style={{ textAlign: 'right' }}>Students</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topCourses.map((course, idx) => {
                        const metricVal = Math.max(course.studentCount, course.totalInteractions);
                        const barPct = Math.max(8, Math.round((metricVal / maxCourseStudents) * 100));
                        return (
                          <tr key={course.code}>
                            <td className="t-meta" style={{ fontWeight: 500 }}>
                              {idx + 1}
                            </td>
                            <td>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ fontWeight: 500, color: 'var(--accent)' }}>
                                  {course.code}
                                </span>
                                <span style={{ fontWeight: 500 }}>{course.name}</span>
                                <span className="t-meta">({course.ects} ECTS)</span>
                              </div>
                            </td>
                            <td style={{ minWidth: 130 }}>
                              <div
                                style={{
                                  width: '100%',
                                  height: 7,
                                  background: 'var(--border)',
                                  borderRadius: 999,
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  className="progress-bar-fill"
                                  style={{
                                    width: `${barPct}%`,
                                    height: '100%',
                                    background: 'var(--accent)',
                                    borderRadius: 999,
                                  }}
                                />
                              </div>
                              <div className="t-meta" style={{ marginTop: 3 }}>
                                Plans: {course.plannedCount} · Likes: {course.interestedCount} ·
                                Views: {course.viewsCount}
                              </div>
                            </td>
                            <td style={{ fontWeight: 600, textAlign: 'right' }}>
                              {course.studentCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h2 className="t-card-title">AI &amp; Advising Engagement Breakdown</h2>
                  <div className="t-meta" style={{ marginTop: 2 }}>
                    Activity distribution across AI advising modules and human advisor channels.
                  </div>
                </div>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                      <span style={{ fontWeight: 500, fontSize: 13 }}>{item.label}</span>
                      <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                        {item.value}
                      </span>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: 8,
                        background: 'var(--border)',
                        borderRadius: 999,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        className="progress-bar-fill"
                        style={{
                          width: `${item.value > 0 ? Math.max(6, item.pct) : 0}%`,
                          height: '100%',
                          background: item.color,
                          borderRadius: 999,
                        }}
                      />
                    </div>
                    <div className="t-meta" style={{ marginTop: 3 }}>
                      {item.detail}
                    </div>
                  </div>
                ))}

                <div
                  style={{
                    marginTop: 6,
                    padding: '10px 12px',
                    background: 'var(--bg-subtle)',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                  }}
                >
                  Active Scope:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {data?.filters?.program !== 'all' ? data?.filters?.program : 'All Programs'} ·{' '}
                    {data?.filters?.group !== 'all' ? data?.filters?.group : 'All Groups'} ·{' '}
                    {PERIOD_OPTIONS.find((p) => p.value === (data?.filters?.period || period))
                      ?.label || period}
                  </strong>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
