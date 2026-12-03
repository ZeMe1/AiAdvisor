import React, { useState, useMemo } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../shared/ui/Toast.jsx';
import { TableSkeleton } from '../../shared/ui/Skeleton.jsx';
import ConfirmModal from '../../shared/ui/ConfirmModal.jsx';

export default function AdminUsersTab({
  users,
  setUsers,
  loadingUsers,
  currentAdminUsername,
}) {
  const toast = useToast();
  const [userSearch, setUserSearch] = useState('');
  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    isDanger: false,
    onConfirm: () => {},
  });

  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return users;
    const lower = userSearch.toLowerCase();
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(lower) ||
        (u.display_name && u.display_name.toLowerCase().includes(lower))
    );
  }, [users, userSearch]);

  const handleRoleChange = (username, newRole) => {
    if (currentAdminUsername && username === currentAdminUsername && newRole !== 'Administrator') {
      toast.warn('You cannot remove Administrator role from your own active account');
      return;
    }

    setModalConfig({
      isOpen: true,
      title: 'Change User Role',
      message: `Are you sure you want to change the role of ${username} to ${newRole}?`,
      confirmText: 'Change Role',
      isDanger: false,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const updated = await api.adminUpdateRole(username, newRole);
          setUsers((prev) =>
            prev.map((u) => (u.username === username ? { ...u, role: updated.role } : u))
          );
          toast.success(`Role of ${username} updated to ${newRole}`);
        } catch (e) {
          toast.error(e.message);
        }
      },
    });
  };

  const handleBlockToggle = (username, currentStatus) => {
    if (currentAdminUsername && username === currentAdminUsername && !currentStatus) {
      toast.warn('You cannot block your own active account');
      return;
    }

    const action = currentStatus ? 'unblock' : 'block';
    setModalConfig({
      isOpen: true,
      title: currentStatus ? 'Unblock User' : 'Block User',
      message: `Are you sure you want to ${action} user ${username}? Active sessions will be revoked when blocking.`,
      confirmText: currentStatus ? 'Unblock' : 'Block',
      isDanger: !currentStatus,
      onConfirm: async () => {
        setModalConfig((prev) => ({ ...prev, isOpen: false }));
        try {
          const updated = await api.adminBlockUser(username, !currentStatus);
          setUsers((prev) =>
            prev.map((u) =>
              u.username === username ? { ...u, is_blocked: updated.is_blocked } : u
            )
          );
          toast.success(
            `User ${username} ${currentStatus ? 'unblocked' : 'blocked'}`
          );
        } catch (e) {
          toast.error(e.message);
        }
      },
    });
  };

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">Users Management</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Manage SDU accounts, role assignments, and platform access status
          </div>
        </div>

        <input
          className="inp"
          style={{ width: 300, maxWidth: '100%' }}
          placeholder="Search username or display name..."
          value={userSearch}
          onChange={(e) => setUserSearch(e.target.value)}
        />
      </div>

      <section className="card">
        {loadingUsers ? (
          <div className="card-body">
            <TableSkeleton rows={6} columns={6} />
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Display Name</th>
                  <th>Registration Date</th>
                  <th style={{ width: 175 }}>Role</th>
                  <th style={{ width: 115 }}>Status</th>
                  <th style={{ width: 115, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="t-meta" style={{ textAlign: 'center', padding: 24 }}>
                      No users found matching your search.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf =
                      currentAdminUsername &&
                      u.username.toLowerCase() === currentAdminUsername.toLowerCase();
                    return (
                      <tr key={u.id} style={{ opacity: u.is_blocked ? 0.68 : 1 }}>
                        <td style={{ fontWeight: 500, color: 'var(--accent)' }}>{u.username}</td>
                        <td>{u.display_name || <span className="t-meta">—</span>}</td>
                        <td className="t-meta">
                          {u.created_at
                            ? new Date(u.created_at).toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: '2-digit',
                              })
                            : '—'}
                        </td>
                        <td>
                          <select
                            className="sel"
                            value={u.role}
                            disabled={Boolean(isSelf)}
                            title={isSelf ? 'Cannot modify your own role' : undefined}
                            onChange={(e) => handleRoleChange(u.username, e.target.value)}
                            style={{ height: 28, fontSize: 12.5, width: '100%' }}
                          >
                            <option value="Student">Student</option>
                            <option value="Advisor">Advisor</option>
                            <option value="Administrator">Administrator</option>
                          </select>
                        </td>
                        <td>
                          {u.is_blocked ? (
                            <span className="pill pill-err">Blocked</span>
                          ) : (
                            <span className="pill pill-ok">Active</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${u.is_blocked ? '' : 'btn-danger'}`}
                            disabled={Boolean(isSelf)}
                            title={isSelf ? 'Cannot block your own account' : undefined}
                            onClick={() => handleBlockToggle(u.username, u.is_blocked)}
                          >
                            {u.is_blocked ? 'Unblock' : 'Block'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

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
