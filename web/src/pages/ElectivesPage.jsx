import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Basket from '../components/Basket.jsx';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import { TableSkeleton } from '../shared/ui/Skeleton.jsx';

export default function ElectivesPage() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const mufSqIdParam = searchParams.get('mufSqId');
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const { me } = useAuthStore();
  const { curriculum, loadCurriculum } = useScheduleStore();

  useEffect(() => {
    if (!curriculum) {
      loadCurriculum().catch(console.error);
    }
  }, [curriculum, loadCurriculum]);

  // Recover elective group from router location state or cached curriculum
  const course = useMemo(() => {
    if (location.state?.course) return location.state.course;
    if (!curriculum?.semesters) return null;
    const allCourses = curriculum.semesters.flatMap((s) => s.courses);
    if (mufSqIdParam) {
      const match = allCourses.find((c) => String(c.elective?.mufSqId) === String(mufSqIdParam));
      if (match) return match;
    }
    return allCourses.find((c) => c.code.toUpperCase() === code?.toUpperCase());
  }, [location.state?.course, curriculum, mufSqIdParam, code]);

  const candidateCodes = useMemo(() => {
    return (course?.elective?.candidateCodes ?? [])
      .flatMap((c) => String(c).split(/[,/]/))
      .map((s) => s.trim())
      .filter(Boolean);
  }, [course]);

  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    async function fetchElectives() {
      if (!course?.elective) {
        if (candidateCodes.length > 0) {
          setList(candidateCodes.map((c) => ({ code: c, name: '' })));
        } else {
          setList([]);
        }
        return;
      }

      setBusy(true);
      setError(null);
      try {
        const el = course.elective;
        const res = await api.electives({
          dk: course.code,
          mufSqId: el.mufSqId,
          periodNo: el.periodNo,
          groupName: el.groupName,
          candidates: candidateCodes,
          codeType: el.codeType,
          lgCode: el.lgCode,
          type: el.type,
        });
        if (isMounted) {
          if (res?.courses?.length > 0) {
            setList(res.courses);
          } else {
            // Fallback to candidate codes from program curriculum
            setList(candidateCodes.map((c) => ({ code: c, name: '' })));
          }
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message);
          toast.warn('Could not load courses from portal — displaying program codes');
          // Never log out the user on elective fetch errors
          setList(candidateCodes.map((c) => ({ code: c, name: '' })));
        }
      } finally {
        if (isMounted) setBusy(false);
      }
    }

    fetchElectives();
    return () => {
      isMounted = false;
    };
  }, [course, candidateCodes, toast]);

  const groupName = course?.elective?.groupName || course?.name || code;
  const mufSqId = course?.elective?.mufSqId || mufSqIdParam;

  const handleChoose = (c) => {
    const targetMufSqId = c.sectionsParams?.mufSqId ?? mufSqId;
    navigate(
      `/courses/${encodeURIComponent(c.code)}${targetMufSqId ? `?mufSqId=${encodeURIComponent(targetMufSqId)}` : ''}`
    );
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
            ← Back to courses
          </button>
          <div>
            <h1 className="t-page">Elective Group — {groupName}</h1>
            <div className="t-meta" style={{ marginTop: 2 }}>
              Choose a candidate course from this group to inspect available sections
            </div>
          </div>
        </div>
      </div>

      {!busy && error && (
        <div className="alert alert-warn">
          <span>
            Could not fetch live elective details from portal ({error}) — showing candidate codes from your curriculum.
          </span>
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <h2 className="t-section">Available Candidate Courses ({list.length})</h2>
        </div>

        {busy && list.length === 0 ? (
          <div className="card-body">
            <TableSkeleton rows={4} columns={5} />
          </div>
        ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 50 }}>#</th>
                <th style={{ width: 130 }}>Course Code</th>
                <th>Course Name</th>
                <th style={{ width: 80 }}>Cr</th>
                <th style={{ width: 80 }}>ECTS</th>
                <th style={{ width: 130, textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => (
                <tr key={c.code}>
                  <td className="t-meta">{i + 1}</td>
                  <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{c.code}</td>
                  <td>
                    {c.name || (
                      <span className="t-meta">Course title will be loaded upon selection</span>
                    )}
                  </td>
                  <td className="t-meta">{c.credits ?? '—'}</td>
                  <td>{c.ects ?? '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => handleChoose(c)}
                    >
                      Choose Sections
                    </button>
                  </td>
                </tr>
              ))}
              {list.length === 0 && !busy && (
                <tr>
                  <td colSpan={6} className="t-meta" style={{ textAlign: 'center', padding: 28 }}>
                    No candidate courses found for this elective group.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

      <Basket me={me} />
    </div>
  );
}
