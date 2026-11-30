import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

export const NotFoundPage = () => {
  return (
    <div className="min-h-screen bg-verix-bg flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4 border border-slate-200">
        <ShieldAlert className="w-8 h-8 text-slate-500" />
      </div>
      <h1 className="text-3xl font-extrabold text-verix-navy">404 - Page Not Found</h1>
      <p className="text-xs text-verix-muted mt-2 max-w-sm">
        The requested resource does not exist or you do not have permission to view it.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-verix-navy hover:bg-verix-blue transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Return to Safety</span>
      </Link>
    </div>
  );
};
