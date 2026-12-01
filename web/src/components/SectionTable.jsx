import React from 'react';

const timeLabel = (s) => (s.schedule ?? []).map((x) => `${x.day}.${x.time}`).join(', ');

/**
 * Selectable table of course sections for a single type (N, P, or L).
 */
export default function SectionTable({ kind, sections, selectedId, onSelect, emptyText }) {
  if (!sections?.length) {
    return emptyText ? <div className="card-body"><span className="t-meta">{emptyText}</span></div> : null;
  }

  const hasNotes = sections.some((s) => Boolean(s.message));

  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th style={{ width: 38 }} />
            <th style={{ width: 42 }}>#</th>
            <th>Section</th>
            <th style={{ width: 54 }}>Type</th>
            <th>Teacher</th>
            <th style={{ width: 64 }}>Quota</th>
            <th style={{ width: 72 }}>Enrolled</th>
            <th style={{ width: 56 }}>Res.</th>
            {hasNotes && <th>Note</th>}
            <th>Time</th>
            <th style={{ width: 112 }}>Availability</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((s, i) => {
            const isSelected = s.id === selectedId;
            return (
              <tr
                key={s.id}
                onClick={() => s.isAvailable && onSelect(s.id)}
                style={{
                  cursor: s.isAvailable ? 'pointer' : 'not-allowed',
                  background: isSelected ? 'var(--accent-soft)' : undefined,
                  opacity: s.isAvailable ? 1 : 0.56,
                }}
              >
                <td>
                  <input
                    type="radio"
                    checked={isSelected}
                    disabled={!s.isAvailable}
                    readOnly
                  />
                </td>
                <td className="t-meta">{i + 1}</td>
                <td style={{ fontWeight: 500, color: 'var(--accent)', whiteSpace: 'nowrap' }}>
                  {s.courseCode.replace(' ', '')}.{s.section}
                </td>
                <td className="t-meta">{kind}</td>
                <td>{s.teacher || '—'}</td>
                <td className="t-meta">{s.quota}</td>
                <td className="t-meta">{s.enrolled}</td>
                <td className="t-meta">{s.reserved ?? 0}</td>
                {hasNotes && <td className="t-meta">{s.message || '—'}</td>}
                <td className="t-meta" style={{ whiteSpace: 'nowrap' }}>
                  {timeLabel(s) || '—'}
                </td>
                <td>
                  {s.isAvailable ? (
                    <span className="pill pill-ok">Available</span>
                  ) : (
                    <span className="pill pill-err">Quota Full</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
