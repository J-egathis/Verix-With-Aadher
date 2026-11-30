import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Calendar,
  QrCode,
  Fingerprint,
  Users,
  ClipboardList,
  BarChart3,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const navItems = [
  { to: '/admin', label: 'Dashboard Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/events', label: 'Event Management', icon: Calendar },
  { to: '/admin/generator', label: 'QR Code Generator', icon: QrCode },
  { to: '/admin/aadhaar', label: 'Aadhaar Pass Binding', icon: Fingerprint },
  { to: '/admin/scanners', label: 'Scanner Accounts', icon: Users },
  { to: '/admin/logs', label: 'Verification Logs', icon: ClipboardList },
  { to: '/admin/reports', label: 'Reports & Downloads', icon: BarChart3 }
];

export const Sidebar = ({ isOpen, onClose, isCollapsed = false, onToggleCollapse }) => {
  const handleNavToggle = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      if (onClose) onClose();
    } else if (onToggleCollapse) {
      onToggleCollapse();
    }
  };

  return (
    <>
      {/* Mobile Backdrop (Starts below fixed top Navbar so top bar never dims) */}
      {isOpen && (
        <div
          className="fixed top-16 inset-x-0 bottom-0 z-30 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-16 bottom-0 left-0 z-40 bg-white border-r border-slate-200/80 shadow-lg lg:shadow-none transition-all duration-200 ease-in-out lg:translate-x-0 ${
          isCollapsed ? 'w-64 lg:w-20' : 'w-64'
        } ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex flex-col h-full justify-between p-4">
          <div className="space-y-4">
            <div>
              {/* NAVIGATION Header with Collapsible < Button */}
              <div
                className={`flex items-center border-b border-slate-100 pb-3.5 mb-3 ${
                  isCollapsed ? 'lg:justify-center justify-between px-1' : 'justify-between px-2'
                }`}
              >
                <span
                  className={`text-xs font-extrabold uppercase tracking-wider text-[#334155] ${
                    isCollapsed ? 'lg:hidden' : ''
                  }`}
                >
                  NAVIGATION
                </span>

                <button
                  type="button"
                  onClick={handleNavToggle}
                  title={isCollapsed ? 'Expand Navigation' : 'Collapse Navigation'}
                  className="w-10 h-10 rounded-2xl bg-[#F3EEFF] hover:bg-[#E9DFFE] text-[#5B21B6] flex items-center justify-center transition-all shadow-2xs cursor-pointer shrink-0"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                  ) : (
                    <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                  )}
                </button>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={item.label}
                      onClick={() => onClose && onClose()}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                          isCollapsed ? 'lg:justify-center lg:px-0' : ''
                        } ${
                          isActive
                            ? 'bg-blue-50 text-verix-blue font-semibold shadow-xs'
                            : 'text-slate-600 hover:text-verix-navy hover:bg-slate-50'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className={isCollapsed ? 'lg:hidden' : ''}>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
