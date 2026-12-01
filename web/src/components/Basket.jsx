import React from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Registered courses in the student's official SDU semester basket.
 */
export default function Basket({ me }) {
  const navigate = useNavigate();
  const approved = me?.approved ?? [];
  const credits = approved.reduce((a, c) => a + (Number(c.credits) || 0), 0);
  const ects = approved.reduce((a, c) => a + (Number(c.ects) || 0), 0);

  return (
    <section className="card">
      <div className="card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 className="t-section">
            Course Basket{me?.term ? ` — ${me.term}` : ''}
          </h2>
          {me?.isApproved && <span className="pill pill-ok">Approved</span>}
        </div>

        {me?.user?.granted != null && (
          <span className="t-meta">
            Granted: <strong style={{ color: 'var(--text-primary)' }}>{me.user.granted}</strong>
            {' · '}
            Used: <strong style={{ color: 'var(--text-primary)' }}>{me.user.used}</strong>
            {' · '}
            Left: <strong style={{ color: 'var(--text-primary)' }}>{me.user.left}</strong>
          </span>
        )}
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 44 }}>#</th>
              <th style={{ width: 115 }}>Course</th>
              <th style={{ width: 64 }}>N</th>
              <th style={{ width: 64 }}>P</th>
              <th>Course Name</th>
              <th style={{ width: 64 }}>Cr</th>
              <th style={{ width: 68 }}>ECTS</th>
              <th style={{ width: 105 }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {approved.length === 0 ? (
              <tr>
                <td colSpan={8} className="t-meta" style={{ textAlign: 'center', padding: '20px 16px' }}>
                  No registered courses in your SDU basket for this term.
                </td>
              </tr>
            ) : (
              <>
                {approved.map((c, i) => (
                  <tr key={`${c.code}-${i}`}>
                    <td className="t-meta">{i + 1}</td>
                    <td>
                      <button
                        type="button"
                        className="link-code"
                        onClick={() => navigate(`/courses/${encodeURIComponent(c.code)}`)}
                      >
                        {c.code}
                      </button>
                    </td>
                    <td className="t-meta" title={c.normalTeacher ?? ''}>
                      {c.normalSection || '—'}
                    </td>
                    <td className="t-meta" title={c.practiceTeacher ?? ''}>
                      {c.practiceSection || '—'}
                    </td>
                    <td>{c.name}</td>
                    <td title={c.hours ?? ''}>{c.credits}</td>
                    <td style={{ fontWeight: 500 }}>{c.ects}</td>
                    <td>
                      {c.status ? (
                        <span className="pill pill-ok">{c.status}</span>
                      ) : (
                        <span className="t-meta">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="row-total">
                  <td colSpan={5}>Total</td>
                  <td>{credits}</td>
                  <td>{ects}</td>
                  <td />
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
