import React, { useState, useEffect } from 'react';
import { ShieldAlert, KeyRound, Lock, Eye, EyeOff, ArrowRight, WifiOff } from 'lucide-react';
import { authService } from '../services/authService';

export const SecurityGate = ({ children }) => {
  // Capture seamless HTTPS mobile scanner handoff Gate token BEFORE evaluating gate state
  useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlGate = params.get('verix_gate');
      if (urlGate) {
        localStorage.setItem('verix_gate_token', urlGate);
        params.delete('verix_gate');
        const remaining = params.toString();
        const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}`;
        window.history.replaceState({}, document.title, nextUrl);
      }
    } catch {}
    return null;
  });

  const [checking, setChecking] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [networkBlockedMsg, setNetworkBlockedMsg] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const verifyCurrentGate = async () => {
    setChecking(true);
    setNetworkBlockedMsg('');
    try {
      const res = await authService.getGateStatus();
      if (res?.success && res?.data?.unlocked) {
        setUnlocked(true);
      } else {
        setUnlocked(false);
      }
    } catch (err) {
      if (err.response?.status === 403 && err.response?.data?.code === 'NETWORK_RESTRICTED') {
        setNetworkBlockedMsg(
          err.response.data.message ||
            'Access is restricted to the authorized Private Wi-Fi / LAN network.'
        );
      }
      setUnlocked(false);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    verifyCurrentGate();

    const handleGateLocked = () => {
      setUnlocked(false);
      setPin('');
      setError('Security Gate locked. Enter Secret Access PIN to proceed.');
    };

    window.addEventListener('verix-gate-locked', handleGateLocked);
    return () => window.removeEventListener('verix-gate-locked', handleGateLocked);
  }, []);

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError('Please enter the Secret Access PIN.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await authService.verifyGatePin(pin.trim());
      if (res?.success && res?.data?.unlocked) {
        setPin('');
        setUnlocked(true);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid Security Access Key / PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#0B1320] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (networkBlockedMsg) {
    return (
      <div className="min-h-screen bg-[#0B1320] text-white flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-[#111C2E] border border-red-500/40 rounded-2xl p-8 text-center shadow-2xl space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
            <WifiOff className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            403 – Restricted Network
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">{networkBlockedMsg}</p>
        </div>
      </div>
    );
  }

  if (unlocked) {
    return children;
  }

  return (
    <div className="min-h-screen bg-[#0B1320] text-white flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#111C2E] border border-slate-700/80 rounded-2xl p-7 sm:p-9 shadow-2xl">
          <div className="text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mx-auto mb-3 text-amber-400">
              <Lock className="w-7 h-7" />
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-red-500/15 text-red-300 border border-red-500/30 mb-2">
              <ShieldAlert className="w-3 h-3" />
              Restricted Security System
            </span>
            <h1 className="text-xl font-extrabold tracking-tight text-white mt-1">
              Authorized Access Only
            </h1>
            <p className="text-xs text-slate-400 mt-1.5">
              Enter the official Secret Security Gate PIN to unlock this portal.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-200 text-center font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleUnlockSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Secret Security Gate PIN
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type={showPin ? 'text' : 'password'}
                  required
                  autoFocus
                  autoComplete="off"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••••••••"
                  className="block w-full pl-10 pr-10 py-2.5 bg-[#0B1320] border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold text-[#0B1320] bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 transition-all shadow-md disabled:opacity-50"
            >
              {submitting ? (
                <div className="w-5 h-5 border-2 border-[#0B1320] border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Unlock Security Gate</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
