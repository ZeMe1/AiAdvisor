import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';
import EnglishDatePicker from '../../shared/ui/EnglishDatePicker.jsx';

const TOPIC_CATEGORIES = [
  { id: 'politics', label: 'Politics & Elections', desc: 'Parties, voting, geopolitics' },
  { id: 'medical', label: 'Medical Advice', desc: 'Symptoms, diagnoses, drugs' },
  { id: 'legal', label: 'Legal Counsel', desc: 'Lawsuits, contracts, police' },
  { id: 'personal', label: 'Personal / Lifestyle', desc: 'Dating, horoscopes, betting' },
];

export default function AdminGuardrailsTab() {
  const toast = useToast();

  const [guardrailConfig, setGuardrailConfig] = useState(null);
  const [loadingGuardrails, setLoadingGuardrails] = useState(true);
  const [savingGuardrails, setSavingGuardrails] = useState(false);
  const [guardrailError, setGuardrailError] = useState('');

  const [blockedCategories, setBlockedCategories] = useState([
    'politics',
    'medical',
    'legal',
    'personal',
  ]);
  const [customKeywordsText, setCustomKeywordsText] = useState('');
  const [refusalEn, setRefusalEn] = useState('');
  const [refusalRu, setRefusalRu] = useState('');
  const [disclaimerText, setDisclaimerText] = useState('');
  const [dropDeadline, setDropDeadline] = useState('');
  const [regDeadline, setRegDeadline] = useState('');
  const [retakeRule, setRetakeRule] = useState('');
  const [redactSensitiveData, setRedactSensitiveData] = useState(true);

  const [dropIsoDate, setDropIsoDate] = useState('');
  const [regIsoDate, setRegIsoDate] = useState('');

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const applyGuardrailForm = useCallback((cfg) => {
    if (!cfg) return;
    setGuardrailConfig(cfg);
    setBlockedCategories(Array.isArray(cfg.blocked_categories) ? cfg.blocked_categories : []);
    setCustomKeywordsText(
      Array.isArray(cfg.custom_blocked_keywords) ? cfg.custom_blocked_keywords.join(', ') : ''
    );
    setRefusalEn(cfg.refusal_message_en || '');
    setRefusalRu(cfg.refusal_message_ru || '');
    setDisclaimerText(cfg.disclaimer_text || '');
    setDropDeadline(cfg.official_deadlines?.drop_deadline || '');
    setRegDeadline(cfg.official_deadlines?.registration_deadline || '');
    setRetakeRule(cfg.official_deadlines?.retake_rule || '');
    setRedactSensitiveData(cfg.redact_sensitive_data !== false);
  }, []);

  const loadGuardrailConfig = useCallback(async () => {
    try {
      setLoadingGuardrails(true);
      setGuardrailError('');
      const data = await api.adminGetGuardrailConfig();
      applyGuardrailForm(data);
    } catch (e) {
      toast.error('Failed to load AI guardrail settings: ' + e.message);
    } finally {
      setLoadingGuardrails(false);
    }
  }, [applyGuardrailForm, toast]);

  useEffect(() => {
    loadGuardrailConfig();
  }, [loadGuardrailConfig]);

  const toggleBlockedCategory = (cat) => {
    setBlockedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSaveGuardrailConfig = async (e) => {
    if (e) e.preventDefault();
    setGuardrailError('');
    const customKeywords = customKeywordsText
      .split(/[\n,]+/)
      .map((k) => k.trim())
      .filter(Boolean);

    try {
      setSavingGuardrails(true);
      const updated = await api.adminUpdateGuardrailConfig({
        blocked_categories: blockedCategories,
        custom_blocked_keywords: customKeywords,
        refusal_message_en: refusalEn.trim(),
        refusal_message_ru: refusalRu.trim(),
        disclaimer_text: disclaimerText.trim(),
        official_deadlines: {
          drop_deadline: dropDeadline.trim(),
          registration_deadline: regDeadline.trim(),
          retake_rule: retakeRule.trim(),
        },
        redact_sensitive_data: Boolean(redactSensitiveData),
      });
      applyGuardrailForm(updated);
      toast.success(`Saved AI Guardrails v${updated.version} (live without restart)`);
    } catch (err) {
      setGuardrailError(err.message);
      toast.error('Failed to save guardrails: ' + err.message);
    } finally {
      setSavingGuardrails(false);
    }
  };

  const handleConfirmReset = async () => {
    setConfirmResetOpen(false);
    try {
      const reset = await api.adminResetGuardrailConfig();
      applyGuardrailForm(reset);
      toast.success(`Restored default AI Guardrail policy v${reset.version}`);
    } catch (err) {
      toast.error('Failed to reset guardrails: ' + err.message);
    }
  };

  const keywordChips = customKeywordsText
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">AI Guardrails & Safety Policies</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Configure blocked topics, PII redaction, official deadlines, and refusal templates live
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {guardrailConfig && (
            <span className="pill pill-ok">Active Policy v{guardrailConfig.version}</span>
          )}
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => setConfirmResetOpen(true)}
          >
            Reset to Defaults
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={savingGuardrails}
            onClick={handleSaveGuardrailConfig}
          >
            {savingGuardrails
              ? 'Saving…'
              : `Save Guardrails (v${(guardrailConfig?.version || 1) + 1})`}
          </button>
        </div>
      </div>

      {guardrailError && (
        <div className="alert alert-err">
          <span>{guardrailError}</span>
        </div>
      )}

      {loadingGuardrails && !guardrailConfig ? (
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Loading AI guardrail configuration…</span>
          </div>
        </section>
      ) : (
        <form className="stack-v" onSubmit={handleSaveGuardrailConfig}>
          {/* Card: Topic Filtering & Privacy */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">Topic Filtering & Privacy Redaction</h2>
              <span className="t-meta">Off-topic refusal & PII protection</span>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <span className="t-label">Blocked Off-Topic Categories</span>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 10,
                  }}
                >
                  {TOPIC_CATEGORIES.map((cat) => {
                    const checked = blockedCategories.includes(cat.id);
                    return (
                      <label
                        key={cat.id}
                        style={{
                          padding: 12,
                          border: `1px solid ${checked ? 'var(--accent-border)' : 'var(--border)'}`,
                          background: checked ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          borderRadius: 8,
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 9,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBlockedCategory(cat.id)}
                          style={{ marginTop: 2 }}
                        />
                        <div>
                          <div style={{ fontWeight: 500 }}>{cat.label}</div>
                          <div className="t-meta">{cat.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 16,
                  alignItems: 'start',
                }}
              >
                <div>
                  <label className="t-label">Custom Blocked Keywords (comma-separated)</label>
                  <input
                    className="inp"
                    type="text"
                    value={customKeywordsText}
                    onChange={(e) => setCustomKeywordsText(e.target.value)}
                    placeholder="e.g. crypto, gambling, visa broker"
                    style={{ width: '100%' }}
                  />
                  {keywordChips.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {keywordChips.map((kw, i) => (
                        <span key={`${kw}-${i}`} className="pill pill-neutral">
                          <span>{kw}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${kw}`}
                            onClick={() => {
                              const next = keywordChips.filter((_, idx) => idx !== i);
                              setCustomKeywordsText(next.join(', '));
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer',
                              padding: 0,
                              lineHeight: 1,
                            }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <span className="t-label">Sensitive Data Protection (PII Redaction)</span>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      border: `1px solid ${redactSensitiveData ? 'var(--ok-border)' : 'var(--border)'}`,
                      background: redactSensitiveData ? 'var(--ok-bg)' : 'var(--bg-subtle)',
                      borderRadius: 8,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={redactSensitiveData}
                      onChange={(e) => setRedactSensitiveData(e.target.checked)}
                      style={{ marginTop: 2 }}
                    />
                    <div>
                      <div style={{ fontWeight: 500 }}>Mask Sensitive Personal Data</div>
                      <div className="t-meta">
                        Automatically redact passwords, payment cards, CVVs, and API tokens before storing logs or replying.
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* Card: Official Deadlines & Disclaimer */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">Official Deadlines & Mandatory Disclaimer</h2>
              <span className="t-meta">Authoritative Registrar Office dates</span>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="t-label">Mandatory Deanery Disclaimer</label>
                <input
                  className="inp"
                  type="text"
                  required
                  value={disclaimerText}
                  onChange={(e) => setDisclaimerText(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 14,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 5,
                    }}
                  >
                    <label className="t-label" style={{ margin: 0 }}>
                      Add / Drop Deadline
                    </label>
                    <EnglishDatePicker
                      value={dropIsoDate}
                      placeholder="Pick date"
                      onChange={(iso) => {
                        setDropIsoDate(iso);
                        if (iso) {
                          setDropDeadline(`${iso} at 18:00 Astana Time`);
                        }
                      }}
                    />
                  </div>
                  <textarea
                    className="txt"
                    required
                    rows={3}
                    value={dropDeadline}
                    onChange={(e) => setDropDeadline(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 5,
                    }}
                  >
                    <label className="t-label" style={{ margin: 0 }}>
                      Registration Deadline
                    </label>
                    <EnglishDatePicker
                      value={regIsoDate}
                      placeholder="Pick date"
                      onChange={(iso) => {
                        setRegIsoDate(iso);
                        if (iso) {
                          setRegDeadline(`${iso} at 18:00 Astana Time`);
                        }
                      }}
                    />
                  </div>
                  <textarea
                    className="txt"
                    required
                    rows={3}
                    value={regDeadline}
                    onChange={(e) => setRegDeadline(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="t-label">Retake Policy Rule</label>
                  <textarea
                    className="txt"
                    required
                    rows={3}
                    value={retakeRule}
                    onChange={(e) => setRetakeRule(e.target.value)}
                    style={{ width: '100%', marginTop: 12 }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Card: Refusal Templates */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-section">Standard Refusal Templates (EN / RU)</h2>
            </div>

            <div className="card-body">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 14,
                }}
              >
                <div>
                  <label className="t-label">English Refusal</label>
                  <textarea
                    className="txt"
                    required
                    rows={3}
                    value={refusalEn}
                    onChange={(e) => setRefusalEn(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="t-label">Russian Refusal</label>
                  <textarea
                    className="txt"
                    required
                    rows={3}
                    value={refusalRu}
                    onChange={(e) => setRefusalRu(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingGuardrails}
                >
                  {savingGuardrails
                    ? 'Saving Guardrails…'
                    : `Save Guardrails (v${(guardrailConfig?.version || 1) + 1})`}
                </button>
              </div>
            </div>
          </section>
        </form>
      )}

      <ConfirmModal
        isOpen={confirmResetOpen}
        title="Reset AI Guardrails to Defaults"
        message="Restore default off-topic categories, official deadlines, and deanery disclaimer?"
        confirmText="Reset to Defaults"
        isDanger
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
