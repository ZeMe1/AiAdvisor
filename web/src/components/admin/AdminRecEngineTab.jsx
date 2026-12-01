import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';
import { clearRecommendationsCache } from '../../pages/RecommendationsPage.jsx';

const PROGRAM_LIST = [
  'Information Systems',
  'Computer Science',
  'Cyber Security',
  'Mathematical and Computer Science',
];

export default function AdminRecEngineTab() {
  const toast = useToast();

  const [recConfig, setRecConfig] = useState(null);
  const [recHistory, setRecHistory] = useState([]);
  const [loadingRecConfig, setLoadingRecConfig] = useState(true);
  const [savingRecConfig, setSavingRecConfig] = useState(false);

  const [formMinEcts, setFormMinEcts] = useState(20);
  const [formMaxEcts, setFormMaxEcts] = useState(21);
  const [formGpaWeight, setFormGpaWeight] = useState(1.0);
  const [formRetakeWeight, setFormRetakeWeight] = useState(2.0);
  const [formInterestWeight, setFormInterestWeight] = useState(1.5);
  const [disabledPrograms, setDisabledPrograms] = useState([]);
  const [configError, setConfigError] = useState('');

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    isDanger: false,
    onConfirm: () => {},
  });

  const loadRecConfig = useCallback(async () => {
    try {
      setLoadingRecConfig(true);
      setConfigError('');
      const data = await api.adminGetRecommendationConfig();
      if (data?.config) {
        setRecConfig(data.config);
        setFormMinEcts(data.config.min_ects);
        setFormMaxEcts(data.config.max_ects);
        setFormGpaWeight(data.config.gpa_weight);
        setFormRetakeWeight(data.config.retake_weight);
        setFormInterestWeight(data.config.interest_weight);
        setDisabledPrograms(data.config.disabled_programs || []);
      }
      setRecHistory(data?.history || []);
    } catch (e) {
      toast.error('Failed to load recommendation config: ' + e.message);
    } finally {
      setLoadingRecConfig(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRecConfig();
  }, [loadRecConfig]);

  const toggleProgramDisabled = (prog) => {
    setDisabledPrograms((prev) =>
      prev.includes(prog) ? prev.filter((p) => p !== prog) : [...prev, prog]
    );
  };

  const handleSaveRecConfig = (e) => {
    e.preventDefault();
    setConfigError('');
    const minVal = Number(formMinEcts);
    const maxVal = Number(formMaxEcts);

    if (minVal > maxVal) {
      setConfigError('Minimum ECTS cannot be greater than maximum ECTS');
      return;
    }
    if (minVal < 20) {
      setConfigError('Minimum semester registration limit cannot be less than 20 ECTS');
      return;
    }
    if (maxVal > 40) {
      setConfigError('Maximum semester registration limit cannot exceed 40 ECTS');
      return;
    }

    setModalConfig({
      isOpen: true,
      title: 'Publish Recommendation Engine Policy',
      message: `Save and publish policy with semester limits ${minVal}–${maxVal} ECTS? Subsequent study plans and recommendations will immediately follow this policy.`,
      confirmText: 'Publish Policy',
      isDanger: false,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          setSavingRecConfig(true);
          const updated = await api.adminUpdateRecommendationConfig({
            min_ects: minVal,
            max_ects: maxVal,
            gpa_weight: Number(formGpaWeight),
            retake_weight: Number(formRetakeWeight),
            interest_weight: Number(formInterestWeight),
            disabled_programs: disabledPrograms,
          });
          clearRecommendationsCache();
          toast.success(`Published recommendation policy v${updated.version}`);
          loadRecConfig();
        } catch (err) {
          setConfigError(err.message);
          toast.error('Failed to update config: ' + err.message);
        } finally {
          setSavingRecConfig(false);
        }
      },
    });
  };

  const handleResetRecConfig = () => {
    setModalConfig({
      isOpen: true,
      title: 'Reset Recommendation Policy to Defaults',
      message:
        'Restore default recommendation engine parameters (20–21 ECTS, standard scoring weights)?',
      confirmText: 'Reset to Defaults',
      isDanger: true,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const reset = await api.adminResetRecommendationConfig();
          clearRecommendationsCache();
          toast.success(`Restored default recommendation policy v${reset.version}`);
          loadRecConfig();
        } catch (err) {
          toast.error('Failed to reset config: ' + err.message);
        }
      },
    });
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Recommendation Engine</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Configure semester ECTS limits (20–40), scoring weights, and program availability
          </div>
        </div>

        {recConfig && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="pill pill-ok">Active Policy v{recConfig.version}</span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={handleResetRecConfig}
            >
              Reset to Defaults
            </button>
          </div>
        )}
      </div>

      {configError && (
        <div className="alert alert-err">
          <span>{configError}</span>
        </div>
      )}

      {loadingRecConfig && !recConfig ? (
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Loading recommendation policy configuration…</span>
          </div>
        </section>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 18,
            alignItems: 'start',
            width: '100%',
          }}
        >
          {/* Left Card: Engine Parameters Form */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-card-title">Policy Parameters</h2>
              <span className="t-meta">Applied live without restart</span>
            </div>

            <form
              className="card-body"
              onSubmit={handleSaveRecConfig}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="t-label">Min ECTS Limit (20–40)</label>
                  <input
                    className="inp"
                    type="number"
                    min={20}
                    max={40}
                    required
                    value={formMinEcts}
                    onChange={(e) => setFormMinEcts(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="t-label">Max ECTS Limit (20–40)</label>
                  <input
                    className="inp"
                    type="number"
                    min={20}
                    max={40}
                    required
                    value={formMaxEcts}
                    onChange={(e) => setFormMaxEcts(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span className="t-label" style={{ margin: 0 }}>
                    Retake Priority Weight
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 12.5 }}>
                    {formRetakeWeight}x
                  </span>
                </div>
                <input
                  type="range"
                  className="slider"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  value={formRetakeWeight}
                  onChange={(e) => setFormRetakeWeight(e.target.value)}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span className="t-label" style={{ margin: 0 }}>
                    Student Interest Weight
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 12.5 }}>
                    {formInterestWeight}x
                  </span>
                </div>
                <input
                  type="range"
                  className="slider"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={formInterestWeight}
                  onChange={(e) => setFormInterestWeight(e.target.value)}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span className="t-label" style={{ margin: 0 }}>
                    GPA Scaling Weight
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 12.5 }}>
                    {formGpaWeight}x
                  </span>
                </div>
                <input
                  type="range"
                  className="slider"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={formGpaWeight}
                  onChange={(e) => setFormGpaWeight(e.target.value)}
                />
              </div>

              <div>
                <label className="t-label">Disable Recommendations for Specific Programs</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {PROGRAM_LIST.map((prog) => {
                    const isDis = disabledPrograms.includes(prog);
                    return (
                      <label
                        key={prog}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 7,
                          background: isDis ? 'var(--err-bg)' : 'var(--bg-subtle)',
                          border: `1px solid ${isDis ? 'var(--err-border)' : 'var(--border)'}`,
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={isDis}
                            onChange={() => toggleProgramDisabled(prog)}
                          />
                          <span>{prog}</span>
                        </span>
                        {isDis && <span className="pill pill-err">Disabled</span>}
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingRecConfig}
                style={{ width: '100%' }}
              >
                {savingRecConfig
                  ? 'Publishing…'
                  : `Save Engine Configuration (v${(recConfig?.version || 1) + 1})`}
              </button>
            </form>
          </section>

          {/* Right Card: Version History */}
          <section className="card">
            <div className="card-head">
              <h2 className="t-card-title">Configuration Change History</h2>
              <span className="t-meta">{recHistory.length} versions</span>
            </div>

            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Ver</th>
                    <th>Limits</th>
                    <th>Weights (R / I / G)</th>
                    <th>Disabled</th>
                    <th>Author</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {recHistory.map((h) => (
                    <tr key={h.id}>
                      <td>
                        {h.is_active ? (
                          <span className="pill pill-ok">v{h.version}</span>
                        ) : (
                          <span className="t-meta">v{h.version}</span>
                        )}
                      </td>
                      <td style={{ fontWeight: 500 }}>
                        {h.min_ects}–{h.max_ects} ECTS
                      </td>
                      <td className="t-meta">
                        {h.retake_weight}x / {h.interest_weight}x / {h.gpa_weight}x
                      </td>
                      <td className="t-meta">
                        {h.disabled_programs?.length > 0
                          ? `${h.disabled_programs.length} progs`
                          : 'None'}
                      </td>
                      <td>{h.created_by || 'admin'}</td>
                      <td className="t-meta">
                        {h.created_at
                          ? new Date(h.created_at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: '2-digit',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={modalConfig.isOpen}
        title={modalConfig.title}
        message={modalConfig.message}
        confirmText={modalConfig.confirmText}
        isDanger={modalConfig.isDanger}
        onConfirm={modalConfig.onConfirm}
        onCancel={() => setModalConfig((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
