import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore.js';
import { useMessagesStore } from '../../stores/messagesStore.js';
import { useToast } from './Toast.jsx';

const IconBook = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
);

const IconChart = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const IconPlan = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M9 11l3 3L22 4" />
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
  </svg>
);

const IconMap = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="6" cy="6" r="3" />
    <circle cx="18" cy="18" r="3" />
    <path d="M9 6h6a3 3 0 0 1 3 3v6" />
  </svg>
);

const IconSim = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
  </svg>
);

const IconChat = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const IconUser = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const IconUsers = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
  </svg>
);

const IconShield = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const IconFile = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
  </svg>
);

const IconSignOut = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const IconMenu = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </svg>
);

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { me, profile, logout } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  const unreadTotal = useMessagesStore((s) => s.unreadTotal);
  const initForUser = useMessagesStore((s) => s.initForUser);
  const resetStore = useMessagesStore((s) => s.resetStore);
  const syncNow = useMessagesStore((s) => s.syncNow);
  const recordAssistantReply = useMessagesStore((s) => s.recordAssistantReply);

  const activeUsername = profile?.username || me?.user?.username || me?.username || null;
  const activeRole = profile?.role || (me?.demo ? 'Student' : null);
  const canUseMessages = activeRole === 'Student' || activeRole === 'Advisor';
  const isOnMessagesPage = location.pathname.startsWith('/messages');

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const handleIncomingNotification = useCallback(
    (notif) => {
      if (!notif) return;
      if (isOnMessagesPage && notif.kind === 'direct') return;

      if (notif.kind === 'announcement') {
        const groupLabel = notif.groupName ? ` (${notif.groupName})` : '';
        toast.info(`Announcement${groupLabel} from ${notif.senderName}: "${notif.preview}"`, 5000);
      } else {
        toast.info(`New message from ${notif.senderName}: "${notif.preview}"`, 4500);
      }
    },
    [isOnMessagesPage, toast]
  );

  useEffect(() => {
    if (!activeUsername || me?.demo || !canUseMessages) {
      resetStore();
      return;
    }
    initForUser(activeUsername, activeRole);
  }, [activeUsername, activeRole, canUseMessages, me?.demo, initForUser, resetStore]);

  // Adaptive visibility-aware polling: 2s on /messages, 15s elsewhere
  useEffect(() => {
    if (!activeUsername || me?.demo || !canUseMessages) return undefined;

    const intervalMs = isOnMessagesPage ? 2000 : 15000;
    const timer = setInterval(() => {
      syncNow({ onNotification: handleIncomingNotification });
    }, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncNow({ onNotification: handleIncomingNotification });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeUsername, canUseMessages, isOnMessagesPage, me?.demo, syncNow, handleIncomingNotification]);

  // US28: In-app notification when AI Assistant replies while chat panel is minimized
  useEffect(() => {
    const onAssistantReply = (e) => {
      const content = e?.detail?.content;
      if (!content) return;
      const preview = recordAssistantReply(content);
      toast.info(`AI Assistant: "${preview}"`, 4500);
    };
    window.addEventListener('zeme:assistant-reply', onAssistantReply);
    return () => window.removeEventListener('zeme:assistant-reply', onAssistantReply);
  }, [recordAssistantReply, toast]);

  const handleSignOut = async () => {
    resetStore();
    await logout();
    navigate('/');
  };

  const pathname = location.pathname;
  const activeAdminTab = new URLSearchParams(location.search).get('tab') || 'users';
  const isCoursesActive =
    pathname === '/' || pathname.startsWith('/courses') || pathname.startsWith('/electives');
  const isProgressActive = pathname.startsWith('/progress') || pathname.startsWith('/transcript');

  const homeTarget =
    activeRole === 'Administrator' ? '/admin?tab=users' : activeRole === 'Advisor' ? '/messages' : '/';

  const displayName =
    profile?.display_name || me?.user?.name || activeUsername || 'SDU User';
  const roleLabel = activeRole || 'Student';
  const userSubLabel = activeUsername ? `${activeUsername} · ${roleLabel}` : roleLabel;
  const avatarInitial = String(displayName || 'A').trim().charAt(0).toUpperCase() || 'A';

  const adminGroups = [
    {
      title: 'People & Access',
      items: [
        { tab: 'users', label: 'Users Management', icon: <IconUsers /> },
        { tab: 'groups', label: 'Groups & Advisors', icon: <IconUsers /> },
      ],
    },
    {
      title: 'Academic Structure',
      items: [
        { tab: 'curriculums', label: 'Curriculums', icon: <IconFile /> },
        { tab: 'courses', label: 'Courses & Prereqs', icon: <IconBook /> },
      ],
    },
    {
      title: 'AI, Analytics & Audit',
      items: [
        { tab: 'recommendations', label: 'Recommendation Engine', icon: <IconSim /> },
        { tab: 'guardrails', label: 'AI Guardrails', icon: <IconShield /> },
        { tab: 'logs', label: 'Assistant Logs', icon: <IconChat /> },
        { tab: 'analytics', label: 'Analytics', icon: <IconChart /> },
        { tab: 'reports', label: 'Reports & Audit', icon: <IconFile /> },
      ],
    },
  ];

  return (
    <>
      <header className="sidebar-mobile-bar">
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer' }}
          onClick={() => navigate(homeTarget)}
        >
          <div className="sb-logo-badge">A</div>
          <span style={{ fontWeight: 600, fontSize: 14.5 }}>AiAdvisor</span>
          {me?.demo && (
            <span className="pill pill-warn" style={{ fontSize: 11, padding: '1px 6px' }}>
              Demo
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#FFFFFF',
            cursor: 'pointer',
            padding: 6,
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <IconMenu />
        </button>
      </header>

      <div
        className={`sidebar-backdrop ${mobileOpen ? 'is-open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Primary Navigation">
        <div>
          <div className="sb-brand" onClick={() => navigate(homeTarget)}>
            <div className="sb-brand-left">
              <div className="sb-logo-badge">A</div>
              <div style={{ minWidth: 0 }}>
                <div className="sb-brand-title">AiAdvisor</div>
                <div className="sb-brand-sub">{me?.term || 'SDU Academic Portal'}</div>
              </div>
            </div>
            {me?.demo && (
              <span
                style={{
                  background: '#193B5C',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 500,
                  padding: '2px 6px',
                  borderRadius: 5,
                  flexShrink: 0,
                }}
              >
                Demo
              </span>
            )}
          </div>

          <nav className="nav-list">
            {activeRole === 'Administrator' ? (
              <>
                {adminGroups.map((group) => (
                  <React.Fragment key={group.title}>
                    <div className="nav-group-label">{group.title}</div>
                    {group.items.map((item) => {
                      const isActive =
                        pathname.startsWith('/admin') && activeAdminTab === item.tab;
                      return (
                        <button
                          key={item.tab}
                          type="button"
                          className={`nav-btn ${isActive ? 'active' : ''}`}
                          onClick={() => navigate(`/admin?tab=${item.tab}`)}
                        >
                          {item.icon}
                          <span className="nav-btn-label">{item.label}</span>
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}

                <div className="nav-divider" />
                <div className="nav-group-label">Academic Workspace</div>
                <button
                  type="button"
                  className={`nav-btn ${isCoursesActive ? 'active' : ''}`}
                  onClick={() => navigate('/')}
                >
                  <IconBook />
                  <span className="nav-btn-label">Courses & Schedule</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${isProgressActive ? 'active' : ''}`}
                  onClick={() => navigate('/progress')}
                >
                  <IconChart />
                  <span className="nav-btn-label">My Progress</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/recommendations') ? 'active' : ''}`}
                  onClick={() => navigate('/recommendations')}
                >
                  <IconPlan />
                  <span className="nav-btn-label">Recommendations</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/roadmap') ? 'active' : ''}`}
                  onClick={() => navigate('/roadmap')}
                >
                  <IconMap />
                  <span className="nav-btn-label">Roadmap</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/simulation') ? 'active' : ''}`}
                  onClick={() => navigate('/simulation')}
                >
                  <IconSim />
                  <span className="nav-btn-label">What-If Simulator</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/profile') ? 'active' : ''}`}
                  onClick={() => navigate('/profile')}
                >
                  <IconUser />
                  <span className="nav-btn-label">My Profile</span>
                </button>
              </>
            ) : activeRole === 'Advisor' ? (
              <>
                <button
                  type="button"
                  className={`nav-btn ${isOnMessagesPage ? 'active' : ''}`}
                  onClick={() => navigate('/messages')}
                  aria-label={unreadTotal > 0 ? `Advisor Inbox (${unreadTotal} unread)` : 'Advisor Inbox'}
                >
                  <IconChat />
                  <span className="nav-btn-label">Advisor Inbox</span>
                  {unreadTotal > 0 && (
                    <span className="nav-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                  )}
                </button>
                <button
                  type="button"
                  className={`nav-btn ${isCoursesActive ? 'active' : ''}`}
                  onClick={() => navigate('/')}
                >
                  <IconBook />
                  <span className="nav-btn-label">Courses & Catalog</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/profile') ? 'active' : ''}`}
                  onClick={() => navigate('/profile')}
                >
                  <IconUser />
                  <span className="nav-btn-label">Profile & Office Hours</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`nav-btn ${isCoursesActive ? 'active' : ''}`}
                  onClick={() => navigate('/')}
                >
                  <IconBook />
                  <span className="nav-btn-label">Courses & Schedule</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${isProgressActive ? 'active' : ''}`}
                  onClick={() => navigate('/progress')}
                >
                  <IconChart />
                  <span className="nav-btn-label">My Progress</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/recommendations') ? 'active' : ''}`}
                  onClick={() => navigate('/recommendations')}
                >
                  <IconPlan />
                  <span className="nav-btn-label">Recommendations</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/roadmap') ? 'active' : ''}`}
                  onClick={() => navigate('/roadmap')}
                >
                  <IconMap />
                  <span className="nav-btn-label">Roadmap</span>
                </button>
                <button
                  type="button"
                  className={`nav-btn ${pathname.startsWith('/simulation') ? 'active' : ''}`}
                  onClick={() => navigate('/simulation')}
                >
                  <IconSim />
                  <span className="nav-btn-label">What-If Simulator</span>
                </button>
                {canUseMessages && (
                  <button
                    type="button"
                    className={`nav-btn ${isOnMessagesPage ? 'active' : ''}`}
                    onClick={() => navigate('/messages')}
                    aria-label={unreadTotal > 0 ? `Messages (${unreadTotal} unread)` : 'Messages'}
                  >
                    <IconChat />
                    <span className="nav-btn-label">Messages</span>
                    {unreadTotal > 0 && (
                      <span className="nav-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>
                    )}
                  </button>
                )}
                {profile && (
                  <button
                    type="button"
                    className={`nav-btn ${pathname.startsWith('/profile') ? 'active' : ''}`}
                    onClick={() => navigate('/profile')}
                  >
                    <IconUser />
                    <span className="nav-btn-label">My Profile</span>
                  </button>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="sb-footer">
          <div className="sb-user-row">
            <div
              className="sb-user-info"
              onClick={() => {
                if (profile) navigate('/profile');
              }}
              title={profile ? 'Open profile settings' : displayName}
            >
              <div className="sb-avatar">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="Avatar" />
                ) : (
                  avatarInitial
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="sb-user-name">{displayName}</div>
                <div className="sb-user-role">{userSubLabel}</div>
              </div>
            </div>

            <button
              type="button"
              className="sb-signout-btn"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <IconSignOut />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
