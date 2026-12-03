import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', duration = 3500) => {
    setToasts((prev) => {
      // Prevent duplicate concurrent toast messages
      if (prev.some((t) => t.message === message)) return prev;

      const id = Date.now() + Math.random().toString(36).substring(2, 6);
      if (duration > 0) {
        setTimeout(() => {
          setToasts((current) => current.filter((t) => t.id !== id));
        }, duration);
      }
      return [...prev, { id, message, type }];
    });
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useMemo(
    () => ({
      info: (msg, dur) => addToast(msg, 'info', dur),
      success: (msg, dur) => addToast(msg, 'success', dur),
      warn: (msg, dur) => addToast(msg, 'warn', dur),
      error: (msg, dur) => addToast(msg, 'error', dur),
    }),
    [addToast]
  );

  const getDotColor = (type) => {
    if (type === 'error') return 'var(--err-dot)';
    if (type === 'warn') return 'var(--warn-dot)';
    if (type === 'success') return 'var(--ok-dot)';
    return '#60A5FA';
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className="toast-container"
        style={{
          position: 'fixed',
          top: '20px',
          right: '24px',
          zIndex: 130,
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          maxWidth: '360px',
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-item"
            onClick={() => removeToast(t.id)}
            style={{
              backgroundColor: '#0C2338',
              color: '#FFFFFF',
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.18)',
              border: '1px solid #18344E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="dot" style={{ background: getDotColor(t.type) }} />
              <span>{t.message}</span>
            </div>
            <span style={{ opacity: 0.65, fontSize: '12px' }}>✕</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
