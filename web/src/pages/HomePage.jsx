import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Basket from '../components/Basket.jsx';
import Curriculum from '../components/Curriculum.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { usePlanStore } from '../stores/planStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';

const timeStr = (sec) => (sec?.schedule ?? []).map((s) => `${s.day}.${s.time}`).join(', ');

export default function HomePage() {
  const navigate = useNavigate();
  const toast = useToast();

  const { me, profile } = useAuthStore();
  const { plan, dropFromPlan } = usePlanStore();
  const { curriculum, loadingCurriculum, loadCurriculum, loadEligibility, getScheduleChips } =
    useScheduleStore();

  const [search, setSearch] = useState('');

  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const currentUsername = profile?.username || me?.user?.username || me?.username;

  useEffect(() => {
    loadCurriculum(true).catch((err) => {
      toastRef.current.error('Failed to load curriculum: ' + err.message);
    });
    loadEligibility().catch(console.error);
  }, [currentUsername, loadCurriculum, loadEligibility]);

  const chips = getScheduleChips(false);
  const hasConflict = chips.some((c) => c.conflict);

  const handleSearch = () => {
    const trimmed = search.trim();
    if (!trimmed) return;
    if (/^XXX/i.test(trimmed)) {
      toast.warn('Cannot search by elective placeholder code. Please choose a specific course.');
      return;
    }
    navigate(`/courses/${encodeURIComponent(trimmed)}`);
  };

  const handleChoose = (course) => {
    const isElective = course.isElective || /^XXX/i.test(course.code);
    if (isElective) {
      if (course.elective) {
        const mufSqId = course.elective.mufSqId;
        navigate(
          `/electives/${encodeURIComponent(course.code)}${mufSqId ? `?mufSqId=${encodeURIComponent(mufSqId)}` : ''}`,
          { state: { course } }
        );
      } else {
        toast.warn(`Elective group ${course.code} has no available options in current program.`);
      }
    } else {
      const mufSqId = course.sectionsParams?.mufSqId;
      navigate(
        `/courses/${encodeURIComponent(course.code)}${mufSqId ? `?mufSqId=${encodeURIComponent(mufSqId)}` : ''}`
      );
    }
  };

  const studentSubLine = [me?.user?.name || profile?.display_name, me?.user?.program]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Courses & Schedule Planner</h1>
          {studentSubLine && (
            <div className="t-meta" style={{ marginTop: 2 }}>
              {studentSubLine}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, width: 360, maxWidth: '100%' }}>
          <input
            className="inp"
            style={{ flex: 1 }}
            value={search}
            placeholder="Search by course code, e.g. CSS 215"
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!search.trim()}
            onClick={handleSearch}
          >
            Search
          </button>
        </div>
      </div>

      {/* Strict Full-Width Vertical Stack: 1. Course Basket above 2. My Plan */}
      <Basket me={me} />

      <section className="card">
        <div className="card-head">
          <h2 className="t-section">My Plan</h2>
          <span className="t-meta">Stored locally · Not submitted to SDU</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {plan.length === 0 ? (
            <div className="t-meta">
              No courses in your local plan yet. Choose sections from the curriculum below or search by course code.
            </div>
          ) : (
            plan.map((p) => (
              <div
                key={p.code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div>
                    <button
                      type="button"
                      className="link-code"
                      style={{ fontWeight: 600 }}
                      onClick={() => navigate(`/courses/${encodeURIComponent(p.code)}`)}
                    >
                      {p.code}
                    </button>
                    <span style={{ margin: '0 6px', color: 'var(--text-secondary)' }}>·</span>
                    <span style={{ fontWeight: 500 }}>{p.name}</span>
                  </div>
                  <div className="t-meta" style={{ marginTop: 3 }}>
                    N {p.theory.section} ({p.theory.teacher}) {timeStr(p.theory)}
                    {p.practice && (
                      <>
                        {' · '}P {p.practice.section} ({p.practice.teacher}) {timeStr(p.practice)}
                      </>
                    )}
                    {p.lab && (
                      <>
                        {' · '}L {p.lab.section} ({p.lab.teacher}) {timeStr(p.lab)}
                      </>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate(`/courses/${encodeURIComponent(p.code)}`)}
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => dropFromPlan(p.code)}
                  >
                    Drop
                  </button>
                </div>
              </div>
            ))
          )}

          {plan.length > 0 && hasConflict && (
            <div className="alert alert-warn">
              <span>
                Schedule conflict detected between planned courses and/or your SDU basket — open a course to inspect overlapping slots on the grid.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 3. Full Program Curriculum Across All Semesters */}
      {loadingCurriculum && !curriculum ? (
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Loading program curriculum…</span>
          </div>
        </section>
      ) : curriculum ? (
        <Curriculum curriculum={curriculum} onChoose={handleChoose} />
      ) : (
        <section className="card">
          <div className="card-body" style={{ textAlign: 'center', padding: 28 }}>
            <div className="t-meta" style={{ marginBottom: 10 }}>
              Curriculum not loaded yet.
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => loadCurriculum(true)}
            >
              Load Curriculum
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
