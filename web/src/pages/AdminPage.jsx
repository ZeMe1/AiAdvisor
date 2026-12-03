import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useToast } from '../shared/ui/Toast.jsx';

const AdminUsersTab = lazy(() => import('../components/admin/AdminUsersTab.jsx'));
const AdminGroupsTab = lazy(() => import('../components/admin/AdminGroupsTab.jsx'));
const AdminCurriculumsTab = lazy(() => import('../components/admin/AdminCurriculumsTab.jsx'));
const AdminCoursesPrereqsTab = lazy(() => import('../components/AdminCoursesPrereqsTab.jsx'));
const AdminRecEngineTab = lazy(() => import('../components/admin/AdminRecEngineTab.jsx'));
const AdminGuardrailsTab = lazy(() => import('../components/admin/AdminGuardrailsTab.jsx'));
const AdminAssistantLogsTab = lazy(() => import('../components/admin/AdminAssistantLogsTab.jsx'));
const AdminAnalyticsTab = lazy(() => import('../components/AdminAnalyticsTab.jsx'));
const AdminReportsAuditTab = lazy(() => import('../components/AdminReportsAuditTab.jsx'));

const VALID_TABS = new Set([
  'users',
  'groups',
  'curriculums',
  'courses',
  'recommendations',
  'guardrails',
  'logs',
  'analytics',
  'reports',
]);

export default function AdminPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { profile } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab') || 'users';
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'users';

  const [preselectedReportGroupId, setPreselectedReportGroupId] = useState(null);
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);

  const loadUsers = useCallback(async () => {
    try {
      setLoadingUsers(true);
      const data = await api.adminGetUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error('Failed to load users: ' + err.message);
    } finally {
      setLoadingUsers(false);
    }
  }, [toast]);

  useEffect(() => {
    if (profile && profile.role !== 'Administrator') return;
    loadUsers();
  }, [profile, loadUsers]);

  const handleOpenGroupReport = useCallback(
    (groupId) => {
      setPreselectedReportGroupId(groupId);
      setSearchParams({ tab: 'reports' });
    },
    [setSearchParams]
  );

  if (profile && profile.role !== 'Administrator') {
    return (
      <div className="stack-v">
        <div className="page-head" style={{ marginBottom: 0 }}>
          <h1 className="t-page">Access Restricted</h1>
        </div>
        <section className="card">
          <div
            className="card-body"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                Administrator privileges are required to view this console.
              </div>
              <div className="t-meta">
                Please contact the SDU Registrar Office if you need administrative access.
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
              Return to Schedule Planner
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <section className="card">
          <div className="card-body">
            <span className="t-meta">Loading console module…</span>
          </div>
        </section>
      }
    >
      {activeTab === 'users' && (
        <AdminUsersTab
          users={users}
          setUsers={setUsers}
          loadingUsers={loadingUsers}
          currentAdminUsername={profile?.username}
        />
      )}

      {activeTab === 'groups' && (
        <AdminGroupsTab users={users} onOpenGroupReport={handleOpenGroupReport} />
      )}

      {activeTab === 'curriculums' && <AdminCurriculumsTab users={users} />}

      {activeTab === 'courses' && <AdminCoursesPrereqsTab />}

      {activeTab === 'recommendations' && <AdminRecEngineTab />}

      {activeTab === 'guardrails' && <AdminGuardrailsTab />}

      {activeTab === 'logs' && <AdminAssistantLogsTab />}

      {activeTab === 'analytics' && (
        <AdminAnalyticsTab onOpenGroupReport={handleOpenGroupReport} />
      )}

      {activeTab === 'reports' && (
        <AdminReportsAuditTab initialGroupId={preselectedReportGroupId} />
      )}
    </Suspense>
  );
}
