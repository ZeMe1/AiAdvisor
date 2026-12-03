import React from 'react';

const FEATURES = [
  {
    title: 'Smart Schedule & Conflict Guard',
    desc: 'Inspect live lecture/practice quotas and detect overlapping time slots before registration.',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    title: 'Degree Roadmap & What-If Simulator',
    desc: 'Visualize prerequisite chains, ECTS-weighted GPA trends, and graduation load forecasts.',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <circle cx="6" cy="6" r="3" />
        <circle cx="18" cy="18" r="3" />
        <path d="M9 6h6a3 3 0 0 1 3 3v6" />
      </svg>
    ),
  },
  {
    title: 'Grounded Gemini AI Advisor',
    desc: 'Ask course and prerequisite questions answered strictly from your verified transcript.',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    title: 'Advisor Inbox & Deanery Console',
    desc: 'Direct 1-to-1 student advising, group broadcasts, platform analytics, and CSV/PDF reports.',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
  },
];

export default function AuthShell({ children }) {
  return (
    <main className="auth-split">
      <section className="auth-brand-panel" aria-label="AiAdvisor Platform Overview">
        <div className="auth-brand-top">
          <div className="auth-brand-lockup">
            <span className="auth-brand-mark">A</span>
            <div>
              <div className="auth-brand-name">SDU · AiAdvisor</div>
              <div className="auth-brand-sub">Academic Advising Platform</div>
            </div>
          </div>
        </div>

        <div className="auth-brand-center">
          <div>
            <h2 className="auth-hero-title">Smarter semester planning for SDU students.</h2>
          </div>

          <div className="auth-feature-list">
            {FEATURES.map((item) => (
              <div className="auth-feature-card" key={item.title}>
                <span className="auth-feature-icon">{item.icon}</span>
                <div>
                  <div className="auth-feature-title">{item.title}</div>
                  <div className="auth-feature-desc">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="auth-brand-footer">
          <span>Suleyman Demirel University</span>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-mobile-brand">
          <span className="auth-mobile-mark">A</span>
          <span>SDU · AiAdvisor</span>
        </div>
        {children}
      </section>
    </main>
  );
}
