import React from 'react';
import { useNavigate } from 'react-router-dom';
import EligibilityBadge from '../shared/ui/EligibilityBadge.jsx';

export default function PrerequisitePanel({ eligibility }) {
  const navigate = useNavigate();

  if (!eligibility) return null;

  const { status, missingPrerequisites = [], reason } = eligibility;

  if (status === 'eligible') {
    return (
      <div className="alert alert-ok">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <EligibilityBadge status="eligible" />
          <span>All prerequisites are satisfied. Course is eligible for registration.</span>
        </div>
      </div>
    );
  }

  if (status === 'corequisite') {
    return (
      <div className="alert alert-warn">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <EligibilityBadge status="corequisite" />
          <span>{reason || 'Corequisite requirement: course can be taken concurrently.'}</span>
        </div>
      </div>
    );
  }

  if (status === 'not_eligible') {
    return (
      <section className="card" style={{ borderColor: 'var(--err-border)' }}>
        <div
          className="card-head"
          style={{ background: 'var(--err-bg)', borderBottomColor: 'var(--err-border)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <EligibilityBadge status="not_eligible" missingCount={missingPrerequisites.length} />
            <span style={{ fontWeight: 600, color: 'var(--err-text)' }}>
              Course is not eligible: prerequisites not satisfied
            </span>
          </div>
          <span className="t-meta">Complete required courses first</span>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {missingPrerequisites.map((m) => (
            <div
              key={m.code}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '9px 12px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 7,
              }}
            >
              <div>
                <span style={{ fontWeight: 600, color: 'var(--accent)', marginRight: 8 }}>
                  {m.code}
                </span>
                <span className="t-meta">
                  Minimum grade required:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>{m.minGrade || 'D'}</strong>
                </span>
                {m.reason && (
                  <div className="t-meta" style={{ color: 'var(--err-text)', marginTop: 2 }}>
                    {m.reason}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate(`/courses/${encodeURIComponent(m.code)}`)}
              >
                View {m.code} →
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return null;
}
