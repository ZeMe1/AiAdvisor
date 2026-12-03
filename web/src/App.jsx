import React, { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/authStore.js';
import { ToastProvider } from './shared/ui/Toast.jsx';
import Navbar from './shared/ui/Navbar.jsx';

import Login from './components/Login.jsx';
import TwoFa from './components/TwoFa.jsx';
import AiAssistantChat from './components/AiAssistantChat.jsx';

const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const CoursePage = lazy(() => import('./pages/CoursePage.jsx'));
const ElectivesPage = lazy(() => import('./pages/ElectivesPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const AdminPage = lazy(() => import('./pages/AdminPage.jsx'));
const RoadmapPage = lazy(() => import('./pages/RoadmapPage.jsx'));
const RecommendationsPage = lazy(() => import('./pages/RecommendationsPage.jsx'));
const SimulationPage = lazy(() => import('./pages/SimulationPage.jsx'));
const MessagesPage = lazy(() => import('./pages/MessagesPage.jsx'));
const ProgressPage = lazy(() => import('./pages/ProgressPage.jsx'));

export default function App() {
  const { stage, loginNotice, error, setError, checkAuth, login, submit2fa } = useAuthStore();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  if (stage === 'boot') {
    return <div className="boot">Loading…</div>;
  }

  if (stage === 'login') {
    return <Login onLogin={login} notice={loginNotice} />;
  }

  if (stage === '2fa') {
    return <TwoFa onSubmit={submit2fa} />;
  }

  return (
    <ToastProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Navbar />
          <div className="app-workspace">
            {error && (
              <div
                className="alert alert-err"
                style={{ marginBottom: 16, cursor: 'pointer' }}
                onClick={() => setError(null)}
              >
                <span>{error}</span>
                <span>✕</span>
              </div>
            )}
            <Suspense
              fallback={
                <section className="card">
                  <div className="card-body">
                    <span className="t-meta">Loading workspace…</span>
                  </div>
                </section>
              }
            >
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/transcript" element={<ProgressPage initialSection="transcript" />} />
                <Route path="/recommendations" element={<RecommendationsPage />} />
                <Route path="/roadmap" element={<RoadmapPage />} />
                <Route path="/simulation" element={<SimulationPage />} />
                <Route path="/courses/:code" element={<CoursePage />} />
                <Route path="/electives/:code" element={<ElectivesPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </div>
          <AiAssistantChat />
        </div>
      </BrowserRouter>
    </ToastProvider>
  );
}
