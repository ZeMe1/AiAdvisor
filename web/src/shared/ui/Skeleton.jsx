import React from 'react';

/**
 * Atomic shimmer placeholder block.
 */
export function Skeleton({
  width = '100%',
  height = 14,
  radius = 6,
  dark = false,
  className = '',
  style = {},
}) {
  return (
    <span
      aria-hidden="true"
      className={`skel ${dark ? 'skel-dark' : ''} ${className}`.trim()}
      style={{
        width,
        height,
        borderRadius: radius,
        ...style,
      }}
    />
  );
}

const COL_WIDTHS = ['14%', '34%', '16%', '14%', '12%', '10%'];

/**
 * Tabular shimmer loader for curriculum, catalog, users, groups, and reports tables.
 */
export function TableSkeleton({ rows = 5, columns = 5, inCard = false }) {
  const cols = Array.from({ length: columns }, (_, i) => COL_WIDTHS[i % COL_WIDTHS.length]);
  const content = (
    <div className="skel-table" role="status" aria-label="Loading table content">
      <div className="skel-table-head">
        {cols.map((w, idx) => (
          <Skeleton key={idx} width={w} height={11} radius={4} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, rIdx) => (
        <div key={rIdx} className="skel-table-row">
          {cols.map((w, cIdx) => (
            <Skeleton
              key={cIdx}
              width={cIdx === 1 && rIdx % 2 === 1 ? '28%' : w}
              height={13}
              radius={5}
            />
          ))}
        </div>
      ))}
    </div>
  );

  if (inCard) {
    return (
      <section className="card">
        <div className="card-body">{content}</div>
      </section>
    );
  }
  return content;
}

/**
 * Dashboard shimmer loader with optional KPI row, chart block, and table rows.
 */
export function DashboardSkeleton({ kpis = 4, showChart = true, rows = 4 }) {
  return (
    <div className="stack-v" role="status" aria-label="Loading dashboard">
      {kpis > 0 && (
        <div className={kpis === 3 ? 'kpi-grid-3' : 'kpi-grid-4'}>
          {Array.from({ length: kpis }, (_, i) => (
            <div key={i} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Skeleton width="48%" height={12} />
                <Skeleton width="24%" height={18} radius={999} />
              </div>
              <Skeleton width="42%" height={26} radius={6} />
              <Skeleton width="72%" height={11} />
            </div>
          ))}
        </div>
      )}

      {showChart && (
        <section className="card">
          <div className="card-head">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '40%' }}>
              <Skeleton width="70%" height={15} />
              <Skeleton width="95%" height={11} />
            </div>
            <Skeleton width={120} height={14} />
          </div>
          <div className="card-body">
            <Skeleton width="100%" height={185} radius={8} />
          </div>
        </section>
      )}

      {rows > 0 && <TableSkeleton rows={rows} columns={5} inCard />}
    </div>
  );
}

/**
 * Two-column shimmer loader matching CoursePage (section tables + weekly schedule grid).
 */
export function CoursePageSkeleton() {
  return (
    <div className="stack-v" role="status" aria-label="Loading course sections">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Skeleton width={118} height={30} radius={7} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Skeleton width={280} height={22} />
            <Skeleton width={160} height={12} />
          </div>
        </div>
      </div>

      <div className="course-split-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <TableSkeleton rows={4} columns={5} inCard />
          <TableSkeleton rows={3} columns={5} inCard />
        </div>
        <section className="card">
          <div className="card-head">
            <Skeleton width={150} height={15} />
            <Skeleton width={90} height={18} radius={999} />
          </div>
          <div className="card-body">
            <Skeleton width="100%" height={360} radius={8} />
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Messaging shimmer loader matching Advisor Inbox / Student Direct Chat.
 */
export function MessagesSkeleton({ compact = false }) {
  if (compact) {
    return (
      <div
        role="status"
        aria-label="Loading messages"
        style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 4px', width: '100%' }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <Skeleton width="66%" height={44} radius={10} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Skeleton width="54%" height={38} radius={10} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <Skeleton width="72%" height={52} radius={10} />
        </div>
      </div>
    );
  }

  return (
    <section className="card" role="status" aria-label="Loading conversation">
      <div className="card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Skeleton width={36} height={36} radius={999} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Skeleton width={160} height={14} />
            <Skeleton width={210} height={11} />
          </div>
        </div>
        <Skeleton width={140} height={22} radius={999} />
      </div>
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 280 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <Skeleton width="52%" height={52} radius={10} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Skeleton width="44%" height={44} radius={10} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <Skeleton width="60%" height={60} radius={10} />
        </div>
      </div>
    </section>
  );
}

/**
 * Full-workspace Suspense fallback for lazy-loaded pages and admin modules.
 */
export function PageFallbackSkeleton() {
  return (
    <div className="stack-v" role="status" aria-label="Loading workspace">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <Skeleton width={240} height={24} />
          <Skeleton width={320} height={12} />
        </div>
        <Skeleton width={160} height={34} radius={7} />
      </div>
      <DashboardSkeleton kpis={3} showChart={false} rows={5} />
    </div>
  );
}

/**
 * Full-screen application boot skeleton while checking active session.
 */
export function AppBootSkeleton() {
  return (
    <div className="app-shell" role="status" aria-label="Initializing AiAdvisor">
      <aside className="sidebar" aria-hidden="true">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 8px 16px', borderBottom: '1px solid var(--sb-border)' }}>
            <Skeleton dark width={26} height={26} radius={6} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
              <Skeleton dark width="68%" height={13} />
              <Skeleton dark width="52%" height={10} />
            </div>
          </div>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} dark width="100%" height={34} radius={7} />
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 8px 4px', borderTop: '1px solid var(--sb-border)' }}>
          <Skeleton dark width={30} height={30} radius={999} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
            <Skeleton dark width="72%" height={12} />
            <Skeleton dark width="48%" height={10} />
          </div>
        </div>
      </aside>
      <div className="app-workspace">
        <PageFallbackSkeleton />
      </div>
    </div>
  );
}
