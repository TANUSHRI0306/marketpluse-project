import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import './style.css';

const AuthPage = lazy(() => import('./pages/AuthPage.jsx'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const EntityPage = lazy(() => import('./pages/EntityPage.jsx'));
const LeadPipelinePage = lazy(() => import('./pages/LeadPipelinePage.jsx'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage.jsx'));
const RecordDetailPage = lazy(() => import('./pages/RecordDetailPage.jsx'));
const AccountSettingsPage = lazy(() => import('./pages/AccountSettingsPage.jsx'));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage.jsx'));
const AdminActivityPage = lazy(() => import('./pages/AdminActivityPage.jsx'));
const FollowUpsPage = lazy(() => import('./pages/FollowUpsPage.jsx'));
const DataTransferPage = lazy(() => import('./pages/DataTransferPage.jsx'));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="panel detail-state" role="status">Loading page…</div>}>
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
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>,
);
