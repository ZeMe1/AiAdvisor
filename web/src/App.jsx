import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/authStore.js';
import { ToastProvider } from './shared/ui/Toast.jsx';
import Navbar from './shared/ui/Navbar.jsx';

import Login from './components/Login.jsx';
import TwoFa from './components/TwoFa.jsx';
import HomePage from './pages/HomePage.jsx';
import CoursePage from './pages/CoursePage.jsx';
import ElectivesPage from './pages/ElectivesPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import RoadmapPage from './pages/RoadmapPage.jsx';
import RecommendationsPage from './pages/RecommendationsPage.jsx';
import SimulationPage from './pages/SimulationPage.jsx';
import MessagesPage from './pages/MessagesPage.jsx';
import ProgressPage from './pages/ProgressPage.jsx';
import AiAssistantChat from './components/AiAssistantChat.jsx';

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
          </div>
          <AiAssistantChat />
        </div>
      </BrowserRouter>
    </ToastProvider>
  );
}
