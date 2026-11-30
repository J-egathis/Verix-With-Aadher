import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { eventService } from '../services/eventService';
import { qrService } from '../services/qrService';
import { Badge } from '../components/Badge';
import { CameraCaptureField } from '../components/CameraCaptureField';
import { AadhaarNumberToggle, AadhaarDualPhotoGrid } from '../components/AadhaarIdentityView';
import { AadhaarBindModal } from '../components/AadhaarBindModal';
import { formatAadhaarInput, validateAadhaarClient } from '../utils/aadhaarUtils';
import { formatISTDateTime } from '../utils/dateUtils';
import {
  Fingerprint,
  QrCode,
  Search,
  Camera,
  X,
  ShieldCheck,
  ShieldAlert,
  User,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Award,
  Save,
  RotateCcw,
  Eye,
  Lock,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';

export const AadhaarBindingPage = () => {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [updatingPolicy, setUpdatingPolicy] = useState(false);

  // Pass Lookup state (Scan QR OR Enter Pass Number)
  const [lookupTab, setLookupTab] = useState('manual'); // 'manual' | 'scan'
  const [passNumberInput, setPassNumberInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');

  // QR Scanner inside Registration Desk
  const [qrCamActive, setQrCamActive] = useState(false);
  const [qrCamError, setQrCamError] = useState('');
  const qrScannerRef = useRef(null);

  // Currently selected pass for binding
  const [activePass, setActivePass] = useState(null);
  const [holderName, setHolderName] = useState('');
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [selfieDataUrl, setSelfieDataUrl] = useState('');
  const [aadhaarPhotoDataUrl, setAadhaarPhotoDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [photoRefreshKey, setPhotoRefreshKey] = useState(0);

  // Recently Linked Passes list
  const [linkedList, setLinkedList] = useState([]);
  const [linkedTotal, setLinkedTotal] = useState(0);
  const [linkedSearch, setLinkedSearch] = useState('');
  const [loadingLinked, setLoadingLinked] = useState(false);
  const [modalPass, setModalPass] = useState(null);

  const selectedEvent = events.find((e) => String(e.id) === String(selectedEventId)) || events[0];
  const isStrictAadhaar =
    selectedEvent?.require_aadhaar === undefined ? true : Boolean(selectedEvent.require_aadhaar);

  const loadEvents = async () => {
    try {
      const res = await eventService.getEvents();
      if (res?.success && Array.isArray(res.data)) {
        setEvents(res.data);
        if (!selectedEventId && res.data.length > 0) {
          setSelectedEventId(String(res.data[0].id));
        }
      }
    } catch {}
  };

  const loadLinkedPasses = async (evId = selectedEventId, search = linkedSearch) => {
    if (!evId) return;
    setLoadingLinked(true);
    try {
      const res = await qrService.getQRCodesByEvent(evId, {
        page: 1,
        limit: 50,
        aadhaarStatus: 'LINKED',
        search
      });
      if (res?.success) {
        setLinkedList(res.data.items || []);
        setLinkedTotal(res.data.pagination?.total || 0);
      }
    } catch {}
    setLoadingLinked(false);
  };

  useEffect(() => {
    loadEvents();
    return () => {
      stopQrScanner();
    };
  }, []);

  useEffect(() => {
    if (selectedEventId) {
      loadLinkedPasses(selectedEventId, linkedSearch);
    }
  }, [selectedEventId]);

  const stopQrScanner = async () => {
    if (qrScannerRef.current) {
      try {
        if (qrScannerRef.current.isScanning) {
          await qrScannerRef.current.stop();
        }
      } catch {}
      try {
        qrScannerRef.current.clear();
      } catch {}
      qrScannerRef.current = null;
    }
    setQrCamActive(false);
  };

  const startQrScanner = async () => {
    setQrCamError('');
    setLookupError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setQrCamError(
        'Camera QR scanner requires HTTPS or localhost. On plain HTTP LAN, use the HTTPS link or enter Pass Number manually.'
      );
      return;
    }

    await stopQrScanner();
    try {
      const scanner = new Html5Qrcode('bind-qr-reader', {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false
      });
      qrScannerRef.current = scanner;

      const onDecoded = async (text) => {
        await stopQrScanner();
        await performLookup({ rawScan: text });
      };

      const cfg = { fps: 14, qrbox: { width: 200, height: 200 } };
      try {
        await scanner.start({ facingMode: 'environment' }, cfg, onDecoded, () => {});
      } catch {
        const cams = await Html5Qrcode.getCameras();
        if (!cams || cams.length === 0) throw new Error('No camera found');
        await scanner.start(cams[0].id, cfg, onDecoded, () => {});
      }
      setQrCamActive(true);
    } catch (err) {
      setQrCamError('Unable to open camera. Please check camera permission or use Pass Number search.');
      await stopQrScanner();
    }
  };

  const populateActivePass = (data) => {
    setActivePass(data);
    setHolderName(data.holder_name || '');
    setAadhaarInput(data.aadhaar_full ? formatAadhaarInput(data.aadhaar_full) : '');
    setSelfieDataUrl('');
    setAadhaarPhotoDataUrl('');
    setFormError('');
    setFormSuccess('');
    setPhotoRefreshKey((k) => k + 1);
  };

  const performLookup = async (payload) => {
    setLookingUp(true);
    setLookupError('');
    setFormError('');
    setFormSuccess('');
    try {
      const res = await qrService.lookupPassForAadhaar(payload);
      if (res?.success && res.data) {
        populateActivePass(res.data);
      }
    } catch (err) {
      setActivePass(null);
      setLookupError(err.response?.data?.message || 'Pass not found.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleManualLookup = async (e) => {
    e.preventDefault();
    if (!passNumberInput.trim()) return;
    await performLookup({
      eventId: selectedEventId || undefined,
      qrNumber: passNumberInput.trim()
    });
  };

  const handleToggleAadhaarPolicy = async (nextStrict) => {
    if (!selectedEvent?.id || updatingPolicy) return;
    setUpdatingPolicy(true);
    try {
      const res = await eventService.updateEvent(selectedEvent.id, {
        require_aadhaar: nextStrict
      });
      if (res?.success) {
        setEvents((prev) =>
          prev.map((ev) =>
            ev.id === selectedEvent.id ? { ...ev, require_aadhaar: nextStrict ? 1 : 0 } : ev
          )
        );
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update Aadhaar gate policy.');
    } finally {
      setUpdatingPolicy(false);
    }
  };

  const aadhaarCheck = validateAadhaarClient(aadhaarInput);

  const handleBindSubmit = async (e) => {
    e.preventDefault();
    if (!activePass) return;

    setFormError('');
    setFormSuccess('');

    if (!aadhaarCheck.valid) {
      setFormError(aadhaarCheck.message || 'Please enter a valid 12-digit Aadhaar number.');
      return;
    }

    if (!selfieDataUrl && !activePass.has_selfie_photo) {
      setFormError('Attendee Live Selfie photo is required.');
      return;
    }

    if (!aadhaarPhotoDataUrl && !activePass.has_aadhaar_photo) {
      setFormError('Aadhaar Card photo is required.');
      return;
    }

    setSaving(true);
    try {
      const res = await qrService.bindAadhaar(activePass.id, {
        holderName: holderName.trim(),
        aadhaarNumber: aadhaarCheck.digits,
        selfiePhoto: selfieDataUrl || undefined,
        aadhaarPhoto: aadhaarPhotoDataUrl || undefined
      });
      if (res?.success) {
        populateActivePass(res.data);
        setFormSuccess(
          `Pass ${res.data.qr_number} linked to Aadhaar ${res.data.aadhaar_masked} with Live Selfie & Aadhaar Card Photo!`
        );
        loadLinkedPasses(selectedEventId, linkedSearch);
        loadEvents();
      }
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to bind Aadhaar to pass.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetForNext = () => {
    setActivePass(null);
    setPassNumberInput('');
    setHolderName('');
    setAadhaarInput('');
    setSelfieDataUrl('');
    setAadhaarPhotoDataUrl('');
    setFormError('');
    setFormSuccess('');
    setLookupError('');
  };

  return (
    <div className="space-y-6">
      {/* Page Header + Event Selector */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-verix-blue border border-blue-200">
              <Fingerprint className="w-3 h-3" />
              Aadhaar + Live Selfie Binding
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy mt-1">
            Aadhaar Pass Binding Desk
          </h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Link each Silver / Brass QR pass with attendee&apos;s 12-digit Aadhaar (Verhoeff verified), Live Selfie &amp; Aadhaar Card Photo — strictly 1 pass per Aadhaar per event.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
              handleResetForNext();
            }}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-verix-navy focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} ({Number(ev.aadhaar_linked_qrs || 0)}/{Number(ev.total_qrs || 0)} Linked)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Gate Unlinked Pass Policy Banner */}
      {selectedEvent && (
        <div
          className={`rounded-2xl p-4 sm:p-5 border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            isStrictAadhaar
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-amber-50/80 border-amber-300'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isStrictAadhaar
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 text-white'
              }`}
            >
              {isStrictAadhaar ? <Lock className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs sm:text-sm font-extrabold text-verix-navy uppercase tracking-wide">
                  Gate Unlinked Pass Policy
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                    isStrictAadhaar
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {isStrictAadhaar ? 'Strict Block Active' : 'Warning Override Mode'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {isStrictAadhaar
                  ? 'Unlinked QR passes are BLOCKED at the gate scanner until Aadhaar + Live Selfie are linked.'
                  : 'Unlinked QR passes show a prominent "Aadhaar Not Linked" warning, allowing the officer to manually Confirm or Reject entry.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shrink-0 self-start md:self-auto">
            <button
              type="button"
              disabled={updatingPolicy}
              onClick={() => handleToggleAadhaarPolicy(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                isStrictAadhaar
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Strict Block
            </button>
            <button
              type="button"
              disabled={updatingPolicy}
              onClick={() => handleToggleAadhaarPolicy(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                !isStrictAadhaar
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Allow w/ Warning
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Workspace: Step 1 (Select/Scan Pass) + Step 2 (Capture & Bind Aadhaar) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Step 1 — Find or Scan Physical Pass */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-verix-navy text-white text-xs font-black flex items-center justify-center">
                1
              </span>
              <h2 className="text-sm font-extrabold text-verix-navy">Select QR Pass</h2>
            </div>
            {activePass && (
              <button
                type="button"
                onClick={handleResetForNext}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-verix-blue hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Next Pass</span>
              </button>
            )}
          </div>

          {/* Toggle Tabs: Enter Pass Number vs Live Camera QR Scan */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                stopQrScanner();
                setLookupTab('manual');
              }}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                lookupTab === 'manual'
                  ? 'bg-white text-verix-navy shadow-xs'
                  : 'text-slate-600 hover:text-verix-navy'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Pass Number</span>
            </button>
            <button
              type="button"
              onClick={() => setLookupTab('scan')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                lookupTab === 'scan'
                  ? 'bg-white text-verix-navy shadow-xs'
                  : 'text-slate-600 hover:text-verix-navy'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Scan Pass QR</span>
            </button>
          </div>

          {lookupTab === 'manual' ? (
            <form onSubmit={handleManualLookup} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Enter Silver / Brass Pass Number
                </label>
                <input
                  type="text"
                  value={passNumberInput}
                  onChange={(e) => setPassNumberInput(e.target.value.toUpperCase())}
                  placeholder="e.g. SILVER-0001 or BRASS-001"
                  className="w-full px-3.5 py-2.5 font-mono font-bold text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp || !passNumberInput.trim()}
                className="w-full py-2.5 px-4 rounded-xl bg-verix-navy hover:bg-verix-blue text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                {lookingUp ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Load Pass Details</span>
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="relative w-full h-56 rounded-xl overflow-hidden bg-slate-900/5 border-2 border-dashed border-slate-300 flex items-center justify-center">
                <div id="bind-qr-reader" className="w-full h-full" />
                {!qrCamActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-slate-50">
                    <QrCode className="w-9 h-9 text-verix-blue mb-2" />
                    <p className="text-xs font-bold text-verix-navy">Scan Printed Pass QR</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
                      Point camera at any Silver or Brass pass to load it instantly
                    </p>
                    <button
                      type="button"
                      onClick={startQrScanner}
                      className="px-4 py-2 rounded-xl bg-verix-blue hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Start QR Scanner</span>
                    </button>
                  </div>
                )}
                {qrCamActive && (
                  <button
                    type="button"
                    onClick={stopQrScanner}
                    className="absolute top-2 right-2 z-20 p-1.5 rounded-full bg-red-600 text-white shadow-sm"
                    title="Stop Scanner"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {qrCamError && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
                  {qrCamError}
                </div>
              )}
            </div>
          )}

          {lookupError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          {/* Loaded Pass Mini Card */}
          {activePass && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-base font-black ${
                    activePass.pass_type === 'GOLDEN' ? 'text-[#B45309]' : 'text-verix-navy'
                  }`}
                >
                  {activePass.qr_number}
                </span>
                <Badge status={activePass.status} size="sm" />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {activePass.pass_type === 'GOLDEN' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                    <Award className="w-3 h-3 text-amber-600" />
                    Brass Pass
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full font-semibold bg-white text-slate-700 border border-slate-200">
                    Silver Pass
                  </span>
                )}
                <Badge status={activePass.aadhaar_linked ? 'LINKED' : 'UNLINKED'} size="sm" />
              </div>
              <p className="text-[11px] text-slate-500 truncate">{activePass.event_name}</p>
            </div>
          )}
        </div>

        {/* RIGHT: Step 2 — Enter Aadhaar Number + Capture Live Selfie + Aadhaar Card Photo */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-verix-blue text-white text-xs font-black flex items-center justify-center">
                2
              </span>
              <h2 className="text-sm font-extrabold text-verix-navy">
                Attendee Aadhaar &amp; Dual Photo Verification Binding
              </h2>
            </div>
            {activePass?.aadhaar_linked && (
              <AadhaarNumberToggle
                masked={activePass.aadhaar_masked}
                full={activePass.aadhaar_full}
                size="sm"
              />
            )}
          </div>

          {!activePass ? (
            <div className="py-14 text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Fingerprint className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-verix-navy">
                Scan or Load a QR Pass on the Left to Begin
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Enter any pass number like <span className="font-mono font-bold">SILVER-0001</span> or{' '}
                <span className="font-mono font-bold">BRASS-001</span>, or scan a printed ticket QR to capture the attendee&apos;s live selfie &amp; Aadhaar card photo.
              </p>
            </div>
          ) : activePass.status !== 'UNUSED' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="font-bold">
                    Pass {activePass.qr_number} is {activePass.status}.
                  </p>
                  <p className="mt-0.5">
                    Only <span className="font-bold">UNUSED</span> passes can be newly linked or modified.
                  </p>
                </div>
              </div>
              {activePass.aadhaar_linked && (
                <AadhaarDualPhotoGrid
                  qrId={activePass.id}
                  hasSelfiePhoto={activePass.has_selfie_photo}
                  hasAadhaarPhoto={activePass.has_aadhaar_photo}
                  refreshKey={photoRefreshKey}
                  heightClass="h-48 sm:h-56"
                />
              )}
            </div>
          ) : (
            <form onSubmit={handleBindSubmit} className="space-y-5">
              {formError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{formSuccess}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetForNext}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                  >
                    Bind Next Pass →
                  </button>
                </div>
              )}

              {/* Existing Saved Photos Preview if Already Linked */}
              {activePass.aadhaar_linked && !selfieDataUrl && !aadhaarPhotoDataUrl && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Currently Saved Photos for {activePass.qr_number}
                    </span>
                    <span className="text-[10px] text-emerald-700 font-medium">
                      Capture/upload below to replace either photo
                    </span>
                  </div>
                  <AadhaarDualPhotoGrid
                    qrId={activePass.id}
                    hasSelfiePhoto={activePass.has_selfie_photo}
                    hasAadhaarPhoto={activePass.has_aadhaar_photo}
                    refreshKey={photoRefreshKey}
                    heightClass="h-36 sm:h-44"
                  />
                </div>
              )}

              {/* Attendee Name + 12-Digit Aadhaar */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-verix-navy mb-1.5">
                    Attendee Full Name (Optional)
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      placeholder="Full name as on Aadhaar card"
                      maxLength={120}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-verix-navy mb-1.5">
                    12-Digit Aadhaar Number *
                  </label>
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={aadhaarInput}
                      onChange={(e) => setAadhaarInput(formatAadhaarInput(e.target.value))}
                      placeholder="2345 6789 0123"
                      className={`w-full pl-10 pr-3.5 py-2.5 font-mono font-bold text-sm bg-slate-50 border rounded-xl focus:outline-none focus:ring-2 ${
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
                      className={`text-[11px] font-semibold mt-1 ${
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

              {/* Dual Camera Capture Fields: Live Selfie + Aadhaar Card Photo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <CameraCaptureField
                  kind="selfie"
                  label="Attendee Live Selfie"
                  subtitle="Front face photo for gate officer match"
                  value={selfieDataUrl}
                  onChange={setSelfieDataUrl}
                  required={!activePass.has_selfie_photo}
                />

                <CameraCaptureField
                  kind="aadhaar"
                  label="Aadhaar Card Photo"
                  subtitle="Clear photo of attendee's Aadhaar card"
                  value={aadhaarPhotoDataUrl}
                  onChange={setAadhaarPhotoDataUrl}
                  required={!activePass.has_aadhaar_photo}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500">
                  Aadhaar is encrypted with AES-256-GCM &amp; masked (<span className="font-mono">XXXX XXXX 9012</span>) by default.
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-verix-navy hover:bg-verix-blue text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Encrypting &amp; Linking...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>
                        {activePass.aadhaar_linked
                          ? `Update Pass ${activePass.qr_number}`
                          : `Save & Link Pass ${activePass.qr_number}`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Linked Passes Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-verix-navy uppercase tracking-wider">
              Aadhaar-Linked Passes ({linkedTotal.toLocaleString()})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tap the Eye icon to reveal full 12-digit Aadhaar or View Photos to inspect Live Selfie &amp; Aadhaar Card
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={linkedSearch}
                onChange={(e) => {
                  const v = e.target.value;
                  setLinkedSearch(v);
                  loadLinkedPasses(selectedEventId, v);
                }}
                placeholder="Search pass, name, last 4..."
                className="pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl w-56 focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
            </div>
            <button
              type="button"
              onClick={() => loadLinkedPasses(selectedEventId, linkedSearch)}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600"
              title="Refresh list"
            >
              <RefreshCw className={`w-4 h-4 ${loadingLinked ? 'animate-spin text-verix-blue' : ''}`} />
            </button>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">Pass Number</th>
                <th className="py-3 px-3 whitespace-nowrap">Attendee Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Aadhaar Number</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Status</th>
                <th className="py-3 px-3 whitespace-nowrap">Linked At</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Photos / Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingLinked && linkedList.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400">
                    Loading linked passes...
                  </td>
                </tr>
              ) : linkedList.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400">
                    No passes have been linked with Aadhaar for this event yet.
                  </td>
                </tr>
              ) : (
                linkedList.map((item) => {
                  const isGold =
                    item.pass_type === 'GOLDEN' ||
                    /^(BRASS|GOLD)-/i.test(String(item.qr_number || '').trim());
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono font-bold ${
                            isGold ? 'text-[#B45309]' : 'text-verix-navy'
                          }`}
                        >
                          {item.qr_number}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700 whitespace-nowrap">
                        {item.holder_name || '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <AadhaarNumberToggle
                          masked={item.aadhaar_masked}
                          full={item.aadhaar_full}
                          size="sm"
                        />
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <Badge status={item.status} size="sm" />
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {item.aadhaar_bound_at ? formatISTDateTime(item.aadhaar_bound_at) : '—'}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setModalPass(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-verix-blue border border-blue-200 font-semibold text-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Photos</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect / Edit / Unlink Modal */}
      <AadhaarBindModal
        isOpen={!!modalPass}
        onClose={() => setModalPass(null)}
        pass={modalPass}
        onUpdated={(updated) => {
          setModalPass(updated?.aadhaar_linked ? updated : null);
          loadLinkedPasses(selectedEventId, linkedSearch);
          loadEvents();
        }}
      />
    </div>
  );
};
