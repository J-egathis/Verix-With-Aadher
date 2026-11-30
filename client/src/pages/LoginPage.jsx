import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { ShieldCheck, Lock, User, AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';

export const LoginPage = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const isScannerRedirect =
    new URLSearchParams(window.location.search).get('redirect') === '/scanner';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const notice = sessionStorage.getItem('verix_session_notice');
      if (notice) {
        setError(notice);
        sessionStorage.removeItem('verix_session_notice');
      }
    } catch {}
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier || !password) {
      setError('Please fill in both fields');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const res = await login(identifier, password);
      if (res.success) {
        if (isScannerRedirect || res.data.user.role === 'SCANNER') {
          sessionStorage.setItem('verix_scanner_authorized', 'true');
          navigate('/scanner');
        } else {
          sessionStorage.removeItem('verix_scanner_authorized');
          navigate('/admin');
        }
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Login failed. Please check your credentials.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-verix-bg flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        {/* Brand Icon */}
        <div className="mx-auto w-14 h-14 flex items-center justify-center mb-3">
          <img src="/ms-m-logo.png" alt="MS VERIX" className="w-full h-full object-contain" />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-verix-navy">MS VERIX</h1>
        <p className="mt-1 text-sm font-semibold tracking-wide text-verix-blue uppercase">
          Scan. Verify. Enter.
        </p>
        <p className="mt-2 text-xs text-verix-muted">
          One-Time Cryptographic Event Verification Platform
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-sm border border-slate-200/80 rounded-2xl">
          {error && (
            <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700 animate-pop-in">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter authorized ID"
                  className="block w-full pl-10 pr-3.5 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm text-verix-text placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-verix-blue/20 focus:border-verix-blue transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="••••••••••••"
                  className="block w-full pl-10 pr-10 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm text-verix-text placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-verix-blue/20 focus:border-verix-blue transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-verix-navy hover:bg-verix-blue transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-verix-blue/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              Single-Device Session Shield Active
            </span>
            <button
              type="button"
              onClick={() => authService.lockGate()}
              className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-verix-navy transition-colors"
              title="Re-lock Security Gate on this browser"
            >
              <Lock className="w-3 h-3" />
              <span>Lock Gate</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
