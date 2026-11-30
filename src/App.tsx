/**
 * Main Application Component
 * Sets up routing and authentication flow
 */

import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthGuard } from './components/auth/AuthGuard';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { useAuthStore } from './stores/authStore';

/** Where to go after signing in: the page the guard bounced, else the dashboard. */
function AuthRoute() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const location = useLocation();
  const state: unknown = location.state;
  let target = '/dashboard';
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const from: unknown = (state as { from: unknown }).from;
    if (typeof from === 'object' && from !== null && 'pathname' in from) {
      const { pathname, search } = from as { pathname: string; search?: string };
      if (pathname !== '/auth') {
        target = `${pathname}${search ?? ''}`;
      }
    }
  }
  return isAuthenticated ? <Navigate to={target} replace /> : <AuthPage />;
}

/**
 * Main application component
 * Handles routing between authenticated and non-authenticated sections
 */
function App() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  // Validate the stored token once, at the app root.
  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  return (
    <Router>
      <div className="App">
        <Routes>
          {/* Public route - Authentication */}
          <Route 
            path="/auth" 
            element={<AuthRoute />} 
          />

          {/* Public route - Email Verification */}
          <Route 
            path="/verify-email/:key" 
            element={<VerifyEmailPage />} 
          />
          
          {/* Public route - Password reset link from the email */}
          <Route
            path="/reset-password/:uid/:token"
            element={<ResetPasswordPage />}
          />

          {/* Protected routes */}
          <Route 
            path="/dashboard" 
            element={
              <AuthGuard>
                <DashboardPage />
              </AuthGuard>
            } 
          />

          {/* Statistics page */}
          <Route 
            path="/statistics" 
            element={
              <AuthGuard>
                <StatisticsPage />
              </AuthGuard>
            } 
          />

          <Route
            path="/profile"
            element={
              <AuthGuard>
                <ProfilePage />
              </AuthGuard>
            }
          />
          
          {/* Root redirect */}
          <Route 
            path="/" 
            element={
              <Navigate to={isAuthenticated ? "/dashboard" : "/auth"} replace />
            } 
          />
          
          {/* Catch-all redirect */}
          <Route 
            path="*" 
            element={
              <Navigate to={isAuthenticated ? "/dashboard" : "/auth"} replace />
            } 
          />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
