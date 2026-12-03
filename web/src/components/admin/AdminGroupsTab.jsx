import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import { TableSkeleton } from '../../shared/ui/Skeleton.jsx';
import ModalPortal from '../../shared/ui/ModalPortal.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';

export default function AdminGroupsTab({ users, onOpenGroupReport }) {
  const toast = useToast();

  const [groups, setGroups] = useState([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [loadingGroups, setLoadingGroups] = useState(true);

  // Create Group Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupProgram, setNewGroupProgram] = useState('Information Systems');
  const [newGroupYear, setNewGroupYear] = useState(1);
  const [newGroupAdvisor, setNewGroupAdvisor] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Manage Students Modal
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [studentInput, setStudentInput] = useState('');
  const [enrollError, setEnrollError] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [showGroupHints, setShowGroupHints] = useState(false);

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    isDanger: false,
    onConfirm: () => {},
  });

  const loadGroups = useCallback(async () => {
    try {
      setLoadingGroups(true);
      const data = await api.adminGetGroups();
      setGroups(Array.isArray(data) ? data : []);
    } catch (e) {
      toast.error('Failed to load groups: ' + e.message);
    } finally {
      setLoadingGroups(false);
    }
  }, [toast]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const advisorCandidates = useMemo(
    () => users.filter((u) => !u.is_blocked && u.role === 'Advisor'),
    [users]
  );

  const studentCandidates = useMemo(
    () => users.filter((u) => !u.is_blocked && (u.role === 'Student' || !u.role)),
    [users]
  );

  const groupStudentHints = useMemo(() => {
    const q = studentInput.trim().toLowerCase();
    if (!q) return [];
    return studentCandidates.filter(
      (s) =>
        !groupMembers.some((m) => m.username === s.username) &&
        (s.username.toLowerCase().includes(q) ||
          (s.display_name && s.display_name.toLowerCase().includes(q)))
    );
  }, [studentCandidates, studentInput, groupMembers]);

  const filteredGroups = useMemo(() => {
    if (!groupSearch.trim()) return groups;
    const lower = groupSearch.toLowerCase();
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(lower) ||
        g.program.toLowerCase().includes(lower) ||
        (g.advisor_username && g.advisor_username.toLowerCase().includes(lower)) ||
        (g.advisor_display_name && g.advisor_display_name.toLowerCase().includes(lower))
    );
  }, [groups, groupSearch]);

  const handleAssignAdvisorPrompt = (group, newAdvisorUsername) => {
    const targetAdvisor = users.find((u) => u.username === newAdvisorUsername);
    const advisorLabel = targetAdvisor
      ? targetAdvisor.display_name || targetAdvisor.username
      : newAdvisorUsername || 'Unassigned';

    setModalConfig({
      isOpen: true,
      title: 'Assign Academic Advisor',
      message: newAdvisorUsername
        ? `Assign advisor ${advisorLabel} to group ${group.name}?`
        : `Remove assigned advisor from group ${group.name}?`,
      confirmText: 'Save Assignment',
      isDanger: false,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const updated = await api.adminAssignAdvisor(group.id, newAdvisorUsername || null);
          setGroups((prev) => prev.map((g) => (g.id === group.id ? { ...g, ...updated } : g)));
          toast.success(`Advisor updated for group ${group.name}`);
        } catch (e) {
          toast.error('Failed to assign advisor: ' + e.message);
        }
      },
    });
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      toast.warn('Group name cannot be empty');
      return;
    }
    setCreatingGroup(true);
    try {
      const created = await api.adminCreateGroup({
        name: newGroupName.trim(),
        program: newGroupProgram.trim(),
        study_year: Number(newGroupYear),
        advisor_username: newGroupAdvisor || null,
      });
      toast.success(`Group ${created.name} created`);
      setShowCreateModal(false);
      setNewGroupName('');
      setNewGroupAdvisor('');
      loadGroups();
    } catch (e) {
      toast.error('Failed to create group: ' + e.message);
    } finally {
      setCreatingGroup(false);
    }
  };

  const openStudentsModal = async (group) => {
    setSelectedGroup(group);
    setStudentInput('');
    setEnrollError('');
    setLoadingMembers(true);
    try {
      const members = await api.adminGetGroupMembers(group.id);
      setGroupMembers(members);
    } catch (e) {
      toast.error('Failed to load group members: ' + e.message);
      setGroupMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleEnrollStudent = async (e) => {
    e.preventDefault();
    const username = studentInput.trim();
    if (!username || !selectedGroup) return;

    setEnrolling(true);
    setEnrollError('');
    try {
      const updatedMembers = await api.adminEnrollStudent(selectedGroup.id, username);
      setGroupMembers(updatedMembers);
      setStudentInput('');
      setGroups((prev) =>
        prev.map((g) =>
          g.id === selectedGroup.id ? { ...g, member_count: updatedMembers.length } : g
        )
      );
      toast.success(`Student ${username} enrolled in ${selectedGroup.name}`);
    } catch (e) {
      setEnrollError(e.message);
      toast.error('Failed to add student: ' + e.message);
    } finally {
      setEnrolling(false);
    }
  };

  const handleRemoveStudentPrompt = (username) => {
    if (!selectedGroup) return;
    setModalConfig({
      isOpen: true,
      title: 'Remove Student from Group',
      message: `Are you sure you want to remove student ${username} from group ${selectedGroup.name}?`,
      confirmText: 'Remove Student',
      isDanger: true,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const updatedMembers = await api.adminRemoveStudent(selectedGroup.id, username);
          setGroupMembers(updatedMembers);
          setGroups((prev) =>
            prev.map((g) =>
              g.id === selectedGroup.id ? { ...g, member_count: updatedMembers.length } : g
            )
          );
          toast.success(`Student ${username} removed from ${selectedGroup.name}`);
        } catch (e) {
          toast.error('Failed to remove student: ' + e.message);
        }
      },
    });
  };

  const handleDeleteGroupPrompt = (group) => {
    setModalConfig({
      isOpen: true,
      title: 'Delete Group',
      message: `Are you sure you want to delete group "${group.name}"? Enrolled students will be unassigned from this group.`,
      confirmText: 'Delete Group',
      isDanger: true,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.adminDeleteGroup(group.id);
          toast.success(`Group "${group.name}" deleted`);
          setGroups((prev) => prev.filter((g) => g.id !== group.id));
        } catch (e) {
          toast.error('Failed to delete group: ' + e.message);
        }
      },
    });
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Groups & Advisors</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Manage academic cohorts, student enrollment, and advisor assignments
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="inp"
            style={{ width: 260 }}
            placeholder="Search groups, programs, or advisors..."
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreateModal(true)}
          >
            + Create Group
          </button>
        </div>
      </div>

      <section className="card">
        {loadingGroups ? (
          <div className="card-body">
            <TableSkeleton rows={5} columns={6} />
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Group Name</th>
                  <th>Program</th>
                  <th style={{ width: 105 }}>Study Year</th>
                  <th style={{ width: 130 }}>Students</th>
                  <th>Assigned Advisor</th>
                  <th style={{ width: 270, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="t-meta" style={{ textAlign: 'center', padding: 24 }}>
                      No student groups found.
                    </td>
                  </tr>
                ) : (
                  filteredGroups.map((g) => (
                    <tr key={g.id}>
                      <td style={{ fontWeight: 600, color: 'var(--accent)' }}>{g.name}</td>
                      <td>{g.program}</td>
                      <td className="t-meta">Year {g.study_year}</td>
                      <td>
                        <span className="pill pill-neutral">
                          {g.member_count || 0} students
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <select
                            className="sel"
                            value={g.advisor_username || ''}
                            onChange={(e) => handleAssignAdvisorPrompt(g, e.target.value)}
                            style={{ height: 28, fontSize: 12.5, minWidth: 195 }}
                          >
                            <option value="">-- No Advisor Assigned --</option>
                            {advisorCandidates.map((adv) => (
                              <option key={adv.username} value={adv.username}>
                                {adv.display_name || adv.username}
                              </option>
                            ))}
                          </select>
                          {g.advisor_username && (
                            <span className="pill pill-ok">Assigned</span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openStudentsModal(g)}
                          >
                            Manage Students
                          </button>
                          {onOpenGroupReport && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onOpenGroupReport(g.id)}
                            >
                              Export Report
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => handleDeleteGroupPrompt(g)}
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

      {/* Modal: Create Academic Group */}
      {showCreateModal && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => !creatingGroup && setShowCreateModal(false)}>
          <div
            className="modal-card"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="t-section" style={{ marginBottom: 14 }}>
              Create Academic Group
            </h3>

            <form
              onSubmit={handleCreateGroup}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label className="t-label">Group Name</label>
                <input
                  className="inp"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. IS-24-1"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label className="t-label">Study Program</label>
                <input
                  className="inp"
                  required
                  value={newGroupProgram}
                  onChange={(e) => setNewGroupProgram(e.target.value)}
                  placeholder="Information Systems"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label className="t-label">Study Year</label>
                <select
                  className="sel"
                  value={newGroupYear}
                  onChange={(e) => setNewGroupYear(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value={1}>Year 1 (Freshman)</option>
                  <option value={2}>Year 2 (Sophomore)</option>
                  <option value={3}>Year 3 (Junior)</option>
                  <option value={4}>Year 4 (Senior)</option>
                </select>
              </div>

              <div>
                <label className="t-label">Assign Academic Advisor (Advisor role only)</label>
                <select
                  className="sel"
                  value={newGroupAdvisor}
                  onChange={(e) => setNewGroupAdvisor(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="">-- No Advisor Assigned --</option>
                  {advisorCandidates.map((adv) => (
                    <option key={adv.username} value={adv.username}>
                      {adv.display_name || adv.username}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={creatingGroup}
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={creatingGroup}
                >
                  {creatingGroup ? 'Creating…' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Modal: Manage Group Students */}
      {selectedGroup && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => setSelectedGroup(null)}>
          <div
            className="modal-card"
            style={{ maxWidth: 580 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <h3 className="t-section">Group {selectedGroup.name} — Students</h3>
                <div className="t-meta" style={{ marginTop: 2 }}>
                  {selectedGroup.program} · Year {selectedGroup.study_year}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSelectedGroup(null)}
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleEnrollStudent}
              style={{ display: 'flex', gap: 8, marginBottom: 12 }}
            >
              <div style={{ position: 'relative', flex: 1 }}>
                <input
                  className="inp"
                  required
                  value={studentInput}
                  onChange={(e) => {
                    setStudentInput(e.target.value);
                    setShowGroupHints(true);
                    setEnrollError('');
                  }}
                  onFocus={() => setShowGroupHints(true)}
                  onBlur={() => setTimeout(() => setShowGroupHints(false), 180)}
                  placeholder="Enter student login (e.g. 240103191)..."
                  style={{ width: '100%' }}
                />

                {showGroupHints && groupStudentHints.length > 0 && (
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
                    {groupStudentHints.map((s) => (
                      <div
                        key={s.username}
                        onMouseDown={() => {
                          setStudentInput(s.username);
                          setShowGroupHints(false);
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
                disabled={enrolling || !studentInput.trim()}
              >
                {enrolling ? 'Adding…' : '+ Add Student'}
              </button>
            </form>

            {enrollError && (
              <div className="alert alert-err" style={{ marginBottom: 12 }}>
                <span>{enrollError}</span>
              </div>
            )}

            {loadingMembers ? (
              <div className="t-meta" style={{ padding: '12px 0' }}>
                Loading enrolled students…
              </div>
            ) : groupMembers.length === 0 ? (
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
                  No students enrolled in group {selectedGroup.name} yet.
                </span>
              </div>
            ) : (
              <div className="tbl-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Student Login</th>
                      <th>Display Name</th>
                      <th>Enrolled Date</th>
                      <th style={{ width: 95, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupMembers.map((m) => (
                      <tr key={m.username}>
                        <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{m.username}</td>
                        <td>{m.display_name || <span className="t-meta">—</span>}</td>
                        <td className="t-meta">
                          {m.enrolled_at
                            ? new Date(m.enrolled_at).toLocaleDateString('en-US', {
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
                            onClick={() => handleRemoveStudentPrompt(m.username)}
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
                onClick={() => setSelectedGroup(null)}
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
