import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';

const PRESETS = [
  [12, 'Light (12)'],
  [15, 'Reduced (15)'],
  [21, 'Standard (21)'],
  [25, 'Full (25)'],
  [30, 'Intensive (30)'],
];

export default function SimulationPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [targetEcts, setTargetEcts] = useState(21);
  const [numSemesters, setNumSemesters] = useState(2);
  const [loading, setLoading] = useState(true);
  const [simulation, setSimulation] = useState(null);

  const runSimulation = (ectsVal, semsVal) => {
    setLoading(true);
    api
      .simulateWhatIf({ targetEctsPerSemester: ectsVal, numSemesters: semsVal })
      .then((data) => {
        setSimulation(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error('[Simulation] Failed to execute simulation:', err);
        toast.error('Simulation error: ' + err.message);
        setLoading(false);
      });
  };

  useEffect(() => {
    runSimulation(targetEcts, numSemesters);
  }, [targetEcts, numSemesters]);

  const handleExitSimulation = () => {
    navigate('/roadmap');
  };

  const risk = simulation?.risk || { riskLevel: 'Low', riskWarning: 'Low Risk' };
  const projection = simulation?.projection;
  const simulatedSemesters = simulation?.simulatedSemesters || [];

  const riskPillClass =
    /high/i.test(risk.riskLevel || risk.riskWarning)
      ? 'pill-err'
      : /mod/i.test(risk.riskLevel || risk.riskWarning)
        ? 'pill-warn'
        : 'pill-ok';

  const completedPct = Math.min(
    100,
    Math.round(
      ((simulation?.completedEcts || 0) / (simulation?.totalCurriculumEcts || 240)) * 100
    )
  );

  return (
    <div className="stack-v">
      {/* Page Header with SIMULATION Badge & Exit Button */}
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="t-page">What-If Academic Simulator</h1>
            <span className="pill pill-warn">SIMULATION — Not Saved</span>
          </div>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Changes in simulator mode are discarded on exit and never modify your saved study plan
          </div>
        </div>

        <button type="button" className="btn" onClick={handleExitSimulation}>
          Exit Simulation
        </button>
      </div>

      {/* Workload Simulation Parameters Card */}
      <section className="card">
        <div className="card-body">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 24,
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontWeight: 500 }}>Target ECTS per Semester</span>
                <span style={{ fontWeight: 600, color: 'var(--accent)' }}>
                  {targetEcts} ECTS
                </span>
              </div>

              <input
                type="range"
                className="slider"
                min="10"
                max="40"
                step="1"
                value={targetEcts}
                onChange={(e) => setTargetEcts(Number(e.target.value))}
              />

              <div
                style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}
                className="t-meta"
              >
                <span>10 ECTS (Light)</span>
                <span>21 Standard</span>
                <span>40 Intensive</span>
              </div>
            </div>

            <div>
              <span className="t-label">Quick Presets & Horizon</span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="seg">
                  {PRESETS.map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${targetEcts === val ? 'active' : ''}`}
                      onClick={() => setTargetEcts(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <select
                  className="sel"
                  value={numSemesters}
                  onChange={(e) => setNumSemesters(Number(e.target.value))}
                  aria-label="Simulation Horizon"
                >
                  <option value={2}>Next 2 Semesters</option>
                  <option value={3}>Next 3 Semesters</option>
                  <option value={4}>Next 4 Semesters</option>
                  <option value={6}>Next 6 Semesters</option>
                  <option value={8}>Next 8 Semesters</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Full-Width Forecast KPI Cards */}
      <div className="kpi-grid-3">
        <div className="card" style={{ padding: 18 }}>
          <div className="t-meta">Projected Graduation</div>
          <div className="t-kpi" style={{ margin: '6px 0 6px' }}>
            {projection?.projectedGraduationTerm || 'Calculating…'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className={`pill ${projection?.delayInSemesters > 0 ? 'pill-err' : 'pill-ok'}`}
            >
              {projection?.delayDescription || 'On Schedule'}
            </span>
            <span className="t-meta">
              {projection?.semestersNeeded || 0} semesters remaining
            </span>
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div className="t-meta">Academic Overload Risk</div>
          <div style={{ margin: '8px 0 6px' }}>
            <span className={`pill ${riskPillClass}`}>
              {risk.riskWarning || 'Balanced'}
            </span>
          </div>
          <div className="t-meta">
            {risk.description || `Evaluated against GPA ${simulation?.gpa || '3.20'}`}
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-meta">Curriculum Progress</span>
            <span className="pill pill-neutral">GPA {simulation?.gpa || '3.20'}</span>
          </div>
          <div className="t-kpi" style={{ margin: '6px 0 6px' }}>
            {simulation?.completedEcts || 0}{' '}
            <span className="t-meta">/ {simulation?.totalCurriculumEcts || 240} ECTS</span>
          </div>
          <div
            style={{
              width: '100%',
              height: 6,
              background: 'var(--bg-muted)',
              borderRadius: 999,
              overflow: 'hidden',
              marginBottom: 4,
            }}
          >
            <div
              style={{
                width: `${completedPct}%`,
                height: '100%',
                background: 'var(--accent)',
              }}
            />
          </div>
          <div className="t-meta">
            {simulation?.remainingEcts || 0} ECTS left · Current Sem {simulation?.currentSemester || 1}
          </div>
        </div>
      </div>

      {/* Simulated Semesters Allocation */}
      {loading ? (
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Recalculating simulation trajectory…</span>
          </div>
        </section>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
            gap: 18,
            width: '100%',
          }}
        >
          {simulatedSemesters.map((sem) => (
            <section key={sem.semesterIndex} className="card">
              <div className="card-head">
                <div>
                  <span style={{ fontWeight: 600 }}>
                    Simulated Semester {sem.semesterNumber}
                  </span>
                  {sem.termName && (
                    <span className="t-meta" style={{ marginLeft: 8 }}>
                      ({sem.termName})
                    </span>
                  )}
                </div>
                <span className="pill pill-accent">
                  {sem.totalEcts} ECTS · {sem.courseCount} courses
                </span>
              </div>

              {sem.courses.length === 0 ? (
                <div className="card-body">
                  <span className="t-meta">
                    No eligible courses allocated for this semester budget.
                  </span>
                </div>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th style={{ width: 110 }}>Code</th>
                        <th>Course Name</th>
                        <th style={{ width: 115 }}>Category</th>
                        <th style={{ width: 80, textAlign: 'right' }}>ECTS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sem.courses.map((c) => (
                        <tr key={c.code}>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{c.code}</td>
                          <td>{c.name}</td>
                          <td>
                            {c.isRetake ? (
                              <span className="pill pill-err">Retake</span>
                            ) : c.isMandatory ? (
                              <span className="pill pill-accent">Mandatory</span>
                            ) : (
                              <span className="pill pill-neutral">Elective</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 500 }}>
                            {c.ects} ECTS
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
