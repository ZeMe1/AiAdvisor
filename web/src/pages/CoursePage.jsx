import React, { useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import Basket from '../components/Basket.jsx';
import SectionTable from '../components/SectionTable.jsx';
import ScheduleGrid from '../components/ScheduleGrid.jsx';
import PrerequisitePanel from '../components/PrerequisitePanel.jsx';
import EligibilityBadge from '../shared/ui/EligibilityBadge.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { usePlanStore } from '../stores/planStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';

export default function CoursePage() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const mufSqId = searchParams.get('mufSqId') || undefined;
  const navigate = useNavigate();
  const toast = useToast();

  const { me } = useAuthStore();
  const { addToPlan } = usePlanStore();
  const {
    openCourse,
    draft,
    setDraft,
    loadingCourse,
    courseError,
    loadCourse,
    clearOpenCourse,
    getScheduleChips,
    eligibilityMap,
    loadEligibility,
  } = useScheduleStore();

  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const decodedCode = code ? decodeURIComponent(code).trim() : '';

  useEffect(() => {
    if (!decodedCode) return;
    if (/^XXX/i.test(decodedCode)) return;

    loadCourse(decodedCode, mufSqId).catch((err) => {
      toastRef.current.error('Failed to load course: ' + err.message);
    });

    if (!eligibilityMap || Object.keys(eligibilityMap).length === 0) {
      loadEligibility().catch(console.error);
    }

    return () => {
      clearOpenCourse();
    };
  }, [decodedCode, mufSqId, loadCourse, clearOpenCourse, eligibilityMap, loadEligibility]);

  if (decodedCode && /^XXX/i.test(decodedCode)) {
    return (
      <div className="stack-v">
        <div className="page-head" style={{ marginBottom: 0 }}>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
            ← Back to curriculum
          </button>
        </div>
        <div className="alert alert-warn">
          <span>
            Code <strong>{decodedCode}</strong> indicates an elective group. Please choose a specific candidate course from the curriculum.
          </span>
        </div>
      </div>
    );
  }

  if (loadingCourse) {
    return (
      <section className="card">
        <div className="card-body">
          <span className="t-meta">Loading section info for {code}…</span>
        </div>
      </section>
    );
  }

  if (courseError || !openCourse) {
    return (
      <div className="stack-v">
        <div className="page-head" style={{ marginBottom: 0 }}>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
            ← Back to courses
          </button>
        </div>
        <div className="alert alert-err">
          <span>{courseError || 'Course not found'}</span>
        </div>
      </div>
    );
  }

  const { data } = openCourse;
  const theory = data.theory.find((s) => s.id === draft.N) ?? null;

  let practices = null;
  let ownPractices = true;
  if (theory) {
    const own = data.practice.filter((p) => theory.practiceIds?.includes(p.id));
    if (own.length) {
      practices = own;
    } else {
      practices = data.practice;
      ownPractices = false;
    }
  }

  const practice = practices?.find((s) => s.id === draft.P) ?? null;
  const lab = data.lab?.find((s) => s.id === draft.L) ?? null;
  const canAdd = theory && (!practices || practices.length === 0 || practice);

  const courseEligibility = eligibilityMap?.[decodedCode.toUpperCase()];
  const isNotEligible = courseEligibility?.status === 'not_eligible';

  const chips = getScheduleChips(true);
  const conflict = chips.some((c) => c.conflict && c.color === 'sel');

  const handleAdd = () => {
    if (isNotEligible) {
      toast.error('Cannot add to plan: prerequisites not satisfied!');
      return;
    }
    addToPlan({
      code: openCourse.code,
      name: openCourse.name,
      theory,
      practice,
      lab,
    });
    toast.success(`Course ${openCourse.code} added to your local plan`);
    navigate('/');
  };

  const hasPracticeStep = Boolean(theory && data.practice.length > 0);
  const hasLabStep = Boolean(theory && data.lab?.length > 0);

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
            ← Back to courses
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="t-page">
                {openCourse.code} — {openCourse.name || '?'}
              </h1>
              {courseEligibility && (
                <EligibilityBadge
                  status={courseEligibility.status}
                  missingCount={courseEligibility.missingPrerequisites?.length}
                />
              )}
            </div>
            <div className="t-meta" style={{ marginTop: 2 }}>
              Hours: [{data.course.hours}] · {data.course.ects} ECTS
            </div>
          </div>
        </div>
      </div>

      <PrerequisitePanel eligibility={courseEligibility} />

      {conflict && (
        <div className="alert alert-err">
          <span>
            Selected slots conflict with courses in your basket or local plan — highlighted in red on the schedule grid.
          </span>
        </div>
      )}

      <div className="course-split-grid">
        {/* Left Column: Section Selection Steps or SDU Sync Fallback */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {data.sectionsUnavailable ? (
            <section className="card">
              <div
                className="card-body"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div>
                  <h2 className="t-section">Live Section Quotas Temporarily Unavailable</h2>
                  <p className="t-meta" style={{ marginTop: 4 }}>
                    {data.sectionsNotice ||
                      'Course metadata and eligibility were loaded from your academic profile, while live SDU portal section slots are syncing.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    loadCourse(decodedCode, mufSqId, true).catch((err) => {
                      toastRef.current.error('Failed to reload sections: ' + err.message);
                    })
                  }
                >
                  Retry Loading Sections
                </button>
              </div>
            </section>
          ) : (
            <section className="card">
              <div className="card-head">
                <h2 className="t-card-title">Step 1 · Theory (Lecture) Sections</h2>
                <span className="t-meta">Select 1 lecture</span>
              </div>
              <SectionTable
                kind="N"
                sections={data.theory}
                selectedId={draft.N}
                onSelect={(id) => setDraft({ ...draft, N: id })}
              />
              {theory && !hasPracticeStep && !hasLabStep && (
                <div
                  style={{
                    padding: '12px 18px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="t-meta">
                    {isNotEligible
                      ? 'Registration blocked: prerequisites not satisfied'
                      : 'Lecture-only course · Saved locally to your private study plan'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isNotEligible}
                    title={isNotEligible ? 'Prerequisites not satisfied' : undefined}
                    onClick={handleAdd}
                  >
                    Add Course to My Plan
                  </button>
                </div>
              )}
            </section>
          )}

          {hasPracticeStep && (
            <section className="card">
              <div className="card-head">
                <h2 className="t-card-title">Step 2 · Practice Sections</h2>
                <span className="t-meta">
                  {ownPractices
                    ? 'Linked to selected lecture'
                    : 'No practices linked to lecture · Showing all'}
                </span>
              </div>
              <SectionTable
                kind="P"
                sections={practices}
                selectedId={draft.P}
                onSelect={(id) => setDraft({ ...draft, P: id })}
              />
              {!hasLabStep && (
                <div
                  style={{
                    padding: '12px 18px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="t-meta">
                    {isNotEligible
                      ? 'Registration blocked: prerequisites not satisfied'
                      : 'Saved locally to your private study plan'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canAdd || isNotEligible}
                    title={isNotEligible ? 'Prerequisites not satisfied' : undefined}
                    onClick={handleAdd}
                  >
                    Add Course to My Plan
                  </button>
                </div>
              )}
            </section>
          )}

          {hasLabStep && (
            <section className="card">
              <div className="card-head">
                <h2 className="t-card-title">Step 3 · Lab Sections</h2>
                <span className="t-meta">Select lab slot</span>
              </div>
              <SectionTable
                kind="L"
                sections={data.lab}
                selectedId={draft.L}
                onSelect={(id) => setDraft({ ...draft, L: id })}
              />
              <div
                style={{
                  padding: '12px 18px',
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span className="t-meta">
                  {isNotEligible
                    ? 'Registration blocked: prerequisites not satisfied'
                    : 'Saved locally to your private study plan'}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canAdd || isNotEligible}
                  title={isNotEligible ? 'Prerequisites not satisfied' : undefined}
                  onClick={handleAdd}
                >
                  Add Course to My Plan
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Right Sticky Column: 14-Slot Weekly Schedule Grid */}
        <div className="course-sticky-col">
          <ScheduleGrid chips={chips} />
        </div>
      </div>

      <Basket me={me} />
    </div>
  );
}
