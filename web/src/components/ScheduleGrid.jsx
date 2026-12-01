import React from 'react';
import { DAYS, DAY_NAMES, SLOT_COUNT, slotStartLabel, slotEndLabel } from '../schedule.js';

function Chip({ c }) {
  return (
    <div
      className={`sched-chip chip-${c.color}${c.conflict ? ' chip-conflict' : ''}${c.onClick ? ' chip-clickable' : ''}`}
      onClick={c.onClick}
      title={`${c.label}${c.teacher ? ' · ' + c.teacher : ''}${c.conflict ? ' · CONFLICT' : ''}`}
    >
      {c.label}
    </div>
  );
}

/**
 * Weekly 14-slot schedule grid (08:30–22:20, Mon–Sat).
 */
export default function ScheduleGrid({ chips }) {
  const rows = Array.from({ length: SLOT_COUNT }, (_, i) => i);

  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <div className="card-head">
        <h2 className="t-card-title">Course Schedule (08:30 – 22:20)</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="pill pill-ok">In Basket</span>
          <span className="pill pill-accent">Selected</span>
          <span className="pill pill-err">Conflict</span>
        </div>
      </div>

      <div className="tbl-wrap">
        <table className="sched-grid">
          <thead>
            <tr>
              <th style={{ width: 62 }}>Time</th>
              {DAYS.map((d, i) => (
                <th key={d}>{DAY_NAMES[i]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <td className="sched-time">
                  {slotStartLabel(row)}
                  <br />
                  {slotEndLabel(row)}
                </td>
                {DAYS.map((_, day) => (
                  <td key={day}>
                    {chips
                      .filter((c) => c.day === day && c.row === row)
                      .map((c, i) => (
                        <Chip key={i} c={c} />
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
