import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useMessagesStore } from '../stores/messagesStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import { MessagesSkeleton, TableSkeleton, Skeleton } from '../shared/ui/Skeleton.jsx';
import ModalPortal from '../shared/ui/ModalPortal.jsx';

function formatDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (sameDay) return time;
  const datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${datePart}, ${time}`;
}

function formatShortDate(isoString) {
  if (!isoString) return 'None yet';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'None yet';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function PresenceBadge({ presence }) {
  const status = presence?.status || 'offline';
  const statusText = presence?.statusText || 'Offline';
  if (status === 'online') {
    return (
      <span className="pill pill-ok">
        <span className="dot" style={{ background: 'var(--ok-dot)' }} />
        {statusText}
      </span>
    );
  }
  if (status === 'away') {
    return (
      <span className="pill pill-warn">
        <span className="dot" style={{ background: 'var(--warn-dot)' }} />
        {statusText}
      </span>
    );
  }
  return (
    <span className="pill pill-neutral">
      <span className="dot" style={{ background: '#64748B' }} />
      {statusText}
    </span>
  );
}

function AvatarCircle({ name, avatarUrl, size = 38, bg = 'var(--sb-bg)' }) {
  const letter = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <div className="msg-avatar" style={{ width: size, height: size, background: bg }}>
      {avatarUrl ? <img src={avatarUrl} alt={name || 'Avatar'} /> : <span>{letter}</span>}
    </div>
  );
}

/* ============================================================================
   STUDENT MESSAGING VIEW (US26, US28, US29, US30)
   ============================================================================ */
function StudentMessagesView() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedAdvisor = searchParams.get('advisor') || '';

  const unreadDirect = useMessagesStore((s) => s.unreadDirect);
  const unreadAnnouncements = useMessagesStore((s) => s.unreadAnnouncements);
  const syncVersion = useMessagesStore((s) => s.syncVersion);
  const setUnreadCountsLocal = useMessagesStore((s) => s.setUnreadCountsLocal);
  const refreshCountsNow = useMessagesStore((s) => s.refreshCountsNow);

  const [activeTab, setActiveTab] = useState('direct');
  const [dialog, setDialog] = useState(null);
  const [forbiddenError, setForbiddenError] = useState(null);
  const [loadingDialog, setLoadingDialog] = useState(true);
  const [annData, setAnnData] = useState(null);
  const [loadingAnns, setLoadingAnns] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  const loadDialog = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingDialog(true);
      try {
        const res = await api.getStudentDialog(requestedAdvisor || undefined);
        setForbiddenError(null);
        setDialog(res);
        setUnreadCountsLocal({ unreadDirect: 0 });
      } catch (err) {
        if (err?.status === 403) {
          setForbiddenError(err.message || 'You can only message your own group advisor');
          setDialog(null);
        } else if (!silent) {
          toast.error(err?.message || 'Failed to load conversation');
        }
      } finally {
        if (!silent) setLoadingDialog(false);
      }
    },
    [requestedAdvisor, setUnreadCountsLocal, toast]
  );

  const loadAnnouncements = useCallback(
    async ({ markRead = false, silent = false } = {}) => {
      if (!silent) setLoadingAnns(true);
      try {
        const res = markRead
          ? await api.markStudentAnnouncementsRead()
          : await api.getStudentAnnouncements();
        setAnnData(res);
        setUnreadCountsLocal({ unreadAnnouncements: Number(res?.unreadCount) || 0 });
      } catch (err) {
        if (!silent) toast.error(err?.message || 'Failed to load group announcements');
      } finally {
        if (!silent) setLoadingAnns(false);
      }
    },
    [setUnreadCountsLocal, toast]
  );

  useEffect(() => {
    loadDialog(false);
    loadAnnouncements({ markRead: false, silent: true });
  }, [loadDialog, loadAnnouncements]);

  useEffect(() => {
    if (forbiddenError) return undefined;
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (activeTab === 'direct') {
        loadDialog(true);
      } else {
        loadAnnouncements({ markRead: true, silent: true });
      }
    };
    const timer = setInterval(tick, 2500);
    return () => clearInterval(timer);
  }, [activeTab, forbiddenError, syncVersion, loadDialog, loadAnnouncements]);

  useEffect(() => {
    if (activeTab === 'announcements') {
      loadAnnouncements({ markRead: true, silent: false });
    } else if (!forbiddenError) {
      loadDialog(true);
    }
  }, [activeTab, forbiddenError, loadAnnouncements, loadDialog]);

  const msgCount = dialog?.messages?.length || 0;
  useEffect(() => {
    if (activeTab === 'direct' && msgCount !== prevMsgCountRef.current) {
      prevMsgCountRef.current = msgCount;
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, msgCount]);

  const handleSend = async (e) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending || forbiddenError || !dialog?.assigned) return;

    setSending(true);
    try {
      const res = await api.sendStudentMessage({
        advisorUsername: requestedAdvisor || undefined,
        content: text,
      });
      setDraft('');
      if (res?.message) {
        setDialog((prev) =>
          prev
            ? {
                ...prev,
                messages: [...(prev.messages || []), res.message],
              }
            : prev
        );
      }
      refreshCountsNow();
    } catch (err) {
      if (err?.status === 403) {
        setForbiddenError(err.message || 'You can only message your own group advisor');
      } else {
        toast.error(err?.message || 'Failed to send message');
      }
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const advisor = dialog?.advisor;
  const group = dialog?.group || annData?.group;
  const presence = dialog?.presence;

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Advisor Messages</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Direct academic advising consultation and official group announcements
          </div>
        </div>

        <div className="seg">
          <button
            type="button"
            className={`seg-btn ${activeTab === 'direct' ? 'active' : ''}`}
            onClick={() => setActiveTab('direct')}
          >
            Direct Chat{unreadDirect > 0 ? ` (${unreadDirect})` : ''}
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'announcements' ? 'active' : ''}`}
            onClick={() => setActiveTab('announcements')}
          >
            Group Announcements{unreadAnnouncements > 0 ? ` (${unreadAnnouncements})` : ''}
          </button>
        </div>
      </div>

      {activeTab === 'direct' ? (
        forbiddenError ? (
          <div className="alert alert-err">
            <span>{forbiddenError}</span>
            {requestedAdvisor && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setSearchParams({});
                  setForbiddenError(null);
                }}
              >
                Switch to My Assigned Advisor
              </button>
            )}
          </div>
        ) : loadingDialog ? (
          <MessagesSkeleton />
        ) : !dialog?.assigned ? (
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">No Assigned Advisor Yet</h2>
            </div>
            <div className="card-body">
              <span className="t-meta">
                {dialog?.group
                  ? `Your study group (${dialog.group.name}) does not have an assigned academic advisor yet.`
                  : 'You are not currently enrolled in a study group. Once enrolled, you can message your group advisor directly here.'}
              </span>
            </div>
          </section>
        ) : (
          <section
            className="card"
            style={{
              minHeight: 540,
              maxHeight: 'calc(100vh - 140px)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div className="card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <AvatarCircle
                  name={advisor?.display_name || advisor?.username}
                  avatarUrl={advisor?.avatar_url}
                  size={36}
                />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600 }}>
                      {advisor?.display_name || advisor?.username}
                    </span>
                    <PresenceBadge presence={presence} />
                  </div>
                  <div className="t-meta">
                    Group {dialog.group?.name} · {dialog.group?.program}
                  </div>
                </div>
              </div>

              {(presence?.officeHours || presence?.responseTimeNote) && (
                <div className="t-meta">
                  {presence?.officeHours ? `Office Hours: ${presence.officeHours}` : ''}
                  {presence?.officeHours && presence?.responseTimeNote ? ' · ' : ''}
                  {presence?.responseTimeNote || ''}
                </div>
              )}
            </div>

            <div className="msg-stream">
              {(dialog.messages || []).length === 0 ? (
                <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 380 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    Start a conversation with {advisor?.display_name || advisor?.username}
                  </div>
                  <div className="t-meta">
                    Ask questions about your study plan, course prerequisites, or registration schedule.
                  </div>
                </div>
              ) : (
                dialog.messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      justifyContent: m.isMine ? 'flex-end' : 'flex-start',
                    }}
                  >
                    <div
                      style={{
                        maxWidth: '68%',
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: m.isMine ? 'var(--accent)' : 'var(--bg-surface)',
                        color: m.isMine ? '#FFFFFF' : 'var(--text-primary)',
                        border: m.isMine ? 'none' : '1px solid var(--border)',
                      }}
                    >
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {m.content}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          opacity: 0.72,
                          textAlign: 'right',
                          marginTop: 4,
                        }}
                      >
                        {formatDateTime(m.createdAt)}
                        {m.isMine ? (m.isRead ? ' · Read' : ' · Sent') : ''}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              style={{
                padding: '12px 16px',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                display: 'flex',
                gap: 8,
                alignItems: 'flex-end',
              }}
            >
              <textarea
                className="txt"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={2000}
                rows={1}
                placeholder={`Write a message to ${advisor?.display_name || advisor?.username || 'your advisor'}... (Max 2000 chars)`}
                disabled={sending}
                style={{ flex: 1, minHeight: 38, maxHeight: 110 }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ height: 38 }}
                disabled={!draft.trim() || sending}
              >
                {sending ? 'Sending…' : 'Send'}
              </button>
            </form>
          </section>
        )
      ) : (
        <section className="card">
          <div className="card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 className="t-section">
                {group ? `${group.name} — Group Announcements` : 'Group Announcements'}
              </h2>
              <span className="pill pill-neutral">Announcement Channel</span>
            </div>
            {annData?.group && (
              <span className="t-meta">
                {annData.group.program} · Year {annData.group.study_year}
              </span>
            )}
          </div>

          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {loadingAnns && !annData ? (
              <TableSkeleton rows={3} columns={3} />
            ) : !annData?.group ? (
              <span className="t-meta">
                Group announcements appear here once you are enrolled in an academic group.
              </span>
            ) : (annData.announcements || []).length === 0 ? (
              <span className="t-meta">
                No announcements published for your group yet.
              </span>
            ) : (
              annData.announcements.map((ann) => (
                <article
                  key={ann.id}
                  style={{
                    padding: '14px 16px',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="pill pill-accent">{ann.badge || 'Announcement'}</span>
                      <span style={{ fontWeight: 600 }}>
                        {ann.advisorDisplayName || ann.advisorUsername}
                      </span>
                      <span className="t-meta">· Group {ann.groupName}</span>
                    </div>
                    <span className="t-meta">{formatDateTime(ann.createdAt)}</span>
                  </div>

                  <div style={{ whiteSpace: 'pre-wrap', marginBottom: 10 }}>{ann.content}</div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setActiveTab('direct')}
                    >
                      Reply in Direct Chat →
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================================================================
   ADVISOR MESSAGING & INBOX VIEW (US26, US27, US28, US29, US30)
   ============================================================================ */
function AdvisorMessagesView() {
  const navigate = useNavigate();
  const toast = useToast();

  const syncVersion = useMessagesStore((s) => s.syncVersion);
  const setUnreadCountsLocal = useMessagesStore((s) => s.setUnreadCountsLocal);
  const refreshCountsNow = useMessagesStore((s) => s.refreshCountsNow);

  const [inbox, setInbox] = useState({ groups: [], students: [], totalUnread: 0 });
  const [loadingInbox, setLoadingInbox] = useState(true);

  const [selectedGroupId, setSelectedGroupId] = useState('all');
  const [panelMode, setPanelMode] = useState('dialogs');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedStudentUsername, setSelectedStudentUsername] = useState(null);
  const [thread, setThread] = useState(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [showSnapshotModal, setShowSnapshotModal] = useState(false);

  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Group announcements state (US29)
  const [annGroupId, setAnnGroupId] = useState(null);
  const [groupAnns, setGroupAnns] = useState([]);
  const [loadingGroupAnns, setLoadingGroupAnns] = useState(false);
  const [annDraft, setAnnDraft] = useState('');
  const [sendingAnn, setSendingAnn] = useState(false);

  const bottomRef = useRef(null);
  const prevThreadMsgCountRef = useRef(0);

  const loadInbox = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingInbox(true);
      try {
        const res = await api.getAdvisorInbox();
        setInbox(res || { groups: [], students: [], totalUnread: 0 });
        setUnreadCountsLocal({
          unreadDirect: Number(res?.totalUnread) || 0,
          unreadAnnouncements: 0,
        });

        if (res?.groups?.length > 0) {
          setAnnGroupId((prev) => prev || res.groups[0].id);
        }
      } catch (err) {
        if (!silent) toast.error(err?.message || 'Failed to load advisor inbox');
      } finally {
        if (!silent) setLoadingInbox(false);
      }
    },
    [setUnreadCountsLocal, toast]
  );

  const loadStudentThread = useCallback(
    async (studentUsername, silent = false) => {
      if (!studentUsername) return;
      if (!silent) setLoadingThread(true);
      try {
        const res = await api.getAdvisorThread(studentUsername);
        setThread(res);

        setInbox((prev) => {
          let cleared = 0;
          const nextStudents = (prev.students || []).map((s) => {
            if (s.username.toLowerCase() === studentUsername.toLowerCase()) {
              cleared = s.unreadCount || 0;
              return { ...s, unreadCount: 0 };
            }
            return s;
          });
          const nextTotal = Math.max(0, (prev.totalUnread || 0) - cleared);
          if (cleared > 0) {
            setUnreadCountsLocal({ unreadDirect: nextTotal, unreadAnnouncements: 0 });
          }
          return {
            ...prev,
            students: nextStudents,
            totalUnread: nextTotal,
          };
        });
      } catch (err) {
        if (!silent) toast.error(err?.message || 'Failed to open student conversation');
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [setUnreadCountsLocal, toast]
  );

  const loadGroupAnnouncements = useCallback(
    async (groupId, silent = false) => {
      if (!groupId) return;
      if (!silent) setLoadingGroupAnns(true);
      try {
        const res = await api.getAdvisorGroupAnnouncements(groupId);
        setGroupAnns(res?.announcements || []);
      } catch (err) {
        if (!silent) toast.error(err?.message || 'Failed to load group announcements');
      } finally {
        if (!silent) setLoadingGroupAnns(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    if (selectedGroupId !== 'all') {
      setAnnGroupId(Number(selectedGroupId));
    } else if (!annGroupId && inbox.groups.length > 0) {
      setAnnGroupId(inbox.groups[0].id);
    }
  }, [selectedGroupId, annGroupId, inbox.groups]);

  useEffect(() => {
    if (panelMode === 'dialogs' && selectedStudentUsername) {
      loadStudentThread(selectedStudentUsername, false);
    }
  }, [panelMode, selectedStudentUsername, loadStudentThread]);

  useEffect(() => {
    if (panelMode === 'announcements' && annGroupId) {
      loadGroupAnnouncements(annGroupId, false);
    }
  }, [panelMode, annGroupId, loadGroupAnnouncements]);

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadInbox(true);
      if (panelMode === 'dialogs' && selectedStudentUsername) {
        loadStudentThread(selectedStudentUsername, true);
      } else if (panelMode === 'announcements' && annGroupId) {
        loadGroupAnnouncements(annGroupId, true);
      }
    };
    const timer = setInterval(tick, 2500);
    return () => clearInterval(timer);
  }, [
    panelMode,
    selectedStudentUsername,
    annGroupId,
    syncVersion,
    loadInbox,
    loadStudentThread,
    loadGroupAnnouncements,
  ]);

  const threadMsgCount = thread?.messages?.length || 0;
  useEffect(() => {
    if (panelMode === 'dialogs' && threadMsgCount !== prevThreadMsgCountRef.current) {
      prevThreadMsgCountRef.current = threadMsgCount;
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [panelMode, threadMsgCount]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (inbox.students || []).filter((s) => {
      if (selectedGroupId !== 'all' && Number(s.groupId) !== Number(selectedGroupId)) {
        return false;
      }
      if (!q) return true;
      const hay = `${s.display_name || ''} ${s.username || ''} ${s.groupName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [inbox.students, selectedGroupId, searchQuery]);

  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    const text = replyDraft.trim();
    if (!text || !selectedStudentUsername || sendingReply) return;

    setSendingReply(true);
    try {
      const res = await api.sendAdvisorMessage(selectedStudentUsername, text);
      setReplyDraft('');
      if (res?.message) {
        setThread((prev) =>
          prev
            ? {
                ...prev,
                messages: [...(prev.messages || []), res.message],
              }
            : prev
        );
      }
      loadInbox(true);
      refreshCountsNow();
    } catch (err) {
      toast.error(err?.message || 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleReplyKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const handleSendAnnouncement = async (e) => {
    if (e) e.preventDefault();
    const text = annDraft.trim();
    if (!text || !annGroupId || sendingAnn) return;

    setSendingAnn(true);
    try {
      const res = await api.sendAdvisorGroupAnnouncement(annGroupId, text);
      setAnnDraft('');
      if (res?.announcement) {
        setGroupAnns((prev) => [res.announcement, ...(prev || [])]);
      }
      toast.success('Announcement published to group');
    } catch (err) {
      toast.error(err?.message || 'Failed to broadcast announcement');
    } finally {
      setSendingAnn(false);
    }
  };

  const activeSnap = thread?.academicSnapshot;
  const currentAnnGroup = inbox.groups.find((g) => Number(g.id) === Number(annGroupId)) || null;

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 className="t-page">Advisor Workspace</h1>
          {inbox.totalUnread > 0 && (
            <span className="pill pill-accent">{inbox.totalUnread} unread</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="seg">
            <button
              type="button"
              className={`seg-btn ${panelMode === 'dialogs' ? 'active' : ''}`}
              onClick={() => setPanelMode('dialogs')}
            >
              Student Conversations
            </button>
            <button
              type="button"
              className={`seg-btn ${panelMode === 'announcements' ? 'active' : ''}`}
              onClick={() => setPanelMode('announcements')}
            >
              Group Announcements (Broadcast)
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => navigate('/profile')}
          >
            Configure Office Hours
          </button>
        </div>
      </div>

      {panelMode === 'dialogs' ? (
        <div className="msg-shell msg-shell-advisor">
          {/* Left Student List */}
          <aside className="msg-sidebar">
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <select
                className="sel"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                style={{ width: '100%' }}
              >
                <option value="all">All Assigned Groups ({inbox.students.length})</option>
                {inbox.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.program}){g.unreadCount > 0 ? ` · ${g.unreadCount} unread` : ''}
                  </option>
                ))}
              </select>

              <input
                className="inp"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name or login..."
                style={{ width: '100%' }}
              />
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {loadingInbox ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 6 }}>
                  <Skeleton width="100%" height={56} radius={8} />
                  <Skeleton width="100%" height={56} radius={8} />
                  <Skeleton width="100%" height={56} radius={8} />
                </div>
              ) : inbox.groups.length === 0 ? (
                <div className="t-meta" style={{ padding: 14, textAlign: 'center' }}>
                  No study groups assigned to your advisor account yet.
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="t-meta" style={{ padding: 14, textAlign: 'center' }}>
                  No students match your filter.
                </div>
              ) : (
                filteredStudents.map((s) => {
                  const isSelected =
                    selectedStudentUsername &&
                    selectedStudentUsername.toLowerCase() === s.username.toLowerCase();
                  const snap = s.academicSnapshot || {};

                  return (
                    <button
                      key={s.username}
                      type="button"
                      onClick={() => setSelectedStudentUsername(s.username)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        textAlign: 'left',
                        border: `1px solid ${isSelected ? 'var(--accent-border)' : 'var(--border)'}`,
                        background: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <AvatarCircle
                            name={s.display_name || s.username}
                            avatarUrl={s.avatar_url}
                            size={30}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {s.display_name || s.username}
                            </div>
                            <div className="t-meta">
                              @{s.username} · {s.groupName} · GPA {snap.gpaFormatted || '—'} ·{' '}
                              {snap.semesterLoadEcts ?? 0} ECTS
                            </div>
                          </div>
                        </div>
                        {s.unreadCount > 0 && (
                          <span className="pill pill-accent">{s.unreadCount}</span>
                        )}
                      </div>

                      {s.lastMessage && (
                        <div
                          className="t-meta"
                          style={{
                            marginTop: 5,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {s.lastMessage.isMine ? 'You: ' : ''}
                          {s.lastMessage.preview}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Student Thread */}
          <section className="msg-main">
            {!selectedStudentUsername ? (
              <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 400, padding: 24 }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                  Select a Student Conversation
                </div>
                <div className="t-meta">
                  Choose a student from your assigned groups on the left to review their read-only academic snapshot and reply to messages.
                </div>
              </div>
            ) : loadingThread && !thread ? (
              <div style={{ padding: 18, width: '100%' }}>
                <MessagesSkeleton compact />
              </div>
            ) : thread ? (
              <>
                <header
                  style={{
                    padding: '12px 18px',
                    borderBottom: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <AvatarCircle
                        name={thread.student?.display_name || thread.student?.username}
                        avatarUrl={thread.student?.avatar_url}
                        size={36}
                      />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600 }}>
                            {thread.student?.display_name || thread.student?.username}
                          </span>
                          <span className="t-meta">@{thread.student?.username}</span>
                          <PresenceBadge presence={thread.student?.presence} />
                        </div>
                        <div className="t-meta">
                          Group {thread.student?.groupName} · {thread.student?.program} (Year{' '}
                          {thread.student?.studyYear})
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowSnapshotModal(true)}
                    >
                      Academic Snapshot
                    </button>
                  </div>

                  {activeSnap && (
                    <div
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        gap: 16,
                        flexWrap: 'wrap',
                      }}
                      className="t-meta"
                    >
                      <span>
                        <strong style={{ color: 'var(--text-primary)' }}>Read-Only Snapshot</strong>
                      </span>
                      <span>
                        GPA: <strong style={{ color: 'var(--text-primary)' }}>{activeSnap.gpaFormatted}</strong>
                      </span>
                      <span>
                        Current Load:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {activeSnap.semesterLoadEcts} ECTS
                        </strong>{' '}
                        ({activeSnap.plannedCoursesCount} courses)
                      </span>
                      <span>
                        Last Recommendation:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {formatShortDate(activeSnap.lastRecommendationAt)}
                        </strong>
                      </span>
                    </div>
                  )}
                </header>

                <div className="msg-stream">
                  {(thread.messages || []).length === 0 ? (
                    <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 360 }}>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>
                        No messages with {thread.student?.display_name || thread.student?.username} yet
                      </div>
                      <div className="t-meta">
                        Send a message below to start advising this student.
                      </div>
                    </div>
                  ) : (
                    thread.messages.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: m.isMine ? 'flex-end' : 'flex-start',
                        }}
                      >
                        <div
                          style={{
                            maxWidth: '68%',
                            padding: '10px 14px',
                            borderRadius: 10,
                            background: m.isMine ? 'var(--accent)' : 'var(--bg-surface)',
                            color: m.isMine ? '#FFFFFF' : 'var(--text-primary)',
                            border: m.isMine ? 'none' : '1px solid var(--border)',
                          }}
                        >
                          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {m.content}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              opacity: 0.72,
                              textAlign: 'right',
                              marginTop: 4,
                            }}
                          >
                            {formatDateTime(m.createdAt)}
                            {m.isMine ? (m.isRead ? ' · Read' : ' · Sent') : ''}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={handleSendReply}
                  style={{
                    padding: '12px 16px',
                    borderTop: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-end',
                  }}
                >
                  <textarea
                    className="txt"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    onKeyDown={handleReplyKeyDown}
                    maxLength={2000}
                    rows={1}
                    placeholder={`Reply to ${thread.student?.display_name || thread.student?.username}...`}
                    disabled={sendingReply}
                    style={{ flex: 1, minHeight: 38, maxHeight: 110 }}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{ height: 38 }}
                    disabled={!replyDraft.trim() || sendingReply}
                  >
                    {sendingReply ? 'Sending…' : 'Send'}
                  </button>
                </form>
              </>
            ) : null}
          </section>
        </div>
      ) : (
        /* Group Announcements Broadcast View (US29) */
        <div className="stack-v">
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">Publish Group Announcement</h2>
              <span className="pill pill-accent">Broadcast</span>
            </div>

            <form
              className="card-body"
              onSubmit={handleSendAnnouncement}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label className="t-label">Target Group</label>
                <select
                  className="sel"
                  value={annGroupId || ''}
                  onChange={(e) => setAnnGroupId(Number(e.target.value))}
                  style={{ width: '100%', maxWidth: 360 }}
                >
                  {inbox.groups.length === 0 && <option value="">No assigned groups</option>}
                  {inbox.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} — {g.program} ({g.memberCount} students)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="t-label">
                  Message ({annDraft.length} / 2000)
                </label>
                <textarea
                  className="txt"
                  value={annDraft}
                  onChange={(e) => setAnnDraft(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  placeholder="Write an official announcement for enrolled students in this group..."
                  disabled={sendingAnn || !currentAnnGroup}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!annDraft.trim() || sendingAnn || !currentAnnGroup}
                >
                  {sendingAnn ? 'Publishing…' : 'Publish Announcement'}
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="t-section">
                Sent Announcements{currentAnnGroup ? ` — ${currentAnnGroup.name}` : ''}
              </h2>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {loadingGroupAnns ? (
                <TableSkeleton rows={3} columns={3} />
              ) : groupAnns.length === 0 ? (
                <span className="t-meta">No announcements published for this group yet.</span>
              ) : (
                groupAnns.map((ann) => (
                  <article
                    key={ann.id}
                    style={{
                      padding: '14px 16px',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="pill pill-accent">{ann.badge || 'Announcement'}</span>
                        <span style={{ fontWeight: 600 }}>Group {ann.groupName}</span>
                      </div>
                      <span className="t-meta">{formatDateTime(ann.createdAt)}</span>
                    </div>

                    <div style={{ whiteSpace: 'pre-wrap', marginBottom: 8 }}>{ann.content}</div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        paddingTop: 8,
                        borderTop: '1px solid var(--border)',
                      }}
                      className="t-meta"
                    >
                      <span>
                        Delivered:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>{ann.deliveredCount}</strong>
                        {' · '}Read:{' '}
                        <strong style={{ color: 'var(--ok-text)' }}>
                          {ann.readCount} / {ann.deliveredCount}
                        </strong>
                        {ann.unreadCount > 0 ? ` · Pending: ${ann.unreadCount}` : ''}
                      </span>
                      {Array.isArray(ann.readers) && ann.readers.length > 0 && (
                        <span>Read by: {ann.readers.map((r) => r.username).join(', ')}</span>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Read-Only Academic Snapshot Modal (US27) */}
      {showSnapshotModal && thread && activeSnap && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => setShowSnapshotModal(false)}>
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <h3 className="t-section">
                  {thread.student?.display_name || thread.student?.username} — Academic Snapshot
                </h3>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  @{thread.student?.username} · Group {thread.student?.groupName} ·{' '}
                  {thread.student?.program}
                </div>
              </div>
              <span className="pill pill-neutral">Read-Only</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Cumulative GPA</div>
                <div className="t-kpi" style={{ fontSize: 20, marginTop: 4 }}>
                  {activeSnap.gpaFormatted}
                </div>
              </div>
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Current Semester Load</div>
                <div className="t-kpi" style={{ fontSize: 20, marginTop: 4 }}>
                  {activeSnap.semesterLoadEcts} ECTS
                </div>
              </div>
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Planned / Registered Courses</div>
                <div className="t-kpi" style={{ fontSize: 20, marginTop: 4 }}>
                  {activeSnap.plannedCoursesCount}
                </div>
              </div>
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Completed Credits</div>
                <div className="t-kpi" style={{ fontSize: 20, marginTop: 4 }}>
                  {activeSnap.completedEcts != null ? `${activeSnap.completedEcts} ECTS` : '—'}
                </div>
              </div>
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Active Term</div>
                <div style={{ fontWeight: 600, marginTop: 6 }}>
                  {activeSnap.currentTerm || '—'}
                </div>
              </div>
              <div className="card" style={{ padding: '12px 14px' }}>
                <div className="t-meta">Last Recommendation Activity</div>
                <div style={{ fontWeight: 600, marginTop: 6 }}>
                  {formatShortDate(activeSnap.lastRecommendationAt)}
                </div>
              </div>
            </div>

            <div className="t-meta" style={{ marginBottom: 16 }}>
              This summary is strictly read-only for advising context. Students manage their own course plans directly.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowSnapshotModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function MessagesPage() {
  const navigate = useNavigate();
  const { me, profile } = useAuthStore();
  const role = profile?.role || (me?.demo ? 'Student' : 'Student');

  if (me?.demo) {
    return (
      <section className="card">
        <div className="card-head">
          <h2 className="t-section">Advisor Messaging Unavailable in Demo Mode</h2>
        </div>
        <div className="card-body">
          <p className="t-meta" style={{ marginBottom: 12 }}>
            Sign in with an SDU account to use live advisor chat and group announcements.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
            ← Back to Planner
          </button>
        </div>
      </section>
    );
  }

  if (role === 'Advisor') {
    return <AdvisorMessagesView />;
  }

  if (role === 'Student') {
    return <StudentMessagesView />;
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="t-section">Group & Advisor Assignments</h2>
      </div>
      <div className="card-body">
        <p className="t-meta" style={{ marginBottom: 12 }}>
          Direct advisor consultations and group channels are available to Students and Academic Advisors. Manage group assignments in the Admin Console.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate('/admin?tab=groups')}
        >
          Open Groups & Advisors →
        </button>
      </div>
    </section>
  );
}
