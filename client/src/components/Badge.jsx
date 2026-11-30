import React from 'react';

export const Badge = ({ status, size = 'md' }) => {
  const normalized = (status || '').toUpperCase();

  const styles = {
    VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-500/20',
    UNUSED: 'bg-blue-50 text-blue-700 border-blue-200 ring-blue-500/20',
    ALREADY_USED: 'bg-red-50 text-red-700 border-red-200 ring-red-500/20',
    REVOKED: 'bg-slate-100 text-slate-700 border-slate-300 ring-slate-400/20',
    INVALID: 'bg-amber-50 text-amber-700 border-amber-200 ring-amber-500/20',
    ID_MISMATCH: 'bg-rose-50 text-rose-700 border-rose-200 ring-rose-500/20',
    AADHAAR_UNLINKED: 'bg-orange-50 text-orange-700 border-orange-200 ring-orange-500/20',
    LINKED: 'bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-500/20',
    UNLINKED: 'bg-slate-100 text-slate-500 border-slate-200 ring-slate-300/20',
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-500/20',
    COMPLETED: 'bg-slate-100 text-slate-600 border-slate-200 ring-slate-400/20',
    ARCHIVED: 'bg-zinc-100 text-zinc-500 border-zinc-200 ring-zinc-400/20'
  };

  const labels = {
    VERIFIED: 'Verified',
    UNUSED: 'Unused',
    ALREADY_USED: 'Already Used',
    REVOKED: 'Revoked',
    INVALID: 'Invalid',
    ID_MISMATCH: 'ID Mismatch',
    AADHAAR_UNLINKED: 'Aadhaar Unlinked',
    LINKED: 'Aadhaar Linked',
    UNLINKED: 'Not Linked',
    ACTIVE: 'Active',
    COMPLETED: 'Completed',
    ARCHIVED: 'Archived'
  };

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5',
    md: 'text-xs px-2.5 py-1',
    lg: 'text-sm px-3 py-1.5'
  };

  const currentStyle = styles[normalized] || 'bg-slate-100 text-slate-700 border-slate-200';
  const label = labels[normalized] || status;

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border shadow-xs ${sizeClasses[size]} ${currentStyle}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
        normalized === 'VERIFIED' || normalized === 'ACTIVE' || normalized === 'LINKED' ? 'bg-emerald-500' :
        normalized === 'UNUSED' ? 'bg-blue-500' :
        normalized === 'ALREADY_USED' || normalized === 'ID_MISMATCH' ? 'bg-red-500' :
        normalized === 'INVALID' || normalized === 'AADHAAR_UNLINKED' ? 'bg-amber-500' : 'bg-slate-400'
      }`} />
      {label}
    </span>
  );
};
