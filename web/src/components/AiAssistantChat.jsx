import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useMessagesStore } from '../stores/messagesStore.js';
import EligibilityBadge from '../shared/ui/EligibilityBadge.jsx';
import { MessagesSkeleton } from '../shared/ui/Skeleton.jsx';

const QUICK_PROMPTS = [
  'What courses am I eligible for next semester?',
  'Which courses are prioritized for me to take?',
  'What is in my current schedule right now?',
  'What is my current GPA and completed credits?',
];

function renderInline(text) {
  const segments = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return segments.map((seg, segIdx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return <strong key={segIdx}>{seg.slice(2, -2)}</strong>;
    }
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return (
        <code key={segIdx} className="ai-chat-inline-code">
          {seg.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={segIdx}>{seg}</React.Fragment>;
  });
}

function renderFormattedText(text) {
  if (!text) return null;
  const lines = String(text).split('\n');
  const blocks = [];
  let listType = null;
  let listItems = [];

  const flushList = (keyPrefix) => {
    if (!listType || listItems.length === 0) return;
    const Tag = listType;
    blocks.push(
      <Tag key={`${keyPrefix}-list`} className="ai-chat-list">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </Tag>
    );
    listType = null;
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const bulletMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    const orderedMatch = line.match(/^\s*\d+\.\s+(.+)$/);

    if (bulletMatch) {
      if (listType === 'ol') flushList(idx);
      listType = 'ul';
      listItems.push(bulletMatch[1]);
    } else if (orderedMatch) {
      if (listType === 'ul') flushList(idx);
      listType = 'ol';
      listItems.push(orderedMatch[1]);
    } else {
      flushList(idx);
      if (line.trim() === '') {
        blocks.push(<div key={`${idx}-sp`} className="ai-chat-spacer" />);
      } else {
        blocks.push(<div key={`${idx}-p`}>{renderInline(line)}</div>);
      }
    }
  });
  flushList('end');
  return blocks;
}

const ChatBubbleIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

function getDraftStorageKey(username) {
  return `zeme_ai_draft_${username || 'anon'}`;
}

export default function AiAssistantChat() {
  const navigate = useNavigate();
  const { me, profile } = useAuthStore();
  const currentUsername = profile?.username || me?.user?.username || me?.username;

  const [isOpen, setIsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const unreadAssistant = useMessagesStore((s) => s.unreadAssistant);
  const clearAssistantUnread = useMessagesStore((s) => s.clearAssistantUnread);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      clearAssistantUnread();
    } else {
      setConfirmClear(false);
    }
  }, [isOpen, clearAssistantUnread]);

  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [addingCode, setAddingCode] = useState(null);
  const [addedCodes, setAddedCodes] = useState(() => new Set());
  const [removedCodes, setRemovedCodes] = useState(() => new Set());

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Reset chat state and restore per-user unsent draft when account changes
  useEffect(() => {
    setMessages([]);
    setAddedCodes(new Set());
    setRemovedCodes(new Set());
    setErrorMessage(null);
    setConfirmClear(false);
    try {
      const savedDraft = localStorage.getItem(getDraftStorageKey(currentUsername)) || '';
      setInputMessage(savedDraft);
    } catch {
      setInputMessage('');
    }
  }, [currentUsername]);

  const updateDraftInput = (val) => {
    setInputMessage(val);
    try {
      const key = getDraftStorageKey(currentUsername);
      if (val) localStorage.setItem(key, val);
      else localStorage.removeItem(key);
    } catch {}
  };

  // Load chat history + sync live plan state when the chat window opens
  useEffect(() => {
    if (isOpen && currentUsername) {
      setLoadingHistory(true);
      setErrorMessage(null);
      Promise.all([api.getChatMessages(), api.getSavedPlan().catch(() => null)])
        .then(([chatRes, planRes]) => {
          const loadedMsgs = chatRes.messages || [];
          setMessages(loadedMsgs);
          if (planRes && 'plan' in planRes) {
            const liveCourses = Array.isArray(planRes.plan?.courses) ? planRes.plan.courses : [];
            const inPlanSet = new Set(
              liveCourses.map((c) => String(c.code || '').toUpperCase().trim())
            );
            setAddedCodes(inPlanSet);
            const nextRemoved = new Set();
            for (const m of loadedMsgs) {
              for (const card of m.courseCards || []) {
                if (!inPlanSet.has(card.code)) nextRemoved.add(card.code);
              }
            }
            setRemovedCodes(nextRemoved);
          }
          setLoadingHistory(false);
        })
        .catch((err) => {
          console.error('[AiAssistantChat] Failed to load messages:', err);
          setLoadingHistory(false);
        });
    }
  }, [isOpen, currentUsername]);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isTyping, isOpen]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 110;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(nextHeight, 34)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [inputMessage, isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => !prev);
  };

  const sendText = async (rawText) => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed || isTyping) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMessage('No connection, try again');
      return;
    }

    const optimisticUserMsg = {
      id: 'temp-' + Date.now(),
      sender: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setIsTyping(true);
    setErrorMessage(null);

    try {
      const res = await api.sendChatMessage(trimmed);
      updateDraftInput('');
      if (res.assistantMessage) {
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUserMsg.id),
          res.userMessage || optimisticUserMsg,
          res.assistantMessage,
        ]);
        if (!isOpenRef.current && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('zeme:assistant-reply', {
              detail: { content: res.assistantMessage.content },
            })
          );
        }
      }
      setIsTyping(false);
    } catch (err) {
      console.error('[AiAssistantChat] Send error:', err);
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setIsTyping(false);
      const isNetworkError =
        !err?.status || (typeof navigator !== 'undefined' && !navigator.onLine);
      setErrorMessage(
        isNetworkError ? 'No connection, try again' : err.message || 'Failed to send message'
      );
    }
  };

  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    await sendText(inputMessage);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  useEffect(() => {
    const onPlanUpdated = (e) => {
      const nextCourses = Array.isArray(e?.detail?.courses) ? e.detail.courses : [];
      const inPlanSet = new Set(nextCourses.map((c) => String(c.code || '').toUpperCase().trim()));
      setAddedCodes(inPlanSet);
      setRemovedCodes((prev) => {
        const next = new Set(prev);
        for (const msg of messages) {
          for (const card of msg.courseCards || []) {
            if (!inPlanSet.has(card.code)) next.add(card.code);
            else next.delete(card.code);
          }
        }
        return next;
      });
    };
    window.addEventListener('zeme:plan-updated', onPlanUpdated);
    return () => window.removeEventListener('zeme:plan-updated', onPlanUpdated);
  }, [messages]);

  const handleClearHistory = async () => {
    try {
      await api.clearChatMessages();
      setMessages([]);
      setAddedCodes(new Set());
      setRemovedCodes(new Set());
      setConfirmClear(false);
    } catch (err) {
      console.error('[AiAssistantChat] Clear error:', err);
    }
  };

  const handleAddCourseToPlan = async (courseCode) => {
    if (!courseCode || addingCode) return;
    setAddingCode(courseCode);
    setErrorMessage(null);
    try {
      const res = await api.addChatCourseToPlan(courseCode);
      setAddedCodes((prev) => {
        const next = new Set(prev);
        next.add(courseCode);
        return next;
      });
      setRemovedCodes((prev) => {
        const next = new Set(prev);
        next.delete(courseCode);
        return next;
      });
      if (res.confirmationMessage) {
        setMessages((prev) => [...prev, res.confirmationMessage]);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('zeme:plan-updated', { detail: res.plan }));
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to add course to plan');
    } finally {
      setAddingCode(null);
    }
  };

  const handleRemoveCourseFromPlan = async (courseCode) => {
    if (!courseCode || addingCode) return;
    setAddingCode(courseCode);
    setErrorMessage(null);
    try {
      const res = await api.removeChatCourseFromPlan(courseCode);
      setAddedCodes((prev) => {
        const next = new Set(prev);
        next.delete(courseCode);
        return next;
      });
      setRemovedCodes((prev) => {
        const next = new Set(prev);
        next.add(courseCode);
        return next;
      });
      if (res.confirmationMessage) {
        setMessages((prev) => [...prev, res.confirmationMessage]);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('zeme:plan-updated', { detail: res.plan }));
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to remove course from plan');
    } finally {
      setAddingCode(null);
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      return '';
    }
  };

  return (
    <>
      <button
        type="button"
        className="ai-chat-floating-btn"
        onClick={handleToggle}
        aria-label="Open AI Academic Assistant"
        title="AI Academic Assistant"
      >
        <ChatBubbleIcon />
        <span>{isOpen ? 'Close Chat' : 'AI Assistant'}</span>
        {!isOpen && unreadAssistant > 0 && (
          <span
            style={{
              background: 'var(--accent)',
              color: '#FFFFFF',
              borderRadius: 999,
              padding: '0 6px',
              fontSize: 11,
              fontWeight: 500,
              lineHeight: '18px',
            }}
          >
            {unreadAssistant > 99 ? '99+' : unreadAssistant}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="ai-chat-window" role="dialog" aria-label="AI Academic Assistant">
          <div className="ai-chat-header">
            <div>
              <div className="ai-chat-title">AI Academic Assistant</div>
              <div className="ai-chat-subtitle">SDU Curriculum & Study Advisor</div>
            </div>

            <div className="ai-chat-header-actions">
              {messages.length > 0 &&
                (confirmClear ? (
                  <>
                    <button
                      type="button"
                      className="ai-chat-clear-btn"
                      style={{ background: '#DC2626' }}
                      onClick={handleClearHistory}
                    >
                      Confirm Clear
                    </button>
                    <button
                      type="button"
                      className="ai-chat-clear-btn"
                      onClick={() => setConfirmClear(false)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ai-chat-clear-btn"
                    onClick={() => setConfirmClear(true)}
                    title="Clear conversation history"
                  >
                    Clear
                  </button>
                ))}
              <button
                type="button"
                className="ai-chat-close-btn"
                onClick={handleToggle}
                aria-label="Close Chat"
              >
                ✕
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="ai-chat-error-banner">
              <span>{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)}>
                ✕
              </button>
            </div>
          )}

          <div className="ai-chat-body">
            {loadingHistory ? (
              <MessagesSkeleton compact />
            ) : messages.length === 0 ? (
              <div className="ai-chat-empty">
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                  Ask your Academic Assistant
                </div>
                <div className="t-meta">
                  Grounded on your SDU transcript, curriculum roadmap, and prerequisite rules.
                </div>
                <div className="ai-chat-prompts">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="btn"
                      style={{
                        justifyContent: 'flex-start',
                        height: 'auto',
                        padding: '8px 12px',
                        textAlign: 'left',
                        whiteSpace: 'normal',
                      }}
                      onClick={() => sendText(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={msg.id || idx}
                  className={`ai-chat-bubble-row ${msg.sender === 'user' ? 'user-row' : 'assistant-row'}`}
                >
                  <div
                    className={`ai-chat-bubble ${msg.sender === 'user' ? 'user-bubble' : 'assistant-bubble'}`}
                  >
                    <div>
                      {msg.sender === 'assistant' ? renderFormattedText(msg.content) : msg.content}
                    </div>

                    {msg.sender === 'assistant' &&
                      Array.isArray(msg.courseCards) &&
                      msg.courseCards.length > 0 && (
                        <div className="ai-chat-cards">
                          {msg.courseCards.map((card) => {
                            const isPlaceholder = Boolean(
                              card.isElectivePlaceholder || /^XXX/i.test(card.code)
                            );
                            const isAdded =
                              !isPlaceholder &&
                              ((card.alreadyInPlan && !removedCodes.has(card.code)) ||
                                addedCodes.has(card.code));
                            const isBusy = addingCode === card.code;
                            const isDisabled =
                              isBusy ||
                              isPlaceholder ||
                              (!isAdded &&
                                (!card.eligible ||
                                  card.alreadyCompleted ||
                                  card.currentlyTaking));

                            const btnLabel = isBusy
                              ? isAdded
                                ? 'Removing…'
                                : 'Adding…'
                              : isPlaceholder
                                ? 'Select Elective'
                                : card.alreadyCompleted
                                  ? 'Completed'
                                  : card.currentlyTaking
                                    ? 'In Progress'
                                    : isAdded
                                      ? 'Remove from plan'
                                      : 'Add to plan';

                            const detailsUrl = isPlaceholder
                              ? `/electives/${encodeURIComponent(card.code)}${card.mufSqId ? `?mufSqId=${encodeURIComponent(card.mufSqId)}` : ''}`
                              : `/courses/${encodeURIComponent(card.code)}${card.mufSqId ? `?mufSqId=${encodeURIComponent(card.mufSqId)}` : ''}`;

                            return (
                              <div key={card.code} className="ai-chat-course-card">
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 6,
                                    marginBottom: 4,
                                  }}
                                >
                                  <span style={{ fontWeight: 600 }}>
                                    {card.code} · {card.ects} ECTS
                                  </span>
                                  <EligibilityBadge
                                    status={
                                      card.eligibilityStatus ||
                                      (card.eligible ? 'eligible' : 'not_eligible')
                                    }
                                    missingCount={card.missingPrerequisites?.length || 0}
                                  />
                                </div>

                                <div style={{ marginBottom: 6 }}>{card.name}</div>

                                {!card.eligible &&
                                  Array.isArray(card.missingPrerequisites) &&
                                  card.missingPrerequisites.length > 0 && (
                                    <div
                                      className="t-meta"
                                      style={{ color: 'var(--err-text)', marginBottom: 6 }}
                                    >
                                      Missing:{' '}
                                      {card.missingPrerequisites
                                        .map((m) => `${m.code} (min ${m.minGrade})`)
                                        .join(', ')}
                                    </div>
                                  )}

                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 6,
                                  }}
                                >
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => navigate(detailsUrl)}
                                  >
                                    Details →
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${isAdded ? 'btn-danger' : 'btn-primary'}`}
                                    disabled={isDisabled}
                                    onClick={() =>
                                      isAdded
                                        ? handleRemoveCourseFromPlan(card.code)
                                        : handleAddCourseToPlan(card.code)
                                    }
                                  >
                                    {btnLabel}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {msg.sender === 'assistant' &&
                      Array.isArray(msg.links) &&
                      msg.links.length > 0 &&
                      (() => {
                        const cardCodesSet = new Set((msg.courseCards || []).map((c) => c.code));
                        const filteredLinks = msg.links.filter(
                          (l) => l.type !== 'course' || !cardCodesSet.has(l.code)
                        );
                        if (filteredLinks.length === 0) return null;
                        return (
                          <div className="ai-chat-links">
                            {filteredLinks.map((link, lIdx) => (
                              <button
                                key={link.url || lIdx}
                                type="button"
                                className="btn btn-sm"
                                onClick={() => navigate(link.url)}
                              >
                                {link.type === 'course' && (
                                  <span
                                    className="dot"
                                    style={{
                                      background:
                                        link.eligible === false
                                          ? 'var(--err-dot)'
                                          : 'var(--ok-dot)',
                                    }}
                                  />
                                )}
                                <span>{link.label} →</span>
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                    <div className="ai-chat-bubble-time">{formatTime(msg.created_at)}</div>
                  </div>
                </div>
              ))
            )}

            {isTyping && (
              <div className="ai-chat-bubble-row assistant-row">
                <div className="ai-chat-bubble assistant-bubble">
                  <div className="ai-typing-row">
                    <span className="typing-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="t-meta">Assistant is preparing a response…</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            className="ai-chat-footer"
            onSubmit={handleSendMessage}
            style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}
          >
            <textarea
              ref={textareaRef}
              className="inp"
              placeholder="Ask about courses, prerequisites, GPA..."
              rows={1}
              value={inputMessage}
              onChange={(e) => updateDraftInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isTyping}
              style={{
                flex: 1,
                resize: 'none',
                padding: '7px 11px',
                lineHeight: '18px',
                minHeight: 34,
                maxHeight: 110,
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!inputMessage.trim() || isTyping}
            >
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
}
