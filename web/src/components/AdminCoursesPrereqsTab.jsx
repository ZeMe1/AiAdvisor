import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';
import { TableSkeleton } from '../shared/ui/Skeleton.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';
import { clearRecommendationsCache } from '../shared/recommendationsCache.js';

const MIN_GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D'];

const DAG_COLORS = {
  accent: '#0F4C81',
  accentSoft: '#EFF5FB',
  coreq: '#16A34A',
  border: '#CBD5E1',
  textPrimary: '#111827',
  textSecondary: '#64748B',
};

function truncateLabel(text, maxLen = 22) {
  const str = String(text || '').trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

function PrerequisiteDagSvg({ nodes = [], edges = [], focusedCode, onSelectNode }) {
  const layout = useMemo(() => {
    if (!nodes || nodes.length === 0) {
      return {
        width: 640,
        height: 180,
        positionedNodes: [],
        nodeByCode: new Map(),
        levelHeaders: [],
      };
    }

    const columns = new Map();
    let maxLevel = 0;
    for (const n of nodes) {
      const lvl = Number(n.level) || 0;
      if (lvl > maxLevel) maxLevel = lvl;
      if (!columns.has(lvl)) columns.set(lvl, []);
      columns.get(lvl).push(n);
    }

    const nodeW = 168;
    const nodeH = 56;
    const colGap = 92;
    const rowGap = 22;
    const padX = 28;
    const padTop = 46;
    const padBottom = 26;

    let maxRowsInCol = 1;
    for (const list of columns.values()) {
      if (list.length > maxRowsInCol) maxRowsInCol = list.length;
    }

    const totalCols = maxLevel + 1;
    const width = Math.max(
      680,
      padX * 2 + totalCols * nodeW + Math.max(0, totalCols - 1) * colGap
    );
    const contentHeight = maxRowsInCol * nodeH + Math.max(0, maxRowsInCol - 1) * rowGap;
    const height = Math.max(220, padTop + contentHeight + padBottom);

    const positionedNodes = [];
    const nodeByCode = new Map();
    const levelHeaders = [];

    for (let lvl = 0; lvl <= maxLevel; lvl++) {
      const colNodes = columns.get(lvl) || [];
      const x = padX + lvl * (nodeW + colGap);
      levelHeaders.push({
        level: lvl,
        x: x + nodeW / 2,
        label: lvl === 0 ? 'Level 0 · Foundations' : `Level ${lvl}`,
      });

      const colTotalH = colNodes.length * nodeH + Math.max(0, colNodes.length - 1) * rowGap;
      const startY = padTop + Math.max(0, (contentHeight - colTotalH) / 2);

      colNodes.forEach((n, idx) => {
        const y = startY + idx * (nodeH + rowGap);
        const item = {
          ...n,
          x,
          y,
          w: nodeW,
          h: nodeH,
        };
        positionedNodes.push(item);
        nodeByCode.set(n.code, item);
      });
    }

    return { width, height, positionedNodes, nodeByCode, levelHeaders };
  }, [nodes]);

  const highlightedChain = useMemo(() => {
    if (!focusedCode) return null;
    const fwd = new Map();
    const rev = new Map();
    for (const e of edges) {
      if (!fwd.has(e.from)) fwd.set(e.from, []);
      fwd.get(e.from).push(e.to);
      if (!rev.has(e.to)) rev.set(e.to, []);
      rev.get(e.to).push(e.from);
    }

    const active = new Set([focusedCode]);
    const qUp = [focusedCode];
    while (qUp.length > 0) {
      const cur = qUp.shift();
      for (const p of rev.get(cur) || []) {
        if (!active.has(p)) {
          active.add(p);
          qUp.push(p);
        }
      }
    }
    const qDown = [focusedCode];
    while (qDown.length > 0) {
      const cur = qDown.shift();
      for (const nxt of fwd.get(cur) || []) {
        if (!active.has(nxt)) {
          active.add(nxt);
          qDown.push(nxt);
        }
      }
    }
    return active;
  }, [edges, focusedCode]);

  if (!nodes || nodes.length === 0) {
    return (
      <div
        style={{
          padding: 24,
          textAlign: 'center',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          color: 'var(--text-secondary)',
        }}
      >
        No prerequisite links match the current filter.
      </div>
    );
  }

  return (
    <div
      style={{
        overflowX: 'auto',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: 8,
      }}
    >
      <svg
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="img"
        aria-label="Course Prerequisite Directed Acyclic Graph"
        style={{ display: 'block', minWidth: layout.width }}
      >
        <defs>
          <marker
            id="dag-arrow-prereq"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={DAG_COLORS.accent} />
          </marker>
          <marker
            id="dag-arrow-coreq"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={DAG_COLORS.coreq} />
          </marker>
        </defs>

        {layout.levelHeaders.map((hdr) => (
          <text
            key={hdr.level}
            x={hdr.x}
            y={22}
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="500"
            fill={DAG_COLORS.textSecondary}
          >
            {hdr.label}
          </text>
        ))}

        {edges.map((edge) => {
          const src = layout.nodeByCode.get(edge.from);
          const dst = layout.nodeByCode.get(edge.to);
          if (!src || !dst) return null;

          const isCoreq = edge.type === 'corequisite';
          const isChainActive =
            !highlightedChain || (highlightedChain.has(edge.from) && highlightedChain.has(edge.to));

          const x1 = src.x + src.w;
          const y1 = src.y + src.h / 2;
          const x2 = dst.x - 4;
          const y2 = dst.y + dst.h / 2;
          const dx = Math.max(40, Math.abs(x2 - x1) * 0.48);
          const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2 - 6;
          const strokeColor = isCoreq ? DAG_COLORS.coreq : DAG_COLORS.accent;
          const badgeLabel = isCoreq ? `coreq (${edge.minGrade})` : `min ${edge.minGrade}`;

          return (
            <g key={`${edge.from}->${edge.to}`} opacity={isChainActive ? 1 : 0.22}>
              <path
                d={d}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isChainActive && focusedCode ? 2.2 : 1.75}
                strokeDasharray={isCoreq ? '6 4' : undefined}
                markerEnd={isCoreq ? 'url(#dag-arrow-coreq)' : 'url(#dag-arrow-prereq)'}
              />
              <rect
                x={midX - (isCoreq ? 35 : 25)}
                y={midY - 9}
                width={isCoreq ? 70 : 50}
                height={16}
                rx={6}
                fill="#FFFFFF"
                stroke={strokeColor}
                strokeWidth="1"
              />
              <text
                x={midX}
                y={midY + 2}
                textAnchor="middle"
                fontSize="10"
                fontWeight="500"
                fill={strokeColor}
              >
                {badgeLabel}
              </text>
            </g>
          );
        })}

        {layout.positionedNodes.map((node) => {
          const isFocused = focusedCode === node.code;
          const isActive = !highlightedChain || highlightedChain.has(node.code);
          const borderColor = isFocused ? DAG_COLORS.accent : DAG_COLORS.border;
          const fillBg = isFocused ? DAG_COLORS.accentSoft : '#FFFFFF';

          return (
            <g
              key={node.code}
              transform={`translate(${node.x}, ${node.y})`}
              opacity={isActive ? 1 : 0.28}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectNode(isFocused ? null : node.code)}
            >
              <rect
                width={node.w}
                height={node.h}
                rx={8}
                fill={fillBg}
                stroke={borderColor}
                strokeWidth={isFocused ? 2 : 1.25}
              />
              <text x={12} y={22} fontSize="12.5" fontWeight="600" fill={DAG_COLORS.textPrimary}>
                {node.code}
              </text>
              <text
                x={node.w - 10}
                y={22}
                textAnchor="end"
                fontSize="11"
                fontWeight="500"
                fill={DAG_COLORS.accent}
              >
                {node.ects} ECTS
              </text>
              <text x={12} y={40} fontSize="11" fontWeight="400" fill={DAG_COLORS.textSecondary}>
                {truncateLabel(node.name, 22)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function AdminCoursesPrereqsTab() {
  const toast = useToast();

  const [subTab, setSubTab] = useState('catalog');

  // US6: Course Catalog state
  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [catalogSearch, setCatalogSearch] = useState('');

  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newEcts, setNewEcts] = useState(5);
  const [newDescription, setNewDescription] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [catalogError, setCatalogError] = useState('');

  const [editingCode, setEditingCode] = useState(null);
  const [editName, setEditName] = useState('');
  const [editEcts, setEditEcts] = useState(5);
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // US7: Prerequisites & DAG state
  const [prereqData, setPrereqData] = useState({
    links: [],
    nodes: [],
    edges: [],
    stats: {
      totalLinks: 0,
      prerequisiteCount: 0,
      corequisiteCount: 0,
      connectedCoursesCount: 0,
      isDagValid: true,
    },
  });
  const [loadingPrereqs, setLoadingPrereqs] = useState(true);
  const [graphSearch, setGraphSearch] = useState('');
  const [focusedGraphCode, setFocusedGraphCode] = useState(null);

  const [targetCourseCode, setTargetCourseCode] = useState('');
  const [requiredCourseCode, setRequiredCourseCode] = useState('');
  const [minGrade, setMinGrade] = useState('C');
  const [linkType, setLinkType] = useState('prerequisite');
  const [savingPrereq, setSavingPrereq] = useState(false);
  const [prereqError, setPrereqError] = useState('');

  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const loadCourses = useCallback(async () => {
    try {
      setLoadingCourses(true);
      const res = await api.adminGetCourses('');
      const list = Array.isArray(res?.courses) ? res.courses : [];
      setCourses(list);
      setTargetCourseCode((prev) => prev || list[1]?.code || list[0]?.code || '');
      setRequiredCourseCode((prev) => prev || list[0]?.code || '');
    } catch (err) {
      toast.error('Failed to load course catalog: ' + err.message);
    } finally {
      setLoadingCourses(false);
    }
  }, [toast]);

  const loadPrerequisites = useCallback(
    async (searchFilter = '') => {
      try {
        setLoadingPrereqs(true);
        const res = await api.adminGetPrerequisites(searchFilter);
        setPrereqData({
          links: res?.links || [],
          nodes: res?.nodes || [],
          edges: res?.edges || [],
          stats: res?.stats || {
            totalLinks: 0,
            prerequisiteCount: 0,
            corequisiteCount: 0,
            connectedCoursesCount: 0,
            isDagValid: true,
          },
        });
      } catch (err) {
        toast.error('Failed to load prerequisites: ' + err.message);
      } finally {
        setLoadingPrereqs(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    loadCourses();
    loadPrerequisites('');
  }, [loadCourses, loadPrerequisites]);

  const filteredCatalogCourses = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return courses;
    const qCompact = q.replace(/[\s-]+/g, '');
    return courses.filter((c) => {
      const codeLower = c.code.toLowerCase();
      const codeCompact = codeLower.replace(/[\s-]+/g, '');
      return (
        codeLower.includes(q) ||
        (qCompact.length > 0 && codeCompact.includes(qCompact)) ||
        c.name.toLowerCase().includes(q) ||
        String(c.description || '').toLowerCase().includes(q)
      );
    });
  }, [courses, catalogSearch]);

  async function handleCreateCourse(e) {
    e.preventDefault();
    setCatalogError('');

    if (!newCode.trim() || !newName.trim()) {
      setCatalogError('Course code and title are required');
      return;
    }

    try {
      setCreatingCourse(true);
      const created = await api.adminCreateCourse({
        code: newCode.trim(),
        name: newName.trim(),
        ects: Number(newEcts),
        description: newDescription.trim(),
      });
      clearRecommendationsCache?.();
      toast.success(`Course ${created.code} added to catalog`);
      setNewCode('');
      setNewName('');
      setNewEcts(5);
      setNewDescription('');
      await Promise.all([loadCourses(), loadPrerequisites(graphSearch)]);
    } catch (err) {
      setCatalogError(err.message || 'Failed to add course');
      toast.error(err.message || 'Failed to add course');
    } finally {
      setCreatingCourse(false);
    }
  }

  function startEditCourse(course) {
    setEditingCode(course.code);
    setEditName(course.name);
    setEditEcts(course.ects);
    setEditDescription(course.description || '');
    setCatalogError('');
  }

  async function handleSaveCourseEdit(code) {
    if (!editName.trim()) {
      toast.error('Course title cannot be empty');
      return;
    }
    try {
      setSavingEdit(true);
      const updated = await api.adminUpdateCourse(code, {
        name: editName.trim(),
        ects: Number(editEcts),
        description: editDescription.trim(),
      });
      clearRecommendationsCache?.();
      toast.success(`Updated ${updated.code}`);
      setEditingCode(null);
      await Promise.all([loadCourses(), loadPrerequisites(graphSearch)]);
    } catch (err) {
      toast.error('Failed to update course: ' + err.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAddPrerequisite(e) {
    e.preventDefault();
    setPrereqError('');

    if (!targetCourseCode || !requiredCourseCode) {
      setPrereqError('Please select both target course and required course');
      return;
    }

    try {
      setSavingPrereq(true);
      const saved = await api.adminAddPrerequisite({
        courseCode: targetCourseCode,
        prereqCode: requiredCourseCode,
        minGrade,
        type: linkType,
      });
      clearRecommendationsCache?.();
      toast.success(
        `Saved ${saved.type}: ${saved.courseCode} requires ${saved.prereqCode} (min ${saved.minGrade})`
      );
      await loadPrerequisites(graphSearch);
    } catch (err) {
      setPrereqError(err.message || 'Failed to save prerequisite link');
      toast.error(err.message || 'Failed to save prerequisite link');
    } finally {
      setSavingPrereq(false);
    }
  }

  function promptRemovePrerequisite(link) {
    setConfirmModal({
      isOpen: true,
      title: 'Remove Prerequisite Link',
      message: `Remove ${link.type} rule where ${link.courseCode} requires ${link.prereqCode} (min grade ${link.minGrade})?`,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.adminDeletePrerequisite(link.courseCode, link.prereqCode);
          clearRecommendationsCache?.();
          toast.success(`Removed link ${link.courseCode} -> ${link.prereqCode}`);
          await loadPrerequisites(graphSearch);
        } catch (err) {
          toast.error('Failed to remove link: ' + err.message);
        }
      },
    });
  }

  function handleApplyGraphSearch(e) {
    e.preventDefault();
    setFocusedGraphCode(null);
    loadPrerequisites(graphSearch.trim());
  }

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="t-page">Courses &amp; Prerequisites</h1>
        <div className="seg" role="tablist" aria-label="Courses and Prerequisites Views">
          <button
            type="button"
            className={`seg-btn${subTab === 'catalog' ? ' active' : ''}`}
            onClick={() => setSubTab('catalog')}
          >
            Course Catalog ({courses.length})
          </button>
          <button
            type="button"
            className={`seg-btn${subTab === 'prerequisites' ? ' active' : ''}`}
            onClick={() => setSubTab('prerequisites')}
          >
            Prerequisites &amp; DAG ({prereqData.stats.totalLinks})
          </button>
        </div>
      </div>

      {subTab === 'catalog' && (
        <div className="stack-v">
          <section className="card">
            <div className="card-head">
              <h2 className="t-card-title">Add New Course to Catalog</h2>
              <span className="pill pill-neutral">ECTS Standard · Instant Cache Sync</span>
            </div>
            <div className="card-body">
              {catalogError && (
                <div role="alert" className="alert alert-err" style={{ marginBottom: 14 }}>
                  <span>{catalogError}</span>
                </div>
              )}

              <form
                onSubmit={handleCreateCourse}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: 12,
                  alignItems: 'end',
                }}
              >
                <div>
                  <label className="t-label">Course Code *</label>
                  <input
                    type="text"
                    className="inp"
                    placeholder="e.g. CS 205"
                    value={newCode}
                    onChange={(e) => {
                      setNewCode(e.target.value);
                      if (catalogError) setCatalogError('');
                    }}
                    style={{ width: '100%' }}
                    required
                  />
                </div>

                <div style={{ gridColumn: 'span 2' }}>
                  <label className="t-label">Course Title *</label>
                  <input
                    type="text"
                    className="inp"
                    placeholder="e.g. Systems Programming"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    style={{ width: '100%' }}
                    required
                  />
                </div>

                <div>
                  <label className="t-label">ECTS Credits *</label>
                  <input
                    type="number"
                    className="inp"
                    min={0}
                    max={30}
                    value={newEcts}
                    onChange={(e) => setNewEcts(e.target.value)}
                    style={{ width: '100%' }}
                    required
                  />
                </div>

                <div
                  style={{
                    gridColumn: '1 / -1',
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="text"
                    className="inp"
                    placeholder="Course description (topics, learning outcomes, syllabus summary)..."
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    style={{ flex: '1 1 320px' }}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={creatingCourse || !newCode.trim() || !newName.trim()}
                  >
                    {creatingCourse ? 'Adding...' : 'Add Course'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 280px' }}>
                <input
                  type="text"
                  className="inp"
                  placeholder="Search by course code, title or description..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  style={{ width: '100%', maxWidth: 400 }}
                />
                {catalogSearch && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setCatalogSearch('')}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pill pill-neutral">
                  Total Courses: {filteredCatalogCourses.length}
                  {catalogSearch ? ` / ${courses.length}` : ''}
                </span>
                <button type="button" className="btn btn-sm" onClick={loadCourses}>
                  Refresh
                </button>
              </div>
            </div>

            {loadingCourses ? (
              <div className="card-body">
                <TableSkeleton rows={6} columns={5} />
              </div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course Title</th>
                      <th>ECTS</th>
                      <th>Description</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatalogCourses.length === 0 && (
                      <tr>
                        <td
                          colSpan="5"
                          style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}
                        >
                          No courses found matching your search.
                        </td>
                      </tr>
                    )}
                    {filteredCatalogCourses.map((course) => {
                      const isEditing = editingCode === course.code;
                      return (
                        <tr key={course.code}>
                          <td style={{ whiteSpace: 'nowrap', fontWeight: 500, color: 'var(--accent)' }}>
                            {course.code}
                          </td>
                          <td style={{ minWidth: 200 }}>
                            {isEditing ? (
                              <input
                                type="text"
                                className="inp"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                style={{ width: '100%' }}
                              />
                            ) : (
                              <span style={{ fontWeight: 500 }}>{course.name}</span>
                            )}
                          </td>
                          <td style={{ width: 100, whiteSpace: 'nowrap' }}>
                            {isEditing ? (
                              <input
                                type="number"
                                className="inp"
                                min={0}
                                max={30}
                                value={editEcts}
                                onChange={(e) => setEditEcts(e.target.value)}
                                style={{ width: 72 }}
                              />
                            ) : (
                              <span className="pill pill-accent">{course.ects} ECTS</span>
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <input
                                type="text"
                                className="inp"
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder="Course description..."
                                style={{ width: '100%' }}
                              />
                            ) : (
                              <span className="t-meta">{course.description || '—'}</span>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                            {isEditing ? (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={savingEdit}
                                  onClick={() => handleSaveCourseEdit(course.code)}
                                >
                                  {savingEdit ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={savingEdit}
                                  onClick={() => setEditingCode(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => startEditCourse(course)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => {
                                    setTargetCourseCode(course.code);
                                    setSubTab('prerequisites');
                                  }}
                                  title="Define prerequisites for this course"
                                >
                                  Prereqs →
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'prerequisites' && (
        <div className="stack-v">
          <div className="kpi-grid-4">
            <div className="card" style={{ padding: '14px 16px' }}>
              <div className="t-meta">Total Rules</div>
              <div className="t-kpi" style={{ marginTop: 4 }}>
                {prereqData.stats.totalLinks}
              </div>
            </div>
            <div className="card" style={{ padding: '14px 16px' }}>
              <div className="t-meta">Prerequisites</div>
              <div className="t-kpi" style={{ marginTop: 4 }}>
                {prereqData.stats.prerequisiteCount}
              </div>
            </div>
            <div className="card" style={{ padding: '14px 16px' }}>
              <div className="t-meta">Corequisites</div>
              <div className="t-kpi" style={{ marginTop: 4 }}>
                {prereqData.stats.corequisiteCount}
              </div>
            </div>
            <div className="card" style={{ padding: '14px 16px' }}>
              <div className="t-meta">DAG Integrity</div>
              <div style={{ marginTop: 8 }}>
                {prereqData.stats.isDagValid ? (
                  <span className="pill pill-ok">Acyclic DAG Valid</span>
                ) : (
                  <span className="pill pill-err">Cycle Warning</span>
                )}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-head">
              <h2 className="t-card-title">Add Prerequisite / Corequisite Rule</h2>
              <span className="t-meta">
                Approved student study plans remain unaffected by rule updates
              </span>
            </div>
            <div className="card-body">
              {prereqError && (
                <div role="alert" className="alert alert-err" style={{ marginBottom: 14 }}>
                  <span>{prereqError}</span>
                </div>
              )}

              <form
                onSubmit={handleAddPrerequisite}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                  gap: 12,
                  alignItems: 'end',
                }}
              >
                <div>
                  <label className="t-label">Target Course (Dependent)</label>
                  <select
                    className="sel"
                    value={targetCourseCode}
                    onChange={(e) => {
                      setTargetCourseCode(e.target.value);
                      if (prereqError) setPrereqError('');
                    }}
                    style={{ width: '100%' }}
                  >
                    <option value="">Select target course...</option>
                    {courses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="t-label">Required Course</label>
                  <select
                    className="sel"
                    value={requiredCourseCode}
                    onChange={(e) => {
                      setRequiredCourseCode(e.target.value);
                      if (prereqError) setPrereqError('');
                    }}
                    style={{ width: '100%' }}
                  >
                    <option value="">Select required course...</option>
                    {courses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="t-label">Min Grade</label>
                  <select
                    className="sel"
                    value={minGrade}
                    onChange={(e) => setMinGrade(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    {MIN_GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="t-label">Link Type</label>
                  <select
                    className="sel"
                    value={linkType}
                    onChange={(e) => setLinkType(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    <option value="prerequisite">Prerequisite (Must Pass Before)</option>
                    <option value="corequisite">Corequisite (Same Semester Allowed)</option>
                  </select>
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingPrereq || !targetCourseCode || !requiredCourseCode}
                    style={{ width: '100%' }}
                  >
                    {savingPrereq ? 'Saving...' : 'Save Link'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="t-card-title">Interactive Prerequisite Dependency Graph (DAG)</h2>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Click any course node to highlight its upstream and downstream dependency chain.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--accent)',
                  }}
                >
                  <span
                    style={{
                      width: 18,
                      height: 2,
                      background: 'var(--accent)',
                      display: 'inline-block',
                    }}
                  />
                  Prerequisite
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--ok-text)',
                  }}
                >
                  <span
                    style={{
                      width: 18,
                      height: 0,
                      borderTop: '2px dashed var(--ok-dot)',
                      display: 'inline-block',
                    }}
                  />
                  Corequisite
                </span>
              </div>
            </div>

            <div className="card-body">
              <form
                onSubmit={handleApplyGraphSearch}
                style={{
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 14,
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  className="inp"
                  placeholder="Filter graph chain by course code or title (e.g. CSS 215)..."
                  value={graphSearch}
                  onChange={(e) => setGraphSearch(e.target.value)}
                  style={{ flex: '1 1 260px', maxWidth: 420 }}
                />
                <button type="submit" className="btn btn-sm btn-primary">
                  Filter Graph
                </button>
                {(graphSearch || focusedGraphCode) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setGraphSearch('');
                      setFocusedGraphCode(null);
                      loadPrerequisites('');
                    }}
                  >
                    Reset View
                  </button>
                )}
                {focusedGraphCode && (
                  <span className="pill pill-accent">Focused Chain: {focusedGraphCode}</span>
                )}
              </form>

              {loadingPrereqs ? (
                <div className="t-meta">Loading dependency graph...</div>
              ) : (
                <PrerequisiteDagSvg
                  nodes={prereqData.nodes}
                  edges={prereqData.edges}
                  focusedCode={focusedGraphCode}
                  onSelectNode={setFocusedGraphCode}
                />
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="t-card-title">
                Defined Prerequisite &amp; Corequisite Links ({prereqData.links.length})
              </h2>
            </div>

            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Target Course</th>
                    <th>Required Course</th>
                    <th>Type</th>
                    <th>Min Grade</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {prereqData.links.length === 0 && (
                    <tr>
                      <td
                        colSpan="5"
                        style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}
                      >
                        No prerequisite rules found.
                      </td>
                    </tr>
                  )}
                  {prereqData.links.map((link) => {
                    const isCoreq = link.type === 'corequisite';
                    return (
                      <tr key={`${link.courseCode}->${link.prereqCode}`}>
                        <td>
                          <span style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {link.courseCode}
                          </span>{' '}
                          <span>{link.courseName}</span>
                        </td>
                        <td>
                          <span style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {link.prereqCode}
                          </span>{' '}
                          <span>{link.prereqName}</span>
                        </td>
                        <td>
                          <span className={`pill ${isCoreq ? 'pill-ok' : 'pill-accent'}`}>
                            {isCoreq ? 'Corequisite' : 'Prerequisite'}
                          </span>
                        </td>
                        <td>
                          <span className="pill pill-neutral">{link.minGrade}</span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setFocusedGraphCode(link.courseCode)}
                            >
                              Highlight
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => promptRemovePrerequisite(link)}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText="Remove Link"
        isDanger
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
