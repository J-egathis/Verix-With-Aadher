import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getCachedData } from '../services/api';
import { eventService } from '../services/eventService';
import { qrService } from '../services/qrService';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  Calendar,
  MapPin,
  Plus,
  QrCode,
  FileDown,
  Archive,
  MoreVertical,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  Trash2,
  Award,
  Fingerprint,
  Lock
} from 'lucide-react';

export const EventsPage = () => {
  const { isSuperAdmin } = useAuth();
  const [events, setEvents] = useState(() => getCachedData('/events') || []);
  const [loading, setLoading] = useState(() => !getCachedData('/events'));
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    venue: '',
    event_date: '',
    description: '',
    require_aadhaar: true
  });
  const [submitting, setSubmitting] = useState(false);
  const [togglingPolicyId, setTogglingPolicyId] = useState(null);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchEvents = async () => {
    try {
      const res = await eventService.getEvents();
      if (res.success) {
        setEvents(res.data);
      }
    } catch (err) {
      console.error('Error fetching events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(() => {
      fetchEvents();
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.venue || !formData.event_date) {
      setError('Please fill in all required fields');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const res = await eventService.createEvent(formData);
      if (res.success) {
        setIsCreateOpen(false);
        setFormData({ name: '', venue: '', event_date: '', description: '', require_aadhaar: true });
        fetchEvents();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create event');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAadhaarPolicy = async (eventId, nextStrict) => {
    setTogglingPolicyId(eventId);
    try {
      const res = await eventService.updateEvent(eventId, { require_aadhaar: nextStrict });
      if (res?.success) {
        fetchEvents();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update Aadhaar policy.');
    } finally {
      setTogglingPolicyId(null);
    }
  };

  const handleDeleteEvent = (eventId, eventName, totalQrs) => {
    setDeleteTarget({
      mode: 'EVENT',
      id: eventId,
      name: eventName,
      totalQrs,
      title: 'Delete Event Permanently',
      badgeText: `${eventName} (${totalQrs.toLocaleString()} Passes)`,
      message: `Are you sure you want to permanently delete "${eventName}"? All ${totalQrs.toLocaleString()} generated QR passes (Silver & Brass) and verification logs for this event will be permanently removed.`,
      confirmText: 'Delete Event'
    });
  };

  const handleDeletePassCategory = (eventId, eventName, passType, passCount) => {
    const isGold = passType === 'GOLDEN';
    setDeleteTarget({
      mode: 'PASS_TYPE',
      id: eventId,
      name: eventName,
      passType,
      totalQrs: passCount,
      title: isGold ? 'Delete All Brass Passes' : 'Delete All Silver Passes',
      badgeText: `${eventName} • ${passCount.toLocaleString()} ${isGold ? 'Brass' : 'Silver'} Passes`,
      message: isGold
        ? `Are you sure you want to permanently delete all ${passCount.toLocaleString()} VIP Brass Pass QR codes (BRASS-...) for "${eventName}"? Silver Passes will not be affected.`
        : `Are you sure you want to permanently delete all ${passCount.toLocaleString()} Silver Pass QR codes (SILVER-...) for "${eventName}"? Brass Passes will not be affected.`,
      confirmText: isGold ? 'Delete Brass Passes' : 'Delete Silver Passes'
    });
  };

  const confirmDeleteEvent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.mode === 'PASS_TYPE') {
        const res = await qrService.deleteQRCodesByPassType(deleteTarget.id, deleteTarget.passType);
        if (res.success) {
          setDeleteTarget(null);
          fetchEvents();
        }
      } else {
        const res = await eventService.deleteEvent(deleteTarget.id);
        if (res.success) {
          setDeleteTarget(null);
          fetchEvents();
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-verix-navy">Event Management</h1>
          <p className="text-xs text-verix-muted mt-0.5">
            Configure events, track pass issuance, and monitor entry progression
          </p>
        </div>
        {isSuperAdmin && (
          <button
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-verix-navy hover:bg-verix-blue text-white shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Event</span>
          </button>
        )}
      </div>

      {/* Events Grid */}
      {loading ? (
        <div className="p-12 text-center">
          <div className="w-7 h-7 border-2 border-verix-blue border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400 mt-2">Loading events...</p>
        </div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
          <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-verix-navy">No Events Configured Yet</h3>
          <p className="text-xs text-verix-muted max-w-sm mx-auto mt-1 mb-5">
            Create your first event to start generating one-time cryptographic QR tickets and tracking attendee check-ins.
          </p>
          {isSuperAdmin && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-verix-blue text-white hover:bg-blue-700"
            >
              Create Your First Event
            </button>
          )}
        </div>
      ) : (
        <div className="w-full space-y-5">
          {events.map((event) => {
            const total = parseInt(event.total_qrs, 10) || 0;
            const golden = parseInt(event.golden_qrs, 10) || 0;
            const normal =
              event.normal_qrs !== undefined
                ? parseInt(event.normal_qrs, 10) || 0
                : Math.max(0, total - golden);
            const verified = parseInt(event.verified_qrs, 10) || 0;
            const goldenVerified = parseInt(event.golden_verified_qrs, 10) || 0;
            const normalVerified =
              event.normal_verified_qrs !== undefined
                ? parseInt(event.normal_verified_qrs, 10) || 0
                : Math.max(0, verified - goldenVerified);
            const unused = parseInt(event.unused_qrs, 10) || 0;
            const goldenUnused =
              event.golden_unused_qrs !== undefined
                ? parseInt(event.golden_unused_qrs, 10) || 0
                : Math.max(0, golden - goldenVerified);
            const normalUnused =
              event.normal_unused_qrs !== undefined
                ? parseInt(event.normal_unused_qrs, 10) || 0
                : Math.max(0, unused - goldenUnused);
            const duplicates = parseInt(event.duplicate_attempts, 10) || 0;
            const goldenDuplicates = parseInt(event.golden_duplicate_attempts, 10) || 0;
            const normalDuplicates =
              event.normal_duplicate_attempts !== undefined
                ? parseInt(event.normal_duplicate_attempts, 10) || 0
                : Math.max(0, duplicates - goldenDuplicates);

            const overallPercentage = total > 0 ? Math.round((verified / total) * 100) : 0;
            const normalPercentage = normal > 0 ? Math.round((normalVerified / normal) * 100) : 0;
            const goldenPercentage = golden > 0 ? Math.round((goldenVerified / golden) * 100) : 0;

            return (
              <div
                key={event.id}
                className="w-full bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between overflow-hidden hover:border-slate-300 transition-colors"
              >
                <div className="p-6 space-y-4">
                  {/* Full-width Title & Details (no truncation) */}
                  <div>
                    <h3 className="text-lg sm:text-xl font-extrabold text-verix-navy flex flex-wrap items-center gap-2">
                      <span>{event.name}</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-mono font-bold text-slate-600">
                        Event #{event.id}
                      </span>
                    </h3>
                    {event.description && (
                      <p className="text-xs sm:text-sm text-verix-muted mt-1">
                        {event.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-6 text-xs sm:text-sm text-slate-600 pt-1">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-verix-blue shrink-0" />
                      <span className="font-semibold text-verix-navy">{event.venue}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>
                        {new Date(event.event_date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Overall Entry Progression (Silver Pass + Brass Pass Combined) */}
                  <div className="w-full p-4 rounded-xl bg-slate-50/70 border border-slate-200/80">
                    <div className="min-h-[26px] flex items-center justify-between text-xs mb-2">
                      <span className="font-bold text-verix-navy">
                        Overall Entry Progression (Silver + Brass Pass)
                      </span>
                      <span className="font-extrabold text-verix-blue">{overallPercentage}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden flex">
                      <div
                        className="bg-verix-blue h-full transition-all duration-500"
                        style={{ width: `${overallPercentage}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 mt-3">
                      <span>
                        Total: <strong className="text-verix-navy">{total.toLocaleString()}</strong>
                      </span>
                      <span>
                        Silver: <strong className="text-emerald-700">{normal.toLocaleString()}</strong>
                      </span>
                      <span>
                        Brass: <strong className="text-amber-700">{golden.toLocaleString()}</strong>
                      </span>
                      <span>
                        Verified: <strong className="text-emerald-600">{verified.toLocaleString()}</strong>
                      </span>
                      <span>
                        Unused: <strong className="text-blue-600">{unused.toLocaleString()}</strong>
                      </span>
                      <span>
                        Duplicates: <strong className="text-red-600">{duplicates.toLocaleString()}</strong>
                      </span>
                      <span>
                        Aadhaar Linked:{' '}
                        <strong className="text-verix-blue">
                          {(parseInt(event.aadhaar_linked_qrs, 10) || 0).toLocaleString()}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Aadhaar Gate Verification Policy Strip */}
                  {(() => {
                    const strictOn =
                      event.require_aadhaar === undefined ? true : Boolean(event.require_aadhaar);
                    return (
                      <div className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 text-xs">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              strictOn
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {strictOn ? <Lock className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                          </div>
                          <div>
                            <p className="font-extrabold text-verix-navy flex items-center gap-1.5">
                              <span>Gate Aadhaar Policy:</span>
                              <span className={strictOn ? 'text-emerald-700' : 'text-amber-700'}>
                                {strictOn ? 'Strict (Block Unlinked)' : 'Warning Override Allowed'}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {strictOn
                                ? 'Unlinked passes are denied at the gate scanner until Aadhaar & Selfie are bound.'
                                : 'Unlinked passes trigger a warning banner and require officer manual override.'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shrink-0 self-start sm:self-auto">
                          <button
                            type="button"
                            disabled={togglingPolicyId === event.id}
                            onClick={() => handleToggleAadhaarPolicy(event.id, true)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                              strictOn
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Strict Block
                          </button>
                          <button
                            type="button"
                            disabled={togglingPolicyId === event.id}
                            onClick={() => handleToggleAadhaarPolicy(event.id, false)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                              !strictOn
                                ? 'bg-amber-500 text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Allow w/ Warning
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Individual Entry Progression Bars (Silver Pass + Brass Pass) */}
                  <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    {/* 1. Silver Pass Entry Progression */}
                    <div className="h-full p-4 rounded-xl bg-gradient-to-br from-[#F4FDF8] via-[#DCFCE7]/40 to-[#A7F3D0]/25 border border-emerald-300/90 flex flex-col justify-between">
                      <div className="min-h-[28px] flex items-center justify-between gap-2 text-xs mb-2">
                        <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                          <QrCode className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Silver Pass Entry Progression</span>
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-black text-emerald-700">{normalPercentage}%</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleDeletePassCategory(event.id, event.name, 'NORMAL', normal)
                            }
                            title="Delete all Silver Pass QR codes for this event"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 hover:bg-red-50 text-red-600 border border-red-200 text-[11px] font-bold shadow-2xs transition-colors"
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                      <div className="w-full h-2.5 bg-emerald-100 rounded-full overflow-hidden flex border border-emerald-200/70">
                        <div
                          className="bg-emerald-500 h-full transition-all duration-500"
                          style={{ width: `${normalPercentage}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-emerald-900 mt-3">
                        <span>
                          Silver Total: <strong className="text-emerald-950">{normal.toLocaleString()}</strong>
                        </span>
                        <span>
                          Verified: <strong className="text-emerald-700">{normalVerified.toLocaleString()}</strong>
                        </span>
                        <span>
                          Unused: <strong className="text-teal-800">{normalUnused.toLocaleString()}</strong>
                        </span>
                        <span>
                          Duplicates: <strong className="text-red-600">{normalDuplicates.toLocaleString()}</strong>
                        </span>
                      </div>
                    </div>

                    {/* 2. Brass Pass Entry Progression */}
                    <div className="h-full p-4 rounded-xl bg-gradient-to-br from-[#FFFDF5] via-[#FEF3C7]/45 to-[#FDE68A]/35 border border-amber-300/90 flex flex-col justify-between">
                      <div className="min-h-[28px] flex items-center justify-between gap-2 text-xs mb-2">
                        <span className="font-extrabold text-[#92400E] flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Brass Pass Entry Progression</span>
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-black text-[#B45309]">{goldenPercentage}%</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleDeletePassCategory(event.id, event.name, 'GOLDEN', golden)
                            }
                            title="Delete all Brass Pass QR codes for this event"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 hover:bg-red-50 text-red-600 border border-red-200 text-[11px] font-bold shadow-2xs transition-colors"
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                      <div className="w-full h-2.5 bg-amber-100 rounded-full overflow-hidden flex border border-amber-200/70">
                        <div
                          className="bg-gradient-to-r from-[#FACC15] via-[#F59E0B] to-[#D97706] h-full transition-all duration-500"
                          style={{ width: `${goldenPercentage}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#92400E] mt-3">
                        <span>
                          Brass Total: <strong className="text-[#78350F]">{golden.toLocaleString()}</strong>
                        </span>
                        <span>
                          Verified: <strong className="text-emerald-700">{goldenVerified.toLocaleString()}</strong>
                        </span>
                        <span>
                          Unused: <strong className="text-[#B45309]">{goldenUnused.toLocaleString()}</strong>
                        </span>
                        <span>
                          Duplicates: <strong className="text-red-600">{goldenDuplicates.toLocaleString()}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2.5 sm:gap-2 text-xs">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-2 w-full sm:w-auto">
                    <Link
                      to="/admin/aadhaar"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-verix-blue font-semibold transition-colors whitespace-nowrap"
                    >
                      <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                      <span>Bind Aadhaar</span>
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        if (total === 0) {
                          alert('No QR codes generated for this event yet.');
                          return;
                        }
                        try {
                          await qrService.downloadPdf(event.id);
                        } catch (err) {
                          alert(err.response?.data?.message || 'Failed to download PDF tickets.');
                        }
                      }}
                      title="Download PDF Tickets"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>PDF Tickets</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (total === 0) {
                          alert('No QR codes generated for this event yet.');
                          return;
                        }
                        try {
                          await qrService.downloadZip(event.id);
                        } catch (err) {
                          alert(err.response?.data?.message || 'Failed to download ZIP archive.');
                        }
                      }}
                      title="Download ZIP Archive"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors whitespace-nowrap"
                    >
                      <Archive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>ZIP Archive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(event.id, event.name, total)}
                      title="Delete Event & All QR Codes"
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-semibold transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Delete Event</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Event Modal (Super Admin Only) */}
      {isSuperAdmin && (
        <Modal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Create New Event"
        >
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-xl">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
                Event Name *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Annual Gala 2026"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
                Venue / Location *
              </label>
              <input
                type="text"
                required
                value={formData.venue}
                onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                placeholder="e.g. Grand Metropolitan Hall B"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
                Event Date *
              </label>
              <input
                type="date"
                required
                value={formData.event_date}
                onChange={(e) => setFormData({ ...formData, event_date: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-verix-navy uppercase tracking-wider mb-1">
                Description (Optional)
              </label>
              <textarea
                rows={3}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Brief details about the event attendees or entrance instructions..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-verix-blue/20"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(formData.require_aadhaar)}
                onChange={(e) => setFormData({ ...formData, require_aadhaar: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-verix-blue focus:ring-verix-blue"
              />
              <span className="text-xs text-slate-700 leading-snug">
                <strong className="text-verix-navy">Require Aadhaar &amp; Live Selfie (Strict Mode)</strong>
                <br />
                Block unlinked QR passes at the gate scanner. Uncheck to allow manual warning override.
              </span>
            </label>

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
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-verix-navy hover:bg-verix-blue rounded-xl disabled:opacity-50"
              >
                {submitting ? 'Creating...' : 'Create Event'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modern Confirmation Modal for Deleting an Event or Pass Category */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDeleteEvent}
        title={deleteTarget?.title || 'Delete Event Permanently'}
        badgeText={deleteTarget?.badgeText || ''}
        message={deleteTarget?.message || ''}
        confirmText={deleteTarget?.confirmText || 'Delete'}
        variant="danger"
        loading={deleting}
      />
    </div>
  );
};
