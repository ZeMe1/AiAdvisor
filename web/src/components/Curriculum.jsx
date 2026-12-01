import React from 'react';
import { useScheduleStore } from '../stores/scheduleStore.js';
import EligibilityBadge from '../shared/ui/EligibilityBadge.jsx';

function getStatusDotColor(status) {
  if (status === 'passed') return 'var(--ok-dot)';
  if (status === 'taken') return 'var(--warn-dot)';
  if (status === 'failed') return 'var(--err-dot)';
  return 'var(--accent)';
}

function CourseRow({ course, index, onChoose, eligibility }) {
  const chooseable = Boolean(course.sectionsParams) || course.isElective;
  const isEligible = !eligibility || eligibility.status !== 'not_eligible';
  const dotColor = getStatusDotColor(course.status);

  return (
    <tr>
      <td className="t-meta">{index + 1}</td>
      <td>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 500, color: 'var(--accent)' }}>
          <span className="dot" style={{ background: dotColor }} />
          <span>{course.code}</span>
        </span>
        {course.lastTaken && (
          <span className="t-meta" style={{ marginLeft: 6 }}>
            ({course.lastTaken})
          </span>
        )}
      </td>
      <td>
        <div>{course.name}</div>
        {course.isElective && course.elective && (
          <div className="t-meta" style={{ marginTop: 2 }}>
            Elective group · {course.elective.candidateCodes.length} candidate courses
          </div>
        )}
      </td>
      <td className="t-meta">{course.hours?.teor}</td>
      <td className="t-meta">{course.hours?.practice}</td>
      <td className="t-meta">{course.credits}</td>
      <td style={{ fontWeight: 500 }}>{course.ects}</td>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {course.grade && <span style={{ fontWeight: 500 }}>{course.grade}</span>}
          {course.status === 'passed' && !eligibility && (
            <span className="pill pill-ok">Passed</span>
          )}
          {course.status === 'taken' && (
            <span className="pill pill-warn">In Progress</span>
          )}
          {course.status === 'failed' && !eligibility && (
            <span className="pill pill-err">Failed</span>
          )}
          {eligibility && (
            <EligibilityBadge
              status={eligibility.status}
              missingCount={eligibility.missingPrerequisites?.length}
            />
          )}
        </div>
      </td>
      <td style={{ textAlign: 'right' }}>
        {chooseable ? (
          <button
            type="button"
            className="btn btn-sm"
            title={!isEligible ? 'Prerequisites not satisfied' : undefined}
            onClick={() => onChoose(course)}
          >
            Choose
          </button>
        ) : (
          <span className="t-meta">—</span>
        )}
      </td>
    </tr>
  );
}

/**
 * Full program curriculum list grouped vertically across all semesters.
 */
export default function Curriculum({ curriculum, onChoose }) {
  const eligibilityMap = useScheduleStore((s) => s.eligibilityMap);
  const semesters = curriculum?.semesters ?? [];

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="t-section">
            {curriculum?.program?.title || 'Program Curriculum'}
          </h2>
          <div className="t-meta" style={{ marginTop: 2 }}>
            {curriculum?.program?.track ? `${curriculum.program.track} · ` : ''}
            All {semesters.length} semesters
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <span className="t-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="dot" style={{ background: 'var(--ok-dot)' }} />
            Passed
          </span>
          <span className="t-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="dot" style={{ background: 'var(--warn-dot)' }} />
            In Progress
          </span>
          <span className="t-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="dot" style={{ background: 'var(--err-dot)' }} />
            Failed
          </span>
          <span className="t-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="dot" style={{ background: 'var(--accent)' }} />
            Not Taken
          </span>
        </div>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {semesters.map((sem) => {
          const sumEcts = sem.courses.reduce((a, c) => a + (Number(c.ects) || 0), 0);
          return (
            <div
              key={sem.no}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '10px 16px',
                  background: 'var(--bg-subtle)',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>Semester {sem.no}</span>
                <span className="t-meta">
                  Sum ECTS:{' '}
                  <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{sumEcts}</strong>
                </span>
              </div>

              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th style={{ width: 126 }}>Course Code</th>
                      <th>Course Name</th>
                      <th style={{ width: 64 }}>Theory</th>
                      <th style={{ width: 68 }}>Practice</th>
                      <th style={{ width: 56 }}>Cr</th>
                      <th style={{ width: 64 }}>ECTS</th>
                      <th style={{ width: 210 }}>Grade & Eligibility</th>
                      <th style={{ width: 96, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sem.courses.map((c, i) => (
                      <CourseRow
                        key={c.code + i}
                        course={c}
                        index={i}
                        onChoose={onChoose}
                        eligibility={eligibilityMap?.[c.code.toUpperCase().trim()]}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
