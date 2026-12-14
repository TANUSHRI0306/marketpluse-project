import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import EntityPage from './pages/EntityPage.jsx';
import LeadPipelinePage from './pages/LeadPipelinePage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import RecordDetailPage from './pages/RecordDetailPage.jsx';
import AccountSettingsPage from './pages/AccountSettingsPage.jsx';
import AdminUsersPage from './pages/AdminUsersPage.jsx';
import AdminActivityPage from './pages/AdminActivityPage.jsx';
import FollowUpsPage from './pages/FollowUpsPage.jsx';
import DataTransferPage from './pages/DataTransferPage.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="companies" element={<EntityPage />} />
              <Route path="companies/:id" element={<RecordDetailPage />} />
              <Route path="contacts" element={<EntityPage />} />
              <Route path="contacts/:id" element={<RecordDetailPage />} />
              <Route path="leads" element={<EntityPage />} />
              <Route path="pipeline" element={<LeadPipelinePage />} />
              <Route path="follow-ups" element={<FollowUpsPage />} />
              <Route path="data-transfer" element={<DataTransferPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="leads/:id" element={<RecordDetailPage />} />
              <Route path="campaigns" element={<EntityPage />} />
              <Route path="campaigns/:id" element={<RecordDetailPage />} />
              <Route path="settings" element={<AccountSettingsPage />} />
              <Route path="admin/users" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
              <Route path="admin/activity" element={<RequireAdmin><AdminActivityPage /></RequireAdmin>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>,
);
