import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import { TableSkeleton } from '../../shared/ui/Skeleton.jsx';
import ModalPortal from '../../shared/ui/ModalPortal.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';
import { clearRecommendationsCache } from '../../pages/RecommendationsPage.jsx';

export default function AdminCurriculumsTab({ users }) {
  const toast = useToast();

  const [curriculums, setCurriculums] = useState([]);
  const [loadingCurriculums, setLoadingCurriculums] = useState(true);
  const [curriculumSearch, setCurriculumSearch] = useState('');

  // Import Curriculum Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importProgram, setImportProgram] = useState('Information Systems');
  const [importYear, setImportYear] = useState(new Date().getFullYear());
  const [importTitle, setImportTitle] = useState('Information Systems 2026');
  const [importFileBase64, setImportFileBase64] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importError, setImportError] = useState('');
  const [savingCurriculum, setSavingCurriculum] = useState(false);

  // View Curriculum Structure Modal
  const [viewCurriculum, setViewCurriculum] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Assign Students Modal
  const [selectedCurriculumForStudents, setSelectedCurriculumForStudents] = useState(null);
  const [curriculumStudents, setCurriculumStudents] = useState([]);
  const [loadingCurriculumStudents, setLoadingCurriculumStudents] = useState(false);
  const [curriculumStudentInput, setCurriculumStudentInput] = useState('');
  const [curriculumAssignError, setCurriculumAssignError] = useState('');
  const [assigningCurriculumStudent, setAssigningCurriculumStudent] = useState(false);
  const [showCurriculumHints, setShowCurriculumHints] = useState(false);

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    isDanger: false,
    onConfirm: () => {},
  });

  const loadCurriculums = useCallback(async () => {
    try {
      setLoadingCurriculums(true);
      const data = await api.adminGetCurriculums();
      setCurriculums(Array.isArray(data) ? data : []);
    } catch (e) {
      toast.error('Failed to load curriculums: ' + e.message);
    } finally {
      setLoadingCurriculums(false);
    }
  }, [toast]);

  useEffect(() => {
    loadCurriculums();
  }, [loadCurriculums]);

  const studentCandidates = useMemo(
    () => users.filter((u) => !u.is_blocked && (u.role === 'Student' || !u.role)),
    [users]
  );

  const curriculumStudentHints = useMemo(() => {
    const q = curriculumStudentInput.trim().toLowerCase();
    if (!q) return [];
    return studentCandidates.filter(
      (s) =>
        !curriculumStudents.some((m) => m.username === s.username) &&
        (s.username.toLowerCase().includes(q) ||
          (s.display_name && s.display_name.toLowerCase().includes(q)))
    );
  }, [studentCandidates, curriculumStudentInput, curriculumStudents]);

  const filteredCurriculums = useMemo(() => {
    if (!curriculumSearch.trim()) return curriculums;
    const lower = curriculumSearch.toLowerCase();
    return curriculums.filter(
      (c) =>
        c.program.toLowerCase().includes(lower) ||
        c.version_title.toLowerCase().includes(lower) ||
        String(c.academic_year).includes(lower)
    );
  }, [curriculums, curriculumSearch]);

  const handleDownloadTemplate = () => {
    const sampleCsv = `Semester,Course Code,Course Name,ECTS,Type
1,CSS 105,Fundamentals of Programming,5,Mandatory
1,MAT 137,Mathematics 1,5,Mandatory
1,MDE 162,Academic English 1,3,Mandatory
2,CSS 108,Programming Technologies,5,Mandatory
2,MAT 138,Mathematics 2,5,Mandatory
2,MDE 171,Academic English 2,3,Mandatory
3,CSS 215,Data Structures & Algorithms,5,Mandatory
3,CSS 216,Mobile Application Development,5,Mandatory
4,CSS 305,Database Systems,5,Mandatory
4,INF 318,Computer Networks,5,Mandatory
5,INF 376,Information Security,5,Mandatory
5,CSS 311,Operating Systems,5,Mandatory
6,CSS 320,Software Engineering,5,Mandatory
6,INF 451,Cloud Computing & DevOps,5,Mandatory
7,CSS 405,Artificial Intelligence,5,Major Elective
8,HIST 101,History of Kazakhstan,5,General Elective
`;
    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curriculum_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileSelected = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setImportFileName(file.name);
    setImportError('');
    setLoadingPreview(true);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const base64 = event.target.result;
        setImportFileBase64(base64);

        const preview = await api.adminPreviewCurriculum({
          fileBase64: base64,
          fileName: file.name,
        });
        setPreviewData(preview);
      } catch (err) {
        setImportError(err.message);
        setPreviewData(null);
        toast.error('Failed to parse curriculum file: ' + err.message);
      } finally {
        setLoadingPreview(false);
      }
    };
    reader.onerror = () => {
      setImportError('Failed to read file');
      setLoadingPreview(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCurriculum = async (isPublished) => {
    if (!importProgram.trim()) {
      toast.error('Program name is required');
      return;
    }
    if (!importFileBase64) {
      toast.error('Please upload an XLSX or CSV curriculum file');
      return;
    }
    if (isPublished && previewData && !previewData.is_valid) {
      toast.error('Cannot publish curriculum with unmapped course codes');
      return;
    }

    setSavingCurriculum(true);
    setImportError('');
    try {
      await api.adminImportCurriculum({
        program: importProgram.trim(),
        academic_year: Number(importYear) || new Date().getFullYear(),
        version_title: importTitle.trim() || `${importProgram.trim()} ${importYear}`,
        is_published: isPublished,
        fileBase64: importFileBase64,
        fileName: importFileName,
      });

      clearRecommendationsCache?.();
      toast.success(
        isPublished ? 'Curriculum imported and published' : 'Curriculum saved as draft'
      );
      setShowImportModal(false);
      setPreviewData(null);
      setImportFileBase64('');
      setImportFileName('');
      loadCurriculums();
    } catch (e) {
      setImportError(e.message);
      toast.error('Failed to import curriculum: ' + e.message);
    } finally {
      setSavingCurriculum(false);
    }
  };

  const handleTogglePublishPrompt = (curr) => {
    const willPublish = !curr.is_published;
    setModalConfig({
      isOpen: true,
      title: willPublish ? 'Publish Curriculum' : 'Unpublish Curriculum',
      message: willPublish
        ? `Publish "${curr.version_title}"? Students in ${curr.program} will immediately see this roadmap.`
        : `Unpublish "${curr.version_title}"?`,
      confirmText: willPublish ? 'Publish' : 'Unpublish',
      isDanger: !willPublish,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.adminSetCurriculumPublished(curr.id, willPublish);
          clearRecommendationsCache?.();
          toast.success(
            `Curriculum "${curr.version_title}" ${willPublish ? 'published' : 'unpublished'}`
          );
          loadCurriculums();
        } catch (e) {
          toast.error('Action failed: ' + e.message);
        }
      },
    });
  };

  const handleDeleteCurriculumPrompt = (curr) => {
    setModalConfig({
      isOpen: true,
      title: 'Delete Curriculum',
      message: `Are you sure you want to delete curriculum "${curr.version_title}"? This action cannot be undone.`,
      confirmText: 'Delete Curriculum',
      isDanger: true,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.adminDeleteCurriculum(curr.id);
          clearRecommendationsCache?.();
          toast.success(`Curriculum "${curr.version_title}" deleted`);
          setCurriculums((prev) => prev.filter((c) => c.id !== curr.id));
        } catch (e) {
          toast.error('Failed to delete curriculum: ' + e.message);
        }
      },
    });
  };

  const handleViewCurriculumDetails = async (curr) => {
    setLoadingDetails(true);
    setViewCurriculum(curr);
    try {
      const details = await api.adminGetCurriculumDetails(curr.id);
      setViewCurriculum(details);
    } catch (e) {
      toast.error('Failed to load curriculum details: ' + e.message);
    } finally {
      setLoadingDetails(false);
    }
  };

  const openCurriculumStudentsModal = async (curr) => {
    setSelectedCurriculumForStudents(curr);
    setCurriculumStudentInput('');
    setCurriculumAssignError('');
    setLoadingCurriculumStudents(true);
    try {
      const members = await api.adminGetCurriculumStudents(curr.id);
      setCurriculumStudents(members);
    } catch (e) {
      toast.error('Failed to load students: ' + e.message);
    } finally {
      setLoadingCurriculumStudents(false);
    }
  };

  const handleAssignCurriculumStudent = async (e) => {
    e.preventDefault();
    const username = curriculumStudentInput.trim();
    if (!username || !selectedCurriculumForStudents) return;

    setAssigningCurriculumStudent(true);
    setCurriculumAssignError('');
    try {
      const updated = await api.adminAssignCurriculumStudent(
        selectedCurriculumForStudents.id,
        username
      );
      setCurriculumStudents(updated);
      setCurriculums((prev) =>
        prev.map((c) =>
          c.id === selectedCurriculumForStudents.id ? { ...c, student_count: updated.length } : c
        )
      );
      setCurriculumStudentInput('');
      clearRecommendationsCache?.();
      toast.success(`Student ${username} assigned to ${selectedCurriculumForStudents.version_title}`);
    } catch (e) {
      setCurriculumAssignError(e.message);
      toast.error('Failed to assign student: ' + e.message);
    } finally {
      setAssigningCurriculumStudent(false);
    }
  };

  const handleRemoveCurriculumStudentPrompt = (username) => {
    if (!selectedCurriculumForStudents) return;
    setModalConfig({
      isOpen: true,
      title: 'Remove Student from Curriculum',
      message: `Unassign student ${username} from ${selectedCurriculumForStudents.version_title}?`,
      confirmText: 'Unassign Student',
      isDanger: true,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const updated = await api.adminRemoveCurriculumStudent(
            selectedCurriculumForStudents.id,
            username
          );
          setCurriculumStudents(updated);
          setCurriculums((prev) =>
            prev.map((c) =>
              c.id === selectedCurriculumForStudents.id
                ? { ...c, student_count: updated.length }
                : c
            )
          );
          clearRecommendationsCache?.();
          toast.success(`Student ${username} unassigned from curriculum`);
        } catch (e) {
          toast.error('Failed to unassign student: ' + e.message);
        }
      },
    });
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Program Curriculums</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Import XLSX/CSV degree curriculums, publish versions, and assign student cohorts
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="inp"
            style={{ width: 260 }}
            placeholder="Search program, version, or year..."
            value={curriculumSearch}
            onChange={(e) => setCurriculumSearch(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setImportError('');
              setPreviewData(null);
              setImportFileBase64('');
              setImportFileName('');
              setShowImportModal(true);
            }}
          >
            + Import Curriculum (XLSX / CSV)
          </button>
        </div>
      </div>

      <section className="card">
        {loadingCurriculums ? (
          <div className="card-body">
            <TableSkeleton rows={5} columns={6} />
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Program</th>
                  <th>Version Title</th>
                  <th style={{ width: 85 }}>Year</th>
                  <th>Courses / Semesters</th>
                  <th style={{ width: 195 }}>Assigned Students</th>
                  <th style={{ width: 110 }}>Status</th>
                  <th style={{ width: 230, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCurriculums.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="t-meta" style={{ textAlign: 'center', padding: 24 }}>
                      No program curriculums found. Click "+ Import Curriculum" to upload one.
                    </td>
                  </tr>
                ) : (
                  filteredCurriculums.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 500 }}>{c.program}</td>
                      <td style={{ fontWeight: 500, color: 'var(--accent)' }}>
                        {c.version_title}
                      </td>
                      <td className="t-meta">{c.academic_year}</td>
                      <td className="t-meta">
                        {c.course_count} courses ({c.max_semester} semesters)
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="pill pill-neutral">
                            {c.student_count || 0} students
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openCurriculumStudentsModal(c)}
                          >
                            + Assign
                          </button>
                        </div>
                      </td>
                      <td>
                        {c.is_published ? (
                          <span className="pill pill-ok">Published</span>
                        ) : (
                          <span className="pill pill-neutral">Draft</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleViewCurriculumDetails(c)}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${c.is_published ? '' : 'btn-primary'}`}
                            onClick={() => handleTogglePublishPrompt(c)}
                          >
                            {c.is_published ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => handleDeleteCurriculumPrompt(c)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal: Import & Preview Curriculum */}
      {showImportModal && (
        <ModalPortal>
        <div
          className="modal-backdrop"
          onClick={() => !savingCurriculum && setShowImportModal(false)}
        >
          <div
            className="modal-card modal-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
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
                <h3 className="t-section">Import Program Curriculum (.xlsx / .csv)</h3>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Validates all course codes against the catalog before publishing
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleDownloadTemplate}
              >
                Download CSV Template
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
                <div>
                  <label className="t-label">Program / Major</label>
                  <input
                    className="inp"
                    required
                    value={importProgram}
                    onChange={(e) => {
                      setImportProgram(e.target.value);
                      setImportTitle(`${e.target.value} ${importYear}`);
                    }}
                    placeholder="Information Systems"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="t-label">Admission Year</label>
                  <input
                    className="inp"
                    type="number"
                    required
                    value={importYear}
                    onChange={(e) => {
                      setImportYear(e.target.value);
                      setImportTitle(`${importProgram} ${e.target.value}`);
                    }}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div>
                <label className="t-label">Version Title</label>
                <input
                  className="inp"
                  required
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder="Information Systems 2026"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label className="t-label">Curriculum File (.xlsx, .xls, .csv)</label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileSelected}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 7,
                    background: 'var(--bg-subtle)',
                  }}
                />
                {importFileName && (
                  <div className="t-meta" style={{ marginTop: 4 }}>
                    Selected file: <strong>{importFileName}</strong>
                  </div>
                )}
              </div>

              {loadingPreview && (
                <div className="t-meta">Parsing and validating curriculum file…</div>
              )}

              {importError && (
                <div className="alert alert-err">
                  <span>{importError}</span>
                </div>
              )}

              {previewData && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {previewData.is_valid ? (
                    <div className="alert alert-ok">
                      <span>
                        All {previewData.total_courses} course codes mapped to catalog (
                        {previewData.total_ects} ECTS across {previewData.semesters.length}{' '}
                        semesters).
                      </span>
                    </div>
                  ) : (
                    <div className="alert alert-err">
                      <span>
                        Unmapped course codes: <strong>{previewData.unmapped_codes.join(', ')}</strong>. Add them to Courses & Prereqs before publishing, or save as Draft.
                      </span>
                    </div>
                  )}

                  <div className="tbl-wrap" style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Semester</th>
                          <th>Courses</th>
                          <th>ECTS Sum</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewData.semesters.map((s) => (
                          <tr key={s.semester}>
                            <td style={{ fontWeight: 500 }}>Semester {s.semester}</td>
                            <td>{s.course_count} courses</td>
                            <td>{s.ects_sum} ECTS</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={savingCurriculum}
                  onClick={() => setShowImportModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={savingCurriculum || !importFileBase64}
                  onClick={() => handleSaveCurriculum(false)}
                >
                  {savingCurriculum ? 'Saving…' : 'Save as Draft'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    savingCurriculum || !importFileBase64 || (previewData && !previewData.is_valid)
                  }
                  onClick={() => handleSaveCurriculum(true)}
                >
                  {savingCurriculum ? 'Saving…' : 'Save & Publish'}
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Modal: View Curriculum Structure */}
      {viewCurriculum && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => setViewCurriculum(null)}>
          <div
            className="modal-card modal-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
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
                <h3 className="t-section">{viewCurriculum.version_title}</h3>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  Program: <strong>{viewCurriculum.program}</strong> · Year:{' '}
                  <strong>{viewCurriculum.academic_year}</strong>
                </div>
              </div>
              {viewCurriculum.is_published ? (
                <span className="pill pill-ok">Published</span>
              ) : (
                <span className="pill pill-neutral">Draft</span>
              )}
            </div>

            {loadingDetails ? (
              <div className="t-meta">Loading curriculum details…</div>
            ) : !viewCurriculum.semesters || viewCurriculum.semesters.length === 0 ? (
              <div className="t-meta">No courses found in this curriculum.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {viewCurriculum.semesters.map((s) => (
                  <div
                    key={s.no}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 14px',
                        background: 'var(--bg-subtle)',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>Semester {s.no}</span>
                      <span className="t-meta">
                        {s.courses.length} courses ·{' '}
                        {s.courses.reduce((sum, c) => sum + (Number(c.ects) || 0), 0)} ECTS
                      </span>
                    </div>
                    <div className="tbl-wrap">
                      <table className="tbl">
                        <thead>
                          <tr>
                            <th style={{ width: 120 }}>Code</th>
                            <th>Course Name</th>
                            <th style={{ width: 80 }}>ECTS</th>
                            <th style={{ width: 140 }}>Type</th>
                          </tr>
                        </thead>
                        <tbody>
                          {s.courses.map((c) => (
                            <tr key={c.id || c.course_code}>
                              <td style={{ fontWeight: 500, color: 'var(--accent)' }}>
                                {c.course_code}
                              </td>
                              <td>{c.course_name}</td>
                              <td>{c.ects}</td>
                              <td className="t-meta">{c.course_type}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setViewCurriculum(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Modal: Assign Students to Curriculum */}
      {selectedCurriculumForStudents && (
        <ModalPortal>
        <div
          className="modal-backdrop"
          onClick={() => setSelectedCurriculumForStudents(null)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 580 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="t-section" style={{ marginBottom: 4 }}>
              Assign Students to Curriculum
            </h3>
            <div className="t-meta" style={{ marginBottom: 14 }}>
              Assigned students see <strong>{selectedCurriculumForStudents.version_title}</strong> ({selectedCurriculumForStudents.program}) on their schedule and roadmap.
            </div>

            <form
              onSubmit={handleAssignCurriculumStudent}
              style={{ display: 'flex', gap: 8, marginBottom: 12 }}
            >
              <div style={{ position: 'relative', flex: 1 }}>
                <input
                  className="inp"
                  required
                  placeholder="Enter student username (e.g. 240103191)..."
                  value={curriculumStudentInput}
                  onChange={(e) => {
                    setCurriculumStudentInput(e.target.value);
                    setShowCurriculumHints(true);
                    setCurriculumAssignError('');
                  }}
                  onFocus={() => setShowCurriculumHints(true)}
                  onBlur={() => setTimeout(() => setShowCurriculumHints(false), 180)}
                  style={{ width: '100%' }}
                />

                {showCurriculumHints && curriculumStudentHints.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 4px)',
                      left: 0,
                      right: 0,
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.12)',
                      maxHeight: 180,
                      overflowY: 'auto',
                      zIndex: 130,
                    }}
                  >
                    {curriculumStudentHints.map((s) => (
                      <div
                        key={s.username}
                        onMouseDown={() => {
                          setCurriculumStudentInput(s.username);
                          setShowCurriculumHints(false);
                        }}
                        style={{
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 500, color: 'var(--accent)' }}>
                            {s.username}
                          </span>
                          {s.display_name && (
                            <span style={{ marginLeft: 8 }}>{s.display_name}</span>
                          )}
                        </div>
                        <span className="pill pill-ok">Student</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={assigningCurriculumStudent || !curriculumStudentInput.trim()}
              >
                {assigningCurriculumStudent ? 'Assigning…' : 'Assign Student'}
              </button>
            </form>

            {curriculumAssignError && (
              <div className="alert alert-err" style={{ marginBottom: 12 }}>
                <span>{curriculumAssignError}</span>
              </div>
            )}

            {loadingCurriculumStudents ? (
              <div className="t-meta">Loading assigned students…</div>
            ) : curriculumStudents.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  textAlign: 'center',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                }}
              >
                <span className="t-meta">
                  No students directly assigned to {selectedCurriculumForStudents.version_title} yet.
                </span>
              </div>
            ) : (
              <div className="tbl-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Student Login</th>
                      <th>Display Name</th>
                      <th>Assigned Date</th>
                      <th style={{ width: 95, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {curriculumStudents.map((m) => (
                      <tr key={m.username}>
                        <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{m.username}</td>
                        <td>{m.display_name || <span className="t-meta">—</span>}</td>
                        <td className="t-meta">
                          {m.assigned_at
                            ? new Date(m.assigned_at).toLocaleDateString('en-US', {
                                month: 'short',
                                day: '2-digit',
                                year: 'numeric',
                              })
                            : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => handleRemoveCurriculumStudentPrompt(m.username)}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setSelectedCurriculumForStudents(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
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
