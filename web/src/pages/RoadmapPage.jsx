import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { api } from '../api.js';
import EligibilityBadge from '../shared/ui/EligibilityBadge.jsx';
import ModalPortal from '../shared/ui/ModalPortal.jsx';

export default function RoadmapPage() {
  const navigate = useNavigate();
  const { me, profile } = useAuthStore();
  const { curriculum, loadCurriculum, eligibilityMap, loadEligibility } = useScheduleStore();

  const [roadmapList, setRoadmapList] = useState([]);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState('sdu');
  const [selectedCourse, setSelectedCourse] = useState(null);

  const currentUsername = profile?.username || me?.user?.username || me?.username;

  useEffect(() => {
    let mounted = true;
    api
      .roadmap()
      .then((res) => {
        if (mounted && Array.isArray(res?.curriculums) && res.curriculums.length > 0) {
          setRoadmapList(res.curriculums);
          const defaultCurriculum =
            res.curriculums.find((c) => c.is_default || c.id === 'sdu') || res.curriculums[0];
          setSelectedCurriculumId(defaultCurriculum.id);
        }
      })
      .catch((err) => {
        console.warn('[Roadmap] Fallback to default curriculum:', err.message);
      });
    return () => {
      mounted = false;
    };
  }, [currentUsername]);

  useEffect(() => {
    loadCurriculum(true).catch(console.error);
    if (!eligibilityMap || Object.keys(eligibilityMap).length === 0) {
      loadEligibility().catch(console.error);
    }
  }, [currentUsername, loadCurriculum, eligibilityMap, loadEligibility]);

  const activeCurriculum = useMemo(() => {
    if (roadmapList.length > 0) {
      const found = roadmapList.find((c) => String(c.id) === String(selectedCurriculumId));
      if (found) return found;
      return roadmapList[0];
    }
    return curriculum;
  }, [roadmapList, selectedCurriculumId, curriculum]);

  const semesters = activeCurriculum?.semesters ?? [];

  const allFlatCourses = useMemo(
    () =>
      semesters.flatMap((sem) =>
        (sem.courses || []).map((c) => ({ ...c, semesterNo: sem.no }))
      ),
    [semesters]
  );

  // Calculate ECTS progress and active semester
  const { completedEcts, inProgressEcts, totalEcts, currentSemesterNo } = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let total = 0;
    const inProgressCountBySem = {};

    for (const sem of semesters) {
      for (const c of sem.courses) {
        const ectsNum = Number(c.ects) || 0;
        total += ectsNum;
        if (c.status === 'passed') {
          completed += ectsNum;
        } else if (c.status === 'taken' || c.grade === 'IP') {
          inProgress += ectsNum;
          inProgressCountBySem[sem.no] = (inProgressCountBySem[sem.no] || 0) + 1;
        }
      }
    }

    const termMatch = (me?.term || '').match(/(\d{4})\s*-\s*(\d{4})\s+(Fall|Spring|Summer)/i);
    const progYear = Number(activeCurriculum?.program?.year);
    let officialSem = null;
    if (termMatch && progYear && progYear > 2000) {
      const termYear = parseInt(termMatch[1], 10);
      const isSpring = /spring/i.test(termMatch[3]);
      const diff = termYear - progYear;
      if (diff >= 0 && diff <= 6) {
        officialSem = diff * 2 + (isSpring ? 2 : 1);
      }
    }

    let maxInProgressCount = 0;
    let mostInProgressSem = null;
    for (const [sNoStr, count] of Object.entries(inProgressCountBySem)) {
      const sNo = Number(sNoStr);
      if (count > maxInProgressCount) {
        maxInProgressCount = count;
        mostInProgressSem = sNo;
      }
    }

    let currentSem = 1;
    if (mostInProgressSem && maxInProgressCount > 0) {
      if (officialSem && inProgressCountBySem[officialSem] === maxInProgressCount) {
        currentSem = officialSem;
      } else {
        currentSem = mostInProgressSem;
      }
    } else if (officialSem && semesters.some((s) => s.no === officialSem)) {
      currentSem = officialSem;
    } else {
      const firstIncomplete = semesters.find((s) => s.courses.some((c) => c.status !== 'passed'));
      if (firstIncomplete) currentSem = firstIncomplete.no;
    }

    return {
      completedEcts: completed,
      inProgressEcts: inProgress,
      totalEcts: total || 240,
      currentSemesterNo: currentSem,
    };
  }, [semesters, activeCurriculum?.program?.year, me?.term]);

  const progressPercent = Math.min(Math.round((completedEcts / totalEcts) * 100), 100);
  const inProgressPercent = Math.min(
    Math.round((inProgressEcts / totalEcts) * 100),
    Math.max(0, 100 - progressPercent)
  );

  const getCourseRoadmapStatus = (course) => {
    if (course.status === 'passed') return 'passed';
    if (course.status === 'taken' || course.grade === 'IP') return 'taken';
    if (course.status === 'failed') return 'failed';
    if (course.isPlanned) return 'planned';

    const eligibility = eligibilityMap?.[course.code?.toUpperCase().trim()];
    if (eligibility?.status === 'not_eligible') return 'locked';
    if (eligibility?.status === 'corequisite') return 'corequisite';
    return 'available';
  };

  const handleCourseClick = (course, semesterNo) => {
    const status = getCourseRoadmapStatus(course);
    const eligibility = eligibilityMap?.[course.code?.toUpperCase().trim()];
    setSelectedCourse({ course: { ...course, semesterNo }, status, eligibility });
  };

  const closeModal = () => setSelectedCourse(null);

  const dependentCourses = useMemo(() => {
    if (!selectedCourse?.course?.code) return [];
    const codeUpper = selectedCourse.course.code.toUpperCase().trim();
    return allFlatCourses.filter((c) => {
      if (c.code?.toUpperCase().trim() === codeUpper) return false;
      const reqStr = String(c.requisites || '').toUpperCase();
      if (reqStr.includes(codeUpper)) return true;
      const el = eligibilityMap?.[c.code?.toUpperCase().trim()];
      return (el?.missingPrerequisites || []).some((m) => m.code?.toUpperCase().trim() === codeUpper);
    });
  }, [selectedCourse, allFlatCourses, eligibilityMap]);

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Degree Roadmap</h1>
          {activeCurriculum?.program?.title && (
            <div className="t-meta" style={{ marginTop: 2 }}>
              {activeCurriculum.program.title}
              {activeCurriculum.program.track ? ` · ${activeCurriculum.program.track}` : ''}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {roadmapList.length > 1 && (
            <select
              className="sel"
              value={selectedCurriculumId}
              onChange={(e) => setSelectedCurriculumId(e.target.value)}
              aria-label="Select Curriculum"
            >
              {roadmapList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.is_default ? `${c.title} (SDU)` : c.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/simulation')}
          >
            Open What-If Simulator <span className="cta-arrow">→</span>
          </button>
        </div>
      </div>

      {/* Degree Progress Summary Card */}
      <section className="card" style={{ padding: '15px 18px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <span>
              <strong>Completed:</strong> {completedEcts} ECTS
            </span>
            <span>
              <strong>In Progress:</strong> {inProgressEcts} ECTS
            </span>
            <span>
              <strong>Current:</strong> Semester {currentSemesterNo}
            </span>
            <span>
              <strong>Total Goal:</strong> {totalEcts} ECTS ({progressPercent}%)
            </span>
          </div>

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="t-meta">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: 'var(--ok-dot)' }} />
              Completed
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: 'var(--warn-dot)' }} />
              In Progress
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: 'var(--accent)' }} />
              Planned
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: '#94A3B8' }} />
              Eligible
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="dot" style={{ background: 'var(--err-dot)' }} />
              Locked
            </span>
          </div>
        </div>

        <div
          style={{
            height: 8,
            background: 'var(--bg-muted)',
            borderRadius: 999,
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          <div className="progress-bar-fill" style={{ width: `${progressPercent}%`, background: 'var(--ok-dot)' }} />
          <div className="progress-bar-fill" style={{ width: `${inProgressPercent}%`, background: 'var(--accent)' }} />
        </div>
      </section>

      {/* 8-Semester Responsive 4-Column Grid */}
      <div className="roadmap-grid">
        {semesters.map((sem) => {
          const isCurrentSem = sem.no === currentSemesterNo;
          const semEcts = sem.courses.reduce((a, c) => a + (Number(c.ects) || 0), 0);

          return (
            <div
              key={sem.no}
              className="card"
              style={{
                padding: 14,
                borderColor: isCurrentSem ? 'var(--accent)' : 'var(--border)',
                boxShadow: isCurrentSem ? '0 0 0 1px var(--accent)' : 'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: 10,
                  marginBottom: 10,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600 }}>Semester {sem.no}</span>
                  {isCurrentSem && <span className="pill pill-accent">Current</span>}
                </div>
                <span className="t-meta">{semEcts} ECTS</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sem.courses.map((course, idx) => {
                  const status = getCourseRoadmapStatus(course);
                  const isLocked = status === 'locked';
                  const isPlanned = status === 'planned';
                  const dotCol =
                    status === 'passed'
                      ? 'var(--ok-dot)'
                      : status === 'taken'
                        ? 'var(--warn-dot)'
                        : status === 'failed' || isLocked
                          ? 'var(--err-dot)'
                          : isPlanned
                            ? 'var(--accent)'
                            : '#94A3B8';

                  const tagLabel =
                    status === 'passed'
                      ? course.grade || 'Passed'
                      : status === 'taken'
                        ? 'In Progress'
                        : status === 'failed'
                          ? 'Retake'
                          : isPlanned
                            ? 'Planned'
                            : isLocked
                              ? 'Locked'
                              : status === 'corequisite'
                                ? 'Corequisite'
                                : 'Eligible';

                  return (
                    <div
                      key={course.code + idx}
                      onClick={() => handleCourseClick(course, sem.no)}
                      style={{
                        padding: '10px 12px',
                        border: `1px solid ${isPlanned ? 'var(--accent-border)' : 'var(--border)'}`,
                        background: isPlanned ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderRadius: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 6,
                          marginBottom: 3,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 500,
                            color: isLocked ? 'var(--text-secondary)' : 'var(--accent)',
                          }}
                        >
                          {course.code}
                        </span>
                        <span
                          className="t-meta"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <span className="dot" style={{ background: dotCol }} />
                          {tagLabel}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 13,
                          color: isLocked ? 'var(--text-secondary)' : 'var(--text-primary)',
                        }}
                      >
                        {course.name}
                      </div>

                      <div
                        className="t-meta"
                        style={{
                          marginTop: 4,
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <span>{course.ects} ECTS</span>
                        {course.requisites && course.requisites !== 'None' && (
                          <span>Req: {course.requisites}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Course Details Modal */}
      {selectedCourse && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--accent)' }}>
                    {selectedCourse.course.code}
                  </span>
                  {selectedCourse.eligibility && (
                    <EligibilityBadge
                      status={selectedCourse.eligibility.status}
                      missingCount={selectedCourse.eligibility.missingPrerequisites?.length}
                    />
                  )}
                </div>
                <h3 className="t-section" style={{ marginTop: 4 }}>
                  {selectedCourse.course.name}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={closeModal}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              {selectedCourse.course.semesterNo && (
                <span className="pill pill-neutral">
                  Semester {selectedCourse.course.semesterNo}
                </span>
              )}
              <span className="pill pill-neutral">{selectedCourse.course.ects} ECTS</span>
              <span className="pill pill-neutral">
                Hours: {selectedCourse.course.hours?.teor ?? 2}+
                {selectedCourse.course.hours?.practice ?? 1}
              </span>
              {selectedCourse.course.grade && (
                <span className="pill pill-ok">Grade: {selectedCourse.course.grade}</span>
              )}
            </div>

            {selectedCourse.status === 'planned' && (
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                <span>
                  Included in your personalized semester study plan.
                </span>
              </div>
            )}

            {selectedCourse.status === 'passed' && (
              <div className="alert alert-ok" style={{ marginBottom: 14 }}>
                <span>
                  Completed with grade <strong>{selectedCourse.course.grade || 'Passed'}</strong>.
                </span>
              </div>
            )}

            {selectedCourse.status === 'taken' && (
              <div className="alert alert-warn" style={{ marginBottom: 14 }}>
                <span>Currently in progress in the active semester.</span>
              </div>
            )}

            {selectedCourse.status === 'locked' && (
              <div
                style={{
                  border: '1px solid var(--err-border)',
                  background: 'var(--err-bg)',
                  borderRadius: 8,
                  padding: 14,
                  marginBottom: 14,
                }}
              >
                <div style={{ fontWeight: 600, color: 'var(--err-text)', marginBottom: 6 }}>
                  Course Locked — Prerequisites Not Met
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedCourse.eligibility?.missingPrerequisites || []).map((m) => (
                    <div
                      key={m.code}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--err-border)',
                        borderRadius: 6,
                      }}
                    >
                      <span>
                        <strong>{m.code}</strong> · Min grade required:{' '}
                        <strong>{m.minGrade || 'D'}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const target = allFlatCourses.find(
                            (x) => x.code?.toUpperCase().trim() === m.code?.toUpperCase().trim()
                          );
                          if (target) {
                            handleCourseClick(target, target.semesterNo);
                          } else {
                            closeModal();
                            navigate(`/courses/${encodeURIComponent(m.code)}`);
                          }
                        }}
                      >
                        View {m.code} →
                      </button>
                    </div>
                  ))}
                  {(!selectedCourse.eligibility?.missingPrerequisites ||
                    selectedCourse.eligibility.missingPrerequisites.length === 0) && (
                    <span className="t-meta" style={{ color: 'var(--err-text)' }}>
                      Prerequisite requirement: {selectedCourse.course.requisites || 'Required prior courses'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {dependentCourses.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div className="t-label">Unlocks Subsequent Courses</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {dependentCourses.map((dep) => (
                    <button
                      key={dep.code}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleCourseClick(dep, dep.semesterNo)}
                    >
                      {dep.code} (Sem {dep.semesterNo})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>
                Close
              </button>

              {selectedCourse.status !== 'locked' && selectedCourse.status !== 'passed' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    closeModal();
                    if (selectedCourse.course.isElective) {
                      navigate(`/electives/${encodeURIComponent(selectedCourse.course.code)}`);
                    } else {
                      navigate(`/courses/${encodeURIComponent(selectedCourse.course.code)}`);
                    }
                  }}
                >
                  Open Course Sections →
                </button>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
