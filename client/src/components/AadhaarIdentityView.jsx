import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, ZoomIn, X, UserCheck, CreditCard, ShieldCheck } from 'lucide-react';
import { qrService } from '../services/qrService';

/**
 * Masked Aadhaar Number (XXXX XXXX 9012) with Eye Toggle to reveal full 12-digit number
 */
export const AadhaarNumberToggle = ({
  masked,
  full,
  size = 'md',
  dark = false,
  className = ''
}) => {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [masked, full]);

  if (!masked && !full) {
    return (
      <span className={`text-xs font-medium text-slate-400 italic ${className}`}>
        Not Linked
      </span>
    );
  }

  const displayText = revealed && full ? full : masked || 'XXXX XXXX XXXX';

  const sizeClass =
    size === 'lg'
      ? 'text-base sm:text-lg px-3 py-1.5 gap-2'
      : size === 'sm'
      ? 'text-[11px] px-2 py-0.5 gap-1.5'
      : 'text-xs sm:text-sm px-2.5 py-1 gap-1.5';

  const colorClass = dark
    ? 'bg-slate-800/90 text-white border-slate-600'
    : 'bg-slate-100 text-[#101B2A] border-slate-200';

  return (
    <span
      className={`inline-flex items-center rounded-lg border font-mono font-bold tracking-wider ${sizeClass} ${colorClass} ${className}`}
    >
      <span>{displayText}</span>
      {full && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRevealed((prev) => !prev);
          }}
          className={`p-0.5 rounded-md transition-colors cursor-pointer ${
            dark
              ? 'text-amber-300 hover:bg-slate-700'
              : 'text-slate-500 hover:text-verix-blue hover:bg-white'
          }`}
          title={revealed ? 'Hide full Aadhaar number' : 'Show full Aadhaar number'}
          aria-label={revealed ? 'Hide full Aadhaar number' : 'Show full Aadhaar number'}
        >
          {revealed ? (
            <EyeOff className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
          ) : (
            <Eye className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
          )}
        </button>
      )}
    </span>
  );
};

/**
 * Authenticated Photo Loader (fetches private /api/qr/:id/aadhaar-photo/:kind with JWT + Gate token)
 */
export const AuthenticatedAadhaarPhoto = ({
  qrId,
  kind = 'aadhaar',
  label,
  hasPhoto = true,
  refreshKey = 0,
  heightClass = 'h-36 sm:h-44',
  onZoom
}) => {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(Boolean(qrId && hasPhoto));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let activeUrl = null;
    let cancelled = false;

    if (!qrId || !hasPhoto) {
      setBlobUrl(null);
      setLoading(false);
      setFailed(false);
      return () => {};
    }

    setLoading(true);
    setFailed(false);

    qrService
      .fetchAadhaarPhotoObjectUrl(qrId, kind)
      .then((url) => {
        if (cancelled) {
          window.URL.revokeObjectURL(url);
          return;
        }
        activeUrl = url;
        setBlobUrl(url);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBlobUrl(null);
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (activeUrl) {
        window.URL.revokeObjectURL(activeUrl);
      }
    };
  }, [qrId, kind, hasPhoto, refreshKey]);

  const isSelfie = kind === 'selfie';
  const titleText = label || (isSelfie ? 'Live Selfie' : 'Aadhaar Card Photo');

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shadow-2xs">
      <div className="px-2.5 py-1.5 bg-white border-b border-slate-100 flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-slate-700 truncate">
          {isSelfie ? (
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <CreditCard className="w-3.5 h-3.5 text-verix-blue shrink-0" />
          )}
          <span className="truncate">{titleText}</span>
        </span>
        {blobUrl && onZoom && (
          <button
            type="button"
            onClick={() => onZoom({ url: blobUrl, title: titleText })}
            className="text-[10px] font-bold text-verix-blue hover:underline inline-flex items-center gap-0.5 shrink-0"
          >
            <ZoomIn className="w-3 h-3" />
            <span>Zoom</span>
          </button>
        )}
      </div>

      <div
        onClick={() => blobUrl && onZoom && onZoom({ url: blobUrl, title: titleText })}
        className={`relative w-full ${heightClass} flex items-center justify-center bg-slate-900/5 overflow-hidden ${
          blobUrl && onZoom ? 'cursor-zoom-in group' : ''
        }`}
      >
        {loading ? (
          <div className="w-6 h-6 border-2 border-verix-blue border-t-transparent rounded-full animate-spin" />
        ) : blobUrl ? (
          <>
            <img
              src={blobUrl}
              alt={titleText}
              className={`w-full h-full ${isSelfie ? 'object-cover' : 'object-contain bg-slate-900/90'}`}
            />
            {onZoom && (
              <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-slate-900/70 text-white text-[9px] font-bold flex items-center gap-1 opacity-90 group-hover:opacity-100">
                <ZoomIn className="w-2.5 h-2.5" />
                <span>Tap to Zoom</span>
              </div>
            )}
          </>
        ) : (
          <div className="text-center px-3 py-4 text-slate-400">
            <p className="text-[11px] font-semibold">
              {failed ? 'Failed to load image' : 'No Photo Attached'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Side-by-side Live Selfie + Aadhaar Card Photo Comparison Grid with Built-in Fullscreen Zoom Lightbox
 */
export const AadhaarDualPhotoGrid = ({
  qrId,
  hasSelfiePhoto = false,
  hasAadhaarPhoto = false,
  refreshKey = 0,
  heightClass = 'h-36 sm:h-44'
}) => {
  const [zoomImage, setZoomImage] = useState(null);

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full">
        <AuthenticatedAadhaarPhoto
          qrId={qrId}
          kind="selfie"
          label="Attendee Live Selfie"
          hasPhoto={hasSelfiePhoto}
          refreshKey={refreshKey}
          heightClass={heightClass}
          onZoom={setZoomImage}
        />
        <AuthenticatedAadhaarPhoto
          qrId={qrId}
          kind="aadhaar"
          label="Aadhaar Card Photo"
          hasPhoto={hasAadhaarPhoto}
          refreshKey={refreshKey}
          heightClass={heightClass}
          onZoom={setZoomImage}
        />
      </div>

      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-[100] bg-slate-950/92 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-pop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl flex flex-col items-center gap-3"
          >
            <div className="w-full flex items-center justify-between text-white px-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <span className="text-sm font-extrabold tracking-wide uppercase">
                  {zoomImage.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setZoomImage(null)}
                className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="w-full max-h-[78vh] rounded-2xl overflow-hidden bg-black border border-white/20 flex items-center justify-center shadow-2xl">
              <img
                src={zoomImage.url}
                alt={zoomImage.title}
                className="max-w-full max-h-[78vh] object-contain"
              />
            </div>
            <button
              type="button"
              onClick={() => setZoomImage(null)}
              className="px-6 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-slate-100"
            >
              Close Zoom
            </button>
          </div>
        </div>
      )}
    </>
  );
};
