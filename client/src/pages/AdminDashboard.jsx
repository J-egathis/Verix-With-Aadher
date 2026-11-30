import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getCachedData } from '../services/api';
import { dashboardService } from '../services/dashboardService';
import { eventService } from '../services/eventService';
import { verifyService } from '../services/verifyService';
import { userService } from '../services/userService';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { formatISTTime } from '../utils/dateUtils';
import {
  QrCode,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  RefreshCw,
  ArrowUpRight,
  Award
} from 'lucide-react';

export const AdminDashboard = () => {
  const [stats, setStats] = useState(() => getCachedData('/dashboard/stats'));
  const [events, setEvents] = useState(() => getCachedData('/events') || []);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [loading, setLoading] = useState(() => !getCachedData('/dashboard/stats'));
  const [refreshing, setRefreshing] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    eventService
      .getEvents()
      .then((res) => {
        if (res.success) setEvents(res.data);
      })
      .catch(() => {});
    // Prefetch other admin tabs in background so switching tabs is 0ms instant
    verifyService.getLogs({ page: 1, limit: 25 }).catch(() => {});
    userService.getScanners().catch(() => {});
  }, []);

  const fetchDashboardData = async (eventId = selectedEventId) => {
    try {
      const statsRes = await dashboardService.getStats(eventId || null);
      if (statsRes.success) {
        setStats(statsRes.data);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(selectedEventId);
    const interval = setInterval(() => {
      fetchDashboardData(selectedEventId);
    }, 2000); // auto-refresh every 2 seconds for instant live sync
    return () => clearInterval(interval);
  }, [selectedEventId]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData(selectedEventId);
  };

  const summary = stats?.summary || {
    totalQRs: 0,
    goldenQRs: 0,
    normalQRs: 0,
    verifiedQRs: 0,
    goldenVerifiedQRs: 0,
    normalVerifiedQRs: 0,
    unusedQRs: 0,
    goldenUnusedQRs: 0,
    normalUnusedQRs: 0,
    duplicateAttempts: 0,
    goldenDuplicateAttempts: 0,
    normalDuplicateAttempts: 0,
    activeScanners: 0,
    verificationRate: '0.0%',
    normalVerificationRate: '0.0%',
    goldenVerificationRate: '0.0%'
  };

  const normalTotal = summary.normalQRs ?? summary.totalQRs ?? 0;
  const normalVerified = summary.normalVerifiedQRs ?? summary.verifiedQRs ?? 0;
  const normalUnused = summary.normalUnusedQRs ?? summary.unusedQRs ?? 0;
  const normalDuplicates = summary.normalDuplicateAttempts ?? summary.duplicateAttempts ?? 0;

  const goldenTotal = summary.goldenQRs ?? 0;
  const goldenVerified = summary.goldenVerifiedQRs ?? 0;
  const goldenUnused = summary.goldenUnusedQRs ?? 0;
  const goldenDuplicates = summary.goldenDuplicateAttempts ?? 0;

  return (
    <div className="space-y-6">
      {/* Header with Title and Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-semibold text-emerald-700 tracking-wider uppercase">
              System Live
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-verix-blue border border-blue-200">
              <Clock className="w-3 h-3" />
              <span>{formatISTTime(currentTime)}</span>
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy mt-1">
            Verification Dashboard
          </h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Real-time tracking of one-time cryptographic event entry verifications
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Event Filter Dropdown */}
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-verix-text focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
          >
            <option value="">All Events</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          {/* Refresh Button */}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
            title="Refresh Live Data"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-verix-blue' : ''}`} />
          </button>
        </div>
      </div>

      {/* ROW 1: OVERALL ANALYSIS (SILVER PASS + BRASS PASS COMBINED & COMMON SCANNERS) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-verix-blue" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-verix-navy">
              Overall Combined Analysis (Silver Pass + Brass Pass)
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-stretch">
          <StatCard
            title="Total QR Codes"
            value={(summary.totalQRs || 0).toLocaleString()}
            subtext={`Silver: ${normalTotal.toLocaleString()} • Brass: ${goldenTotal.toLocaleString()}`}
            icon={QrCode}
            color="navy"
          />

          <StatCard
            title="Successfully Verified"
            value={(summary.verifiedQRs || 0).toLocaleString()}
            subtext={`Silver: ${normalVerified.toLocaleString()} • Brass: ${goldenVerified.toLocaleString()} (${summary.verificationRate})`}
            icon={CheckCircle2}
            color="green"
          />

          <StatCard
            title="Unused QR Codes"
            value={(summary.unusedQRs || 0).toLocaleString()}
            subtext={`Silver: ${normalUnused.toLocaleString()} • Brass: ${goldenUnused.toLocaleString()}`}
            icon={Clock}
            color="blue"
          />

          <StatCard
            title="Duplicate Attempts"
            value={(summary.duplicateAttempts || 0).toLocaleString()}
            subtext={`Silver: ${normalDuplicates.toLocaleString()} • Brass: ${goldenDuplicates.toLocaleString()} blocked`}
            icon={AlertTriangle}
            color="red"
            alert={(summary.duplicateAttempts || 0) > 0}
          />

          <StatCard
            title="Active Scanners"
            value={(summary.activeScanners || 0).toLocaleString()}
            subtext="Authorized officers active"
            icon={Users}
            color="blue"
          />
        </div>
      </div>

      {/* ROW 2: SILVER PASS INDIVIDUAL OVERVIEW (SILVER-...) — 4-Card Row Matching Brass Pass */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-600" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
              Silver Pass Overview (SILVER-...)
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          <StatCard
            title="Silver Passes"
            value={normalTotal.toLocaleString()}
            subtext="Total Silver passes issued"
            icon={QrCode}
            color="navy"
          />

          <StatCard
            title="Silver Verified"
            value={normalVerified.toLocaleString()}
            subtext={`${summary.normalVerificationRate || '0.0%'} Silver attendance verified`}
            icon={CheckCircle2}
            color="emerald"
          />

          <StatCard
            title="Unused Passes"
            value={normalUnused.toLocaleString()}
            subtext="Awaiting first Silver entry scan"
            icon={Clock}
            color="blue"
          />

          <StatCard
            title="Silver Duplicates"
            value={normalDuplicates.toLocaleString()}
            subtext="Blocked Silver re-entry scans"
            icon={AlertTriangle}
            color="red"
            alert={normalDuplicates > 0}
          />
        </div>
      </div>

      {/* ROW 3: BRASS PASS VIP OVERVIEW (BRASS-...) — 4-Card Row */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-600" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#92400E]">
              Brass Pass VIP Overview (BRASS-...)
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          <StatCard
            title="Brass Passes"
            value={goldenTotal.toLocaleString()}
            subtext="Total VIP Brass passes issued"
            icon={Award}
            color="gold"
          />

          <StatCard
            title="Brass Verified"
            value={goldenVerified.toLocaleString()}
            subtext={`${summary.goldenVerificationRate || '0.0%'} VIP attendance verified`}
            icon={CheckCircle2}
            color="gold"
          />

          <StatCard
            title="Unused Passes"
            value={goldenUnused.toLocaleString()}
            subtext="Awaiting first VIP entry scan"
            icon={Clock}
            color="gold"
          />

          <StatCard
            title="Brass Duplicates"
            value={goldenDuplicates.toLocaleString()}
            subtext="Blocked VIP re-entry scans"
            icon={AlertTriangle}
            color="gold"
            alert={goldenDuplicates > 0}
          />
        </div>
      </div>

      {/* Full-Width Recent Verification Activity Stream */}
      <div className="w-full bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-bold text-verix-navy uppercase tracking-wider">
                Recent Verification Activity
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-mono font-bold text-verix-navy">
                <Clock className="w-3 h-3 text-verix-blue" />
                <span>{formatISTTime(currentTime)}</span>
              </span>
            </div>
            <p className="text-xs text-verix-muted">Live audit trail of scanned passes</p>
          </div>
          <Link
            to="/admin/logs"
            className="flex items-center gap-1 text-xs font-semibold text-verix-blue hover:underline"
          >
            <span>View All Logs</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="mt-3 divide-y divide-slate-100 overflow-hidden">
          {stats?.recentActivity && stats.recentActivity.length > 0 ? (
            stats.recentActivity.map((activity) => {
              const isGolden =
                activity.pass_type === 'GOLDEN' ||
                /^(BRASS|GOLD)-/i.test(String(activity.qr_number || '').trim());
              return (
                <div
                  key={activity.id}
                  className="py-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-bold text-xs shrink-0 ${
                        activity.scan_result === 'VERIFIED'
                          ? isGolden
                            ? 'bg-gradient-to-br from-amber-100 to-yellow-200 text-amber-900 border border-amber-300'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : activity.scan_result === 'ALREADY_USED'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {activity.scan_result === 'VERIFIED'
                        ? 'OK'
                        : activity.scan_result === 'ALREADY_USED'
                        ? 'DUP'
                        : 'ERR'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-verix-navy">
                          {activity.qr_number || 'UNKNOWN QR'}
                        </span>
                        {isGolden ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-amber-100 via-yellow-200 to-amber-100 text-amber-900 border border-amber-300">
                            <Award className="w-3 h-3 text-amber-600" />
                            Brass Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Silver Pass
                          </span>
                        )}
                        <Badge status={activity.scan_result} size="sm" />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {activity.scanner_name || 'System'} •{' '}
                        {activity.event_name || 'Nagore 470th Grand Annual Kanduri Festival'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[11px] font-mono font-semibold text-slate-500">
                      {activity.scanned_at
                        ? formatISTTime(activity.scanned_at)
                        : formatISTTime(currentTime)}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs">
              No verification scans recorded yet. Open the scanner to begin scanning QR passes.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
