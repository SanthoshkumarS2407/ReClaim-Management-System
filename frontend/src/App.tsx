import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import {
  ProtectedRoute,
  PublicOnlyRoute,
  RoleDashboardRedirect,
} from './components/auth/ProtectedRoute';
import { MainLayout } from './components/layout/MainLayout';
import { AuthProvider } from './context/AuthProvider';
import { NotificationProvider } from './context/NotificationProvider';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SignupPage } from './pages/auth/SignupPage';
import { AdminDashboardPage } from './pages/dashboards/AdminDashboardPage';
import { StaffDashboardPage } from './pages/dashboards/StaffDashboardPage';
import { UserDashboardPage } from './pages/dashboards/UserDashboardPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { StatusPage } from './pages/StatusPage';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <NotificationProvider>
          <BrowserRouter>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/status" element={<StatusPage />} />

              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <LoginPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/signup"
                element={
                  <PublicOnlyRoute>
                    <SignupPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <PublicOnlyRoute>
                    <ForgotPasswordPage />
                  </PublicOnlyRoute>
                }
              />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route path="/dashboard" element={<RoleDashboardRedirect />} />
              <Route
                path="/dashboard/user"
                element={
                  <ProtectedRoute allowedRoles={['USER']}>
                    <UserDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/user/items/:itemId"
                element={
                  <ProtectedRoute allowedRoles={['USER']}>
                    <UserDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/user/nearby/lost/:lostItemId"
                element={
                  <ProtectedRoute allowedRoles={['USER']}>
                    <UserDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/user/:section"
                element={
                  <ProtectedRoute allowedRoles={['USER']}>
                    <UserDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/staff"
                element={
                  <ProtectedRoute allowedRoles={['STAFF', 'ADMIN']}>
                    <StaffDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/staff/items/:itemId"
                element={
                  <ProtectedRoute allowedRoles={['STAFF', 'ADMIN']}>
                    <StaffDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/staff/:section"
                element={
                  <ProtectedRoute allowedRoles={['STAFF', 'ADMIN']}>
                    <StaffDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/admin"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/admin/items/:itemId"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/admin/:section"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </NotificationProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
