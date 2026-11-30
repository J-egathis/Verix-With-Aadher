import React, { useState, useEffect } from 'react';
import { getCachedData } from '../services/api';
import { userService } from '../services/userService';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { formatISTDateTime } from '../utils/dateUtils';
import {
  Users,
  UserPlus,
  Shield,
  KeyRound,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Search,
  Lock,
  Trash2,
  Award,
  Eye,
  EyeOff,
  LogOut,
  Ban
} from 'lucide-react';

export const ScannersPage = () => {
  const [scanners, setScanners] = useState(() => getCachedData('/users/scanners') || []);
  const [loading, setLoading] = useState(() => !getCachedData('/users/scanners'));
  const [search, setSearch] = useState('');

  // Create Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    full_name: ''
  });
  const [showCreatePwd, setShowCreatePwd] = useState(true);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Reset Password Modal state
  const [resetModalScanner, setResetModalScanner] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(true);
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);

  // Modern Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const fetchScanners = async () => {
    try {
      const res = await userService.getScanners();
      if (res.success) {
        setScanners(res.data);
      }
    } catch (err) {
      console.error('Error fetching scanners:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScanners();
    const interval = setInterval(() => {
      fetchScanners();
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const checkPasswordComplexity = (pwd) => {
    if (!pwd || pwd.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (!/[A-Z]/.test(pwd)) {
      return 'Password must include at least one Capital letter (A-Z).';
    }
    if (!/[a-z]/.test(pwd)) {
      return 'Password must include at least one Small letter (a-z).';
    }
    if (!/[0-9]/.test(pwd)) {
      return 'Password must include at least one Number (0-9).';
    }
    if (!/[^A-Za-z0-9\s]/.test(pwd)) {
      return 'Password must include at least one Symbol (e.g. @, #, !, $).';
    }
    return null;
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const pwdIssue = checkPasswordComplexity(formData.password);
    if (pwdIssue) {
      setCreateError(pwdIssue);
      return;
    }
    setCreating(true);
    setCreateError('');

    try {
      const res = await userService.createScanner(formData);
      if (res.success) {
        setIsCreateOpen(false);
        setFormData({ username: '', email: '', password: '', full_name: '' });
        fetchScanners();
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || 'Failed to create scanner account');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = (scanner) => {
    const isDeactivating = Boolean(scanner.is_active);
    setConfirmModal({
      type: 'TOGGLE',
      scanner,
      title: isDeactivating ? 'Deactivate Officer Account' : 'Activate Officer Account',
      badgeText: `${scanner.full_name} (${scanner.username})`,
      message: isDeactivating
        ? `Are you sure you want to deactivate ${scanner.full_name}? They will not be able to log into the mobile scanner until re-enabled.`
        : `Re-activate ${scanner.full_name} (${scanner.username}) so they can sign in and scan event passes?`,
      confirmText: isDeactivating ? 'Deactivate Account' : 'Activate Account',
      variant: isDeactivating ? 'amber' : 'emerald'
    });
  };

  const handleKickScanner = (scanner) => {
    setConfirmModal({
      type: 'KICK',
      scanner,
      title: 'Force Logout Device Session',
      badgeText: `${scanner.full_name} (${scanner.username})`,
      message: `Immediately disconnect and log out any mobile or desktop device currently signed into "${scanner.username}"?`,
      confirmText: 'Force Logout Now',
      variant: 'amber'
    });
  };

  const handleDeleteScanner = (scanner) => {
    setConfirmModal({
      type: 'DELETE',
      scanner,
      title: 'Delete Scanner Account',
      badgeText: `${scanner.full_name} (${scanner.username})`,
      message: `Are you sure you want to permanently delete scanner officer account "${scanner.full_name}" (${scanner.username})?`,
      confirmText: 'Delete Account',
      variant: 'danger'
    });
  };

  const executeScannerConfirmation = async () => {
    if (!confirmModal?.scanner) return;
    setConfirmLoading(true);
    try {
      const { type, scanner } = confirmModal;
      if (type === 'TOGGLE') {
        const res = await userService.toggleScannerStatus(scanner.id, !scanner.is_active);
        if (res.success) fetchScanners();
      } else if (type === 'KICK') {
        const res = await userService.kickScanner(scanner.id);
        if (res.success) fetchScanners();
      } else if (type === 'DELETE') {
        const res = await userService.deleteScanner(scanner.id);
        if (res.success) fetchScanners();
      }
      setConfirmModal(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Action failed');
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    const pwdIssue = checkPasswordComplexity(newPassword);
    if (pwdIssue) {
      setResetError(pwdIssue);
      return;
    }

    setResetting(true);
    setResetError('');

    try {
      const res = await userService.resetScannerPassword(resetModalScanner.id, newPassword);
      if (res.success) {
        await fetchScanners();
        setResetModalScanner(null);
        setNewPassword('');
      }
    } catch (err) {
      setResetError(err.response?.data?.message || 'Failed to reset password');
    } finally {
      setResetting(false);
    }
  };

  const filteredScanners = scanners.filter(
    (s) =>
      s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.username.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy">Scanner Management</h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Provision entrance officer accounts, monitor scanning metrics, and control permissions
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-verix-navy hover:bg-verix-blue text-white shadow-xs transition-colors"
        >
          <UserPlus className="w-4 h-4" />
          <span>New Scanner Account</span>
        </button>
      </div>

      {/* Scanners Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-4">
          <h2 className="text-sm font-bold text-verix-navy uppercase tracking-wider">
            Authorized Officers ({scanners.length})
          </h2>

          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search officer name..."
              className="w-48 sm:w-64 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-verix-blue"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          </div>
        </div>

        <div
          className="w-full overflow-x-auto overscroll-x-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="w-full text-left text-xs table-auto">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
              <tr>
                <th className="py-3 pl-4 pr-2 whitespace-nowrap align-middle">Officer Name</th>
                <th className="py-3 px-2 whitespace-nowrap align-middle">Username / Email</th>
                <th className="py-3 px-2 whitespace-nowrap align-middle">Password</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Status</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Silver</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Brass</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Verified</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Duplicates</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap align-middle">Last Activity</th>
                <th className="py-3 pl-2.5 pr-4 text-center whitespace-nowrap align-middle">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-slate-400">
                    Loading scanners...
                  </td>
                </tr>
              ) : filteredScanners.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-slate-400">
                    No scanner accounts found.
                  </td>
                </tr>
              ) : (
                filteredScanners.map((s) => {
                  const userPwd = s.plain_password || '••••••••';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 pl-4 pr-2 font-semibold text-verix-navy whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-blue-50 text-verix-blue flex items-center justify-center font-bold shrink-0">
                            {s.full_name.charAt(0)}
                          </div>
                          <span>{s.full_name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap align-middle">
                        <p className="font-mono font-bold text-slate-800">{s.username}</p>
                        <p className="text-[11px] text-slate-400">{s.email}</p>
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap align-middle">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 font-mono font-bold text-[11px] text-verix-navy">
                          <KeyRound className="w-3 h-3 text-verix-blue shrink-0" />
                          <span>{userPwd}</span>
                        </span>
                      </td>
                      <td className="py-3 px-2 text-center whitespace-nowrap align-middle">
                        {!s.is_active ? (
                          <span className="inline-flex items-center text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                            Disabled
                          </span>
                        ) : s.is_logged_in ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            Offline
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-center font-mono font-bold text-slate-700 whitespace-nowrap align-middle">
                        {s.normal_verified_scans ?? (s.verified_scans || 0)}
                      </td>
                      <td className="py-3 px-2 text-center whitespace-nowrap align-middle">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono font-extrabold text-[11px] bg-gradient-to-r from-amber-50 via-yellow-100 to-amber-100 text-[#92400E] border border-amber-300">
                          <Award className="w-3 h-3 text-amber-600" />
                          {s.golden_verified_scans || 0}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-center font-mono font-bold text-emerald-600 whitespace-nowrap align-middle">
                        {s.verified_scans || 0}
                      </td>
                      <td className="py-3 px-2 text-center font-mono font-bold text-red-600 whitespace-nowrap align-middle">
                        {s.duplicate_scans || 0}
                      </td>
                      <td className="py-3 px-2 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap align-middle">
                        {s.last_scan_at ? formatISTDateTime(s.last_scan_at) : 'Never'}
                      </td>
                      <td className="py-3 pl-2 pr-4 text-center whitespace-nowrap align-middle">
                        <div className="inline-flex items-center justify-center gap-1">
                          {(s.is_logged_in || s.has_session_token) && (
                            <button
                              type="button"
                              onClick={() => handleKickScanner(s)}
                              title="Force Logout / Kick Active Device"
                              className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors"
                            >
                              <LogOut className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(s)}
                            title={s.is_active ? 'Disable Scanner Account' : 'Enable Scanner Account'}
                            className={`p-1.5 rounded-lg transition-colors ${
                              s.is_active
                                ? 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                                : 'text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50'
                            }`}
                          >
                            {s.is_active ? (
                              <Ban className="w-4 h-4" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetModalScanner(s);
                              setNewPassword('');
                              setShowResetPwd(true);
                            }}
                            title="View / Reset Password"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-verix-blue hover:bg-blue-50 transition-colors"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteScanner(s)}
                            title="Delete Scanner Account"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Scanner Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create Scanner Account"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-xl">
              {createError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
              Officer Full Name *
            </label>
            <input
              type="text"
              required
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              placeholder="e.g. Officer Marcus Vance"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
              Username *
            </label>
            <input
              type="text"
              required
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              placeholder="e.g. gate1_officer"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="e.g. gate1@verix.com"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
              Password *
            </label>
            <div className="relative">
              <input
                type={showCreatePwd ? 'text' : 'password'}
                required
                minLength={8}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder="Min 8 chars: A-Z, a-z, 0-9 & symbol"
                className="w-full px-3.5 py-2 pr-10 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
              <button
                type="button"
                onClick={() => setShowCreatePwd((prev) => !prev)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showCreatePwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Required: 8+ chars with Capital (A-Z), Small (a-z), Number (0-9) &amp; Symbol (@#$!)
            </p>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-xs font-semibold text-white bg-verix-navy hover:bg-verix-blue rounded-xl disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={!!resetModalScanner}
        onClose={() => setResetModalScanner(null)}
        title={`Reset Password for ${resetModalScanner?.full_name}`}
      >
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          {resetError && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-xl">
              {resetError}
            </div>
          )}

          <p className="text-xs text-verix-muted">
            Set a new temporary or permanent password for officer{' '}
            <strong className="font-mono text-verix-navy">{resetModalScanner?.username}</strong>.
          </p>

          {/* Current User Password Display */}
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-verix-blue shrink-0" />
              <span className="text-xs font-bold text-slate-700">Current Password:</span>
            </div>
            <span className="font-mono font-extrabold text-sm text-verix-navy bg-white px-3 py-1 rounded-lg border border-blue-200 shadow-2xs">
              {resetModalScanner?.plain_password || '••••••••'}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
              New Password *
            </label>
            <div className="relative">
              <input
                type={showResetPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars: A-Z, a-z, 0-9 & symbol"
                className="w-full px-3.5 py-2 pr-10 text-sm font-mono font-bold text-verix-navy bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
              <button
                type="button"
                onClick={() => setShowResetPwd((prev) => !prev)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Required: Capital (A-Z), Small (a-z), Number (0-9) &amp; Symbol (@#$!)
            </p>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setResetModalScanner(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resetting}
              className="px-4 py-2 text-xs font-semibold text-white bg-verix-navy hover:bg-verix-blue rounded-xl disabled:opacity-50"
            >
              {resetting ? 'Updating...' : 'Set New Password'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modern Confirmation Modal for Delete / Deactivate Scanner */}
      <ConfirmModal
        isOpen={!!confirmModal}
        onClose={() => !confirmLoading && setConfirmModal(null)}
        onConfirm={executeScannerConfirmation}
        title={confirmModal?.title}
        badgeText={confirmModal?.badgeText}
        message={confirmModal?.message}
        confirmText={confirmModal?.confirmText}
        variant={confirmModal?.variant || 'danger'}
        loading={confirmLoading}
      />
    </div>
  );
};
