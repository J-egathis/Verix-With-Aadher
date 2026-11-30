import React, { useState, useEffect } from 'react';
import { Modal } from './Modal';
import { Badge } from './Badge';
import { CameraCaptureField } from './CameraCaptureField';
import { AadhaarNumberToggle, AadhaarDualPhotoGrid } from './AadhaarIdentityView';
import { qrService } from '../services/qrService';
import { formatAadhaarInput, validateAadhaarClient } from '../utils/aadhaarUtils';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Award,
  User,
  CreditCard,
  Unlink,
  Pencil,
  Save
} from 'lucide-react';

/**
 * Reusable Modal to View, Link, Edit, or Unlink Attendee Aadhaar + Live Selfie + Aadhaar Card Photo
 */
export const AadhaarBindModal = ({ isOpen, onClose, pass, onUpdated }) => {
  const [mode, setMode] = useState('view'); // 'view' | 'edit'
  const [holderName, setHolderName] = useState('');
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [selfieDataUrl, setSelfieDataUrl] = useState('');
  const [aadhaarPhotoDataUrl, setAadhaarPhotoDataUrl] = useState('');

  // Existing blob URLs when editing an already-linked pass
  const [existingSelfieUrl, setExistingSelfieUrl] = useState(null);
  const [existingAadhaarUrl, setExistingAadhaarUrl] = useState(null);

  const [saving, setSaving] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const isLinked = Boolean(pass?.aadhaar_linked);
  const isVerified = pass?.status === 'VERIFIED';
  const isRevoked = pass?.status === 'REVOKED';
  const isGolden =
    pass?.pass_type === 'GOLDEN' || /^(BRASS|GOLD)-/i.test(String(pass?.qr_number || '').trim());

  useEffect(() => {
    if (!isOpen || !pass) return;
    setError('');
    setSuccessMsg('');
    setSelfieDataUrl('');
    setAadhaarPhotoDataUrl('');
    setHolderName(pass.holder_name || '');
    setAadhaarInput(pass.aadhaar_full ? formatAadhaarInput(pass.aadhaar_full) : '');
    setMode(pass.aadhaar_linked ? 'view' : 'edit');
    setRefreshKey((k) => k + 1);
  }, [isOpen, pass?.id, pass?.aadhaar_linked]);

  useEffect(() => {
    let urlsToRevoke = [];
    let cancelled = false;

    if (!isOpen || !pass?.id || mode !== 'edit') {
      setExistingSelfieUrl(null);
      setExistingAadhaarUrl(null);
      return () => {};
    }

    if (pass.has_selfie_photo) {
      qrService
        .fetchAadhaarPhotoObjectUrl(pass.id, 'selfie')
        .then((u) => {
          if (cancelled) window.URL.revokeObjectURL(u);
          else {
            urlsToRevoke.push(u);
            setExistingSelfieUrl(u);
          }
        })
        .catch(() => {});
    }
    if (pass.has_aadhaar_photo) {
      qrService
        .fetchAadhaarPhotoObjectUrl(pass.id, 'aadhaar')
        .then((u) => {
          if (cancelled) window.URL.revokeObjectURL(u);
          else {
            urlsToRevoke.push(u);
            setExistingAadhaarUrl(u);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      urlsToRevoke.forEach((u) => window.URL.revokeObjectURL(u));
    };
  }, [isOpen, pass?.id, mode, refreshKey]);

  if (!pass) return null;

  const aadhaarCheck = validateAadhaarClient(aadhaarInput);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!aadhaarCheck.valid) {
      setError(aadhaarCheck.message || 'Please enter a valid 12-digit Aadhaar number.');
      return;
    }

    if (!selfieDataUrl && !pass.has_selfie_photo) {
      setError('Attendee Live Selfie photo is required.');
      return;
    }

    if (!aadhaarPhotoDataUrl && !pass.has_aadhaar_photo) {
      setError('Aadhaar Card photo is required.');
      return;
    }

    setSaving(true);
    try {
      const res = await qrService.bindAadhaar(pass.id, {
        holderName: holderName.trim(),
        aadhaarNumber: aadhaarCheck.digits,
        selfiePhoto: selfieDataUrl || undefined,
        aadhaarPhoto: aadhaarPhotoDataUrl || undefined
      });

      if (res?.success) {
        setSuccessMsg(res.message || 'Aadhaar & Live Selfie linked successfully.');
        setRefreshKey((k) => k + 1);
        if (onUpdated) onUpdated(res.data);
        setMode('view');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save Aadhaar details.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    if (!window.confirm(`Unlink Aadhaar & delete stored photos for pass ${pass.qr_number}?`)) {
      return;
    }
    setUnlinking(true);
    setError('');
    try {
      const res = await qrService.unlinkAadhaar(pass.id);
      if (res?.success) {
        if (onUpdated) {
          onUpdated({
            ...pass,
            holder_name: null,
            aadhaar_linked: false,
            aadhaar_masked: null,
            aadhaar_full: null,
            has_aadhaar_photo: false,
            has_selfie_photo: false,
            aadhaar_bound_at: null
          });
        }
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to unlink Aadhaar.');
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && !unlinking && onClose()}
      title={`Aadhaar Verification Profile • ${pass.qr_number}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Pass Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-mono text-sm font-black ${
                isGolden ? 'text-[#B45309]' : 'text-verix-navy'
              }`}
            >
              {pass.qr_number}
            </span>
            {isGolden ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-amber-100 to-yellow-200 text-amber-900 border border-amber-300">
                <Award className="w-3 h-3 text-amber-600" />
                Brass Pass
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-slate-700 border border-slate-200">
                Silver Pass
              </span>
            )}
            <Badge status={pass.status} size="sm" />
          </div>

          <div className="flex items-center gap-2">
            {isLinked && mode === 'view' && !isVerified && !isRevoked && (
              <>
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-verix-blue border border-blue-200 text-xs font-semibold"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={handleUnlink}
                  disabled={unlinking}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-semibold disabled:opacity-50"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>{unlinking ? 'Unlinking...' : 'Unlink'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* VIEW MODE */}
        {mode === 'view' && isLinked ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Attendee Name
                </p>
                <p className="text-sm font-extrabold text-verix-navy mt-0.5">
                  {pass.holder_name || 'Not Specified'}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Aadhaar Number (Eye to Reveal)
                </p>
                <AadhaarNumberToggle
                  masked={pass.aadhaar_masked}
                  full={pass.aadhaar_full}
                  size="md"
                />
              </div>
            </div>

            <AadhaarDualPhotoGrid
              qrId={pass.id}
              hasSelfiePhoto={Boolean(pass.has_selfie_photo)}
              hasAadhaarPhoto={Boolean(pass.has_aadhaar_photo)}
              refreshKey={refreshKey}
              heightClass="h-48 sm:h-56"
            />

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-verix-navy hover:bg-verix-blue text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        ) : isVerified || isRevoked ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
            {isVerified
              ? 'This pass has already been verified at the gate. Aadhaar details cannot be modified.'
              : 'This pass is revoked. Restore it to Unused before linking Aadhaar details.'}
          </div>
        ) : (
          /* EDIT / LINK MODE */
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-verix-navy mb-1">
                  Attendee Full Name (Optional)
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={holderName}
                    onChange={(e) => setHolderName(e.target.value)}
                    placeholder="e.g. Mohamed Ibrahim"
                    maxLength={120}
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-verix-navy mb-1">
                  12-Digit Aadhaar Number *
                </label>
                <div className="relative">
                  <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={aadhaarInput}
                    onChange={(e) => setAadhaarInput(formatAadhaarInput(e.target.value))}
                    placeholder="XXXX XXXX XXXX"
                    className={`w-full pl-9 pr-3 py-2 font-mono font-bold text-xs sm:text-sm bg-slate-50 border rounded-xl focus:outline-none focus:ring-2 ${
                      aadhaarCheck.complete
                        ? aadhaarCheck.valid
                          ? 'border-emerald-400 focus:ring-emerald-200 text-emerald-900'
                          : 'border-red-400 focus:ring-red-200 text-red-700'
                        : 'border-slate-200 focus:ring-verix-blue/20'
                    }`}
                  />
                </div>
                {aadhaarCheck.message && (
                  <p
                    className={`text-[10px] font-semibold mt-1 ${
                      aadhaarCheck.valid
                        ? 'text-emerald-600'
                        : aadhaarCheck.complete
                        ? 'text-red-600'
                        : 'text-slate-400'
                    }`}
                  >
                    {aadhaarCheck.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CameraCaptureField
                kind="selfie"
                label="Attendee Live Selfie"
                subtitle="Clear face photo for gate comparison"
                value={selfieDataUrl}
                existingPhotoUrl={existingSelfieUrl}
                onChange={setSelfieDataUrl}
                required={!pass.has_selfie_photo}
              />

              <CameraCaptureField
                kind="aadhaar"
                label="Aadhaar Card Photo"
                subtitle="Clear photo of front of Aadhaar card"
                value={aadhaarPhotoDataUrl}
                existingPhotoUrl={existingAadhaarUrl}
                onChange={setAadhaarPhotoDataUrl}
                required={!pass.has_aadhaar_photo}
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              {isLinked && (
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-verix-navy hover:bg-verix-blue text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saving Securely...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>{isLinked ? 'Update Aadhaar Profile' : 'Link Aadhaar & Selfie'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
