import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getCachedData, getCachedQuery, setCachedQuery } from '../services/api';
import { eventService } from '../services/eventService';
import { qrService } from '../services/qrService';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { AadhaarBindModal } from '../components/AadhaarBindModal';
import { AadhaarNumberToggle } from '../components/AadhaarIdentityView';
import { formatISTDateTime, formatISTDate, formatISTTime } from '../utils/dateUtils';
import {
  QrCode,
  Fingerprint,
  Sparkles,
  FileDown,
  Archive,
  Download,
  Search,
  AlertCircle,
  CheckCircle2,
  Ban,
  ChevronLeft,
  ChevronRight,
  Printer,
  ShieldCheck,
  RefreshCw,
  Award,
  RotateCcw,
  Trash2
} from 'lucide-react';

const buildQueryKey = (evId, pg, st, pt, sq, aadhaarSt = '') =>
  `${evId || ''}|${pg || 1}|${st || ''}|${pt || ''}|${(sq || '').trim()}|${aadhaarSt || ''}`;

export const QRGeneratorPage = () => {
  const { isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialEventId = searchParams.get('eventId') || '';
  const initialPage = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const initialStatus = searchParams.get('status') || '';
  const initialPassType =
    (searchParams.get('passType') || '').toUpperCase() === 'GOLDEN' ? 'GOLDEN' : 'NORMAL';
  const initialPassFilter = initialPassType;

  const cachedEventsInit = getCachedData('/events') || [];
  const resolvedInitialEventId =
    initialEventId &&
    (cachedEventsInit.length === 0 ||
      cachedEventsInit.some((ev) => String(ev.id) === String(initialEventId)))
      ? String(initialEventId)
      : cachedEventsInit[0]?.id
        ? String(cachedEventsInit[0].id)
        : '';

  const limit = 25;
  const initialCachedQR = resolvedInitialEventId
    ? getCachedQuery(`/qr/event/${resolvedInitialEventId}`, {
        page: initialPage,
        limit,
        status: initialStatus,
        passType: initialPassFilter,
        search: ''
      })
    : null;

  const [events, setEvents] = useState(cachedEventsInit);
  const [selectedEventId, setSelectedEventId] = useState(resolvedInitialEventId);
  const [passType, setPassType] = useState(initialPassType);
  const [quantity, setQuantity] = useState(1000);
  const [generating, setGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState(null);
  const [error, setError] = useState('');

  // Table & Pagination state (persisted in URL query params so browser refresh stays on the same page)
  const [qrList, setQrList] = useState(() => initialCachedQR?.items || []);
  const [totalCount, setTotalCount] = useState(
    () => Number(initialCachedQR?.pagination?.total) || 0
  );
  const [page, setPage] = useState(initialPage);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [passTypeFilter, setPassTypeFilter] = useState(initialPassFilter);
  const [aadhaarFilter, setAadhaarFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [tableLoading, setTableLoading] = useState(() => !initialCachedQR);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshingRowId, setRefreshingRowId] = useState(null);

  // Modal state to preview a large scannable QR code on screen or bind/view Aadhaar
  const [previewQR, setPreviewQR] = useState(null);
  const [aadhaarModalPass, setAadhaarModalPass] = useState(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    let activeObjectUrl = null;
    let cancelled = false;

    if (!previewQR) {
      setPreviewBlobUrl(null);
      return () => {};
    }

    if (previewQR.customUrl) {
      setPreviewBlobUrl(previewQR.customUrl);
      return () => {};
    }

    if (previewQR.id) {
      qrService
        .fetchSinglePngObjectUrl(previewQR.id)
        .then((objUrl) => {
          if (cancelled) {
            window.URL.revokeObjectURL(objUrl);
            return;
          }
          activeObjectUrl = objUrl;
          setPreviewBlobUrl(objUrl);
        })
        .catch(() => {
          if (!cancelled) setPreviewBlobUrl(null);
        });
    }

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        window.URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [previewQR?.id, previewQR?.customUrl]);

  // Refs for silent real-time 1.5s background polling & race-condition protection
  const stateRef = useRef({
    page: initialPage,
    selectedEventId: resolvedInitialEventId,
    statusFilter: initialStatus,
    passTypeFilter: initialPassFilter,
    aadhaarFilter: '',
    searchQuery: ''
  });
  const activeQueryKeyRef = useRef(
    buildQueryKey(resolvedInitialEventId, initialPage, initialStatus, initialPassFilter, '', '')
  );
  const isPollingRef = useRef(false);

  useEffect(() => {
    stateRef.current = {
      page,
      selectedEventId,
      statusFilter,
      passTypeFilter,
      aadhaarFilter,
      searchQuery
    };
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      page,
      statusFilter,
      passTypeFilter,
      searchQuery,
      aadhaarFilter
    );
  }, [page, selectedEventId, statusFilter, passTypeFilter, aadhaarFilter, searchQuery]);

  // Pre-warm NORMAL, GOLDEN, and ALL Page 1 into memory cache so switching tabs is 0ms instant
  const warmEventQRCache = (evId) => {
    if (!evId) return;
    ['NORMAL', 'GOLDEN', ''].forEach((pt) => {
      const params = { page: 1, limit, status: '', passType: pt, search: '' };
      if (!getCachedQuery(`/qr/event/${evId}`, params)) {
        qrService.getQRCodesByEvent(evId, params).catch(() => {});
      }
    });
  };

  // Sync URL query parameters so browser F5 refresh stays on the exact same page & filter
  const updateUrlParams = (nextEventId, nextPage, nextStatus, nextPassType = passTypeFilter) => {
    const params = {};
    if (nextEventId) params.eventId = nextEventId;
    if (nextPage && nextPage > 1) params.page = String(nextPage);
    if (nextStatus) params.status = nextStatus;
    if (nextPassType) params.passType = nextPassType;
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    // If we already know the target event ID (from URL or cache), fire QR fetch immediately in parallel!
    if (resolvedInitialEventId) {
      loadQRCodes(
        initialPage,
        resolvedInitialEventId,
        initialStatus,
        '',
        Boolean(initialCachedQR),
        initialPassFilter
      );
      warmEventQRCache(resolvedInitialEventId);
    }

    const loadEvents = async () => {
      try {
        const res = await eventService.getEvents();
        if (res.success) {
          setEvents(res.data);
          if (res.data.length > 0) {
            const currentEv = stateRef.current.selectedEventId || initialEventId;
            const validInitial = res.data.some((ev) => String(ev.id) === String(currentEv));
            const defaultEventId = validInitial ? String(currentEv) : res.data[0].id.toString();
            if (defaultEventId !== String(resolvedInitialEventId)) {
              setSelectedEventId(defaultEventId);
              activeQueryKeyRef.current = buildQueryKey(
                defaultEventId,
                stateRef.current.page,
                stateRef.current.statusFilter,
                stateRef.current.passTypeFilter,
                stateRef.current.searchQuery
              );
              loadQRCodes(
                stateRef.current.page,
                defaultEventId,
                stateRef.current.statusFilter,
                stateRef.current.searchQuery,
                false,
                stateRef.current.passTypeFilter
              );
              warmEventQRCache(defaultEventId);
            }
          } else {
            setSelectedEventId('');
            setQrList([]);
            setTotalCount(0);
            setTableLoading(false);
          }
        }
      } catch (err) {
        console.error('Failed to load events:', err);
      }
    };
    loadEvents();
  }, []);

  const loadQRCodes = async (
    targetPage = page,
    targetEventId = selectedEventId,
    targetStatus = statusFilter,
    targetSearch = searchQuery,
    silent = false,
    targetPassType = passTypeFilter,
    targetAadhaarStatus = aadhaarFilter
  ) => {
    if (!targetEventId) return;

    const reqKey = buildQueryKey(
      targetEventId,
      targetPage,
      targetStatus,
      targetPassType,
      targetSearch,
      targetAadhaarStatus
    );
    const queryParams = {
      page: targetPage,
      limit,
      status: targetStatus,
      passType: targetPassType,
      aadhaarStatus: targetAadhaarStatus,
      search: targetSearch
    };

    // Instant 0ms cache hit: populate table immediately without showing "Loading records..."
    const cached = getCachedQuery(`/qr/event/${targetEventId}`, queryParams);
    if (cached && activeQueryKeyRef.current === reqKey) {
      setQrList(cached.items || []);
      setTotalCount(Number(cached.pagination?.total) || 0);
      setTableLoading(false);
    } else if (!silent && qrList.length === 0) {
      setTableLoading(true);
    } else if (!silent) {
      setIsRefreshing(true);
    }

    try {
      const res = await qrService.getQRCodesByEvent(targetEventId, queryParams);
      if (res.success) {
        const items = res.data.items || [];
        const total = Number(res.data.pagination?.total) || 0;
        const totalPgs = Math.ceil(total / limit);

        // Prefetch next page in background for 0ms pagination
        if (!silent && targetPage < totalPgs) {
          const nextParams = { ...queryParams, page: targetPage + 1 };
          if (!getCachedQuery(`/qr/event/${targetEventId}`, nextParams)) {
            qrService.getQRCodesByEvent(targetEventId, nextParams).catch(() => {});
          }
        }

        // Only update active table state if the user hasn't switched to another tab/page/filter
        if (activeQueryKeyRef.current === reqKey) {
          setQrList(items);
          setTotalCount(total);

          // If the "View QR" modal is currently open, live-update its status when scanned!
          setPreviewQR((prev) => {
            if (!prev) return null;
            const updatedItem = items.find(
              (item) => item.id === prev.id || item.qr_number === prev.qr_number
            );
            if (updatedItem) {
              return { ...prev, ...updatedItem };
            }
            return prev;
          });
        }
      }
    } catch (err) {
      if (!silent) console.error('Failed to load QR codes:', err);
    } finally {
      if (activeQueryKeyRef.current === reqKey) {
        setTableLoading(false);
        if (!silent) setIsRefreshing(false);
      }
    }
  };

  // Real-Time Auto-Sync every 1.5 seconds so scanning a QR immediately flips "Unused" -> "Verified"
  useEffect(() => {
    const interval = setInterval(async () => {
      if (isPollingRef.current) return;
      const {
        page: curPage,
        selectedEventId: curEv,
        statusFilter: curSt,
        passTypeFilter: curPt,
        aadhaarFilter: curAf,
        searchQuery: curSq
      } = stateRef.current;
      if (curEv) {
        isPollingRef.current = true;
        try {
          await loadQRCodes(curPage, curEv, curSt, curSq, true, curPt, curAf);
        } finally {
          isPollingRef.current = false;
        }
      }
    }, 1500);

    return () => clearInterval(interval);
  }, []);

  const handleEventChange = (newEventId) => {
    setSelectedEventId(newEventId);
    setPage(1);
    activeQueryKeyRef.current = buildQueryKey(
      newEventId,
      1,
      statusFilter,
      passTypeFilter,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(newEventId, 1, statusFilter, passTypeFilter);
    warmEventQRCache(newEventId);
    loadQRCodes(1, newEventId, statusFilter, searchQuery, false, passTypeFilter, aadhaarFilter);
  };

  const handleStatusFilterChange = (newStatus) => {
    setStatusFilter(newStatus);
    setPage(1);
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      1,
      newStatus,
      passTypeFilter,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(selectedEventId, 1, newStatus, passTypeFilter);
    loadQRCodes(1, selectedEventId, newStatus, searchQuery, false, passTypeFilter, aadhaarFilter);
  };

  const handlePassTypeFilterChange = (newPassType) => {
    setPassTypeFilter(newPassType);
    if (newPassType === 'GOLDEN' || newPassType === 'NORMAL') {
      setPassType(newPassType);
    }
    setPage(1);
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      1,
      statusFilter,
      newPassType,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(selectedEventId, 1, statusFilter, newPassType);
    loadQRCodes(1, selectedEventId, statusFilter, searchQuery, false, newPassType, aadhaarFilter);
  };

  const handleSelectGeneratorPassType = (selectedType) => {
    setPassType(selectedType);
    setPassTypeFilter(selectedType);
    setPage(1);
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      1,
      statusFilter,
      selectedType,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(selectedEventId, 1, statusFilter, selectedType);
    loadQRCodes(1, selectedEventId, statusFilter, searchQuery, false, selectedType, aadhaarFilter);
  };

  const handlePageChange = (newPage) => {
    const maxPages = Math.max(1, Math.ceil(totalCount / limit));
    if (newPage < 1 || newPage > maxPages || newPage === page) return;
    setPage(newPage);
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      newPage,
      statusFilter,
      passTypeFilter,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(selectedEventId, newPage, statusFilter, passTypeFilter);
    loadQRCodes(newPage, selectedEventId, statusFilter, searchQuery, false, passTypeFilter, aadhaarFilter);
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await loadQRCodes(page, selectedEventId, statusFilter, searchQuery, true, passTypeFilter, aadhaarFilter);
    setTimeout(() => setIsRefreshing(false), 200);
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    if (!selectedEventId) {
      setError('Please select an event');
      return;
    }

    const parsedQty = parseInt(quantity, 10);
    if (!parsedQty || parsedQty < 1) {
      setError('Please enter a valid quantity (at least 1)');
      return;
    }

    setGenerating(true);
    setError('');
    setGenerationResult(null);

    try {
      const res = await qrService.generateQRCodes(selectedEventId, parsedQty, passType);
      if (res.success) {
        setGenerationResult(res.data);
        setPassTypeFilter(passType);
        setPage(1);
        activeQueryKeyRef.current = buildQueryKey(selectedEventId, 1, statusFilter, passType, searchQuery);
        updateUrlParams(selectedEventId, 1, statusFilter, passType);
        await loadQRCodes(1, selectedEventId, statusFilter, searchQuery, true, passType);
        warmEventQRCache(selectedEventId);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate QR codes');
    } finally {
      setGenerating(false);
    }
  };

  // Per-row Refresh button: opens modern confirmation modal and resets the QR code back to UNUSED so it can be scanned and confirmed again
  const handleRefreshSingleQR = (qr) => {
    const isGold =
      qr.pass_type === 'GOLDEN' || /^(BRASS|GOLD)-/i.test(String(qr.qr_number || '').trim());
    setConfirmDialog({
      action: 'REFRESH',
      qr,
      title: isGold ? 'Refresh Brass Pass' : 'Refresh Silver Pass',
      badgeText: `${qr.qr_number} • ${isGold ? 'BRASS PASS' : 'SILVER PASS'}`,
      message: `Confirming refresh will reset ${qr.qr_number} back to Unused status so it can be scanned and confirmed again at the entrance.`,
      confirmText: 'Confirm Refresh',
      variant: isGold ? 'gold' : 'amber'
    });
  };

  const handleRevoke = (qrId, qrNumber) => {
    setConfirmDialog({
      action: 'REVOKE',
      qr: { id: qrId, qr_number: qrNumber },
      title: 'Revoke QR Pass',
      badgeText: qrNumber,
      message: `Are you sure you want to revoke ${qrNumber}? Scanners will immediately block entry for this pass until it is restored.`,
      confirmText: 'Revoke Pass',
      variant: 'danger'
    });
  };

  const handleRestore = (qrId, qrNumber) => {
    setConfirmDialog({
      action: 'RESTORE',
      qr: { id: qrId, qr_number: qrNumber },
      title: 'Restore QR Pass',
      badgeText: qrNumber,
      message: `Restore ${qrNumber} back to Unused status so it can be scanned for valid entry?`,
      confirmText: 'Restore Pass',
      variant: 'emerald'
    });
  };

  const handleDeletePassCategory = (targetType) => {
    const isGold = targetType === 'GOLDEN';
    const evName =
      events.find((e) => String(e.id) === String(selectedEventId))?.name || 'Selected Event';
    setConfirmDialog({
      action: 'DELETE_PASS_TYPE',
      passType: targetType,
      qr: { id: 0 },
      title: isGold ? 'Delete All Brass Passes' : 'Delete All Silver Passes',
      badgeText: `${evName} • ${isGold ? 'BRASS PASSES' : 'SILVER PASSES'}`,
      message: isGold
        ? `Are you sure you want to permanently delete all VIP Brass Pass QR codes (BRASS-...) for "${evName}"? Silver Passes will not be affected.`
        : `Are you sure you want to permanently delete all Silver Pass QR codes (SILVER-...) for "${evName}"? Brass Passes will not be affected.`,
      confirmText: isGold ? 'Delete Brass Passes' : 'Delete Silver Passes',
      variant: 'danger'
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmDialog) return;
    const { action, qr, passType: targetPt } = confirmDialog;

    if (action === 'DELETE_PASS_TYPE') {
      setConfirmLoading(true);
      try {
        await qrService.deleteQRCodesByPassType(selectedEventId, targetPt);
        setConfirmDialog(null);
        setQrList([]);
        setTotalCount(0);
        await loadQRCodes(1, selectedEventId, statusFilter, searchQuery, true, passTypeFilter);
        const evRes = await eventService.getEvents();
        if (evRes?.success) setEvents(evRes.data);
      } catch (err) {
        alert(err.response?.data?.message || 'Delete failed');
      } finally {
        setConfirmLoading(false);
      }
      return;
    }

    if (!qr) return;
    const nextStatus = action === 'REVOKE' ? 'REVOKED' : 'UNUSED';

    // Optimistic 0ms UI update so confirmation feels instantaneous
    setConfirmDialog(null);
    setRefreshingRowId(qr.id);
    setQrList((prev) => {
      const updated = prev.map((item) =>
        item.id === qr.id
          ? {
              ...item,
              status: nextStatus,
              verified_at: nextStatus === 'UNUSED' ? null : item.verified_at,
              verified_by_name: nextStatus === 'UNUSED' ? null : item.verified_by_name
            }
          : item
      );
      setCachedQuery(
        `/qr/event/${selectedEventId}`,
        { page, limit, status: statusFilter, passType: passTypeFilter, search: searchQuery },
        { items: updated, pagination: { page, limit, total: totalCount, totalPages: Math.ceil(totalCount / limit) } }
      );
      return updated;
    });
    setPreviewQR((prev) =>
      prev && prev.id === qr.id
        ? {
            ...prev,
            status: nextStatus,
            verified_at: nextStatus === 'UNUSED' ? null : prev.verified_at,
            verified_by_name: nextStatus === 'UNUSED' ? null : prev.verified_by_name
          }
        : prev
    );

    try {
      if (action === 'REFRESH') {
        await qrService.resetQRCode(qr.id);
      } else if (action === 'REVOKE') {
        await qrService.revokeQRCode(qr.id);
      } else if (action === 'RESTORE') {
        await qrService.restoreQRCode(qr.id);
      }
      await loadQRCodes(page, selectedEventId, statusFilter, searchQuery, true, passTypeFilter);
    } catch (err) {
      alert(err.response?.data?.message || 'Operation failed');
      await loadQRCodes(page, selectedEventId, statusFilter, searchQuery, true, passTypeFilter);
    } finally {
      setConfirmLoading(false);
      setTimeout(() => setRefreshingRowId(null), 250);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    activeQueryKeyRef.current = buildQueryKey(
      selectedEventId,
      1,
      statusFilter,
      passTypeFilter,
      searchQuery,
      aadhaarFilter
    );
    updateUrlParams(selectedEventId, 1, statusFilter, passTypeFilter);
    loadQRCodes(1, selectedEventId, statusFilter, searchQuery, false, passTypeFilter, aadhaarFilter);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  const getPageNumbers = () => {
    const pages = [];
    const start = Math.max(1, page - 2);
    const end = Math.min(totalPages, start + 4);
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy">
            Cryptographic QR Code Generator
          </h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Nagore 470th Grand Annual Kanduri Festival • Nagore Dargah • Live Auto-Sync Active
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold self-start sm:self-auto">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Real-Time Status Sync</span>
        </div>
      </div>

      {/* Generator Control Card */}
      <div
        className={`bg-white p-6 rounded-2xl border shadow-xs transition-colors ${
          passType === 'GOLDEN' ? 'border-amber-300 bg-gradient-to-br from-white to-amber-50/30' : 'border-slate-200/80'
        }`}
      >
        <form onSubmit={handleGenerate} className="space-y-5">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-xs text-red-700 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {/* Pass Type Selection (Normal Pass vs Golden Pass) */}
          <div>
            <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-2">
              Select Pass Category *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectGeneratorPassType('NORMAL')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-center justify-between transition-all ${
                  passType === 'NORMAL'
                    ? 'border-emerald-500 bg-emerald-50/60 shadow-2xs'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      passType === 'NORMAL'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-verix-navy">Silver Pass</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Green Screen
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Standard Silver Passes (e.g. <span className="font-mono font-bold">SILVER-0001</span>)
                    </p>
                  </div>
                </div>
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    passType === 'NORMAL' ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300'
                  }`}
                >
                  {passType === 'NORMAL' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectGeneratorPassType('GOLDEN')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-center justify-between transition-all ${
                  passType === 'GOLDEN'
                    ? 'border-amber-500 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-100/70 shadow-2xs'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-amber-50/40'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      passType === 'GOLDEN'
                        ? 'bg-gradient-to-br from-amber-500 to-yellow-600 text-white shadow-xs'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-amber-950">Brass Pass</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200/80 text-amber-900">
                        Gold Screen
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-800/80 mt-0.5">
                      Separate VIP Brass Passes (e.g. <span className="font-mono font-bold">BRASS-001</span>)
                    </p>
                  </div>
                </div>
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    passType === 'GOLDEN' ? 'border-amber-600 bg-amber-600' : 'border-slate-300'
                  }`}
                >
                  {passType === 'GOLDEN' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${isSuperAdmin ? 'md:grid-cols-2' : ''} gap-5 items-end`}>
            {/* Event Selection */}
            <div className="flex flex-col">
              <div className="min-h-[24px] flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-verix-navy uppercase tracking-wider leading-none">
                  Target Event *
                </label>
              </div>
              <select
                value={selectedEventId}
                onChange={(e) => handleEventChange(e.target.value)}
                required
                className="w-full h-11 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              >
                <option value="">Select Event...</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({ev.venue})
                  </option>
                ))}
              </select>
            </div>

            {/* Quantity Input with Presets (Super Admin Only) */}
            {isSuperAdmin && (
              <div className="flex flex-col">
                <div className="min-h-[24px] flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-verix-navy uppercase tracking-wider leading-none">
                    Quantity to Generate *
                  </label>
                  <div className="flex items-center gap-1">
                    {[100, 500, 1000, 2000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuantity(preset)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border leading-tight ${
                          quantity === preset
                            ? passType === 'GOLDEN'
                              ? 'bg-amber-100 border-amber-400 text-amber-900'
                              : 'bg-blue-50 border-blue-300 text-verix-blue'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, '');
                    if (raw === '') {
                      setQuantity('');
                    } else {
                      const num = Math.min(10000, parseInt(raw, 10));
                      setQuantity(num);
                    }
                  }}
                  placeholder="Enter quantity (e.g. 1000)"
                  className="w-full h-11 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20 font-mono font-bold text-verix-navy"
                />
              </div>
            )}
          </div>

          {isSuperAdmin && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
              <div className="text-xs text-verix-muted flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    passType === 'GOLDEN' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <span>
                  {passType === 'GOLDEN'
                    ? 'Generates dedicated VIP Brass Pass tokens (BRASS-001...) with Gold Scanner Verification'
                    : 'Generates Standard Silver Pass tokens (SILVER-0001...) with Green Scanner Verification'}
                </span>
              </div>

              <button
                type="submit"
                disabled={generating || !selectedEventId || !quantity}
                className={`flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm transition-all disabled:opacity-50 ${
                  passType === 'GOLDEN'
                    ? 'bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 hover:from-amber-700 hover:to-yellow-700'
                    : 'bg-verix-navy hover:bg-verix-blue'
                }`}
              >
                {generating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>
                      Generating {quantity} {passType === 'GOLDEN' ? 'Brass' : 'Silver'} Passes...
                    </span>
                  </>
                ) : (
                  <>
                    {passType === 'GOLDEN' ? (
                      <Award className="w-4 h-4 text-amber-200" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-blue-400" />
                    )}
                    <span>
                      Generate {(parseInt(quantity, 10) || 0).toLocaleString()}{' '}
                      {passType === 'GOLDEN' ? 'Brass Pass' : 'Silver Pass'} QR Codes
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Generation Success Feedback Banner */}
      {generationResult && (
        <div
          className={`rounded-2xl p-6 shadow-xs animate-pop-in border ${
            generationResult.passType === 'GOLDEN'
              ? 'bg-amber-50/90 border-amber-300'
              : 'bg-emerald-50 border-emerald-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {generationResult.passType === 'GOLDEN' ? (
                  <Award className="w-5 h-5 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                )}
                <h3
                  className={`text-sm font-bold uppercase tracking-wide ${
                    generationResult.passType === 'GOLDEN' ? 'text-amber-950' : 'text-emerald-950'
                  }`}
                >
                  {generationResult.passType === 'GOLDEN'
                    ? 'Brass Pass Batch Generated Successfully!'
                    : 'Silver Pass Batch Generated Successfully!'}
                </h3>
              </div>
              <p
                className={`text-xs ${
                  generationResult.passType === 'GOLDEN' ? 'text-amber-900' : 'text-emerald-800'
                }`}
              >
                Created <strong>{generationResult.quantityGenerated}</strong> unique{' '}
                <strong>
                  {generationResult.passType === 'GOLDEN' ? 'Brass Passes' : 'Silver Passes'}
                </strong>{' '}
                from <span className="font-mono font-bold">{generationResult.startNumber}</span> to{' '}
                <span className="font-mono font-bold">{generationResult.endNumber}</span> in{' '}
                <strong className="font-mono">{generationResult.durationMs}ms</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await qrService.downloadPdf(
                      selectedEventId,
                      generationResult.downloadInfo?.batchId,
                      generationResult.passType
                    );
                  } catch (err) {
                    alert(err.response?.data?.message || 'Failed to download PDF tickets.');
                  }
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border shadow-xs transition-colors ${
                  generationResult.passType === 'GOLDEN'
                    ? 'border-amber-400 text-amber-950 hover:bg-amber-100/50'
                    : 'border-emerald-300 text-emerald-900 hover:bg-emerald-100/50'
                }`}
              >
                <FileDown
                  className={`w-4 h-4 ${
                    generationResult.passType === 'GOLDEN' ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                />
                <span>
                  Download {generationResult.passType === 'GOLDEN' ? 'Brass Pass' : 'Silver Pass'} PDF
                </span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await qrService.downloadZip(
                      selectedEventId,
                      generationResult.downloadInfo?.batchId,
                      generationResult.passType
                    );
                  } catch (err) {
                    alert(err.response?.data?.message || 'Failed to download ZIP archive.');
                  }
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white shadow-xs transition-colors ${
                  generationResult.passType === 'GOLDEN'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Archive className="w-4 h-4" />
                <span>Download ZIP (PNGs + CSV)</span>
              </button>
            </div>
          </div>

          {generationResult.samplePreviews && generationResult.samplePreviews.length > 0 && (
            <div
              className={`mt-5 pt-4 border-t ${
                generationResult.passType === 'GOLDEN'
                  ? 'border-amber-300/60'
                  : 'border-emerald-200/60'
              }`}
            >
              <p
                className={`text-[11px] font-bold uppercase tracking-wider mb-3 ${
                  generationResult.passType === 'GOLDEN' ? 'text-amber-950' : 'text-emerald-900'
                }`}
              >
                Live Sample Token Previews (Click any QR to enlarge & scan):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {generationResult.samplePreviews.map((sample) => (
                  <div
                    key={sample.qrNumber}
                    onClick={() =>
                      setPreviewQR({
                        qr_number: sample.qrNumber,
                        pass_type: sample.passType || generationResult.passType,
                        customUrl: sample.previewDataUrl,
                        status: 'UNUSED'
                      })
                    }
                    className={`cursor-pointer bg-white rounded-xl p-3 border text-center shadow-xs transition-colors ${
                      generationResult.passType === 'GOLDEN'
                        ? 'border-amber-300 hover:border-amber-500'
                        : 'border-emerald-200 hover:border-verix-blue'
                    }`}
                  >
                    <img
                      src={sample.previewDataUrl}
                      alt={sample.qrNumber}
                      className="w-24 h-24 mx-auto object-contain"
                    />
                    <p className="font-mono font-bold text-xs text-verix-navy mt-2">
                      {sample.qrNumber}
                    </p>
                    <span
                      className={`text-[10px] font-semibold ${
                        generationResult.passType === 'GOLDEN'
                          ? 'text-amber-700'
                          : 'text-emerald-600'
                      }`}
                    >
                      Click to Scan
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Existing QR Codes Explorer & Downloads Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Table Controls */}
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-verix-navy uppercase tracking-wider">
                Issued Event QR Passes ({totalCount.toLocaleString()})
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-verix-blue text-[11px] font-bold">
                Page {page} of {totalPages}
              </span>
              {passTypeFilter === 'GOLDEN' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                  <Award className="w-3 h-3 text-amber-600" />
                  Brass Passes
                </span>
              )}
              {passTypeFilter === 'NORMAL' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                  Silver Passes
                </span>
              )}
            </div>
            <p className="text-xs text-verix-muted mt-0.5">
              Status updates automatically within 1 second when scanned on mobile
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-2 w-full md:w-auto self-start lg:self-auto">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleManualRefresh}
                className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap"
                title="Refresh current page"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-verix-blue shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              {selectedEventId && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      if (totalCount === 0) {
                        alert('No QR codes found for this selection yet.');
                        return;
                      }
                      try {
                        await qrService.downloadPdf(selectedEventId, '', passTypeFilter);
                      } catch (err) {
                        alert(err.response?.data?.message || 'Failed to download Printable PDF.');
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 whitespace-nowrap"
                    title="Download Printable PDF"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Printable PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (totalCount === 0) {
                        alert('No QR codes found for this selection yet.');
                        return;
                      }
                      try {
                        await qrService.downloadZip(selectedEventId, '', passTypeFilter);
                      } catch (err) {
                        alert(err.response?.data?.message || 'Failed to download ZIP archive.');
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 whitespace-nowrap"
                    title="Download PNGs and Manifest CSV in a ZIP Archive"
                  >
                    <Archive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>All PNGs (ZIP)</span>
                  </button>
                </>
              )}

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => handleStatusFilterChange(e.target.value)}
                className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 sm:py-1.5 text-slate-700 focus:outline-none w-full sm:w-auto"
              >
                <option value="">All Statuses</option>
                <option value="UNUSED">Unused</option>
                <option value="VERIFIED">Verified</option>
                <option value="REVOKED">Revoked</option>
              </select>

              {/* Aadhaar Link Filter */}
              <select
                value={aadhaarFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setAadhaarFilter(val);
                  setPage(1);
                  activeQueryKeyRef.current = buildQueryKey(
                    selectedEventId,
                    1,
                    statusFilter,
                    passTypeFilter,
                    searchQuery,
                    val
                  );
                  loadQRCodes(1, selectedEventId, statusFilter, searchQuery, false, passTypeFilter, val);
                }}
                className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 sm:py-1.5 text-slate-700 focus:outline-none w-full sm:w-auto"
              >
                <option value="">All Aadhaar</option>
                <option value="LINKED">Aadhaar Linked</option>
                <option value="UNLINKED">Not Linked</option>
              </select>
            </div>

            {/* Search Input aligned directly to the width of the buttons row above */}
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  setPage(1);
                  activeQueryKeyRef.current = buildQueryKey(
                    selectedEventId,
                    1,
                    statusFilter,
                    passTypeFilter,
                    val,
                    aadhaarFilter
                  );
                  loadQRCodes(1, selectedEventId, statusFilter, val, true, passTypeFilter, aadhaarFilter);
                }}
                placeholder="Search Pass #, Holder Name, or Aadhaar last 4..."
                className="w-full pl-8 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
            </form>
          </div>
        </div>

        {/* QR Codes Table */}
        <div
          className="w-full overflow-x-auto overscroll-x-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-slate-500 font-semibold border-b border-slate-100">
              <tr>
                <th className="py-3.5 px-4 text-left whitespace-nowrap align-middle">QR Number</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">Pass Type</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">Aadhaar ID</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">Status</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">
                  Verification Timestamp
                </th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">
                  Verified By
                </th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap align-middle">
                  Generated Date
                </th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap align-middle w-[1%]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableLoading && qrList.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-8 text-center text-slate-400">
                    Loading records...
                  </td>
                </tr>
              ) : qrList.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-8 text-center text-slate-400">
                    No QR codes found for this query.
                  </td>
                </tr>
              ) : (
                qrList.map((qr) => {
                  const isGolden =
                    qr.pass_type === 'GOLDEN' ||
                    /^(BRASS|GOLD)-/i.test(String(qr.qr_number || '').trim());

                  return (
                    <tr
                      key={qr.id}
                      className={`transition-colors ${
                        qr.status === 'VERIFIED'
                          ? isGolden
                            ? 'bg-amber-50/40 hover:bg-amber-50/70'
                            : 'bg-emerald-50/25 hover:bg-emerald-50/50'
                          : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3 px-4 text-left font-mono font-bold text-verix-navy whitespace-nowrap align-middle">
                        {qr.qr_number}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                        {isGolden ? (
                          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gradient-to-r from-amber-100 to-yellow-200 text-amber-900 border border-amber-300">
                            <Award className="w-3 h-3 text-amber-600" />
                            Brass Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            Silver Pass
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                        {qr.aadhaar_linked ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            {qr.holder_name && (
                              <span className="text-[11px] font-bold text-verix-navy max-w-[140px] truncate">
                                {qr.holder_name}
                              </span>
                            )}
                            <AadhaarNumberToggle
                              masked={qr.aadhaar_masked}
                              full={qr.aadhaar_full}
                              size="sm"
                            />
                          </div>
                        ) : (
                          <Badge status="UNLINKED" size="sm" />
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                        <div className="inline-flex items-center justify-center">
                          <Badge status={qr.status} size="sm" />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center text-slate-600 font-medium whitespace-nowrap align-middle">
                        {qr.verified_at ? formatISTDateTime(qr.verified_at) : '—'}
                      </td>
                      <td className="py-3 px-3 text-center text-slate-700 font-medium whitespace-nowrap align-middle">
                        {qr.verified_by_name || '—'}
                      </td>
                      <td className="py-3 px-3 text-center text-slate-400 font-mono whitespace-nowrap align-middle">
                        {formatISTDate(qr.created_at)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap align-middle w-[1%]">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAadhaarModalPass(qr)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                              qr.aadhaar_linked
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-200'
                            }`}
                            title={
                              qr.aadhaar_linked
                                ? 'View / Edit Linked Aadhaar & Photos'
                                : 'Link Aadhaar & Live Selfie to Pass'
                            }
                          >
                            <Fingerprint className="w-3.5 h-3.5" />
                            <span>{qr.aadhaar_linked ? 'Aadhaar' : 'Link ID'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewQR(qr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-verix-blue hover:bg-blue-100 border border-blue-200 transition-colors"
                            title="View Scannable QR Code"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>View QR</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => qrService.downloadSinglePng(qr.id, qr.qr_number)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-verix-blue hover:bg-blue-50 border border-slate-200 transition-colors"
                            title="Download PNG"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          {qr.status === 'UNUSED' && (
                            <button
                              type="button"
                              onClick={() => handleRevoke(qr.id, qr.qr_number)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border border-slate-200 transition-colors"
                              title="Revoke QR Code"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {qr.status === 'REVOKED' && (
                            <button
                              type="button"
                              onClick={() => handleRestore(qr.id, qr.qr_number)}
                              className="p-1.5 rounded-lg text-amber-600 hover:text-emerald-600 hover:bg-emerald-50 border border-amber-200 transition-colors"
                              title="Restore QR Code to Unused"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Enhanced Interactive Pagination Bar */}
        {totalCount > 0 && (
          <div className="p-4 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-3">
              <span>
                Page <strong className="text-verix-navy">{page}</strong> of{' '}
                <strong className="text-verix-navy">{totalPages}</strong> ({totalCount.toLocaleString()} total)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || tableLoading}
                onClick={() => handlePageChange(page - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-verix-navy disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              {getPageNumbers().map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handlePageChange(num)}
                  className={`w-8 h-8 rounded-lg font-bold transition-colors ${
                    page === num
                      ? 'bg-verix-blue text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {num}
                </button>
              ))}

              <button
                type="button"
                disabled={page >= totalPages || tableLoading}
                onClick={() => handlePageChange(page + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-verix-navy disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <span>Next Page</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Large Scannable QR Preview Modal (Also Live-Updates When Scanned!) */}
      <Modal
        isOpen={!!previewQR}
        onClose={() => setPreviewQR(null)}
        title={
          previewQR &&
          (previewQR.pass_type === 'GOLDEN' ||
            /^(BRASS|GOLD)-/i.test(String(previewQR.qr_number || '').trim()))
            ? `Official Brass Pass: ${previewQR?.qr_number || ''}`
            : `Official Silver Pass: ${previewQR?.qr_number || ''}`
        }
        maxWidth="max-w-xs"
      >
        {previewQR && (() => {
          const activePreviewEvent =
            events.find((e) => String(e.id) === String(selectedEventId)) || events[0];
          const previewDateStr = activePreviewEvent?.event_date
            ? new Date(activePreviewEvent.event_date).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
              })
            : 'Nov 15, 2026';
          const isPreviewGolden =
            previewQR.pass_type === 'GOLDEN' ||
            /^(BRASS|GOLD)-/i.test(String(previewQR.qr_number || '').trim());

          return (
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isPreviewGolden ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-gradient-to-r from-amber-100 to-yellow-200 text-amber-900 border border-amber-300">
                  <Award className="w-3.5 h-3.5 text-amber-600" />
                  Brass Pass
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300">
                  Silver Pass
                </span>
              )}
              <Badge status={previewQR.status} size="md" />
              {previewQR.status === 'VERIFIED' && (
                <span className="text-xs font-bold text-emerald-700">
                  • Verified {previewQR.verified_at ? formatISTTime(previewQR.verified_at) : 'Just now'}
                </span>
              )}
            </div>

            {/* 3 inch x 5 inch (3:5 ratio) Portrait Ticket Card matching PDF size */}
            <div className="w-[240px] h-[400px] mx-auto rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs flex flex-col justify-between">
              {/* Top Header Bar */}
              <div className="bg-[#101B2A] text-white py-2 px-2 text-[10.5px] font-extrabold tracking-wide text-center shrink-0">
                DARGAH  •  OFFICIAL ENTRY PASS
              </div>

              {/* Main Body: Top Venue/Date + QR + Badge + 2-Line Event Title + Slightly Higher/Larger MS Logo */}
              <div className="flex-1 px-3 pt-4 pb-5 flex flex-col items-center justify-between text-center">
                <div className="flex flex-col items-center w-full">
                  <p className="text-[10px] font-medium text-slate-800 mb-2">
                    {activePreviewEvent?.venue || 'Nagore Dargah'} | {previewDateStr}
                  </p>

                  <div className="mb-2 w-40 h-40 flex items-center justify-center mx-auto">
                    {previewBlobUrl ? (
                      <img
                        src={previewBlobUrl}
                        alt={previewQR.qr_number}
                        className="w-40 h-40 object-contain mx-auto"
                      />
                    ) : (
                      <div className="w-6 h-6 border-2 border-verix-blue border-t-transparent rounded-full animate-spin" />
                    )}
                  </div>

                  <div
                    className={`px-5 py-1 rounded-md font-mono text-xs font-black text-black whitespace-nowrap ${
                      isPreviewGolden
                        ? 'bg-[#FBBF24] border border-[#D97706]'
                        : 'bg-slate-100'
                    }`}
                  >
                    {previewQR.qr_number}
                  </div>

                  {/* Double-Line Event Title placed below SILVER-0001 / BRASS-001 */}
                  <div className="mt-2.5 text-[11.5px] leading-snug font-extrabold text-black">
                    <p>Nagore 470th Grand Annual</p>
                    <p>Kanduri Festival</p>
                  </div>
                </div>

                {/* Standalone ADMIT ONE centered between Kanduri Festival & Murugan Solutions Logo */}
                <p className="text-[13.5px] font-black text-black tracking-wide">
                  ADMIT ONE
                </p>

                {/* Murugan Solutions Logo moved slightly up & increased in size */}
                <div className="pb-1.5 inline-flex items-center justify-center">
                  <img
                    src="/ms-logo.png"
                    alt="MS Logo"
                    className="h-5 w-auto object-contain"
                  />
                </div>
              </div>
            </div>

            <div className="w-full flex gap-2 pt-1">
              {previewQR.id && (
                <button
                  type="button"
                  onClick={() => qrService.downloadSinglePng(previewQR.id, previewQR.qr_number)}
                  className="flex-1 py-2.5 rounded-xl bg-verix-blue hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewQR(null)}
                className="py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
          );
        })()}
      </Modal>

      {/* Aadhaar + Live Selfie Bind / View Modal */}
      <AadhaarBindModal
        isOpen={!!aadhaarModalPass}
        onClose={() => setAadhaarModalPass(null)}
        pass={aadhaarModalPass}
        onUpdated={(updated) => {
          setAadhaarModalPass(updated?.aadhaar_linked ? updated : null);
          loadQRCodes(page, selectedEventId, statusFilter, searchQuery, true, passTypeFilter, aadhaarFilter);
        }}
      />

      {/* Modern Confirmation Modal for Refresh / Revoke / Restore */}
      <ConfirmModal
        isOpen={!!confirmDialog}
        onClose={() => !confirmLoading && setConfirmDialog(null)}
        onConfirm={executeConfirmedAction}
        title={confirmDialog?.title}
        badgeText={confirmDialog?.badgeText}
        message={confirmDialog?.message}
        confirmText={confirmDialog?.confirmText}
        variant={confirmDialog?.variant || 'amber'}
        loading={confirmLoading}
      />
    </div>
  );
};
