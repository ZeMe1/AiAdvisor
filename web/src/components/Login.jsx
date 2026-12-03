import React, { useState } from 'react';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useScheduleStore } from '../stores/scheduleStore.js';
import { usePlanStore } from '../stores/planStore.js';

const DEMO_ROLES = [
  { role: 'Student', label: 'Student', targetPath: '/' },
  { role: 'Advisor', label: 'Advisor', targetPath: '/messages' },
  { role: 'Administrator', label: 'Admin', targetPath: '/admin?tab=users' },
];

export default function Login({ onLogin, notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusyRole, setDemoBusyRole] = useState(null);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await onLogin(username, password);
      if (r?.status === '2fa_required' || r?.needs2fa) return;
    } catch (err) {
      setError(err.message);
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

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-logo">
          <span className="auth-logo-mark">A</span>
          <span>SDU · AiAdvisor</span>
        </div>
        <h1>Student Information System</h1>
        <p className="auth-sub">Log in with your my.sdu.edu.kz portal credentials</p>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {notice && <div className="banner-warn">{notice}</div>}
        {error && <div className="auth-error">{error}</div>}
        <button className="btn btn-primary" disabled={anyBusy || !username || !password}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        <p className="auth-note">Password is sent directly to SDU and is never stored.</p>

        <div className="auth-demo-divider">
          <span>Quick Reviewer Access (No SDU 2FA)</span>
        </div>
        <div className="auth-demo-grid" role="group" aria-label="Quick Demo Role Login">
          {DEMO_ROLES.map(({ role, label, targetPath }) => (
            <button
              key={role}
              type="button"
              className="btn btn-sm auth-demo-btn"
              disabled={anyBusy}
              data-testid={`demo-login-${role.toLowerCase()}`}
              onClick={() => handleDemoLogin(role, targetPath)}
            >
              {demoBusyRole === role ? 'Opening…' : label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
