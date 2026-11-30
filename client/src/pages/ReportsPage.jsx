import React, { useState, useEffect } from 'react';
import { getCachedData } from '../services/api';
import { dashboardService } from '../services/dashboardService';
import { eventService } from '../services/eventService';
import { qrService } from '../services/qrService';
import {
  Printer,
  FileDown,
  FileText,
  Archive,
  CheckCircle2,
  AlertTriangle,
  Clock,
  QrCode,
  Award
} from 'lucide-react';

const Spinner = () => (
  <span className="w-3.5 h-3.5 border-2 border-verix-blue border-t-transparent rounded-full animate-spin shrink-0" />
);

export const ReportsPage = () => {
  const [busyAction, setBusyAction] = useState('');

  // One download at a time, spinner on the clicked button, real server error shown on failure
  const runDownload = async (key, fn, fallbackMsg) => {
    if (busyAction) return;
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      alert(err.response?.data?.message || fallbackMsg);
    } finally {
      setBusyAction('');
    }
  };
  const cachedEvents = getCachedData('/events') || [];
  const [events, setEvents] = useState(cachedEvents);
  const [selectedEventId, setSelectedEventId] = useState(
    cachedEvents.length > 0 ? cachedEvents[0].id.toString() : ''
  );
  const [stats, setStats] = useState(() => getCachedData('/dashboard/stats'));

  useEffect(() => {
    const fetchReportData = () => {
      eventService.getEvents().then((evRes) => {
        if (evRes?.success) {
          setEvents(evRes.data);
          if (evRes.data.length > 0 && !selectedEventId) {
            setSelectedEventId(evRes.data[0].id.toString());
          }
        }
      });
      dashboardService.getStats(selectedEventId || null).then((res) => {
        if (res?.success) setStats(res.data);
      });
    };

    fetchReportData();
    const interval = setInterval(fetchReportData, 2000);
    return () => clearInterval(interval);
  }, [selectedEventId]);

  const selectedEvent = events.find((e) => e.id.toString() === selectedEventId) || events[0];

  const evTotal = parseInt(selectedEvent?.total_qrs, 10) || 0;
  const evGolden = parseInt(selectedEvent?.golden_qrs, 10) || 0;
  const evNormal = parseInt(selectedEvent?.normal_qrs, 10) || Math.max(0, evTotal - evGolden);
  const evVerified = parseInt(selectedEvent?.verified_qrs, 10) || 0;
  const evUnused = parseInt(selectedEvent?.unused_qrs, 10) || 0;
  const evDuplicates = parseInt(selectedEvent?.duplicate_attempts, 10) || 0;

  const summary = stats?.summary || {
    totalQRs: evTotal,
    goldenQRs: evGolden,
    normalQRs: evNormal,
    verifiedQRs: evVerified,
    goldenVerifiedQRs: 0,
    normalVerifiedQRs: evVerified,
    unusedQRs: evUnused,
    goldenUnusedQRs: evGolden,
    normalUnusedQRs: Math.max(0, evUnused - evGolden),
    revokedQRs: parseInt(selectedEvent?.revoked_qrs, 10) || 0,
    duplicateAttempts: evDuplicates,
    goldenDuplicateAttempts: 0,
    normalDuplicateAttempts: evDuplicates,
    invalidScans: 0,
    activeScanners: 0,
    verificationRate: evTotal > 0 ? `${((evVerified / evTotal) * 100).toFixed(1)}%` : '0.0%'
  };

  const totalQRs = summary.totalQRs || 0;
  const totalNormalQRs =
    summary.normalQRs ?? Math.max(0, totalQRs - (summary.goldenQRs || 0));
  const totalGoldenQRs = summary.goldenQRs ?? 0;

  const verifiedAllQRs = summary.verifiedQRs || 0;
  const verifiedNormalQRs =
    summary.normalVerifiedQRs ?? Math.max(0, verifiedAllQRs - (summary.goldenVerifiedQRs || 0));
  const verifiedGoldenQRs = summary.goldenVerifiedQRs ?? 0;

  const unusedAllQRs = summary.unusedQRs || 0;
  const unusedNormalQRs =
    summary.normalUnusedQRs ?? Math.max(0, unusedAllQRs - (summary.goldenUnusedQRs || 0));
  const unusedGoldenQRs = summary.goldenUnusedQRs ?? 0;

  const duplicateAll = summary.duplicateAttempts || 0;
  const duplicateGolden = summary.goldenDuplicateAttempts ?? 0;
  const duplicateNormal =
    summary.normalDuplicateAttempts ?? Math.max(0, duplicateAll - duplicateGolden);

  const overallPercent =
    totalQRs > 0 ? Number(((verifiedAllQRs / totalQRs) * 100).toFixed(1)) : 0;
  const normalPercent =
    totalNormalQRs > 0 ? Number(((verifiedNormalQRs / totalNormalQRs) * 100).toFixed(1)) : 0;
  const goldenPercent =
    totalGoldenQRs > 0 ? Number(((verifiedGoldenQRs / totalGoldenQRs) * 100).toFixed(1)) : 0;

  const overallRateStr = summary.verificationRate || `${overallPercent.toFixed(1)}%`;
  const normalRateStr = summary.normalVerificationRate || `${normalPercent.toFixed(1)}%`;
  const goldenRateStr = summary.goldenVerificationRate || `${goldenPercent.toFixed(1)}%`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs print:hidden space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-verix-navy">
              Event Analytics & Reports
            </h1>
            <p className="text-xs text-verix-muted mt-0.5">
              Overall combined analysis, Silver Pass report, Brass Pass VIP report, and modern PDF downloads
            </p>
          </div>
        </div>

        <div className="pt-3.5 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="w-full md:w-auto md:min-w-[280px] text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-verix-text focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          {/* Action Buttons Side-by-Side on Desktop & Clean 2x2 Grid on Mobile */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
            {selectedEvent && (
              <>
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() =>
                    runDownload('report', () => qrService.downloadReportPdf(selectedEvent.id), 'Failed to download Report PDF.')
                  }
                  className="flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait transition-colors whitespace-nowrap"
                  title="Download Modern Executive Audit Report PDF"
                >
                  {busyAction === 'report' ? <Spinner /> : <FileText className="w-3.5 h-3.5 text-verix-blue shrink-0" />}
                  <span>{busyAction === 'report' ? 'Preparing...' : 'Download Report PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() => {
                    if (totalQRs === 0) {
                      alert('No QR codes generated for this event yet.');
                      return;
                    }
                    runDownload('pdf', () => qrService.downloadPdf(selectedEvent.id), 'Failed to download PDF tickets.');
                  }}
                  className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait transition-colors whitespace-nowrap"
                  title="Download Printable PDF Tickets"
                >
                  {busyAction === 'pdf' ? <Spinner /> : <FileDown className="w-3.5 h-3.5 text-verix-blue shrink-0" />}
                  <span>{busyAction === 'pdf' ? 'Preparing...' : 'PDF Tickets'}</span>
                </button>

                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() => {
                    if (totalQRs === 0) {
                      alert('No QR codes generated for this event yet.');
                      return;
                    }
                    runDownload('zip', () => qrService.downloadZip(selectedEvent.id), 'Failed to download ZIP archive.');
                  }}
                  className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait transition-colors whitespace-nowrap"
                  title="Download All PNGs & CSV in ZIP"
                >
                  {busyAction === 'zip' ? <Spinner /> : <Archive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  <span>{busyAction === 'zip' ? 'Preparing...' : 'ZIP Archive'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                // Let React flush, then open the browser print dialog (only the report card prints)
                setTimeout(() => window.print(), 50);
              }}
              className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold bg-verix-navy hover:bg-verix-blue text-white transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Print Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Report Document Card */}
      <div className="bg-white p-4 sm:p-8 rounded-2xl border border-slate-200/80 shadow-xs space-y-8">
        {/* Report Document Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start border-b border-slate-200 pb-6 gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <img src="/ms-m-logo.png" alt="MS VERIX" className="w-7 h-7 object-contain" />
              <span className="font-extrabold text-xl tracking-tight text-verix-navy">MS VERIX</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                OFFICIAL AUDIT REPORT
              </span>
            </div>
            <h2 className="text-xl font-bold text-verix-navy mt-2">
              {selectedEvent ? selectedEvent.name : 'Event Overview'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Venue: <strong>{selectedEvent?.venue || 'Nagore Dargah'}</strong> • Date:{' '}
              {selectedEvent?.event_date
                ? new Date(selectedEvent.event_date).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                  })
                : 'TBA'}
            </p>
            <p className="text-xs font-bold text-verix-blue mt-1">
              Authority: The Superintendent of Police (SP) • Nagapattinam
            </p>
          </div>

          <div className="text-left sm:text-right text-xs text-slate-500 space-y-1">
            <p>
              Generated: <strong>{new Date().toLocaleString()}</strong>
            </p>
            <p>
              Verification Standard: <strong>SHA-256 One-Time Atomic</strong>
            </p>
            <p>
              System Status: <span className="text-emerald-600 font-bold">Audited & Verified</span>
            </p>
          </div>
        </div>

        {/* SECTION 1: OVERALL COMBINED ANALYSIS (SILVER PASS + BRASS PASS) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-verix-navy flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-verix-blue" />
              1. Overall Combined Analysis (Silver Pass + Brass Pass)
            </h3>
            <span className="text-xs font-bold text-verix-blue">
              Overall Verification Rate: {overallRateStr}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 items-stretch">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 flex flex-col justify-between">
              <div>
                <span className="text-xs text-slate-500 font-semibold">Total Issued Passes</span>
                <p className="text-2xl font-bold font-mono text-verix-navy mt-1">
                  {totalQRs.toLocaleString()}
                </p>
              </div>
              <span className="text-[11px] text-slate-500 font-medium mt-1.5">
                Silver: {totalNormalQRs.toLocaleString()} • Brass: {totalGoldenQRs.toLocaleString()}
              </span>
            </div>

            <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200 flex flex-col justify-between">
              <div>
                <span className="text-xs text-emerald-800 font-semibold">Successfully Verified</span>
                <p className="text-2xl font-bold font-mono text-emerald-700 mt-1">
                  {verifiedAllQRs.toLocaleString()}
                </p>
              </div>
              <span className="text-[11px] text-emerald-700 font-semibold mt-1.5">
                Silver: {verifiedNormalQRs.toLocaleString()} • Brass: {verifiedGoldenQRs.toLocaleString()}
              </span>
            </div>

            <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200 flex flex-col justify-between">
              <div>
                <span className="text-xs text-blue-800 font-semibold">Unused QR Codes</span>
                <p className="text-2xl font-bold font-mono text-blue-700 mt-1">
                  {unusedAllQRs.toLocaleString()}
                </p>
              </div>
              <span className="text-[11px] text-blue-700 font-medium mt-1.5">
                Silver: {unusedNormalQRs.toLocaleString()} • Brass: {unusedGoldenQRs.toLocaleString()}
              </span>
            </div>

            <div className="bg-red-50/60 p-4 rounded-xl border border-red-200 flex flex-col justify-between">
              <div>
                <span className="text-xs text-red-800 font-semibold">Duplicate Attempts</span>
                <p className="text-2xl font-bold font-mono text-red-700 mt-1">
                  {duplicateAll.toLocaleString()}
                </p>
              </div>
              <span className="text-[11px] text-red-600 font-semibold mt-1.5">
                Silver: {duplicateNormal.toLocaleString()} • Brass: {duplicateGolden.toLocaleString()}
              </span>
            </div>

            <div className="bg-indigo-50/60 p-4 rounded-xl border border-indigo-200 flex flex-col justify-between col-span-2 sm:col-span-1">
              <div>
                <span className="text-xs text-indigo-800 font-semibold">Attendance Rate</span>
                <p className="text-2xl font-bold font-mono text-indigo-700 mt-1">{overallRateStr}</p>
              </div>
              <span className="text-[11px] text-indigo-600 font-semibold mt-1.5">
                Combined Event Progression
              </span>
            </div>
          </div>
        </div>

        {/* SECTION 2: SILVER PASS INDIVIDUAL REPORT (SILVER-...) */}
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/35 border border-emerald-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                2. Silver Pass Individual Report (SILVER-...)
              </h3>
            </div>
            <span className="text-xs font-bold text-emerald-700">
              Silver Pass Entry Progression: {normalRateStr} ({verifiedNormalQRs.toLocaleString()} /{' '}
              {totalNormalQRs.toLocaleString()})
            </span>
          </div>

          {/* Silver Pass Progress Bar */}
          <div className="w-full h-2.5 bg-white rounded-full overflow-hidden border border-emerald-200/80">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, normalPercent)}%` }}
            />
          </div>

          {/* 4 Silver Pass KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
            <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Silver Passes
                  </span>
                  <p className="text-2xl font-extrabold font-mono text-verix-navy mt-1">
                    {totalNormalQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-verix-navy">
                  <QrCode className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-slate-500 mt-2">
                Total Silver passes issued (SILVER-...)
              </span>
            </div>

            <div className="bg-gradient-to-br from-[#F4FDF8] via-[#DCFCE7]/45 to-[#A7F3D0]/30 p-4 rounded-xl border border-emerald-300/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Silver Verified
                  </span>
                  <p className="text-2xl font-extrabold font-mono text-emerald-950 mt-1">
                    {verifiedNormalQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-emerald-500 border border-emerald-400 flex items-center justify-center text-white shadow-2xs">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-emerald-800 font-semibold mt-2">
                {normalRateStr} Silver attendance verified
              </span>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Unused Passes
                  </span>
                  <p className="text-2xl font-extrabold font-mono text-verix-navy mt-1">
                    {unusedNormalQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-slate-500 mt-2">
                Awaiting first Silver entry scan
              </span>
            </div>

            <div className="bg-red-50/40 p-4 rounded-xl border border-red-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                    Silver Duplicates
                  </span>
                  <p className="text-2xl font-extrabold font-mono text-red-600 mt-1">
                    {duplicateNormal.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-red-500 border border-red-400 flex items-center justify-center text-white shadow-2xs">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-red-600 font-medium mt-2">
                Blocked Silver re-entry scans
              </span>
            </div>
          </div>
        </div>

        {/* SECTION 3: BRASS PASS VIP INDIVIDUAL REPORT (BRASS-...) */}
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF4] via-[#FEF3C7]/65 to-[#FDE68A]/45 border border-amber-300/90 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#B45309]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#78350F]">
                3. Brass Pass VIP Individual Report (BRASS-...)
              </h3>
            </div>
            <span className="text-xs font-extrabold text-[#B45309]">
              Brass Pass VIP Progression: {goldenRateStr} ({verifiedGoldenQRs.toLocaleString()} /{' '}
              {totalGoldenQRs.toLocaleString()})
            </span>
          </div>

          {/* Brass Pass Progress Bar */}
          <div className="w-full h-2.5 bg-white/90 rounded-full overflow-hidden border border-amber-300">
            <div
              className="h-full bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#B45309] rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, goldenPercent)}%` }}
            />
          </div>

          {/* 4 Brass Pass KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
            <div className="bg-white/90 p-4 rounded-xl border border-amber-300 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                    Brass Passes
                  </span>
                  <p className="text-2xl font-black font-mono text-[#78350F] mt-1">
                    {totalGoldenQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-white shadow-2xs">
                  <Award className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-[#92400E] font-semibold mt-2">
                Total VIP Brass passes issued
              </span>
            </div>

            <div className="bg-white/90 p-4 rounded-xl border border-amber-300 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                    Brass Verified
                  </span>
                  <p className="text-2xl font-black font-mono text-[#78350F] mt-1">
                    {verifiedGoldenQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-white shadow-2xs">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-[#92400E] font-semibold mt-2">
                {goldenRateStr} VIP attendance verified
              </span>
            </div>

            <div className="bg-white/90 p-4 rounded-xl border border-amber-300 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                    Unused Passes
                  </span>
                  <p className="text-2xl font-black font-mono text-[#78350F] mt-1">
                    {unusedGoldenQRs.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-white shadow-2xs">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-[#92400E] font-semibold mt-2">
                Awaiting first VIP entry scan
              </span>
            </div>

            <div className="bg-white/90 p-4 rounded-xl border border-amber-300 shadow-2xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                    Brass Duplicates
                  </span>
                  <p className="text-2xl font-black font-mono text-[#78350F] mt-1">
                    {duplicateGolden.toLocaleString()}
                  </p>
                </div>
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-white shadow-2xs">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <span className="text-[11px] text-[#92400E] font-semibold mt-2">
                Blocked VIP re-entry scans
              </span>
            </div>
          </div>
        </div>

        {/* SECTION 4: SECURITY & VERIFICATION BREAKDOWN */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
            4. Security & Verification Breakdown
          </h3>
          <div
            className="w-full overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5 align-middle whitespace-nowrap">Verification State</th>
                  <th className="py-3 px-3.5 text-center align-middle whitespace-nowrap">Count</th>
                  <th className="py-3 px-3.5 text-center align-middle whitespace-nowrap">Percentage</th>
                  <th className="py-3 px-3.5 align-middle whitespace-nowrap">Security Protocol Applied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="hover:bg-slate-50/60">
                  <td className="py-3 px-3.5 font-semibold text-emerald-700 align-middle whitespace-nowrap">
                    Verified (First Time — All Passes)
                  </td>
                  <td className="py-3 px-3.5 font-mono font-bold text-center align-middle whitespace-nowrap">
                    {verifiedAllQRs}
                  </td>
                  <td className="py-3 px-3.5 font-bold text-center align-middle whitespace-nowrap">
                    {overallRateStr}
                  </td>
                  <td className="py-3 px-3.5 text-slate-500 align-middle whitespace-nowrap">
                    Atomic UPDATE status = &apos;VERIFIED&apos;
                  </td>
                </tr>
                <tr className="hover:bg-emerald-50/40 bg-emerald-50/20">
                  <td className="py-2.5 px-3.5 pl-6 font-semibold text-emerald-800 align-middle whitespace-nowrap">
                    ↳ Silver Passes Verified (SILVER-...)
                  </td>
                  <td className="py-2.5 px-3.5 font-mono font-bold text-center text-emerald-700 align-middle whitespace-nowrap">
                    {verifiedNormalQRs}
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-center text-emerald-700 align-middle whitespace-nowrap">
                    {normalRateStr}
                  </td>
                  <td className="py-2.5 px-3.5 text-slate-600 align-middle whitespace-nowrap">
                    Standard Admission (Green Verification Screen)
                  </td>
                </tr>
                <tr className="hover:bg-amber-50/50 bg-gradient-to-r from-[#FFFDF5] to-amber-50/40">
                  <td className="py-2.5 px-3.5 pl-6 font-extrabold text-[#92400E] align-middle whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-600" />
                      Brass Passes Verified (BRASS-...)
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 font-mono font-black text-center text-[#B45309] align-middle whitespace-nowrap">
                    {verifiedGoldenQRs}
                  </td>
                  <td className="py-2.5 px-3.5 font-bold text-center text-[#92400E] align-middle whitespace-nowrap">
                    {goldenRateStr}
                  </td>
                  <td className="py-2.5 px-3.5 text-[#92400E] font-medium align-middle whitespace-nowrap">
                    VIP Priority Admission (Gold Verification Screen)
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="py-3 px-3.5 font-semibold text-red-700 align-middle whitespace-nowrap">
                    Duplicate Scan Attempts
                  </td>
                  <td className="py-3 px-3.5 font-mono font-bold text-center align-middle whitespace-nowrap">
                    {duplicateAll}
                  </td>
                  <td className="py-3 px-3.5 font-bold text-center align-middle whitespace-nowrap">
                    {totalQRs > 0 ? ((duplicateAll / totalQRs) * 100).toFixed(1) : 0}%
                  </td>
                  <td className="py-3 px-3.5 text-slate-500 align-middle whitespace-nowrap">
                    Immediate Rejection & Audit Log (Silver: {duplicateNormal} • Brass: {duplicateGolden})
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="py-3 px-3.5 font-semibold text-amber-700 align-middle whitespace-nowrap">
                    Invalid / Tampered Tokens
                  </td>
                  <td className="py-3 px-3.5 font-mono font-bold text-center align-middle whitespace-nowrap">
                    {summary.invalidScans || 0}
                  </td>
                  <td className="py-3 px-3.5 font-bold text-center align-middle whitespace-nowrap">—</td>
                  <td className="py-3 px-3.5 text-slate-500 align-middle whitespace-nowrap">
                    Denied - No matching cryptographic hash
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="py-3 px-3.5 font-semibold text-slate-600 align-middle whitespace-nowrap">
                    Revoked Passes
                  </td>
                  <td className="py-3 px-3.5 font-mono font-bold text-center align-middle whitespace-nowrap">
                    {summary.revokedQRs || 0}
                  </td>
                  <td className="py-3 px-3.5 font-bold text-center align-middle whitespace-nowrap">—</td>
                  <td className="py-3 px-3.5 text-slate-500 align-middle whitespace-nowrap">
                    Administrative cancellation
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* SECTION 5: ENTRANCE OFFICER PRODUCTIVITY */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
            5. Entrance Officer Productivity
          </h3>
          <div
            className="w-full overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5 align-middle whitespace-nowrap">Officer Name</th>
                  <th className="py-3 px-3.5 align-middle whitespace-nowrap">Username</th>
                  <th className="py-3 px-3.5 text-center align-middle whitespace-nowrap">Silver Pass Verified</th>
                  <th className="py-3 px-3.5 text-center align-middle whitespace-nowrap">Brass Pass Verified</th>
                  <th className="py-3 px-3.5 text-center align-middle whitespace-nowrap">Total Verified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats?.topScanners && stats.topScanners.length > 0 ? (
                  stats.topScanners.map((sc) => (
                    <tr key={sc.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-3.5 font-semibold text-verix-navy align-middle whitespace-nowrap">
                        {sc.full_name}
                      </td>
                      <td className="py-3 px-3.5 font-mono text-slate-500 align-middle whitespace-nowrap">
                        {sc.username}
                      </td>
                      <td className="py-3 px-3.5 text-center font-mono font-bold text-slate-700 align-middle whitespace-nowrap">
                        {sc.normal_verified_count ?? sc.verified_count ?? 0}
                      </td>
                      <td className="py-3 px-3.5 text-center align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono font-extrabold text-[11px] bg-gradient-to-r from-amber-50 via-yellow-100 to-amber-100 text-[#92400E] border border-amber-300">
                          <Award className="w-3 h-3 text-amber-600" />
                          {sc.golden_verified_count ?? 0}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-center font-mono font-bold text-emerald-600 align-middle whitespace-nowrap">
                        {sc.verified_count}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" className="py-4 text-center text-slate-400">
                      No scanner activity logged for this event.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Printable Footer / Signoff */}
        <div className="pt-8 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-6">
          <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
            <p className="font-extrabold text-black text-xs">
              The Superintendent of Police (SP)
            </p>
            <p className="font-bold text-black text-xs">Nagapattinam</p>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-center">
              <span className="block border-t border-slate-300 w-36 mb-1" />
              <span className="font-semibold text-slate-600">Security Officer Signoff</span>
            </div>
            <div className="text-center">
              <span className="block border-t border-slate-300 w-36 mb-1" />
              <span className="font-semibold text-slate-600">Event Director Signoff</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
