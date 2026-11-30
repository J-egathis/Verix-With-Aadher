import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { AdminLayout } from './layouts/AdminLayout';
import { AdminDashboard } from './pages/AdminDashboard';
import { EventsPage } from './pages/EventsPage';
import { QRGeneratorPage } from './pages/QRGeneratorPage';
import { AadhaarBindingPage } from './pages/AadhaarBindingPage';
import { ScannersPage } from './pages/ScannersPage';
import { VerificationLogsPage } from './pages/VerificationLogsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ScannerAppPage } from './pages/ScannerAppPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Root redirect based on role
const RootRedirect = () => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-verix-bg">
        <div className="w-8 h-8 border-3 border-verix-blue border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') {
    return <Navigate to="/admin" replace />;
  }

  return <Navigate to="/scanner" replace />;
};

// Protected Scanner Route
const ScannerRoute = () => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-verix-bg">
        <div className="w-8 h-8 border-3 border-verix-blue border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login?redirect=/scanner" replace />;
  }

  if (
    (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') &&
    sessionStorage.getItem('verix_scanner_authorized') !== 'true'
  ) {
    return <Navigate to="/login?redirect=/scanner" replace />;
  }

  return <ScannerAppPage />;
};

export const App = () => {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Protected Dedicated Scanner Page */}
      <Route path="/scanner" element={<ScannerRoute />} />

      {/* Protected Admin Routes */}
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="generator" element={<QRGeneratorPage />} />
        <Route path="aadhaar" element={<AadhaarBindingPage />} />
        <Route path="scanners" element={<ScannersPage />} />
        <Route path="logs" element={<VerificationLogsPage />} />
        <Route path="reports" element={<ReportsPage />} />
      </Route>

      {/* Catch-all: Redirect smoothly instead of showing 404 screen */}
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
};
