import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, RotateCcw, RefreshCw, CheckCircle2, X, UserCheck, CreditCard } from 'lucide-react';
import { compressImageFileToDataUrl, captureVideoElementToDataUrl } from '../utils/aadhaarUtils';

/**
 * Dual-mode Photo Capture Field (Live Camera + File Upload)
 * Used for both Attendee Live Selfie (default front camera) and Aadhaar Card Photo (default rear camera)
 */
export const CameraCaptureField = ({
  kind = 'selfie',
  label,
  subtitle,
  value, // base64 Data URL of newly captured/uploaded photo
  existingPhotoUrl = null, // optional blob URL if editing an already-linked pass
  onChange,
  required = true
}) => {
  const isSelfie = kind === 'selfie';
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState(isSelfie ? 'user' : 'environment');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const openCamera = async (targetFacing = facingMode) => {
    setError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Camera requires HTTPS or localhost. Use Upload Image instead.');
      return;
    }

    stopStream();
    setStarting(true);

    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 960 }
          },
          audio: false
        });
      } catch {
        // Fallback to any available webcam/camera
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = stream;
      setCameraOpen(true);
      setStarting(false);

      // Wait a tick for <video> to mount, then attach stream
      setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch (err) {
      setStarting(false);
      setError('Camera permission denied or no camera found. You can upload an image file instead.');
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    openCamera(next);
  };

  const handleSnap = () => {
    try {
      const dataUrl = captureVideoElementToDataUrl(videoRef.current, {
        maxDimension: 960,
        quality: 0.82,
        mirror: isSelfie && facingMode === 'user'
      });
      onChange(dataUrl);
      stopStream();
    } catch (err) {
      setError(err.message || 'Failed to capture photo.');
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 960, 0.8);
      onChange(dataUrl);
      stopStream();
    } catch (err) {
      setError(err.message || 'Failed to process selected image.');
    }
  };

  const previewSrc = value || existingPhotoUrl;
  const isNewCapture = Boolean(value);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs flex flex-col">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              isSelfie
                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                : 'bg-blue-50 text-verix-blue border border-blue-200'
            }`}
          >
            {isSelfie ? <UserCheck className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-verix-navy truncate">
              {label} {required && <span className="text-red-500">*</span>}
            </p>
            {subtitle && <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>}
          </div>
        </div>
        {previewSrc && !cameraOpen && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            {isNewCapture ? 'Captured' : 'Saved'}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
        {error && (
          <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700 font-medium">
            {error}
          </div>
        )}

        {/* Viewport Box */}
        <div className="relative w-full h-48 sm:h-52 rounded-xl overflow-hidden bg-slate-900/5 border border-dashed border-slate-300 flex items-center justify-center">
          {cameraOpen ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  isSelfie && facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
              {/* Framing Guide */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-4">
                {isSelfie ? (
                  <div className="w-32 h-40 rounded-full border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.3)]" />
                ) : (
                  <div className="w-[86%] h-[78%] rounded-xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.3)]" />
                )}
              </div>
              {/* Top Controls */}
              <div className="absolute top-2 right-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  className="p-1.5 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/25"
                  title="Switch Front / Rear Camera"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={stopStream}
                  className="p-1.5 rounded-full bg-red-600/85 hover:bg-red-600 text-white border border-white/25"
                  title="Close Camera"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : previewSrc ? (
            <img
              src={previewSrc}
              alt={label}
              className={`w-full h-full ${isSelfie ? 'object-cover' : 'object-contain bg-slate-900/90'}`}
            />
          ) : (
            <div className="text-center p-4">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-2">
                {isSelfie ? <UserCheck className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
              </div>
              <p className="text-xs font-semibold text-slate-600">
                {isSelfie ? 'Capture Attendee Live Selfie' : 'Capture Aadhaar Card Photo'}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Use live camera or upload an image file
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture={isSelfie ? 'user' : 'environment'}
          onChange={handleFileChange}
          className="hidden"
        />

        {cameraOpen ? (
          <button
            type="button"
            onClick={handleSnap}
            className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Camera className="w-4 h-4" />
            <span>Snap {isSelfie ? 'Selfie' : 'Aadhaar Card'} Photo</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openCamera(facingMode)}
              disabled={starting}
              className="py-2 px-2.5 rounded-xl bg-verix-navy hover:bg-verix-blue text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {starting ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : previewSrc ? (
                <RotateCcw className="w-3.5 h-3.5" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{previewSrc ? 'Retake Live' : 'Open Camera'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                // On desktop, allow picking any file without forcing mobile capture
                if (fileInputRef.current) {
                  fileInputRef.current.removeAttribute('capture');
                  fileInputRef.current.click();
                }
              }}
              className="py-2 px-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Upload File</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
