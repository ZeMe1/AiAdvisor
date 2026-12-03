import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { usePlanStore } from '../stores/planStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import { DashboardSkeleton } from '../shared/ui/Skeleton.jsx';
import {
  getRecommendationsCache,
  setRecommendationsCache,
  clearRecommendationsCache,
} from '../shared/recommendationsCache.js';

export { clearRecommendationsCache };

export default function RecommendationsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { me, profile } = useAuthStore();
  const { plan } = usePlanStore();

  const currentUsername = profile?.username || me?.user?.username || me?.username;
  const cachedData = getRecommendationsCache(currentUsername);
  const hasCachedData = Boolean(cachedData);

  const [loading, setLoading] = useState(!hasCachedData);
  const [data, setData] = useState(hasCachedData ? cachedData : null);
  const [filterType, setFilterType] = useState('all');
  const [sortBy, setSortBy] = useState('score');
  const [search, setSearch] = useState('');
  const [feedbackLoading] = useState({});

  // US17: Personalized Semester Study Plan State
  const [planData, setPlanData] = useState(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planApproved, setPlanApproved] = useState(false);

  useEffect(() => {
    let mounted = true;
    const normalizePlan = (p) => {
      if (!p) return null;
      return {
        ...p,
        targetSemester: p.targetSemester ?? p.target_semester ?? 1,
        totalEcts: p.totalEcts ?? p.total_ects ?? 0,
        courses: Array.isArray(p.courses) ? p.courses : [],
      };
    };

    api.getSavedPlan()
      .then((res) => {
        if (mounted && res?.plan) {
          setPlanData(normalizePlan(res.plan));
          setPlanApproved(true);
        }
      })
      .catch(() => {});

    const onPlanUpdated = (e) => {
      if (!mounted) return;
      if (e?.detail === null) {
        setPlanData(null);
        setPlanApproved(false);
      } else if (e?.detail) {
        setPlanData(normalizePlan(e.detail));
        setPlanApproved(true);
      }
    };
    window.addEventListener('zeme:plan-updated', onPlanUpdated);

    return () => {
      mounted = false;
      window.removeEventListener('zeme:plan-updated', onPlanUpdated);
    };
  }, [currentUsername]);

  useEffect(() => {
    let mounted = true;
    if (!hasCachedData) {
      setLoading(true);
    }
    api.recommendations()
      .then((res) => {
        if (mounted) {
          setRecommendationsCache(currentUsername, res);
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          console.error('[RecommendationsPage] Failed to fetch:', err);
          if (!hasCachedData) {
            toast.error('Failed to load recommendations: ' + err.message);
          }
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [currentUsername, hasCachedData, toast]);

  const recommendedSet = data?.recommendedSet || [];
  const allRecommendations = data?.allRecommendations || [];
  const maxLimit = data?.maxEctsLimit || 21;
  const recommendedEcts = data?.recommendedEctsTotal || 0;

  const recommendedCodeSet = useMemo(
    () => new Set(recommendedSet.map((c) => c.id || `${c.code}:${c.name}`)),
    [recommendedSet]
  );

  // Calculate current planned ECTS from basket + local plan
  const basketCourses = me?.approved || [];
  const plannedEcts = useMemo(() => {
    const basketSum = basketCourses.reduce((sum, c) => sum + (Number(c.ects) || 5), 0);
    const localPlanSum = plan.reduce((sum) => sum + 5, 0);
    return basketSum + localPlanSum;
  }, [basketCourses, plan]);

  const isOverLimit = plannedEcts > maxLimit;

  const counts = useMemo(() => {
    return {
      all: allRecommendations.length,
      interested: allRecommendations.filter((c) => c.feedback === true).length,
      retake: allRecommendations.filter((c) => c.isRetake).length,
      mandatory: allRecommendations.filter((c) => c.isMandatory).length,
      elective: allRecommendations.filter((c) => !c.isMandatory).length,
    };
  }, [allRecommendations]);

  const filteredCourses = useMemo(() => {
    const list = allRecommendations.filter((c) => {
      if (filterType === 'interested' && c.feedback !== true) return false;
      if (filterType === 'retake' && !c.isRetake) return false;
      if (filterType === 'mandatory' && !c.isMandatory) return false;
      if (filterType === 'elective' && c.isMandatory) return false;
      if (search.trim()) {
        const query = search.trim().toLowerCase();
        return (
          c.code.toLowerCase().includes(query) ||
          c.name.toLowerCase().includes(query) ||
          (c.reason && c.reason.toLowerCase().includes(query))
        );
      }
      return true;
    });

    return list.slice().sort((a, b) => {
      if (sortBy === 'score') return (b.score || 0) - (a.score || 0);
      if (sortBy === 'semester')
        return (a.semester || 0) - (b.semester || 0) || (b.score || 0) - (a.score || 0);
      if (sortBy === 'ects')
        return (b.ects || 0) - (a.ects || 0) || (b.score || 0) - (a.score || 0);
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return 0;
    });
  }, [allRecommendations, filterType, sortBy, search]);

  const handleOpenCourse = (c) => {
    const isElective = c.elective || /^XXX/i.test(c.code);
    if (isElective && c.elective?.mufSqId) {
      navigate(
        `/electives/${encodeURIComponent(c.code)}?mufSqId=${encodeURIComponent(c.elective.mufSqId)}`
      );
    } else {
      const mufSqId = c.sectionsParams?.mufSqId;
      navigate(
        `/courses/${encodeURIComponent(c.code)}${mufSqId ? `?mufSqId=${encodeURIComponent(mufSqId)}` : ''}`
      );
    }
  };

  /**
   * US19: Give Feedback on Recommendations with Instant Optimistic UI
   */
  const handleFeedback = (course, isInterested) => {
    if (!data) return;

    const courseKey =
      course.id || (course.code && course.name ? `${course.code}:${course.name}` : course.code);
    const targetVal = course.feedback === isInterested ? null : isInterested;

    if (targetVal === false && course.isMandatory) {
      toast.warn('Mandatory courses cannot be hidden');
      return;
    }

    const interestWeight = Number(data.activeWeights?.interestWeight) || 1.5;
    let nextInterestBoost = 0;
    if (targetVal === true) {
      nextInterestBoost = Math.round(150 + 200 * interestWeight);
    } else if (targetVal === false && !course.isMandatory) {
      nextInterestBoost = -500;
    }

    const updatedAll = data.allRecommendations.map((c) => {
      const cKey = c.id || (c.code && c.name ? `${c.code}:${c.name}` : c.code);
      if (cKey !== courseKey) return c;
      const b = c.scoreBreakdown || { base: 450, retakeBoost: 0, gpaBoost: 0, interestBoost: 0 };
      const newScore = b.base + b.retakeBoost + b.gpaBoost + nextInterestBoost;
      return {
        ...c,
        feedback: targetVal,
        score: newScore,
        scoreBreakdown: {
          ...b,
          interestBoost: nextInterestBoost,
          total: newScore,
        },
      };
    });

    const ranked = updatedAll
      .slice()
      .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.semester || 0) - (b.semester || 0));

    let accEcts = 0;
    const nextRecSet = [];
    for (const cand of ranked) {
      if (cand.feedback === false && !cand.isMandatory) continue;
      const cEcts = Number(cand.ects) || 5;
      if (accEcts + cEcts <= (data.maxEctsLimit || 21) || nextRecSet.length === 0) {
        nextRecSet.push(cand);
        accEcts += cEcts;
      }
    }

    const optimisticData = {
      ...data,
      allRecommendations: updatedAll,
      recommendedSet: nextRecSet,
      recommendedEctsTotal: accEcts,
    };

    setData(optimisticData);
    setRecommendationsCache(currentUsername, optimisticData);

    const displayName = course.name || course.code;
    if (targetVal === null) {
      toast.info(`Cleared preference for ${displayName}`);
    } else if (targetVal === false) {
      toast.info(`Skipped "${displayName}"`);
    } else {
      toast.success(`Marked "${displayName}" as interested`);
    }

    api
      .submitRecommendationFeedback(course.id || course.code, targetVal, data.targetSemester)
      .catch((err) => {
        console.error('[Feedback sync error]', err);
        toast.error('Failed to sync feedback with server: ' + err.message);
        api
          .recommendations()
          .then((fresh) => {
            setData(fresh);
            setRecommendationsCache(currentUsername, fresh);
          })
          .catch(console.error);
      });
  };

  /**
   * US17: Generate Personalized Semester Study Plan
   */
  const handleGeneratePlan = async () => {
    setPlanLoading(true);
    try {
      const res = await api.generatePlan({
        targetSemester: data?.targetSemester,
        maxEcts: data?.maxEctsLimit || 21,
      });
      setPlanData(res);
      setPlanApproved(false);
      toast.success(`Personalized study plan generated (${res.totalEcts} ECTS)`);
    } catch (err) {
      toast.error('Failed to generate study plan: ' + err.message);
    } finally {
      setPlanLoading(false);
    }
  };

  /**
   * US17: Approve & Save Study Plan to Database
   */
  const handleSavePlan = async () => {
    if (!planData || !planData.courses?.length) return;
    setPlanLoading(true);
    try {
      await api.savePlan({
        targetSemester: planData.targetSemester,
        courses: planData.courses,
        totalEcts: planData.totalEcts,
      });
      setPlanApproved(true);
      window.dispatchEvent(new CustomEvent('zeme:plan-updated', { detail: planData }));
      toast.success('Study plan approved and saved to your Roadmap.');
    } catch (err) {
      toast.error('Failed to save study plan: ' + err.message);
    } finally {
      setPlanLoading(false);
    }
  };

  const handleRemovePlanCourse = async (courseCode) => {
    if (!planData || !courseCode) return;
    setPlanLoading(true);
    try {
      const res = await api.removeChatCourseFromPlan(courseCode, planData.targetSemester);
      if (res.plan) {
        setPlanData({
          ...res.plan,
          targetSemester:
            res.plan.targetSemester ?? res.plan.target_semester ?? planData.targetSemester,
          totalEcts: res.plan.totalEcts ?? res.plan.total_ects ?? res.totalEcts,
        });
        setPlanApproved(true);
      } else {
        setPlanData(null);
        setPlanApproved(false);
      }
      window.dispatchEvent(new CustomEvent('zeme:plan-updated', { detail: res.plan || null }));
      toast.info(`Removed ${courseCode} from your study plan`);
    } catch (err) {
      toast.error('Failed to remove course: ' + err.message);
    } finally {
      setPlanLoading(false);
    }
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Course Recommendations</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Cumulative GPA: <strong style={{ color: 'var(--text-primary)' }}>{data?.gpa ? Number(data.gpa).toFixed(2) : '3.20'}</strong>
            {' · '}Target: <strong style={{ color: 'var(--text-primary)' }}>Semester {data?.targetSemester || 1}</strong>
            {' · '}Recommended Bundle: <strong style={{ color: 'var(--text-primary)' }}>{recommendedEcts} / {maxLimit} ECTS</strong>
          </div>
        </div>

        <button type="button" className="btn" onClick={() => navigate('/simulation')}>
          What-If Simulator <span className="cta-arrow">→</span>
        </button>
      </div>

      {isOverLimit && (
        <div className="alert alert-warn">
          <span>
            <strong>ECTS Limit Notice:</strong> Your combined basket and local plan ({plannedEcts} ECTS) exceeds the recommended policy ceiling of {maxLimit} ECTS per semester.
          </span>
        </div>
      )}

      {loading ? (
        <DashboardSkeleton kpis={0} showChart={false} rows={6} />
      ) : data?.isProgramDisabled ? (
        <section className="card">
          <div className="card-head">
            <h2 className="t-section">Recommendations Disabled for Your Program</h2>
            <span className="pill pill-err">{data.studentProgram || 'Active Program'}</span>
          </div>
          <div className="card-body">
            <p style={{ marginBottom: 8 }}>
              {data.disabledReason ||
                `Automated course recommendations for ${data.studentProgram || 'your study program'} have been disabled by university academic policy.`}
            </p>
            <p className="t-meta">
              Consult your assigned academic advisor or review your program curriculum directly.
            </p>
          </div>
        </section>
      ) : (
        <>
          {/* Block 1: Personalized Semester Study Plan (US17) */}
          <section className="card">
            <div className="card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h2 className="t-section">
                  Personalized Semester Study Plan
                  {planData ? ` — Semester ${planData.targetSemester}` : ''}
                </h2>
                {planData && (
                  <span className="pill pill-accent">
                    {planData.totalEcts} / {planData.maxEctsLimit || maxLimit} ECTS
                  </span>
                )}
                {planData &&
                  (planApproved ? (
                    <span className="pill pill-ok pill-pop">Approved Plan</span>
                  ) : (
                    <span className="pill pill-warn pill-pop">Draft Suggestion</span>
                  ))}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={planLoading}
                  onClick={handleGeneratePlan}
                >
                  {planLoading
                    ? 'Generating…'
                    : planData
                      ? 'Regenerate Plan'
                      : 'Generate Optimal Plan'}
                </button>

                {planData && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={planLoading}
                    onClick={handleSavePlan}
                  >
                    {planApproved ? 'Re-Approve Plan' : 'Approve & Save Plan'}
                  </button>
                )}

                {planApproved && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate('/roadmap')}
                  >
                    View on Roadmap <span className="cta-arrow">→</span>
                  </button>
                )}
              </div>
            </div>

            {!planData ? (
              <div className="card-body" style={{ textAlign: 'center', padding: 26 }}>
                <div style={{ fontWeight: 500, marginBottom: 4 }}>
                  Generate a balanced study plan for Semester {data?.targetSemester || 1}
                </div>
                <div className="t-meta" style={{ marginBottom: 14 }}>
                  Packs required retakes first, schedules core mandatory courses, and selects eligible electives within your {maxLimit} ECTS policy limit.
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={planLoading}
                  onClick={handleGeneratePlan}
                >
                  {planLoading ? 'Generating Plan…' : 'Generate Optimal Plan'}
                </button>
              </div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 115 }}>Course</th>
                      <th>Course Name</th>
                      <th style={{ width: 120 }}>Category</th>
                      <th style={{ width: 75 }}>ECTS</th>
                      <th>Why Included</th>
                      <th style={{ width: 195, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planData.courses.map((c) => {
                      const cKey = c.code && c.name ? `${c.code}:${c.name}` : c.code;
                      return (
                        <tr key={cKey}>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{c.code}</td>
                          <td style={{ fontWeight: 500 }}>{c.name}</td>
                          <td>
                            {c.isRetake ? (
                              <span className="pill pill-err">Retake</span>
                            ) : c.isMandatory ? (
                              <span className="pill pill-accent">Mandatory</span>
                            ) : (
                              <span className="pill pill-neutral">Elective</span>
                            )}
                          </td>
                          <td>{c.ects}</td>
                          <td className="t-meta">{c.reason}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleOpenCourse(c)}
                              >
                                Sections →
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={planLoading}
                                onClick={() => handleRemovePlanCourse(c.code)}
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Block 2: All Eligible & Recommended Courses (US16 & US19) */}
          <section className="card">
            <div className="card-head">
              <div className="seg">
                <button
                  type="button"
                  className={`seg-btn ${filterType === 'all' ? 'active' : ''}`}
                  onClick={() => setFilterType('all')}
                >
                  All ({counts.all})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${filterType === 'retake' ? 'active' : ''}`}
                  onClick={() => setFilterType('retake')}
                >
                  Retakes ({counts.retake})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${filterType === 'mandatory' ? 'active' : ''}`}
                  onClick={() => setFilterType('mandatory')}
                >
                  Mandatory ({counts.mandatory})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${filterType === 'elective' ? 'active' : ''}`}
                  onClick={() => setFilterType('elective')}
                >
                  Elective ({counts.elective})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${filterType === 'interested' ? 'active' : ''}`}
                  onClick={() => setFilterType('interested')}
                >
                  Interested ({counts.interested})
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="inp"
                  type="text"
                  placeholder="Search code or title..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ width: 220 }}
                />
                <select
                  className="sel"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="score">Sort: Priority Score</option>
                  <option value="semester">Sort: Earliest Semester</option>
                  <option value="ects">Sort: ECTS Load</option>
                  <option value="name">Sort: Name (A–Z)</option>
                </select>
              </div>
            </div>

            {filteredCourses.length === 0 ? (
              <div className="card-body" style={{ textAlign: 'center', padding: 28 }}>
                <span className="t-meta">No eligible courses match the selected filter.</span>
              </div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 115 }}>Course</th>
                      <th>Course Name</th>
                      <th style={{ width: 165 }}>Category</th>
                      <th style={{ width: 70 }}>Sem</th>
                      <th style={{ width: 65 }}>ECTS</th>
                      <th>Why Recommended</th>
                      <th style={{ width: 165 }}>Feedback</th>
                      <th style={{ width: 130, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCourses.map((c) => {
                      const courseKey = c.id || `${c.code}:${c.name}`;
                      const isBusy = !!feedbackLoading[courseKey];
                      const isTopSet = recommendedCodeSet.has(courseKey);
                      return (
                        <tr key={courseKey}>
                          <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{c.code}</td>
                          <td style={{ fontWeight: 500 }}>{c.name}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                              {c.isRetake ? (
                                <span className="pill pill-err">Retake</span>
                              ) : c.isMandatory ? (
                                <span className="pill pill-accent">Mandatory</span>
                              ) : (
                                <span className="pill pill-neutral">Elective</span>
                              )}
                              {isTopSet && <span className="pill pill-ok">Recommended</span>}
                            </div>
                          </td>
                          <td className="t-meta">Sem {c.semester}</td>
                          <td>{c.ects}</td>
                          <td>
                            <div className="t-meta">{c.reason}</div>
                            <div className="t-meta" style={{ marginTop: 2 }}>
                              Priority score: <strong style={{ color: 'var(--text-primary)' }}>{c.score}</strong>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 5 }}>
                              <button
                                type="button"
                                className={`btn btn-sm ${c.feedback === true ? 'btn-primary btn-interest-active' : ''}`}
                                disabled={isBusy}
                                onClick={() => handleFeedback(c, true)}
                              >
                                Interested
                              </button>
                              <button
                                type="button"
                                className={`btn btn-sm ${c.feedback === false ? 'btn-danger' : ''}`}
                                disabled={isBusy}
                                title={
                                  c.isMandatory
                                    ? 'Mandatory courses cannot be hidden'
                                    : 'Skip this elective'
                                }
                                onClick={() => handleFeedback(c, false)}
                              >
                                Skip
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleOpenCourse(c)}
                            >
                              Choose Sections
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
