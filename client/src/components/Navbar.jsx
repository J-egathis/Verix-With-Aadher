import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  QrCode,
  ShieldCheck,
  LogOut,
  User as UserIcon,
  Maximize2,
  Menu,
  X
} from 'lucide-react';

export const Navbar = ({ onMobileMenuToggle, isMobileMenuOpen }) => {
  const { user, logout, isAdmin } = useAuth();
  const location = useLocation();

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 shadow-2xs">
      <div className="flex items-center justify-between h-16">
        {/* Left: Brand & Mobile Toggle */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {isAdmin && (
            <button
              onClick={onMobileMenuToggle}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-verix-navy hover:bg-slate-100 transition-colors"
              aria-label="Toggle Navigation Menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}

          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 group">
            <img src="/ms-m-logo.png" alt="MS VERIX" className="w-8 h-8 object-contain shrink-0" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-base sm:text-lg tracking-tight text-verix-navy whitespace-nowrap">
                  MS VERIX
                </span>
                <span className="hidden sm:inline-block text-[10px] font-semibold uppercase tracking-wider bg-blue-50 text-verix-blue border border-blue-200/60 px-1.5 py-0.5 rounded">
                  System
                </span>
              </div>
              <span className="hidden sm:block text-[11px] font-medium text-verix-muted -mt-1">
                Scan. Verify. Enter.
              </span>
            </div>
          </Link>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-3">
          {/* Quick Scanner Launch Button (Requires Login Before Entering Scanner) */}
          <button
            type="button"
            onClick={() => logout('/login?redirect=/scanner')}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">Launch Scanner</span>
            <span className="sm:hidden">Scan</span>
          </button>

          {/* User info pill */}
          <div className="hidden md:flex items-center gap-2 pl-3 border-l border-slate-200 text-xs">
            <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-semibold border border-slate-200">
              {user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="text-left">
              <p className="font-semibold text-verix-text truncate max-w-[120px]">{user?.full_name}</p>
              <p className="text-[10px] uppercase font-bold text-verix-muted">
                {user?.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : user?.role}
              </p>
            </div>
          </div>

          {/* Logout Button */}
          <button
            onClick={() => logout('/login')}
            title="Log Out"
            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
