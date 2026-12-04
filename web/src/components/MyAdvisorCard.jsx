import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Skeleton } from '../shared/ui/Skeleton.jsx';

function PresencePill({ presence }) {
  const status = presence?.status || 'offline';
  const label = presence?.statusText || 'Offline';

  if (status === 'online') {
    return (
      <span className="pill pill-ok">
        <span className="dot" style={{ background: 'var(--ok-dot)' }} />
        {label}
      </span>
    );
  }
  if (status === 'away') {
    return (
      <span className="pill pill-warn">
        <span className="dot" style={{ background: 'var(--warn-dot)' }} />
        {label}
      </span>
    );
  }
  return (
    <span className="pill pill-neutral">
      <span className="dot" style={{ background: '#64748B' }} />
      {label}
    </span>
  );
}

export default function MyAdvisorCard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [presence, setPresence] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;

    const loadAdvisorAndPresence = async (isInitial = false) => {
      try {
        if (isInitial) {
          const [advRes, presRes] = await Promise.all([
            api.getMyAdvisor(),
            api.getAdvisorPresence().catch(() => null),
          ]);
          if (!mounted) return;
          setData(advRes);
          setPresence(presRes?.presence || null);
        } else if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          const presRes = await api.getAdvisorPresence().catch(() => null);
          if (mounted && presRes?.presence) {
            setPresence(presRes.presence);
          }
        }
      } catch (err) {
        if (mounted && isInitial) setError(err.message);
      } finally {
        if (mounted && isInitial) setLoading(false);
      }
    };

    loadAdvisorAndPresence(true);
    const timer = setInterval(() => loadAdvisorAndPresence(false), 20000);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  if (loading) {
    return (
      <section className="card">
        <div className="card-head">
          <h2 className="t-section">My Academic Advisor</h2>
        </div>
        <div className="card-body">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              padding: '14px 16px',
              border: '1px solid var(--border)',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
              <Skeleton width={46} height={46} radius="50%" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: 1 }}>
                <Skeleton width={210} height={15} radius={4} />
                <Skeleton width={320} height={12} radius={4} />
              </div>
            </div>
            <Skeleton width={138} height={34} radius={7} />
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card">
        <div className="card-head">
          <h2 className="t-section">My Academic Advisor</h2>
        </div>
        <div className="card-body">
          <div className="alert alert-err">
            <span>Could not load advisor: {error}</span>
          </div>
        </div>
      </section>
    );
  }

  const group = data?.group;
  const advisor = data?.advisor;

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="t-section">My Academic Advisor</h2>
        {group && (
          <span className="pill pill-accent">
            Group: {group.name} · Year {group.study_year}
          </span>
        )}
      </div>

      <div className="card-body">
        {!group ? (
          <div
            style={{
              padding: '14px 16px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
          >
            <span className="t-meta">
              You are not currently enrolled in any academic group. Please contact the registrar or department office.
            </span>
          </div>
        ) : !advisor ? (
          <div
            style={{
              padding: '14px 16px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
          >
            <div style={{ fontWeight: 600 }}>
              Study Group: {group.name} · {group.program}
            </div>
            <div className="t-meta" style={{ marginTop: 4 }}>
              An academic advisor has not been assigned to your group yet.
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              padding: '14px 16px',
              border: '1px solid var(--border)',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div
                className="msg-avatar"
                style={{ width: 46, height: 46, background: 'var(--sb-bg)', fontSize: 16 }}
              >
                {advisor.avatar_url ? (
                  <img
                    src={advisor.avatar_url}
                    alt={advisor.display_name || advisor.username}
                  />
                ) : (
                  String(advisor.display_name || advisor.username || 'A')
                    .trim()
                    .charAt(0)
                    .toUpperCase()
                )}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600 }}>
                    {advisor.display_name || advisor.username}
                  </span>
                  <span className="pill pill-neutral">Advisor</span>
                  <PresencePill presence={presence} />
                </div>

                <div className="t-meta" style={{ marginTop: 4 }}>
                  {group.program} · Group {group.name}
                  {presence?.officeHours ? ` · Office Hours: ${presence.officeHours}` : ''}
                  {presence?.responseTimeNote
                    ? ` · Typical Response: ${presence.responseTimeNote}`
                    : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/messages')}
            >
              Message Advisor →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
