import React, { useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { usePlanStore } from '../stores/planStore.js';
import AuthShell from './AuthShell.jsx';

const DEMO_ROLES = [
  {
    role: 'Student',
    label: 'Student',
    targetPath: '/',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    ),
  },
  {
    role: 'Advisor',
    label: 'Advisor',
    targetPath: '/messages',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    role: 'Administrator',
    label: 'Admin',
    targetPath: '/admin?tab=users',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
  },
];

export default function Login({ onLogin, notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [demoBusyRole, setDemoBusyRole] = useState(null);
  const [error, setError] = useState(null);
  const userWrapRef = useRef(null);
  const passWrapRef = useRef(null);

  const triggerFieldShake = () => {
    [userWrapRef.current, passWrapRef.current].forEach((el) => {
      if (!el) return;
      el.classList.remove('shake-error');
      void el.offsetWidth;
      el.classList.add('shake-error');
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await onLogin(username, password);
      if (r?.status === '2fa_required' || r?.needs2fa) return;
    } catch (err) {
      setError(err.message);
      triggerFieldShake();
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async (role, targetPath) => {
    if (busy || demoBusyRole) return;
    setDemoBusyRole(role);
    setError(null);
    try {
      useScheduleStore.getState().clearAllCache?.();
      usePlanStore.getState().resetStore?.();
      await api.demoLogin(role);
      if (typeof window !== 'undefined' && targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
      await useAuthStore.getState().checkAuth();
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setDemoBusyRole(null);
    }
  };

  const anyBusy = busy || Boolean(demoBusyRole);
  const hasFieldError = Boolean(error) && !demoBusyRole;

  return (
    <AuthShell>
      <form className="auth-card" onSubmit={submit}>
        <span className="auth-card-eyebrow">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          my.sdu.edu.kz
        </span>

        <h1>Sign in to AiAdvisor</h1>
        <p className="auth-sub">Log in with your SDU portal credentials</p>

        {notice && <div className="banner-warn">{notice}</div>}
        {error && <div className="auth-error">{error}</div>}

        <div className="auth-field">
          <label htmlFor="auth-student-id">Student ID</label>
          <div className="auth-input-wrap" ref={userWrapRef}>
            <span className="auth-input-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </span>
            <input
              id="auth-student-id"
              className={`auth-input${hasFieldError ? ' is-error' : ''}`}
              type="text"
              value={username}
              onChange={(e) => {
                if (error) setError(null);
                setUsername(e.target.value);
              }}
              autoFocus
              autoComplete="username"
            />
          </div>
        </div>

        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <div className="auth-input-wrap" ref={passWrapRef}>
            <span className="auth-input-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </span>
            <input
              id="auth-password"
              className={`auth-input has-toggle${hasFieldError ? ' is-error' : ''}`}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                if (error) setError(null);
                setPassword(e.target.value);
              }}
              autoComplete="current-password"
            />
            <button
              type="button"
              className="auth-pass-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className={`btn btn-primary${busy ? ' is-loading' : ''}`}
          disabled={anyBusy || !username.trim() || !password}
        >
          {busy ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              <span>Signing in…</span>
            </>
          ) : (
            'Log in'
          )}
        </button>

        <div className="auth-demo-divider">
          <span>Quick Reviewer Access</span>
        </div>

        <div className="auth-demo-grid" role="group" aria-label="Quick Demo Role Login">
          {DEMO_ROLES.map(({ role, label, targetPath, icon }) => {
            const isRoleLoading = demoBusyRole === role;
            return (
              <button
                key={role}
                type="button"
                className={`auth-demo-role${isRoleLoading ? ' is-loading' : ''}`}
                disabled={anyBusy}
                data-testid={`demo-login-${role.toLowerCase()}`}
                onClick={() => handleDemoLogin(role, targetPath)}
              >
                <span className="auth-demo-role-icon">
                  {isRoleLoading ? (
                    <span className="btn-spinner btn-spinner--accent" aria-hidden="true" />
                  ) : (
                    icon
                  )}
                </span>
                <span className="auth-demo-role-title">{label}</span>
              </button>
            );
          })}
        </div>
      </form>
    </AuthShell>
  );
}
