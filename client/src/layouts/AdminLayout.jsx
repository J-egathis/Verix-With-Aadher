import React, { useState } from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Navbar } from '../components/Navbar';
import { Sidebar } from '../components/Sidebar';
import { eventService } from '../services/eventService';
import { qrService } from '../services/qrService';
import { getCachedData, getCachedQuery } from '../services/api';

export const AdminLayout = () => {
  const { user, isAuthenticated, loading } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  React.useEffect(() => {
    sessionStorage.removeItem('verix_scanner_authorized');
    // Pre-warm events and both NORMAL & GOLDEN QR pass lists so switching pages/tabs is 0ms instant
    if (isAuthenticated && (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN')) {
      const prewarm = async () => {
        try {
          let evs = getCachedData('/events');
          if (!evs || !Array.isArray(evs) || evs.length === 0) {
            const res = await eventService.getEvents();
            if (res?.success) evs = res.data;
          }
          const firstId = evs?.[0]?.id;
          if (firstId) {
            const limit = 25;
            if (!getCachedQuery(`/qr/event/${firstId}`, { page: 1, limit, status: '', passType: 'NORMAL', search: '' })) {
              qrService.getQRCodesByEvent(firstId, { page: 1, limit, status: '', passType: 'NORMAL', search: '' }).catch(() => {});
            }
            if (!getCachedQuery(`/qr/event/${firstId}`, { page: 1, limit, status: '', passType: 'GOLDEN', search: '' })) {
              qrService.getQRCodesByEvent(firstId, { page: 1, limit, status: '', passType: 'GOLDEN', search: '' }).catch(() => {});
            }
            if (!getCachedQuery(`/qr/event/${firstId}`, { page: 1, limit, status: '', passType: '', search: '' })) {
              qrService.getQRCodesByEvent(firstId, { page: 1, limit, status: '', passType: '', search: '' }).catch(() => {});
            }
          }
        } catch {}
      };
      prewarm();
    }
  }, [isAuthenticated, user?.role]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-verix-bg">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-verix-blue border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-verix-muted tracking-wide">INITIALIZING MS VERIX...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // If role is SCANNER, direct to the scanner app
  if (user?.role !== 'ADMIN' && user?.role !== 'SUPER_ADMIN') {
    return <Navigate to="/scanner" replace />;
  }

  return (
    <div className="min-h-screen bg-verix-bg flex flex-col pt-16">
      <Navbar
        isMobileMenuOpen={isMobileMenuOpen}
        onMobileMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      <div className="flex flex-1">
        <Sidebar
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        />

        <main
          className={`flex-1 min-w-0 pb-16 transition-all duration-200 ease-in-out ${
            isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'
          }`}
        >
          <div
            className={`mx-auto px-4 sm:px-5 lg:px-6 pt-6 transition-all duration-200 ease-in-out ${
              isSidebarCollapsed ? 'max-w-none' : 'max-w-7xl'
            }`}
          >
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
