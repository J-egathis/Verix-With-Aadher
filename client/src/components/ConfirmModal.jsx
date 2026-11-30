import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  RefreshCw,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Award,
  X
} from 'lucide-react';

export const ConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  badgeText = '',
  message = '',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'amber', // 'amber' | 'gold' | 'danger' | 'emerald'
  loading = false
}) => {
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleEsc);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const themes = {
    amber: {
      topBar: 'bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600',
      iconWrap: 'bg-amber-50 text-amber-600 border-amber-200 ring-8 ring-amber-50/60',
      badge: 'bg-amber-50 text-amber-900 border-amber-300',
      confirmBtn:
        'bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-700 hover:to-yellow-700 text-white shadow-amber-500/20',
      IconComponent: RefreshCw
    },
    gold: {
      topBar: 'bg-gradient-to-r from-[#D97706] via-[#FACC15] to-[#B45309]',
      iconWrap:
        'bg-gradient-to-br from-[#FFFBEB] via-[#FEF08A] to-[#FACC15] text-[#92400E] border-amber-300 ring-8 ring-amber-100/60',
      badge:
        'bg-gradient-to-r from-amber-100 via-yellow-200 to-amber-100 text-[#78350F] border-amber-400',
      confirmBtn:
        'bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] hover:brightness-110 text-white shadow-amber-500/25',
      IconComponent: Award
    },
    danger: {
      topBar: 'bg-gradient-to-r from-red-600 via-rose-500 to-red-600',
      iconWrap: 'bg-red-50 text-red-600 border-red-200 ring-8 ring-red-50/60',
      badge: 'bg-red-50 text-red-800 border-red-200',
      confirmBtn:
        'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white shadow-red-500/20',
      IconComponent: Trash2
    },
    emerald: {
      topBar: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600',
      iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-200 ring-8 ring-emerald-50/60',
      badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      confirmBtn:
        'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-emerald-500/20',
      IconComponent: CheckCircle2
    }
  };

  const currentTheme = themes[variant] || themes.amber;
  const IconComp = currentTheme.IconComponent || AlertTriangle;

  return createPortal(
    <div
      className="fixed inset-0 !m-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
      onClick={() => !loading && onClose()}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden animate-pop-in mx-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div className={`h-1.5 w-full ${currentTheme.topBar}`} />

        {/* Close Button */}
        <button
          type="button"
          disabled={loading}
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6 sm:p-7 flex flex-col items-center text-center">
          {/* Center Glowing Icon */}
          <div
            className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto mb-4 ${currentTheme.iconWrap}`}
          >
            <IconComp className={`w-7 h-7 ${loading && variant !== 'danger' ? 'animate-spin' : ''}`} />
          </div>

          {/* Title */}
          <h3 className="text-lg font-extrabold text-verix-navy tracking-tight text-center">
            {title}
          </h3>

          {/* Highlighted Target Badge */}
          {badgeText && (
            <div className="mt-2.5 flex justify-center w-full">
              <span
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1 rounded-full font-mono text-xs font-extrabold border shadow-2xs ${currentTheme.badge}`}
              >
                {badgeText}
              </span>
            </div>
          )}

          {/* Description */}
          <div className="mt-3.5 w-full bg-slate-50/90 border border-slate-200/70 rounded-2xl px-4 py-3.5 flex items-center justify-center">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed text-center max-w-[34ch] mx-auto">
              {message}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="mt-6 grid grid-cols-2 gap-3 w-full">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-bold text-slate-700 transition-colors disabled:opacity-50 flex items-center justify-center"
            >
              {cancelText}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onConfirm}
              className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${currentTheme.confirmBtn}`}
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <span>{confirmText}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
