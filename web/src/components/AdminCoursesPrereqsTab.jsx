import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { useToast } from '../shared/ui/Toast.jsx';
import ConfirmModal from '../shared/ui/ConfirmModal.jsx';
import { clearRecommendationsCache } from '../pages/RecommendationsPage.jsx';

const SDU = {
  navy: '#002B49',
  blue: '#0070BA',
  green: '#00A859',
  red: '#D9381E',
  border: '#C9D4E0',
  surface: '#F4F7FA',
  text: '#1C2733',
  subtext: '#2D3B4E',
};

const MIN_GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D'];

function truncateLabel(text, maxLen = 22) {
  const str = String(text || '').trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

function PrerequisiteDagSvg({ nodes = [], edges = [], focusedCode, onSelectNode }) {
  const layout = useMemo(() => {
    if (!nodes || nodes.length === 0) {
      return { width: 640, height: 180, positionedNodes: [], nodeByCode: new Map(), levelHeaders: [] };
    }

    const columns = new Map();
    let maxLevel = 0;
    for (const n of nodes) {
      const lvl = Number(n.level) || 0;
      if (lvl > maxLevel) maxLevel = lvl;
      if (!columns.has(lvl)) columns.set(lvl, []);
      columns.get(lvl).push(n);
    }

    const nodeW = 164;
    const nodeH = 56;
    const colGap = 92;
    const rowGap = 22;
    const padX = 28;
    const padTop = 48;
    const padBottom = 28;

    let maxRowsInCol = 1;
    for (const list of columns.values()) {
      if (list.length > maxRowsInCol) maxRowsInCol = list.length;
    }

    const totalCols = maxLevel + 1;
    const width = Math.max(680, padX * 2 + totalCols * nodeW + Math.max(0, totalCols - 1) * colGap);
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
        label: lvl === 0 ? 'Level 0 (Foundations)' : `Level ${lvl}`,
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
          padding: '1.5rem',
          textAlign: 'center',
          backgroundColor: SDU.surface,
          border: `1px dashed ${SDU.border}`,
          borderRadius: 8,
          color: SDU.navy,
          fontWeight: 600,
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
        backgroundColor: '#FFFFFF',
        border: `1px solid ${SDU.border}`,
        borderRadius: 8,
        padding: '0.5rem',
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
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={SDU.blue} />
          </marker>
          <marker
            id="dag-arrow-coreq"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={SDU.green} />
          </marker>
        </defs>

        {/* Topological Level Column Headers */}
        {layout.levelHeaders.map((hdr) => (
          <text
            key={hdr.level}
            x={hdr.x}
            y={24}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill={SDU.navy}
          >
            {hdr.label}
          </text>
        ))}

        {/* Directed Edges */}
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
          const strokeColor = isCoreq ? SDU.green : SDU.blue;
          const badgeLabel = isCoreq ? `coreq (${edge.minGrade})` : `min ${edge.minGrade}`;

          return (
            <g key={`${edge.from}->${edge.to}`} opacity={isChainActive ? 1 : 0.2}>
              <path
                d={d}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isChainActive && focusedCode ? 2.6 : 2}
                strokeDasharray={isCoreq ? '6 4' : undefined}
                markerEnd={isCoreq ? 'url(#dag-arrow-coreq)' : 'url(#dag-arrow-prereq)'}
              />
              <rect
                x={midX - (isCoreq ? 34 : 24)}
                y={midY - 9}
                width={isCoreq ? 68 : 48}
                height={16}
                rx={8}
                fill="#FFFFFF"
                stroke={strokeColor}
                strokeWidth="1"
              />
              <text
                x={midX}
                y={midY + 2}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill={strokeColor}
              >
                {badgeLabel}
              </text>
            </g>
          );
        })}

        {/* Course Nodes */}
        {layout.positionedNodes.map((node) => {
          const isFocused = focusedCode === node.code;
          const isActive = !highlightedChain || highlightedChain.has(node.code);
          const borderColor = isFocused ? SDU.blue : SDU.navy;
          const fillBg = isFocused ? '#EBF5FF' : '#FFFFFF';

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
                strokeWidth={isFocused ? 2.6 : 1.6}
              />
              <rect width={6} height={node.h} rx={3} fill={isFocused ? SDU.blue : SDU.navy} />
              <text x={14} y={21} fontSize="12.5" fontWeight="800" fill={SDU.navy}>
                {node.code}
              </text>
              <text x={node.w - 10} y={21} textAnchor="end" fontSize="10.5" fontWeight="700" fill={SDU.blue}>
                {node.ects} ECTS
              </text>
              <text x={14} y={40} fontSize="10.5" fontWeight="500" fill={SDU.subtext}>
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

  const [subTab, setSubTab] = useState('catalog'); // 'catalog' | 'prerequisites'

  // --- US6: Course Catalog state ---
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

  // --- US7: Prerequisites & DAG state ---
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Sub-navigation bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.85rem 1rem',
          backgroundColor: SDU.surface,
          border: `1px solid ${SDU.border}`,
          borderRadius: 8,
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={subTab === 'catalog' ? 'btn btn-primary' : 'btn'}
            onClick={() => setSubTab('catalog')}
          >
            Course Catalog ({courses.length})
          </button>
          <button
            type="button"
            className={subTab === 'prerequisites' ? 'btn btn-primary' : 'btn'}
            onClick={() => setSubTab('prerequisites')}
          >
            Prerequisites & Dependency Graph ({prereqData.stats.totalLinks})
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            style={{
              backgroundColor: SDU.navy,
              color: '#FFFFFF',
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 999,
            }}
          >
            ECTS Standard · Instant Cache Sync
          </span>
        </div>
      </div>

      {/* ==================== SECTION 1: COURSE CATALOG (US6) ==================== */}
      {subTab === 'catalog' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Add Course Form */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU.border}`,
              borderTop: `3px solid ${SDU.blue}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
            }}
          >
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '16px', color: SDU.navy }}>
              Add New Course to Catalog
            </h3>

            {catalogError && (
              <div
                role="alert"
                style={{
                  backgroundColor: '#FDE8E8',
                  color: SDU.red,
                  border: `1px solid ${SDU.red}`,
                  borderRadius: 6,
                  padding: '0.65rem 0.85rem',
                  marginBottom: '0.85rem',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                ⚠ {catalogError}
              </div>
            )}

            <form
              onSubmit={handleCreateCourse}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
                alignItems: 'end',
              }}
            >
              <div>
                <label
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}
                >
                  Course Code *
                </label>
                <input
                  type="text"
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
                <label
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}
                >
                  Course Title *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Systems Programming"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  style={{ width: '100%' }}
                  required
                />
              </div>

              <div>
                <label
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}
                >
                  ECTS Credits *
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={newEcts}
                  onChange={(e) => setNewEcts(e.target.value)}
                  style={{ width: '100%' }}
                  required
                />
              </div>

              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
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

          {/* Search & Catalog Table */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU.border}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.9rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 320px' }}>
                <input
                  type="text"
                  placeholder="Search by course code, title or description..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  style={{ width: '100%', maxWidth: 420 }}
                />
                {catalogSearch && (
                  <button
                    type="button"
                    className="btn btn-mini"
                    onClick={() => setCatalogSearch('')}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: SDU.navy,
                    backgroundColor: SDU.surface,
                    border: `1px solid ${SDU.border}`,
                    padding: '4px 10px',
                    borderRadius: 6,
                  }}
                >
                  Total Courses: {filteredCatalogCourses.length}
                  {catalogSearch ? ` / ${courses.length}` : ''}
                </span>
                <button type="button" className="btn btn-mini" onClick={loadCourses}>
                  Refresh
                </button>
              </div>
            </div>

            {loadingCourses ? (
              <p style={{ color: SDU.navy, fontWeight: 600 }}>Loading course catalog...</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course Title</th>
                      <th>ECTS</th>
                      <th>Description</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatalogCourses.length === 0 && (
                      <tr>
                        <td colSpan="5" className="c" style={{ padding: '1.25rem', color: SDU.navy, fontWeight: 600 }}>
                          No courses found matching your search.
                        </td>
                      </tr>
                    )}
                    {filteredCatalogCourses.map((course) => {
                      const isEditing = editingCode === course.code;
                      return (
                        <tr key={course.code}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <b className="code" style={{ color: SDU.navy }}>{course.code}</b>
                          </td>
                          <td style={{ minWidth: 200 }}>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                style={{ width: '100%' }}
                              />
                            ) : (
                              <span style={{ fontWeight: 600, color: SDU.text }}>{course.name}</span>
                            )}
                          </td>
                          <td style={{ width: 85, whiteSpace: 'nowrap' }}>
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                max={30}
                                value={editEcts}
                                onChange={(e) => setEditEcts(e.target.value)}
                                style={{ width: 68 }}
                              />
                            ) : (
                              <span
                                style={{
                                  display: 'inline-block',
                                  backgroundColor: '#EBF5FF',
                                  color: SDU.blue,
                                  fontWeight: 700,
                                  fontSize: '12px',
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {course.ects} ECTS
                              </span>
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder="Course description..."
                                style={{ width: '100%' }}
                              />
                            ) : (
                              <span style={{ fontSize: '13px', color: SDU.subtext }}>
                                {course.description || '—'}
                              </span>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {isEditing ? (
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-mini"
                                  disabled={savingEdit}
                                  onClick={() => handleSaveCourseEdit(course.code)}
                                >
                                  {savingEdit ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-mini"
                                  disabled={savingEdit}
                                  onClick={() => setEditingCode(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  className="btn btn-mini"
                                  onClick={() => startEditCourse(course)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-mini"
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
          </div>
        </div>
      )}

      {/* ==================== SECTION 2: PREREQUISITES & DAG (US7) ==================== */}
      {subTab === 'prerequisites' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Stats Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU.border}`,
                borderLeft: `4px solid ${SDU.navy}`,
                borderRadius: 8,
                padding: '0.75rem 0.95rem',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: SDU.navy, textTransform: 'uppercase' }}>
                Total Rules
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: SDU.navy }}>
                {prereqData.stats.totalLinks}
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU.border}`,
                borderLeft: `4px solid ${SDU.blue}`,
                borderRadius: 8,
                padding: '0.75rem 0.95rem',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: SDU.blue, textTransform: 'uppercase' }}>
                Prerequisites
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: SDU.navy }}>
                {prereqData.stats.prerequisiteCount}
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU.border}`,
                borderLeft: `4px solid ${SDU.green}`,
                borderRadius: 8,
                padding: '0.75rem 0.95rem',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: SDU.green, textTransform: 'uppercase' }}>
                Corequisites
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: SDU.navy }}>
                {prereqData.stats.corequisiteCount}
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${SDU.border}`,
                borderLeft: `4px solid ${prereqData.stats.isDagValid ? SDU.green : SDU.red}`,
                borderRadius: 8,
                padding: '0.75rem 0.95rem',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: SDU.navy, textTransform: 'uppercase' }}>
                DAG Integrity
              </div>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 800,
                  color: prereqData.stats.isDagValid ? SDU.green : SDU.red,
                  marginTop: 4,
                }}
              >
                {prereqData.stats.isDagValid ? 'Acyclic DAG Valid ✓' : 'Cycle Warning'}
              </div>
            </div>
          </div>

          {/* Add Prerequisite / Corequisite Link Form */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU.border}`,
              borderTop: `3px solid ${SDU.blue}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: '16px', color: SDU.navy }}>
                Add Prerequisite / Corequisite Rule
              </h3>
              <span style={{ fontSize: '12px', fontWeight: 600, color: SDU.subtext }}>
                Approved student study plans remain unaffected by rule updates
              </span>
            </div>

            {prereqError && (
              <div
                role="alert"
                style={{
                  backgroundColor: '#FDE8E8',
                  color: SDU.red,
                  border: `1px solid ${SDU.red}`,
                  borderRadius: 6,
                  padding: '0.7rem 0.9rem',
                  marginBottom: '0.9rem',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                ⚠ {prereqError}
              </div>
            )}

            <form
              onSubmit={handleAddPrerequisite}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: '0.75rem',
                alignItems: 'end',
              }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                  Target Course (Dependent)
                </label>
                <select
                  value={targetCourseCode}
                  onChange={(e) => {
                    setTargetCourseCode(e.target.value);
                    if (prereqError) setPrereqError('');
                  }}
                  style={{ width: '100%', padding: '0.48rem' }}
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
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                  Required Course
                </label>
                <select
                  value={requiredCourseCode}
                  onChange={(e) => {
                    setRequiredCourseCode(e.target.value);
                    if (prereqError) setPrereqError('');
                  }}
                  style={{ width: '100%', padding: '0.48rem' }}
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
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                  Min Grade
                </label>
                <select
                  value={minGrade}
                  onChange={(e) => setMinGrade(e.target.value)}
                  style={{ width: '100%', padding: '0.48rem' }}
                >
                  {MIN_GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: SDU.navy, marginBottom: 4 }}>
                  Link Type
                </label>
                <select
                  value={linkType}
                  onChange={(e) => setLinkType(e.target.value)}
                  style={{ width: '100%', padding: '0.48rem' }}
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

          {/* Interactive SVG DAG Visualization */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU.border}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.85rem',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', color: SDU.navy }}>
                  Interactive Prerequisite Dependency Graph (DAG)
                </h3>
                <div style={{ fontSize: '12px', color: SDU.subtext, marginTop: 2 }}>
                  Click any course node to highlight its full upstream & downstream dependency chain.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px', fontWeight: 700, color: SDU.blue }}>
                  <span style={{ width: 18, height: 3, backgroundColor: SDU.blue, display: 'inline-block' }} />
                  Prerequisite
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px', fontWeight: 700, color: SDU.green }}>
                  <span style={{ width: 18, height: 0, borderTop: `3px dashed ${SDU.green}`, display: 'inline-block' }} />
                  Corequisite
                </span>
              </div>
            </div>

            <form
              onSubmit={handleApplyGraphSearch}
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem', alignItems: 'center' }}
            >
              <input
                type="text"
                placeholder="Filter graph chain by course code or title (e.g. CS 201)..."
                value={graphSearch}
                onChange={(e) => setGraphSearch(e.target.value)}
                style={{ flex: '1 1 260px', maxWidth: 420 }}
              />
              <button type="submit" className="btn btn-primary btn-mini">
                Filter Graph
              </button>
              {(graphSearch || focusedGraphCode) && (
                <button
                  type="button"
                  className="btn btn-mini"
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
                <span
                  style={{
                    backgroundColor: '#EBF5FF',
                    color: SDU.navy,
                    border: `1px solid ${SDU.blue}`,
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                  }}
                >
                  Focused Chain: {focusedGraphCode}
                </span>
              )}
            </form>

            {loadingPrereqs ? (
              <p style={{ color: SDU.navy, fontWeight: 600 }}>Loading dependency graph...</p>
            ) : (
              <PrerequisiteDagSvg
                nodes={prereqData.nodes}
                edges={prereqData.edges}
                focusedCode={focusedGraphCode}
                onSelectNode={setFocusedGraphCode}
              />
            )}
          </div>

          {/* Prerequisite Links Table */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: `1px solid ${SDU.border}`,
              borderRadius: 8,
              padding: '1rem 1.15rem',
            }}
          >
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '16px', color: SDU.navy }}>
              Defined Prerequisite & Corequisite Links ({prereqData.links.length})
            </h3>

            <div style={{ overflowX: 'auto' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Target Course</th>
                    <th>Required Course</th>
                    <th>Type</th>
                    <th>Min Grade</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {prereqData.links.length === 0 && (
                    <tr>
                      <td colSpan="5" className="c" style={{ padding: '1.2rem', color: SDU.navy, fontWeight: 600 }}>
                        No prerequisite rules found.
                      </td>
                    </tr>
                  )}
                  {prereqData.links.map((link) => {
                    const isCoreq = link.type === 'corequisite';
                    return (
                      <tr key={`${link.courseCode}->${link.prereqCode}`}>
                        <td>
                          <b className="code" style={{ color: SDU.navy }}>{link.courseCode}</b>{' '}
                          <span style={{ fontSize: '13px', color: SDU.text }}>{link.courseName}</span>
                        </td>
                        <td>
                          <b className="code" style={{ color: SDU.navy }}>{link.prereqCode}</b>{' '}
                          <span style={{ fontSize: '13px', color: SDU.text }}>{link.prereqName}</span>
                        </td>
                        <td>
                          <span
                            style={{
                              backgroundColor: isCoreq ? '#E6F7EF' : '#EBF5FF',
                              color: isCoreq ? SDU.green : SDU.blue,
                              border: `1px solid ${isCoreq ? SDU.green : SDU.blue}`,
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              textTransform: 'capitalize',
                            }}
                          >
                            {link.type}
                          </span>
                        </td>
                        <td>
                          <span
                            style={{
                              backgroundColor: SDU.navy,
                              color: '#FFFFFF',
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 6,
                            }}
                          >
                            {link.minGrade}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <button
                              type="button"
                              className="btn btn-mini"
                              onClick={() => setFocusedGraphCode(link.courseCode)}
                            >
                              Highlight
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-mini"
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
          </div>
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
