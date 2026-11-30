import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import confetti from 'canvas-confetti';
import { useAuth } from '../context/AuthContext';
import { verifyService } from '../services/verifyService';
import { sessionStore } from '../services/sessionStore';
import { soundManager } from '../utils/soundEffects';
import { AadhaarNumberToggle, AadhaarDualPhotoGrid } from '../components/AadhaarIdentityView';
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Volume2,
  VolumeX,
  History,
  X,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  ArrowRight,
  LayoutDashboard,
  MapPin,
  Award,
  RefreshCw,
  UserCheck,
  Ban
} from 'lucide-react';

export const ScannerAppPage = () => {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();

  // Scanner hardware & lifecycle states (Strictly In-Box Live Scanner Only)
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    'Tap Scan QR Code below to scan directly inside this box.'
  );
  const [scanHintError, setScanHintError] = useState('');
  const [isMuted, setIsMuted] = useState(false);

  // Scanning & Request Lock
  const [isProcessing, setIsProcessing] = useState(false);
  const [decisionLoading, setDecisionLoading] = useState(''); // '' | 'confirm' | 'reject'
  const [scanResult, setScanResult] = useState(null);

  // Personal scan history drawer
  const [showHistory, setShowHistory] = useState(false);
  const [historyData, setHistoryData] = useState({
    recentScans: [],
    todayStats: {
      total: 0,
      verified: 0,
      goldenVerified: 0,
      normalVerified: 0,
      duplicates: 0,
      invalid: 0
    }
  });

  const html5QrCodeRef = useRef(null);
  const isStartingRef = useRef(false);
  const isProcessingRef = useRef(false);
  const barcodeDetectorTimerRef = useRef(null);

  // Helper: Redirect plain HTTP LAN mobile browsers to HTTPS port 5443 so live in-box WebRTC camera works
  const redirectToSecureLanScannerIfNeeded = () => {
    const host = window.location.hostname;
    const isPrivateLanIp = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host);
    if (!window.isSecureContext && isPrivateLanIp && window.location.protocol === 'http:') {
      const token = sessionStore.getToken() || '';
      const savedUser = sessionStore.getUserRaw() || '';
      const gateToken = localStorage.getItem('verix_gate_token') || '';
      const params = new URLSearchParams();
      if (gateToken) params.set('verix_gate', gateToken);
      if (token) params.set('verix_token', token);
      if (savedUser) params.set('verix_user', savedUser);
      const targetUrl = `https://${host}:5443/scanner?${params.toString()}`;
      window.location.href = targetUrl;
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (redirectToSecureLanScannerIfNeeded()) {
      return;
    }

    // Strictly lock page scroll on mobile/desktop while inside Scanner viewport
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    window.scrollTo(0, 0);

    loadPersonalHistory();

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      stopCamera();
    };
  }, []);

  const loadPersonalHistory = async () => {
    try {
      const res = await verifyService.getMyScans({ limit: 20 });
      if (res.success) {
        setHistoryData(res.data);
      }
    } catch (err) {
      console.warn('Failed to load history:', err);
    }
  };

  // Single unified action for "Scan QR Code" — ALWAYS scans inside the box, NEVER opens external camera app
  const handleScanButtonClick = async () => {
    setScanHintError('');

    if (redirectToSecureLanScannerIfNeeded()) {
      return;
    }

    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScanHintError(
        'In-box live camera requires a secure HTTPS connection. Please open the HTTPS site link.'
      );
      return;
    }

    await startLiveCamera({ targetFacingMode: facingMode, targetDeviceId: selectedCameraId });
  };

  // Attach native BarcodeDetector loop on live <video> element for instant in-box QR detection
  const startNativeVideoBarcodeLoop = () => {
    if (barcodeDetectorTimerRef.current) {
      clearInterval(barcodeDetectorTimerRef.current);
      barcodeDetectorTimerRef.current = null;
    }

    if (!('BarcodeDetector' in window)) return;

    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      barcodeDetectorTimerRef.current = setInterval(async () => {
        if (isProcessingRef.current) return;
        const videoEl = document.querySelector('#qr-reader video');
        if (!videoEl || videoEl.readyState < 2) return;
        try {
          const barcodes = await detector.detect(videoEl);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            onScanSuccess(barcodes[0].rawValue);
          }
        } catch {
          // Ignore single frame detection error
        }
      }, 120);
    } catch {
      // BarcodeDetector not supported on this browser; Html5Qrcode handles decoding
    }
  };

  const startLiveCamera = async ({
    targetFacingMode = 'environment',
    targetDeviceId = ''
  } = {}) => {
    if (isStartingRef.current) return false;
    isStartingRef.current = true;
    setIsStartingCamera(true);
    setScanHintError('');
    setStatusMessage('Activating in-box scanner...');

    try {
      await stopCamera();

      const qrScanner = new Html5Qrcode('qr-reader', {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false
      });
      html5QrCodeRef.current = qrScanner;

      const scanConfig = {
        fps: 18,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const minEdge = Math.min(viewfinderWidth || 240, viewfinderHeight || 240);
          const safeMax = Math.max(120, minEdge - 16);
          const size = Math.min(Math.max(120, Math.floor(minEdge * 0.8)), safeMax);
          return { width: size, height: size };
        }
      };

      let started = false;

      // 1. If user explicitly picked a specific camera deviceId, try it first
      if (targetDeviceId) {
        try {
          await qrScanner.start(
            { deviceId: { exact: targetDeviceId } },
            scanConfig,
            onScanSuccess,
            () => {}
          );
          started = true;
        } catch {
          started = false;
        }
      }

      // 2. Strictly prefer Rear/Back camera ('environment') on mobile phones first
      if (!started) {
        try {
          await qrScanner.start(
            { facingMode: { exact: targetFacingMode } },
            scanConfig,
            onScanSuccess,
            () => {}
          );
          started = true;
        } catch {
          started = false;
        }
      }

      // 3. Soft facingMode fallback (works on laptops/PCs with single webcam as well)
      if (!started) {
        try {
          await qrScanner.start(
            { facingMode: targetFacingMode },
            scanConfig,
            onScanSuccess,
            () => {}
          );
          started = true;
        } catch {
          started = false;
        }
      }

      // 4. Enumerated camera ID fallback (prioritizing back/rear camera label)
      if (!started) {
        const devs = await Html5Qrcode.getCameras();
        if (devs && devs.length > 0) {
          setCameras(devs);
          const backCam = devs.find((d) =>
            /back|rear|environment/i.test(String(d.label || ''))
          );
          const chosenId =
            targetFacingMode === 'environment' && backCam ? backCam.id : devs[0].id;
          setSelectedCameraId(chosenId);
          await qrScanner.start(chosenId, scanConfig, onScanSuccess, () => {});
          started = true;
        }
      }

      if (!started) {
        throw new Error('No camera stream available');
      }

      // Force inline playback inside the box so mobile browsers NEVER open fullscreen video
      const videoEl = document.querySelector('#qr-reader video');
      if (videoEl) {
        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('webkit-playsinline', 'true');
        videoEl.muted = true;
        videoEl.disablePictureInPicture = true;
      }

      // Sync active camera metadata with zero hardware delay
      if (navigator.mediaDevices?.enumerateDevices) {
        try {
          const mediaDevs = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = mediaDevs
            .filter((d) => d.kind === 'videoinput')
            .map((d, idx) => ({
              id: d.deviceId,
              label: d.label || `Camera ${idx + 1}`
            }));
          if (videoInputs.length > 0) {
            setCameras(videoInputs);
          }
          const activeTrack = videoEl?.srcObject?.getVideoTracks?.()?.[0];
          const activeId = activeTrack?.getSettings?.()?.deviceId;
          if (activeId) {
            setSelectedCameraId(activeId);
          }
        } catch {
          // Ignore enumeration error
        }
      }

      setCameraActive(true);
      setIsStartingCamera(false);
      isStartingRef.current = false;
      startNativeVideoBarcodeLoop();
      return true;
    } catch (err) {
      console.warn('In-box camera stream unavailable:', err);
      setCameraActive(false);
      setIsStartingCamera(false);
      isStartingRef.current = false;
      setStatusMessage('Tap Scan QR Code below to scan directly inside this box.');
      setScanHintError(
        'Camera permission required. Please allow browser camera access and tap Scan QR Code.'
      );
      return false;
    }
  };

  // Switch between rear and front camera strictly inside the scanner box
  const handleSwitchCamera = async () => {
    if (isStartingRef.current || isProcessingRef.current) return;
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setSelectedCameraId('');
    const ok = await startLiveCamera({ targetFacingMode: nextFacing, targetDeviceId: '' });
    if (!ok && cameras.length > 1) {
      const currentIdx = cameras.findIndex((c) => c.id === selectedCameraId);
      const nextCam = cameras[(currentIdx + 1) % cameras.length];
      if (nextCam) {
        setSelectedCameraId(nextCam.id);
        await startLiveCamera({ targetFacingMode: nextFacing, targetDeviceId: nextCam.id });
      }
    }
  };

  const stopCamera = async () => {
    if (barcodeDetectorTimerRef.current) {
      clearInterval(barcodeDetectorTimerRef.current);
      barcodeDetectorTimerRef.current = null;
    }
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop();
        }
      } catch (err) {
        console.warn('Error stopping camera:', err);
      }
      try {
        html5QrCodeRef.current.clear();
      } catch {
        // Ignore clear error
      }
      html5QrCodeRef.current = null;
    }
    setCameraActive(false);
  };

  // Live camera scan callback (protected by synchronous ref lock)
  const onScanSuccess = async (decodedText) => {
    if (isProcessingRef.current) {
      return;
    }
    isProcessingRef.current = true;
    setIsProcessing(true);
    setScanHintError('');
    await processVerification(decodedText);
  };

  const processVerification = async (payload) => {
    try {
      await stopCamera();
      // Step 1 of 2-Step Verification: Inspect QR pass & load Live Selfie + Aadhaar Photo + Masked/Full Aadhaar
      const response = await verifyService.inspectQR({ rawScan: payload });
      handleVerificationResponse(response);
    } catch (err) {
      if (err.response?.data) {
        handleVerificationResponse(err.response.data);
      } else {
        handleVerificationResponse({
          success: false,
          result: 'INVALID',
          message: 'Network error or server unreachable. Please try again.'
        });
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Step 2A: Officer visually matched Attendee with Live Selfie + Aadhaar Card Photo -> Confirm & Grant Entry
  const handleConfirmEntry = async () => {
    const qrId = scanResult?.data?.qrId;
    if (!qrId || decisionLoading) return;
    setDecisionLoading('confirm');
    try {
      const response = await verifyService.confirmQR(qrId);
      handleVerificationResponse(response);
    } catch (err) {
      if (err.response?.data) {
        handleVerificationResponse(err.response.data);
      } else {
        handleVerificationResponse({
          success: false,
          result: 'INVALID',
          message: 'Network error while confirming entry. Please scan again.'
        });
      }
    } finally {
      setDecisionLoading('');
    }
  };

  // Step 2B: Officer spotted Face / Aadhaar Mismatch -> Reject Entry (pass stays UNUSED, logged as ID_MISMATCH)
  const handleRejectEntry = async () => {
    const qrId = scanResult?.data?.qrId;
    if (!qrId || decisionLoading) return;
    setDecisionLoading('reject');
    try {
      const response = await verifyService.rejectQR(
        qrId,
        'Face / Aadhaar photo mismatch at entrance'
      );
      handleVerificationResponse(response);
    } catch (err) {
      if (err.response?.data) {
        handleVerificationResponse(err.response.data);
      } else {
        handleVerificationResponse({
          success: false,
          result: 'ID_MISMATCH',
          message: 'Entry Rejected by Officer.'
        });
      }
    } finally {
      setDecisionLoading('');
    }
  };

  // Displays verification result screen and waits for Officer action
  const handleVerificationResponse = (res) => {
    setScanResult(res);

    if (res.result === 'PENDING_CONFIRMATION') {
      // Waiting for officer visual check — no final confetti or alarm yet
      return;
    }

    if (res.result === 'VERIFIED') {
      soundManager.playSuccess();
      const isGold =
        res.data?.passType === 'GOLDEN' ||
        /^(BRASS|GOLD)-/i.test(String(res.data?.qrNumber || '').trim());
      try {
        confetti({
          particleCount: isGold ? 80 : 60,
          spread: 70,
          origin: { y: 0.6 },
          ...(isGold ? { colors: ['#FFD700', '#FDE047', '#F59E0B', '#FFFBEB'] } : {})
        });
      } catch {}
    } else if (res.result === 'ALREADY_USED' || res.result === 'ID_MISMATCH') {
      soundManager.playAlreadyUsed();
    } else {
      soundManager.playInvalid();
    }

    loadPersonalHistory();
  };

  // Triggered ONLY when officer clicks "Scan Next Pass" or cancels preview — reopens live scanner inside box
  const resumeScanning = () => {
    setScanResult(null);
    setDecisionLoading('');
    isProcessingRef.current = false;
    setIsProcessing(false);
    if (window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      startLiveCamera({ targetFacingMode: facingMode, targetDeviceId: selectedCameraId });
    }
  };

  const toggleSound = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
  };

  return (
    <div className="scanner-viewport-lock w-full bg-[#F7F9FC] text-[#172033] flex flex-col justify-between select-none">
      {/* 1. COMPACT PERFECTLY ALIGNED HEADER BAR (shrink-0) */}
      <header className="shrink-0 w-full z-20 bg-white border-b border-slate-200/90 shadow-sm">
        <div className="max-w-5xl mx-auto w-full px-3 sm:px-6 h-[52px] sm:h-[60px] flex items-center justify-between gap-2">
          {/* Left: Brand & Officer */}
          <div className="flex items-center gap-2 min-w-0">
            <img src="/ms-m-logo.png" alt="MS VERIX" className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-xs sm:text-base tracking-tight text-[#101B2A] whitespace-nowrap">
                  MS VERIX
                </span>
                <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-slate-500 truncate max-w-[140px] sm:max-w-xs leading-tight">
                Officer: <span className="font-semibold text-[#172033]">{user?.full_name || 'Gate Officer'}</span>
              </p>
            </div>
          </div>

          {/* Right: Clean Compact Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={toggleSound}
              className={`h-8 w-8 sm:h-9 sm:w-9 rounded-xl border flex items-center justify-center transition-colors ${
                isMuted
                  ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-600" />}
            </button>

            <button
              onClick={() => {
                loadPersonalHistory();
                setShowHistory(true);
              }}
              className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#101B2A] border border-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600 shrink-0" />
              <span className="hidden sm:inline">My Scans</span>
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                {historyData.todayStats.verified}
              </span>
            </button>

            {isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-semibold border border-blue-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="Admin Dashboard"
              >
                <LayoutDashboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="hidden md:inline">Dashboard</span>
              </button>
            )}

            <button
              onClick={() => logout('/login')}
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-50 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-500 border border-slate-200 flex items-center justify-center transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* 2. FLEX-FITTED MAIN SCANNER CARD (Zero Scroll — Auto-scales to fit viewport) */}
      <main className="w-full flex-1 min-h-0 flex flex-col items-center justify-center px-2.5 sm:px-4 py-2 sm:py-3 overflow-hidden">
        <div className="w-full max-w-md h-full max-h-[600px] mx-auto bg-white rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/90 p-3 sm:p-5 flex flex-col items-center justify-between text-center min-h-0 overflow-hidden">
          {/* Top Event Info (shrink-0) */}
          <div className="shrink-0 w-full flex flex-col items-center">
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200/80 text-[#2563EB] text-[10px] sm:text-[11px] font-bold mb-1">
              <MapPin className="w-3 h-3 shrink-0" />
              <span>Nagore Dargah</span>
            </div>

            <h1 className="text-sm sm:text-lg font-extrabold text-[#101B2A] tracking-tight leading-tight">
              Nagore 470th Grand Annual Kanduri Festival
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 mb-2">
              Position the attendee&apos;s QR pass inside the scanner frame below
            </p>
          </div>

          {/* IN-BOX LIVE CAMERA VIEWFINDER (flex-1 min-h-0 adapts height cleanly without scrolling) */}
          <div className="relative w-full max-w-[350px] sm:max-w-[370px] flex-1 min-h-0 max-h-[360px] mx-auto rounded-2xl overflow-hidden bg-slate-50 border-2 border-slate-200 shadow-xs">
            <div id="qr-reader" className="w-full h-full" />

            {/* Subtle Floating Camera Flip Button (0px extra layout height) */}
            {cameras.length > 1 && cameraActive && !scanResult && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="absolute top-2.5 right-2.5 z-20 h-8 w-8 rounded-full bg-slate-900/60 hover:bg-slate-900/80 text-white backdrop-blur-xs border border-white/25 flex items-center justify-center shadow-sm active:scale-95 transition-all"
                title="Switch Camera"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Active Camera Reticle Overlay */}
            {cameraActive && !scanResult && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-3 z-10">
                <div className="relative w-[64%] max-w-[220px] aspect-square max-h-[74%] rounded-2xl border border-white/60 flex items-center justify-center overflow-hidden">
                  <div className="absolute top-0 left-0 w-7 h-7 sm:w-8 sm:h-8 border-t-4 border-l-4 border-emerald-500 rounded-tl-xl" />
                  <div className="absolute top-0 right-0 w-7 h-7 sm:w-8 sm:h-8 border-t-4 border-r-4 border-emerald-500 rounded-tr-xl" />
                  <div className="absolute bottom-0 left-0 w-7 h-7 sm:w-8 sm:h-8 border-b-4 border-l-4 border-emerald-500 rounded-bl-xl" />
                  <div className="absolute bottom-0 right-0 w-7 h-7 sm:w-8 sm:h-8 border-b-4 border-r-4 border-emerald-500 rounded-br-xl" />

                  <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-emerald-500 to-transparent shadow-[0_0_12px_#16A34A] animate-scanline" />
                </div>
                <span className="mt-2 px-3 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-[10px] sm:text-[11px] font-bold text-[#101B2A] shadow-xs uppercase tracking-wider">
                  Scanning QR Code...
                </span>
              </div>
            )}

            {/* Standby Overlay with Single In-Box Scan Button */}
            {!cameraActive && !isProcessing && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center bg-slate-50">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#2563EB] mb-2 shadow-xs shrink-0">
                  <Camera className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[#101B2A]">Ready to Scan QR Pass</h3>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1 max-w-[240px] leading-snug">
                  {statusMessage}
                </p>

                {scanHintError && (
                  <p className="mt-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[10px] sm:text-[11px] font-medium text-amber-800 max-w-[260px] leading-snug">
                    {scanHintError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleScanButtonClick}
                  disabled={isStartingCamera}
                  className="mt-3 sm:mt-4 w-full max-w-[220px] py-2.5 sm:py-3 px-5 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-75 active:scale-98 text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {isStartingCamera ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      <span>Opening Scanner...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>Scan QR Code</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Processing Spinner Overlay */}
            {isProcessing && (
              <div className="absolute inset-0 z-20 bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center">
                <div className="w-9 h-9 border-[3px] border-[#2563EB] border-t-transparent rounded-full animate-spin mb-2.5" />
                <p className="text-xs font-bold tracking-wider text-[#101B2A] uppercase">
                  Verifying QR Pass...
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Checking cryptographic SHA-256 status
                </p>
              </div>
            )}
          </div>

          {/* Official SP Nagapattinam Authority Tag with Tamil Nadu Police Logo (shrink-0 — Always Visible) */}
          <div className="shrink-0 mt-2 sm:mt-3 w-full max-w-[350px] sm:max-w-[370px] pt-2 sm:pt-2.5 border-t border-dashed border-slate-200 flex items-center justify-center">
            <div className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl sm:rounded-2xl bg-[#101B2A] text-white shadow-xs">
              <img
                src="/tn-police-logo.png"
                alt="Tamil Nadu Police"
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl object-contain bg-white p-0.5 shrink-0 shadow-xs"
              />
              <div className="min-w-0 flex-1 text-left">
                <span className="block text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-widest text-amber-300 leading-tight">
                  OFFICIAL SECURITY AUTHORITY
                </span>
                <span className="block text-[11px] sm:text-xs font-bold tracking-wide leading-tight text-white mt-0.5">
                  The Superintendent of Police (SP) for Nagapattinam District
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* 3. PINNED BOTTOM STATS BAR (Silver Pass + Brass Pass + Duplicates — Always Visible Without Scrolling) */}
      <footer className="shrink-0 w-full bg-white border-t border-slate-200/90 py-2 sm:py-2.5 px-2 sm:px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto flex items-center justify-center gap-2 sm:gap-5 text-[11px] sm:text-xs whitespace-nowrap">
          <div className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="text-slate-500 font-medium">Silver Pass:</span>
            <strong className="text-emerald-600 font-mono text-xs sm:text-sm">
              {historyData.todayStats.normalVerified ?? historyData.todayStats.verified}
            </strong>
          </div>

          <div className="h-3.5 w-px bg-slate-200 shrink-0" />

          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-50 via-yellow-100/80 to-amber-50 border border-amber-300/90">
            <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 shrink-0" />
            <span className="text-amber-900 font-bold">Brass Pass:</span>
            <strong className="text-[#B45309] font-mono text-xs sm:text-sm font-black">
              {historyData.todayStats.goldenVerified ?? 0}
            </strong>
          </div>

          <div className="h-3.5 w-px bg-slate-200 shrink-0" />

          <div className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            <span className="text-slate-500 font-medium">Duplicates:</span>
            <strong className="text-red-600 font-mono text-xs sm:text-sm">
              {historyData.todayStats.duplicates}
            </strong>
          </div>
        </div>
      </footer>

      {/* 4. FULL-SCREEN VERIFICATION RESULT OVERLAYS (2-Step Aadhaar + Selfie Confirm/Reject Flow) */}

      {/* CASE P: STEP 1 — PHOTO & AADHAAR VISUAL VERIFICATION SCREEN (CONFIRM OR REJECT) */}
      {scanResult?.result === 'PENDING_CONFIRMATION' && (() => {
        const d = scanResult.data || {};
        const isGoldenPass =
          d.passType === 'GOLDEN' || /^(BRASS|GOLD)-/i.test(String(d.qrNumber || '').trim());
        const isLinked = Boolean(d.aadhaarLinked);

        return (
          <div className="fixed inset-0 z-50 scanner-viewport-lock bg-[#0B1320] text-white flex flex-col justify-between p-3 sm:p-6 animate-pop-in">
            {/* Top Bar */}
            <div className="max-w-lg mx-auto w-full flex items-center justify-between gap-2 shrink-0 pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    isGoldenPass
                      ? 'bg-amber-400/20 border border-amber-400/40 text-amber-300'
                      : 'bg-blue-500/20 border border-blue-400/40 text-blue-300'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                </div>
                <span className="font-black text-xs sm:text-sm tracking-wider uppercase truncate">
                  STEP 2 • VERIFY ATTENDEE IDENTITY
                </span>
              </div>
              <button
                type="button"
                disabled={Boolean(decisionLoading)}
                onClick={resumeScanning}
                className="p-1.5 sm:p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 disabled:opacity-40"
                title="Cancel & Return to Scanner"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Center Verification Card */}
            <div className="flex-1 min-h-0 overflow-y-auto py-1">
              <div className="max-w-lg mx-auto w-full bg-white text-[#101B2A] rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-2xl space-y-3">
                {/* Pass Header */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isGoldenPass ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-[#FEF08A] via-[#FDE047] to-[#FACC15] text-[#78350F] border border-amber-400">
                        <Award className="w-3 h-3 text-[#B45309]" />
                        VIP BRASS PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        SILVER PASS
                      </span>
                    )}
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      VALID • UNUSED
                    </span>
                  </div>
                  <span
                    className={`font-mono text-lg sm:text-xl font-black ${
                      isGoldenPass ? 'text-[#B45309]' : 'text-[#101B2A]'
                    }`}
                  >
                    {d.qrNumber}
                  </span>
                </div>

                {/* Linked Identity OR Unlinked Warning */}
                {isLinked ? (
                  <>
                    {/* Dual Photo Comparison: Live Selfie + Aadhaar Card Photo */}
                    <AadhaarDualPhotoGrid
                      qrId={d.qrId}
                      hasSelfiePhoto={Boolean(d.hasSelfiePhoto)}
                      hasAadhaarPhoto={Boolean(d.hasAadhaarPhoto)}
                      heightClass="h-40 sm:h-48"
                    />

                    {/* Attendee Name + Masked Aadhaar Number with Eye Toggle */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
                      {d.holderName && (
                        <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
                          <span className="text-slate-500 font-semibold">Attendee Name</span>
                          <span className="font-extrabold text-[#101B2A] text-right truncate">
                            {d.holderName}
                          </span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-500">
                          Aadhaar Number
                        </span>
                        <AadhaarNumberToggle
                          masked={d.aadhaarMasked}
                          full={d.aadhaarFull}
                          size="md"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-left space-y-1.5">
                    <div className="flex items-center gap-2 text-amber-900">
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                      <h3 className="text-sm font-black uppercase tracking-wide">
                        Aadhaar Not Linked (Warning Mode)
                      </h3>
                    </div>
                    <p className="text-xs text-amber-900/90 leading-relaxed">
                      No Live Selfie or Aadhaar Card Photo is linked to{' '}
                      <strong className="font-mono">{d.qrNumber}</strong>. Visually inspect the
                      attendee&apos;s physical Aadhaar card before confirming entry.
                    </p>
                  </div>
                )}

                {/* Event & Venue Metadata */}
                <div className="flex items-center justify-between gap-3 text-xs pt-1 border-t border-slate-100">
                  <span className="text-slate-500 font-medium truncate">
                    {d.eventName || 'Nagore 470th Grand Annual Kanduri Festival'}
                  </span>
                  <span className="font-bold text-slate-700 shrink-0">
                    {d.venue || 'Nagore Dargah'}
                  </span>
                </div>
              </div>
            </div>

            {/* Pinned Bottom Action Bar: Reject (ID Mismatch) & Confirm & Grant Entry */}
            <div className="max-w-lg mx-auto w-full pt-2.5 shrink-0 pb-[env(safe-area-inset-bottom)]">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={Boolean(decisionLoading)}
                  onClick={handleRejectEntry}
                  className="py-3.5 sm:py-4 px-3 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-98 text-white font-extrabold text-xs sm:text-sm shadow-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {decisionLoading === 'reject' ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Ban className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  )}
                  <span>Reject (Mismatch)</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(decisionLoading)}
                  onClick={handleConfirmEntry}
                  className={`py-3.5 sm:py-4 px-3 rounded-2xl font-extrabold text-xs sm:text-sm shadow-xl active:scale-98 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                    isGoldenPass
                      ? 'bg-gradient-to-r from-[#FACC15] via-[#F59E0B] to-[#D97706] text-[#451A03] hover:brightness-105'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {decisionLoading === 'confirm' ? (
                    <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  )}
                  <span>
                    {isLinked ? 'Confirm & Grant Entry' : 'Allow Entry (Override)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CASE A: FULL SCREEN SUCCESS (GREEN FOR SILVER PASS, VIBRANT GOLD FOR BRASS PASS) */}
      {scanResult?.result === 'VERIFIED' && (() => {
        const isGoldenPass =
          scanResult.data?.passType === 'GOLDEN' ||
          /^(BRASS|GOLD)-/i.test(String(scanResult.data?.qrNumber || '').trim());

        return (
          <div
            style={
              isGoldenPass
                ? {
                    background:
                      'radial-gradient(circle at 50% 16%, #FFE866 0%, #FACC15 32%, #F59E0B 68%, #B45309 100%)'
                  }
                : undefined
            }
            className={`fixed inset-0 z-50 scanner-viewport-lock text-white flex flex-col justify-between p-3.5 sm:p-8 animate-pop-in ${
              isGoldenPass ? '' : 'bg-emerald-600'
            }`}
          >
            <div className="max-w-lg mx-auto w-full flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {isGoldenPass ? (
                  <div className="w-7 h-7 rounded-full bg-[#78350F]/25 border border-white/40 flex items-center justify-center shrink-0">
                    <Award className="w-4 h-4 text-[#FFFBEB]" />
                  </div>
                ) : (
                  <ShieldCheck className="w-6 h-6 text-emerald-100 shrink-0" />
                )}
                <span
                  className={`font-black text-xs sm:text-sm tracking-wider uppercase whitespace-nowrap truncate ${
                    isGoldenPass ? 'text-[#451A03] drop-shadow-[0_1px_1px_rgba(255,255,255,0.6)]' : 'text-white'
                  }`}
                >
                  {isGoldenPass
                    ? 'MS VERIX • BRASS PASS ENTRY GRANTED'
                    : 'MS VERIX • SILVER PASS ENTRY GRANTED'}
                </span>
              </div>
              <button
                onClick={resumeScanning}
                className={`p-1.5 sm:p-2 rounded-full transition-colors shrink-0 ${
                  isGoldenPass
                    ? 'bg-[#78350F]/20 hover:bg-[#78350F]/30 text-[#451A03]'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title="Close"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            <div className="my-auto py-1 text-center space-y-2.5 sm:space-y-3.5 max-w-lg mx-auto w-full min-h-0">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mx-auto shadow-2xl ${
                  isGoldenPass
                    ? 'bg-gradient-to-br from-[#FFFBEB] via-[#FEF08A] to-[#FACC15] text-[#92400E] ring-[6px] ring-white/55 border-2 border-white'
                    : 'bg-white text-emerald-600 ring-[6px] ring-white/20'
                }`}
              >
                <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12" />
              </div>

              <div className="space-y-0.5">
                <h2
                  className={`text-2xl sm:text-4xl font-black tracking-tight ${
                    isGoldenPass
                      ? 'text-[#451A03] drop-shadow-[0_1px_2px_rgba(255,255,255,0.65)]'
                      : 'text-white'
                  }`}
                >
                  {isGoldenPass ? 'BRASS PASS VERIFIED' : 'SILVER PASS VERIFIED'}
                </h2>
                <p
                  className={`text-xs sm:text-base font-extrabold ${
                    isGoldenPass ? 'text-[#78350F]' : 'text-emerald-100'
                  }`}
                >
                  {isGoldenPass
                    ? 'First-Time Brass Pass Confirmed • Allow VIP Entry'
                    : 'First-Time Silver Pass Confirmed • Allow Entry'}
                </p>
              </div>

              {/* Official Pass Tag Card */}
              <div
                className={`relative bg-white text-[#101B2A] rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-2xl text-left space-y-2.5 overflow-hidden ${
                  isGoldenPass
                    ? 'ring-4 ring-[#FDE047] border border-amber-300 bg-gradient-to-b from-[#FFFDF7] to-white'
                    : ''
                }`}
              >
                {isGoldenPass && (
                  <div className="-mx-4 sm:-mx-5 -mt-4 sm:-mt-5 mb-2.5 px-4 py-1.5 bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] text-white flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-black tracking-widest uppercase shadow-xs">
                    <Award className="w-3.5 h-3.5 text-[#FDE047] shrink-0" />
                    <span>VIP BRASS PASS • PRIORITY ENTRY</span>
                  </div>
                )}

                <div className="flex justify-between items-center border-b border-slate-100 pb-2 gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                      PASS NUMBER
                    </span>
                    {isGoldenPass ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-[#FEF08A] via-[#FDE047] to-[#FACC15] text-[#78350F] border border-amber-400">
                        <Award className="w-3 h-3 text-[#B45309]" />
                        BRASS PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        SILVER PASS
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-lg sm:text-2xl font-black ${
                      isGoldenPass ? 'text-[#B45309]' : 'text-emerald-600'
                    }`}
                  >
                    {scanResult.data?.qrNumber || 'SILVER-PASS'}
                  </span>
                </div>

                <div className="flex justify-between items-start gap-4 text-xs sm:text-sm">
                  <span className="text-slate-500 font-medium shrink-0">Event</span>
                  <span className="font-extrabold text-[#101B2A] text-right leading-snug">
                    {scanResult.data?.eventName && scanResult.data.eventName !== 'Global Tech Summit 2026'
                      ? scanResult.data.eventName
                      : 'Nagore 470th Grand Annual Kanduri Festival'}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-4 text-xs sm:text-sm">
                  <span className="text-slate-500 font-medium shrink-0">Venue</span>
                  <span
                    className={`font-bold px-2.5 py-0.5 rounded-lg border text-right ${
                      isGoldenPass
                        ? 'text-[#78350F] bg-gradient-to-r from-amber-50 to-yellow-100 border-amber-300'
                        : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    }`}
                  >
                    {scanResult.data?.venue && !scanResult.data.venue.includes('Metropolitan')
                      ? scanResult.data.venue
                      : 'Nagore Dargah'}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs sm:text-sm">
                  <span className="text-slate-500 font-medium">Verified At</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {scanResult.data?.verifiedAt
                      ? new Date(scanResult.data.verifiedAt).toLocaleTimeString()
                      : new Date().toLocaleTimeString()}
                  </span>
                </div>

                {scanResult.data?.aadhaarLinked && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    {scanResult.data?.holderName && (
                      <div className="flex justify-between items-center gap-3 text-xs sm:text-sm">
                        <span className="text-slate-500 font-medium">Attendee</span>
                        <span className="font-extrabold text-[#101B2A] truncate">
                          {scanResult.data.holderName}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center gap-2 text-xs">
                      <span className="text-slate-500 font-medium">Aadhaar ID</span>
                      <AadhaarNumberToggle
                        masked={scanResult.data.aadhaarMasked}
                        full={scanResult.data.aadhaarFull}
                        size="sm"
                      />
                    </div>
                  </div>
                )}

                <div className="relative pt-2.5 mt-1 border-t-2 border-dashed border-slate-200">
                  <div
                    className={`w-full rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#101B2A] to-[#1E293B] text-white p-2.5 sm:p-3.5 shadow-md flex items-center gap-2.5 border ${
                      isGoldenPass ? 'border-amber-400 ring-1 ring-amber-300/50' : 'border-slate-700'
                    }`}
                  >
                    <img
                      src="/tn-police-logo.png"
                      alt="Tamil Nadu Police"
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-contain bg-white p-1 shrink-0 shadow-xs"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="inline-block text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-widest text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded-md mb-0.5">
                        OFFICIAL SECURITY AUTHORITY
                      </span>
                      <p className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                        The Superintendent of Police (SP) for Nagapattinam District
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="max-w-lg mx-auto w-full pt-1 shrink-0 pb-[env(safe-area-inset-bottom)]">
              <button
                type="button"
                onClick={resumeScanning}
                className={`w-full py-3.5 sm:py-4 px-6 rounded-2xl font-extrabold text-sm sm:text-base shadow-xl active:scale-98 transition-all flex items-center justify-center gap-2 ${
                  isGoldenPass
                    ? 'bg-gradient-to-r from-[#FFFBEB] via-[#FEF08A] to-[#FDE047] text-[#451A03] border-2 border-white hover:brightness-105'
                    : 'bg-white text-emerald-800 hover:bg-emerald-50'
                }`}
              >
                <span>Scan Next Pass</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* CASE B: FULL SCREEN RED ALREADY USED (DUPLICATE ATTEMPT) */}
      {scanResult?.result === 'ALREADY_USED' && (
        <div className="fixed inset-0 z-50 scanner-viewport-lock bg-red-600 text-white flex flex-col justify-between p-3.5 sm:p-8 animate-pop-in">
          <div className="max-w-lg mx-auto w-full flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-red-100" />
              <span className="font-extrabold text-xs sm:text-sm tracking-wider uppercase">
                MS VERIX • ENTRY DENIED
              </span>
            </div>
            <button
              onClick={resumeScanning}
              className="p-1.5 sm:p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto py-1 text-center space-y-2.5 sm:space-y-3 max-w-lg mx-auto w-full">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white text-red-600 rounded-full flex items-center justify-center mx-auto shadow-xl ring-[6px] ring-white/20">
              <XCircle className="w-10 h-10 sm:w-12 sm:h-12" />
            </div>

            <div className="space-y-0.5">
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
                ALREADY USED!
              </h2>
              <p className="text-xs sm:text-base font-semibold text-red-100">
                Duplicate Scan Blocked • Do Not Admit
              </p>
            </div>

            <div className="bg-white text-[#101B2A] rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-2xl text-left space-y-2">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2 gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] uppercase font-bold text-slate-400">Pass Number</span>
                  {/^(BRASS|GOLD)-/i.test(String(scanResult.data?.qrNumber || '').trim()) ||
                  scanResult.data?.passType === 'GOLDEN' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-amber-100 to-yellow-200 text-amber-900 border border-amber-300">
                      <Award className="w-3 h-3 text-amber-600" />
                      BRASS PASS
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      SILVER PASS
                    </span>
                  )}
                </div>
                <span className="font-mono text-lg sm:text-xl font-black text-red-600">
                  {scanResult.data?.qrNumber || 'SILVER-PASS'}
                </span>
              </div>
              <div className="flex justify-between items-start gap-4 text-xs">
                <span className="text-slate-500 font-medium shrink-0">Event</span>
                <span className="font-extrabold text-[#101B2A] text-right">
                  {scanResult.data?.eventName || 'Nagore 470th Grand Annual Kanduri Festival'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-medium">Venue</span>
                <span className="font-bold text-slate-800">
                  {scanResult.data?.venue || 'Nagore Dargah'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-medium">First Verified At</span>
                <span className="font-mono font-bold text-red-600">
                  {scanResult.data?.firstVerifiedAt
                    ? new Date(scanResult.data.firstVerifiedAt).toLocaleString()
                    : 'Earlier Today'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-medium">Verified By Officer</span>
                <span className="font-bold text-[#101B2A]">
                  {scanResult.data?.firstVerifiedBy || 'Gate Officer'}
                </span>
              </div>

              {scanResult.data?.aadhaarLinked && (
                <div className="pt-2 mt-1 border-t border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 font-semibold">
                      Original Holder{scanResult.data.holderName ? `: ${scanResult.data.holderName}` : ''}
                    </span>
                    <AadhaarNumberToggle
                      masked={scanResult.data.aadhaarMasked}
                      full={scanResult.data.aadhaarFull}
                      size="sm"
                    />
                  </div>
                  <AadhaarDualPhotoGrid
                    qrId={scanResult.data.qrId}
                    hasSelfiePhoto={Boolean(scanResult.data.hasSelfiePhoto)}
                    hasAadhaarPhoto={Boolean(scanResult.data.hasAadhaarPhoto)}
                    heightClass="h-24 sm:h-28"
                  />
                </div>
              )}

              <div className="pt-2 mt-1 border-t-2 border-dashed border-slate-200">
                <div className="w-full rounded-xl sm:rounded-2xl bg-[#101B2A] text-white p-2.5 sm:p-3 flex items-center gap-2.5">
                  <img
                    src="/tn-police-logo.png"
                    alt="Tamil Nadu Police"
                    className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl object-contain bg-white p-1 shrink-0 shadow-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="inline-block text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-widest text-amber-300">
                      OFFICIAL SECURITY AUTHORITY
                    </span>
                    <p className="text-xs font-extrabold text-white leading-snug">
                      The Superintendent of Police (SP) for Nagapattinam District
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="max-w-lg mx-auto w-full pt-1 shrink-0 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={resumeScanning}
              className="w-full py-3.5 sm:py-4 px-6 rounded-2xl bg-white text-red-700 font-extrabold text-sm sm:text-base shadow-lg hover:bg-red-50 active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              <span>Scan Next Pass</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* CASE M: OFFICER REJECTED — FACE / AADHAAR ID MISMATCH */}
      {scanResult?.result === 'ID_MISMATCH' && (
        <div className="fixed inset-0 z-50 scanner-viewport-lock bg-rose-700 text-white flex flex-col justify-between p-4 sm:p-8 animate-pop-in">
          <div className="max-w-lg mx-auto w-full flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Ban className="w-5 h-5 sm:w-6 sm:h-6 text-rose-100" />
              <span className="font-extrabold text-xs sm:text-sm tracking-wider uppercase">
                MS VERIX • ENTRY REJECTED
              </span>
            </div>
            <button
              onClick={resumeScanning}
              className="p-1.5 sm:p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="my-auto text-center space-y-3.5 max-w-lg mx-auto w-full">
            <div className="w-20 h-20 sm:w-24 sm:h-24 bg-white text-rose-700 rounded-full flex items-center justify-center mx-auto shadow-xl ring-[6px] ring-white/20">
              <Ban className="w-12 h-12 sm:w-14 sm:h-14" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight">ID MISMATCH!</h2>
              <p className="text-sm sm:text-base font-semibold text-rose-100">
                Entry Denied by Officer • Incident Logged
              </p>
            </div>

            <div className="bg-white text-[#101B2A] rounded-2xl p-4 text-xs font-medium shadow-lg space-y-2.5 text-left">
              {scanResult.data?.qrNumber && (
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <span className="text-[11px] uppercase font-bold text-slate-400">Pass Number</span>
                  <span className="font-mono text-lg font-black text-rose-700">
                    {scanResult.data.qrNumber}
                  </span>
                </div>
              )}
              {scanResult.data?.aadhaarLinked && (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 font-medium">Registered Aadhaar</span>
                  <AadhaarNumberToggle
                    masked={scanResult.data.aadhaarMasked}
                    full={scanResult.data.aadhaarFull}
                    size="sm"
                  />
                </div>
              )}
              <p className="text-slate-600 leading-relaxed">
                This mismatch rejection has been saved in the official audit trail. The QR pass
                remains <strong>UNUSED</strong> so the genuine Aadhaar holder is not blocked.
              </p>
            </div>
          </div>

          <div className="max-w-lg mx-auto w-full shrink-0 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={resumeScanning}
              className="w-full py-3.5 sm:py-4 px-6 rounded-2xl bg-white text-rose-800 font-extrabold text-sm sm:text-base shadow-lg hover:bg-rose-50 active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              <span>Scan Next Pass</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* CASE U: STRICT MODE — AADHAAR NOT LINKED (ENTRY BLOCKED) */}
      {scanResult?.result === 'AADHAAR_UNLINKED' && (
        <div className="fixed inset-0 z-50 scanner-viewport-lock bg-orange-600 text-white flex flex-col justify-between p-4 sm:p-8 animate-pop-in">
          <div className="max-w-lg mx-auto w-full flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6 text-orange-100" />
              <span className="font-extrabold text-xs sm:text-sm tracking-wider uppercase">
                MS VERIX • AADHAAR REQUIRED
              </span>
            </div>
            <button
              onClick={resumeScanning}
              className="p-1.5 sm:p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="my-auto text-center space-y-3.5 max-w-lg mx-auto w-full">
            <div className="w-20 h-20 sm:w-24 sm:h-24 bg-white text-orange-600 rounded-full flex items-center justify-center mx-auto shadow-xl ring-[6px] ring-white/20">
              <ShieldAlert className="w-12 h-12 sm:w-14 sm:h-14" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
                AADHAAR NOT LINKED
              </h2>
              <p className="text-sm sm:text-base font-semibold text-orange-100">
                Strict Aadhaar Mode Active • Entry Blocked
              </p>
            </div>

            <div className="bg-white text-[#101B2A] rounded-2xl p-4 text-xs font-medium shadow-lg space-y-2.5 text-left">
              {scanResult.data?.qrNumber && (
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <span className="text-[11px] uppercase font-bold text-slate-400">Pass Number</span>
                  <span className="font-mono text-lg font-black text-orange-700">
                    {scanResult.data.qrNumber}
                  </span>
                </div>
              )}
              <p className="text-slate-700 leading-relaxed">
                This QR pass has <strong>no Aadhaar number, Aadhaar card photo, or Live Selfie</strong>{' '}
                linked yet. Direct the attendee to the <strong>Aadhaar Pass Binding Desk</strong> to
                complete registration before entering.
              </p>
            </div>
          </div>

          <div className="max-w-lg mx-auto w-full shrink-0 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={resumeScanning}
              className="w-full py-3.5 sm:py-4 px-6 rounded-2xl bg-white text-orange-800 font-extrabold text-sm sm:text-base shadow-lg hover:bg-orange-50 active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              <span>Scan Next Pass</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* CASE C: INVALID / REVOKED QR SCREEN */}
      {(scanResult?.result === 'INVALID' || scanResult?.result === 'REVOKED') && (
        <div className="fixed inset-0 z-50 scanner-viewport-lock bg-amber-600 text-white flex flex-col justify-between p-4 sm:p-8 animate-pop-in">
          <div className="max-w-lg mx-auto w-full flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-100" />
              <span className="font-extrabold text-xs sm:text-sm tracking-wider uppercase">
                {scanResult.result === 'REVOKED' ? 'PASS REVOKED' : 'INVALID QR PASS'}
              </span>
            </div>
            <button
              onClick={resumeScanning}
              className="p-1.5 sm:p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          <div className="my-auto text-center space-y-3.5 max-w-lg mx-auto w-full">
            <div className="w-20 h-20 sm:w-24 sm:h-24 bg-white text-amber-600 rounded-full flex items-center justify-center mx-auto shadow-xl ring-[6px] ring-white/20">
              <AlertTriangle className="w-12 h-12 sm:w-14 sm:h-14" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
                {scanResult.result === 'REVOKED' ? 'PASS REVOKED' : 'INVALID QR CODE'}
              </h2>
              <p className="text-sm sm:text-base font-semibold text-amber-100">
                {scanResult.message || 'Token could not be authenticated.'}
              </p>
            </div>

            <div className="bg-white text-[#101B2A] rounded-2xl p-4 text-xs font-medium shadow-lg space-y-3">
              {scanResult.data?.qrNumber && (
                <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 gap-2">
                  <span className="text-[11px] uppercase font-bold text-slate-400">Scanned Pass</span>
                  <span className="font-mono text-lg font-black text-amber-700">
                    {scanResult.data.qrNumber}
                  </span>
                </div>
              )}
              <p>
                {scanResult.data?.qrNumber
                  ? 'This pass is not in the current MS VERIX pass list. It may be from an old PDF, a deleted event, or passes that were regenerated.'
                  : 'This QR code is not recognized by the MS VERIX database or has been revoked by an administrator.'}
              </p>
              <div className="w-full rounded-xl bg-[#101B2A] text-white p-2.5 flex items-center justify-center gap-2.5">
                <img
                  src="/tn-police-logo.png"
                  alt="Tamil Nadu Police"
                  className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                />
                <span className="text-[11px] font-bold text-left leading-tight">
                  The Superintendent of Police (SP) for Nagapattinam District
                </span>
              </div>
            </div>
          </div>

          <div className="max-w-lg mx-auto w-full shrink-0 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={resumeScanning}
              className="w-full py-3.5 sm:py-4 px-6 rounded-2xl bg-white text-amber-800 font-extrabold text-sm sm:text-base shadow-lg hover:bg-amber-50 active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              <span>Scan Next Pass</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* 5. PERSONAL SCAN HISTORY DRAWER (With Silver & Brass Pass Breakdown) */}
      {showHistory && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col justify-between p-5 sm:p-6 shadow-2xl animate-pop-in">
            <div className="min-h-0 flex-1 flex flex-col">
              <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-[#2563EB]" />
                  <h3 className="font-bold text-base text-[#101B2A]">My Shift Scan History</h3>
                </div>
                <button
                  onClick={() => setShowHistory(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 shrink-0">
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-center">
                  <p className="text-[10px] text-slate-500 uppercase font-bold">Total Scans</p>
                  <p className="text-lg font-bold font-mono text-[#101B2A] mt-0.5">
                    {historyData.todayStats.total}
                  </p>
                </div>
                <div className="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 text-center">
                  <p className="text-[10px] text-emerald-700 uppercase font-bold">Silver Pass</p>
                  <p className="text-lg font-bold font-mono text-emerald-700 mt-0.5">
                    {historyData.todayStats.normalVerified ?? historyData.todayStats.verified}
                  </p>
                </div>
                <div className="bg-gradient-to-br from-[#FFFDF4] via-[#FEF3C7] to-[#FDE68A]/70 p-2.5 rounded-xl border border-amber-300 text-center">
                  <p className="text-[10px] text-[#92400E] uppercase font-extrabold">Brass Pass</p>
                  <p className="text-lg font-black font-mono text-[#B45309] mt-0.5">
                    {historyData.todayStats.goldenVerified ?? 0}
                  </p>
                </div>
                <div className="bg-red-50/70 p-2.5 rounded-xl border border-red-200 text-center">
                  <p className="text-[10px] text-red-700 uppercase font-bold">Duplicates</p>
                  <p className="text-lg font-bold font-mono text-red-700 mt-0.5">
                    {historyData.todayStats.duplicates}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex-1 min-h-0 flex flex-col">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 shrink-0">
                  Recent Scans (Last 20)
                </p>
                <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                  {historyData.recentScans.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      No scans recorded in your shift yet.
                    </p>
                  ) : (
                    historyData.recentScans.map((item) => {
                      const isGoldItem =
                        item.pass_type === 'GOLDEN' ||
                        /^(BRASS|GOLD)-/i.test(String(item.qr_number || '').trim());
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                            isGoldItem
                              ? 'bg-gradient-to-r from-[#FFFDF5] to-amber-50/60 border-amber-200'
                              : 'bg-slate-50 border-slate-200/80'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-mono font-bold ${
                                  isGoldItem ? 'text-[#B45309]' : 'text-[#101B2A]'
                                }`}
                              >
                                {item.qr_number || 'UNKNOWN'}
                              </span>
                              {isGoldItem ? (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-gradient-to-r from-amber-100 to-yellow-200 text-amber-900 border border-amber-300">
                                  <Award className="w-2.5 h-2.5 text-amber-600" />
                                  BRASS
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-white text-slate-600 border border-slate-200">
                                  SILVER
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  item.scan_result === 'VERIFIED'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : item.scan_result === 'ALREADY_USED' || item.scan_result === 'ID_MISMATCH'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {item.scan_result}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {item.aadhaar_masked
                                ? `${item.holder_name ? `${item.holder_name} • ` : ''}${item.aadhaar_masked}`
                                : item.event_name || 'Nagore 470th Grand Annual Kanduri Festival'}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {new Date(item.scanned_at).toLocaleTimeString()}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowHistory(false)}
              className="mt-4 shrink-0 w-full py-3 rounded-xl bg-[#101B2A] hover:bg-slate-800 text-white text-xs font-bold transition-colors"
            >
              Close History
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
