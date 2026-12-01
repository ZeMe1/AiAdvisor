import React from 'react';

/**
 * Course prerequisite eligibility status pill (US12).
 */
export default function EligibilityBadge({ status, missingCount = 0 }) {
  if (!status) return null;

  switch (status) {
    case 'eligible':
      return (
        <span className="pill pill-ok">
          <span className="dot" style={{ background: 'var(--ok-dot)' }} />
          Eligible
        </span>
      );
    case 'corequisite':
      return (
        <span className="pill pill-warn">
          <span className="dot" style={{ background: 'var(--warn-dot)' }} />
          Corequisite
        </span>
      );
    case 'not_eligible':
      return (
        <span className="pill pill-err">
          <span className="dot" style={{ background: 'var(--err-dot)' }} />
          Not eligible{missingCount > 0 ? ` (${missingCount})` : ''}
        </span>
      );
    default:
      return null;
  }
}
