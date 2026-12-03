import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Basket from '../components/Basket.jsx';
import Curriculum, { matchesCurriculumQuery } from '../components/Curriculum.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { usePlanStore } from '../stores/planStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';

const timeStr = (sec) => (sec?.schedule ?? []).map((s) => `${s.day}.${s.time}`).join(', ');
const COURSE_CODE_PATTERN = /^[A-Z]{2,5}\s*-?\s*\d{2,4}[A-Z]?$/i;

export default function HomePage() {
  const navigate = useNavigate();
  const toast = useToast();

  const { me, profile } = useAuthStore();
  const { plan, dropFromPlan } = usePlanStore();
  const {
    curriculum,
    loadingCurriculum,
    loadCurriculum,
    loadEligibility,
    eligibilityMap,
    getScheduleChips,
  } = useScheduleStore();

  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const searchBoxRef = useRef(null);
  const curriculumSectionRef = useRef(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const currentUsername = profile?.username || me?.user?.username || me?.username;

  useEffect(() => {
    loadCurriculum(true).catch((err) => {
      toastRef.current.error('Failed to load curriculum: ' + err.message);
    });
    loadEligibility().catch(console.error);
  }, [currentUsername, loadCurriculum, loadEligibility]);

  useEffect(() => {
    const onPointerDown = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const chips = getScheduleChips(false);
  const hasConflict = chips.some((c) => c.conflict);

  const trimmedSearch = search.trim();

  const quickMatches = useMemo(() => {
    if (!trimmedSearch || !curriculum?.semesters?.length) return [];
    const qLower = trimmedSearch.toLowerCase();
    const qCompact = qLower.replace(/[\s-]+/g, '');
    const results = [];

    for (const sem of curriculum.semesters) {
      for (const course of sem.courses || []) {
        if (!matchesCurriculumQuery(course, sem.no, trimmedSearch)) continue;
        const codeLower = String(course.code || '').toLowerCase();
        const codeCompact = codeLower.replace(/[\s-]+/g, '');
        let rank = 3;
        if (codeCompact === qCompact) rank = 0;
        else if (codeCompact.startsWith(qCompact)) rank = 1;
        else if (String(course.name || '').toLowerCase().includes(qLower)) rank = 2;
        results.push({ course, semesterNo: sem.no, rank });
      }
    }

    results.sort((a, b) => a.rank - b.rank || a.semesterNo - b.semesterNo);
    return results.slice(0, 6);
  }, [curriculum, trimmedSearch]);

  const isExternalCodeCandidate =
    Boolean(trimmedSearch) &&
    !/^XXX/i.test(trimmedSearch) &&
    COURSE_CODE_PATTERN.test(trimmedSearch) &&
    quickMatches.length === 0;

  const handleChoose = (course) => {
    setDropdownOpen(false);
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

  const handleSearch = () => {
    if (!trimmedSearch) return;
    if (/^XXX/i.test(trimmedSearch)) {
      toast.warn('Cannot search by elective placeholder code. Please choose a specific course.');
      return;
    }

    // 1. Exact course code match inside the student's curriculum -> open sections directly
    const exactHit = quickMatches.find((m) => m.rank === 0);
    if (exactHit && (exactHit.course.sectionsParams || exactHit.course.isElective)) {
      handleChoose(exactHit.course);
      return;
    }

    // 2. Valid external catalog code not present in student curriculum -> open direct lookup
    if (isExternalCodeCandidate) {
      setDropdownOpen(false);
      navigate(`/courses/${encodeURIComponent(trimmedSearch.toUpperCase())}`);
      return;
    }

    // 3. Text/title/semester query -> stay on page and scroll smoothly to filtered curriculum table
    setDropdownOpen(false);
    curriculumSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const getMatchBadge = (course) => {
    if (course.status === 'passed') return { label: course.grade || 'Passed', cls: 'pill-ok' };
    if (course.status === 'taken') return { label: 'In Progress', cls: 'pill-warn' };
    if (course.status === 'failed') return { label: 'Retake', cls: 'pill-err' };
    const el = eligibilityMap?.[String(course.code || '').toUpperCase().trim()];
    if (el?.status === 'not_eligible') return { label: 'Locked', cls: 'pill-err' };
    return { label: 'Eligible', cls: 'pill-accent' };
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

        <div ref={searchBoxRef} className="search-combo">
          <div className="search-input-wrap">
            <input
              className="inp search-input"
              value={search}
              placeholder="Filter by code, course title, or semester..."
              aria-label="Filter courses by code, title, or semester"
              onFocus={() => {
                if (search.trim()) setDropdownOpen(true);
              }}
              onChange={(e) => {
                setSearch(e.target.value);
                setDropdownOpen(Boolean(e.target.value.trim()));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSearch();
                if (e.key === 'Escape') setDropdownOpen(false);
              }}
            />
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setDropdownOpen(false);
                }}
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!trimmedSearch}
            onClick={handleSearch}
          >
            Search
          </button>

          {dropdownOpen && trimmedSearch && (
            <div className="search-dropdown" role="listbox" aria-label="Matching courses">
              {quickMatches.length > 0 ? (
                <>
                  {quickMatches.map(({ course, semesterNo }) => {
                    const badge = getMatchBadge(course);
                    const canOpen = Boolean(course.sectionsParams) || Boolean(course.isElective);
                    return (
                      <button
                        key={`${semesterNo}-${course.code}`}
                        type="button"
                        role="option"
                        className="search-dropdown-item"
                        onClick={() => {
                          if (canOpen) handleChoose(course);
                          else {
                            setDropdownOpen(false);
                            curriculumSectionRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }
                        }}
                      >
                        <div className="search-dropdown-main">
                          <span className="search-dropdown-code">{course.code}</span>
                          <span className="search-dropdown-title">{course.name}</span>
                        </div>
                        <div className="search-dropdown-meta">
                          <span className="t-meta">
                            Sem {semesterNo} · {course.ects} ECTS
                          </span>
                          <span className={`pill ${badge.cls}`}>{badge.label}</span>
                        </div>
                      </button>
                    );
                  })}
                </>
              ) : isExternalCodeCandidate ? (
                <button
                  type="button"
                  role="option"
                  className="search-dropdown-item"
                  onClick={() => {
                    setDropdownOpen(false);
                    navigate(`/courses/${encodeURIComponent(trimmedSearch.toUpperCase())}`);
                  }}
                >
                  <div className="search-dropdown-main">
                    <span className="search-dropdown-code">{trimmedSearch.toUpperCase()}</span>
                    <span className="search-dropdown-title">
                      Open external catalog course sections →
                    </span>
                  </div>
                </button>
              ) : (
                <div className="search-dropdown-empty">
                  No courses in your curriculum match "{trimmedSearch}"
                </div>
              )}
            </div>
          )}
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
      <div ref={curriculumSectionRef}>
        {loadingCurriculum && !curriculum ? (
          <section className="card">
            <div className="card-body">
              <span className="t-meta">Loading program curriculum…</span>
            </div>
          </section>
        ) : curriculum ? (
          <Curriculum
            curriculum={curriculum}
            onChoose={handleChoose}
            searchQuery={search}
            onClearSearch={() => {
              setSearch('');
              setDropdownOpen(false);
            }}
          />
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
    </div>
  );
}
