import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getCachedData, getCachedQuery } from '../services/api';
import { verifyService } from '../services/verifyService';
import { eventService } from '../services/eventService';
import { Badge } from '../components/Badge';
import { formatISTDateTime } from '../utils/dateUtils';
import {
  ClipboardList,
  Search,
  Filter,
  Download,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Calendar,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  Award
} from 'lucide-react';

export const VerificationLogsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const cachedLogs = getCachedData('/verify/logs');

  const [logs, setLogs] = useState(() => cachedLogs?.items || []);
  const [events, setEvents] = useState(() => getCachedData('/events') || []);
  const [loading, setLoading] = useState(() => !cachedLogs);

  // Filters
  const [selectedEventId, setSelectedEventId] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [passTypeFilter, setPassTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(initialPage);
  const [limit] = useState(25);
  const [total, setTotal] = useState(() => cachedLogs?.pagination?.total || 0);

  const stateRef = useRef({
    page: initialPage,
    selectedEventId: '',
    resultFilter: '',
    passTypeFilter: '',
    search: ''
  });
  useEffect(() => {
    stateRef.current = { page, selectedEventId, resultFilter, passTypeFilter, search };
    if (page > 1) {
      setSearchParams({ page: String(page) }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }, [page, selectedEventId, resultFilter, passTypeFilter, search]);

  useEffect(() => {
    eventService.getEvents().then((res) => {
      if (res.success) setEvents(res.data);
    });
  }, []);

  const fetchLogs = async (silent = false) => {
    const {
      page: p,
      selectedEventId: ev,
      resultFilter: rf,
      passTypeFilter: ptf,
      search: sq
    } = stateRef.current;
    const queryParams = {
      page: silent ? p : page,
      limit,
      eventId: silent ? ev : selectedEventId,
      result: silent ? rf : resultFilter,
      passType: silent ? ptf : passTypeFilter,
      search: silent ? sq : search
    };
    const cached = getCachedQuery('/verify/logs', queryParams);
    if (cached && !silent) {
      setLogs(cached.items || []);
      setTotal(cached.pagination?.total || 0);
      setLoading(false);
    } else if (!silent && logs.length === 0) {
      setLoading(true);
    }
    try {
      const res = await verifyService.getLogs(queryParams);
      if (res.success) {
        setLogs(res.data.items);
        setTotal(res.data.pagination.total);
      }
    } catch (err) {
      if (!silent) console.error('Error fetching verification logs:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs(false);
  }, [page, selectedEventId, resultFilter, passTypeFilter]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchLogs(true);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleExportCSV = async () => {
    try {
      const res = await verifyService.getLogs({
        page: 1,
        limit: 10000,
        eventId: selectedEventId,
        result: resultFilter,
        passType: passTypeFilter,
        search
      });
      const exportItems = res?.success && res.data?.items ? res.data.items : logs;
      if (exportItems.length === 0) {
        alert('No logs to export');
        return;
      }

      let csv =
        'Log_ID,Timestamp,Scan_Result,QR_Number,Pass_Type,Holder_Name,Aadhaar_Masked,Event_Name,Scanner_Officer,IP_Address,Audit_Notes\n';
      exportItems.forEach((log) => {
        const passType =
          log.pass_type ||
          (/^(BRASS|GOLD)-/i.test(String(log.qr_number || '').trim()) ? 'GOLDEN' : 'NORMAL');
        csv += `"${log.id}","${log.scanned_at}","${log.scan_result}","${log.qr_number || ''}","${passType}","${(log.holder_name || '').replace(/"/g, '""')}","${log.aadhaar_masked || ''}","${(log.event_name || '').replace(/"/g, '""')}","${(log.scanner_name || '').replace(/"/g, '""')}","${log.ip_address || ''}","${(log.notes || '').replace(/"/g, '""')}"\n`;
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `ms_verix_verification_audit_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      alert('Failed to export audit logs');
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy">
            Verification Audit Trail
          </h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Immutable log of all admission attempts, successful entries, and duplicate rejections
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <span>Export Audit CSV</span>
        </button>
      </div>

      {/* Filter and Table Container */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Dropdowns Side-by-Side */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex items-center gap-2 w-full lg:w-auto text-xs">
            {/* Event Filter */}
            <select
              value={selectedEventId}
              onChange={(e) => {
                setSelectedEventId(e.target.value);
                setPage(1);
              }}
              className="w-full lg:w-44 truncate px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-1 focus:ring-verix-blue"
            >
              <option value="">All Events</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>

            {/* Pass Type Filter */}
            <select
              value={passTypeFilter}
              onChange={(e) => {
                setPassTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-full lg:w-40 truncate px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-1 focus:ring-verix-blue"
            >
              <option value="">All Pass Types</option>
              <option value="NORMAL">Silver Pass (SILVER)</option>
              <option value="GOLDEN">Brass Pass (BRASS)</option>
            </select>

            {/* Result Filter */}
            <select
              value={resultFilter}
              onChange={(e) => {
                setResultFilter(e.target.value);
                setPage(1);
              }}
              className="w-full lg:w-36 truncate px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-1 focus:ring-verix-blue"
            >
              <option value="">All Results</option>
              <option value="VERIFIED">Verified (Entry Granted)</option>
              <option value="ALREADY_USED">Already Used (Duplicate)</option>
              <option value="ID_MISMATCH">ID Mismatch (Rejected)</option>
              <option value="AADHAAR_UNLINKED">Aadhaar Unlinked (Blocked)</option>
              <option value="INVALID">Invalid Token</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>

          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} className="relative w-full lg:w-56">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                const val = e.target.value;
                setSearch(val);
                setPage(1);
                stateRef.current = {
                  page: 1,
                  selectedEventId,
                  resultFilter,
                  passTypeFilter,
                  search: val
                };
                fetchLogs(true);
              }}
              placeholder="Search QR or officer..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-verix-blue"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          </form>
        </div>

        {/* Logs Table */}
        <div
          className="w-full overflow-x-auto overscroll-x-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="w-full table-auto text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
              <tr>
                <th className="py-3 pl-4 pr-2.5 text-left align-middle whitespace-nowrap">Timestamp</th>
                <th className="py-3 px-2.5 text-center align-middle whitespace-nowrap">Result</th>
                <th className="py-3 px-2.5 text-center align-middle whitespace-nowrap">Pass Number</th>
                <th className="py-3 px-2.5 text-center align-middle whitespace-nowrap">Pass Type</th>
                <th className="py-3 px-2.5 text-left align-middle whitespace-nowrap">Aadhaar / Attendee</th>
                <th className="py-3 px-2.5 text-left align-middle whitespace-nowrap">Event</th>
                <th className="py-3 px-2.5 text-left align-middle whitespace-nowrap">Scanner Officer</th>
                <th className="py-3 px-2.5 text-left align-middle whitespace-nowrap">Client IP</th>
                <th className="py-3 pl-2.5 pr-4 text-left align-middle whitespace-nowrap">Audit Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="9" className="py-8 text-center text-slate-400">
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-8 text-center text-slate-400">
                    No verification records found matching current criteria.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isGolden =
                    log.pass_type === 'GOLDEN' ||
                    /^(BRASS|GOLD)-/i.test(String(log.qr_number || '').trim());
                  const rawNotes = log.notes || '—';
                  const cleanNotes = rawNotes.startsWith('Duplicate scan attempt')
                    ? 'Duplicate scan attempt'
                    : rawNotes.startsWith('Attempt to scan revoked')
                    ? 'Revoked pass'
                    : rawNotes === 'Golden Pass verified'
                    ? 'Brass Pass verified'
                    : rawNotes === 'Successfully verified'
                    ? 'Silver Pass verified'
                    : rawNotes;
                  const fullIp = String(log.ip_address || '127.0.0.1').trim();
                  const cleanIp = fullIp.split(',')[0].trim().replace(/^::ffff:/, '');

                  return (
                    <tr
                      key={log.id}
                      className={`hover:bg-slate-50/60 transition-colors ${
                        isGolden ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2.5 font-mono text-[11px] text-slate-600 text-left align-middle whitespace-nowrap">
                        {formatISTDateTime(log.scanned_at)}
                      </td>
                      <td className="py-3 px-2.5 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center">
                          <Badge status={log.scan_result} size="sm" />
                        </div>
                      </td>
                      <td
                        className={`py-3 px-2.5 text-center align-middle font-mono font-bold whitespace-nowrap ${
                          isGolden ? 'text-[#B45309]' : 'text-verix-navy'
                        }`}
                      >
                        {log.qr_number || 'UNKNOWN'}
                      </td>
                      <td className="py-3 px-2.5 text-center align-middle whitespace-nowrap">
                        {isGolden ? (
                          <span className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-amber-100 via-yellow-200 to-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                            <Award className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>Brass Pass</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            <span>Silver Pass</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 text-left align-middle whitespace-nowrap">
                        {log.aadhaar_masked ? (
                          <div className="flex flex-col leading-tight">
                            <span className="font-mono font-bold text-[11px] text-verix-navy">
                              {log.aadhaar_masked}
                            </span>
                            {log.holder_name && (
                              <span className="text-[10px] text-slate-500 max-w-[140px] truncate">
                                {log.holder_name}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td
                        className="py-3 px-2.5 text-left align-middle text-xs text-slate-700 font-medium max-w-[180px] xl:max-w-[230px] truncate"
                        title={log.event_name || 'General Event'}
                      >
                        {log.event_name || 'General Event'}
                      </td>
                      <td
                        className="py-3 px-2.5 text-left align-middle text-xs text-slate-700 font-medium max-w-[140px] truncate"
                        title={log.scanner_name || log.scanner_username || 'Officer'}
                      >
                        {log.scanner_name || log.scanner_username || 'Officer'}
                      </td>
                      <td
                        className="py-3 px-2.5 text-left align-middle font-mono text-slate-500 text-[11px] max-w-[125px] truncate"
                        title={fullIp}
                      >
                        {cleanIp}
                      </td>
                      <td
                        className="py-3 pl-2.5 pr-4 text-left align-middle text-xs text-slate-600 whitespace-nowrap"
                        title={rawNotes}
                      >
                        {cleanNotes}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > 0 && (
          <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Page <strong className="text-verix-navy">{page}</strong> of{' '}
              <strong className="text-verix-navy">{Math.max(1, totalPages)}</strong> ({total} total)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage(page - 1)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-2xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <div className="hidden sm:flex items-center gap-1">
                {Array.from({ length: Math.min(totalPages, 7) }, (_, idx) => {
                  let pageNum = idx + 1;
                  if (totalPages > 7 && page > 4) {
                    pageNum = Math.min(totalPages - 6 + idx, page - 3 + idx);
                  }
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      disabled={loading}
                      onClick={() => setPage(pageNum)}
                      className={`w-8 h-8 rounded-lg font-bold text-xs transition-colors ${
                        page === pageNum
                          ? 'bg-verix-blue text-white shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage(page + 1)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-verix-blue text-white border border-verix-blue font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-2xs"
              >
                <span>Next Page</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
