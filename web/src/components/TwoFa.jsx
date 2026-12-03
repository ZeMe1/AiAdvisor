import React, { useRef, useState } from 'react';
import AuthShell from './AuthShell.jsx';

const OTP_SLOTS = [0, 1, 2, 3, 4, 5];

export default function TwoFa({ onSubmit }) {
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const otpInputRef = useRef(null);
  const otpContainerRef = useRef(null);

  const triggerOtpShake = () => {
    const el = otpContainerRef.current;
    if (!el) return;
    el.classList.remove('shake-error');
    void el.offsetWidth;
    el.classList.add('shake-error');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(code);
    } catch (err) {
      setError(err.message);
      triggerOtpShake();
    } finally {
      setBusy(false);
    }
  };

  const activeIdx = Math.min(code.length, 5);
  const progressPct = (code.length / 6) * 100;

  return (
    <AuthShell>
      <form className="auth-card" onSubmit={submit} autoComplete="off">
        <div className="twofa-badge" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </div>

        <h1>Two-Factor Verification</h1>
        <p className="auth-sub">Enter the 6-digit confirmation code sent to your SDU email</p>

        {error && <div className="auth-error">{error}</div>}

        <div
          className="otp-container"
          ref={otpContainerRef}
          aria-label="6-digit verification code"
          onClick={() => otpInputRef.current?.focus()}
        >
          <input
            ref={otpInputRef}
            className="otp-hidden-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => {
              if (error) setError(null);
              setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus
            aria-label="6-digit confirmation code"
          />
          {OTP_SLOTS.map((idx) => {
            const ch = code[idx] || '';
            const isFilled = Boolean(ch);
            const isActive = focused && idx === activeIdx;
            const classes = [
              'otp-cell',
              isFilled ? 'is-filled' : '',
              isActive ? 'is-active' : '',
              error ? 'is-error' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <div className={classes} key={idx} aria-hidden="true">
                {isFilled ? ch : isActive ? <span className="otp-caret" /> : null}
              </div>
            );
          })}
        </div>

        <div className="otp-progress-row">
          <div className="otp-progress-track">
            <div
              className={`otp-progress-fill${code.length === 6 ? ' is-complete' : ''}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span>{code.length === 6 ? '6 / 6 digits ready' : `${code.length} / 6 digits`}</span>
        </div>

        <button
          type="submit"
          className={`btn btn-primary${busy ? ' is-loading' : ''}`}
          disabled={busy || code.length !== 6}
        >
          {busy ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              <span>Verifying…</span>
            </>
          ) : (
            'Confirm'
          )}
        </button>

        <div className="otp-hint-box">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            style={{ flexShrink: 0, marginTop: 1 }}
            aria-hidden="true"
          >
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
            <polyline points="22,6 12,13 2,6" />
          </svg>
          <span>
            You can type or paste the 6-digit code directly. Check your SDU webmail inbox or Spam folder if it takes a few seconds to arrive.
          </span>
        </div>
      </form>
    </AuthShell>
  );
}
