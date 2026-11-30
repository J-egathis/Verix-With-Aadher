import pool from '../config/database.js';
import { resequenceQRCodeIds } from '../services/qrService.js';
import { purgeEventExports } from '../utils/exportCache.js';
import { deleteAadhaarPhotoFile } from '../utils/aadhaarStorage.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * Create a new event
 * POST /api/events
 */
export const createEvent = async (req, res) => {
  try {
    const { name, description, venue, event_date, require_aadhaar = true } = req.body;

    if (!name || !venue || !event_date) {
      return errorResponse(res, 'Event name, venue, and event date are required', 400);
    }

    const requireAadhaarVal = require_aadhaar === false || require_aadhaar === 0 ? 0 : 1;

    const [result] = await pool.query(
      `INSERT INTO events (name, description, venue, event_date, status, require_aadhaar, created_by)
       VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      [name.trim(), description || '', venue.trim(), event_date, requireAadhaarVal, req.user.id]
    );

    const [rows] = await pool.query('SELECT * FROM events WHERE id = ?', [result.insertId]);

    return successResponse(res, rows[0], 'Event created successfully', 201);
  } catch (error) {
    console.error('Create event error:', error);
    return errorResponse(res, 'Failed to create event', 500);
  }
};

/**
 * Get all events with QR stats
 * GET /api/events
 */
export const getEvents = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT 
        e.id, e.name, e.description, e.venue, e.event_date, e.status, e.require_aadhaar, e.created_at,
        u.full_name AS created_by_name,
        COUNT(q.id) AS total_qrs,
        COALESCE(SUM(CASE WHEN q.aadhaar_hash IS NOT NULL THEN 1 ELSE 0 END), 0) AS aadhaar_linked_qrs,
        COALESCE(SUM(CASE WHEN q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS golden_qrs,
        COALESCE(SUM(CASE WHEN q.id IS NOT NULL AND q.pass_type != 'GOLDEN' AND q.qr_number NOT LIKE 'BRASS-%' AND q.qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS verified_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'VERIFIED' AND (q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_verified_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'VERIFIED' AND q.pass_type != 'GOLDEN' AND q.qr_number NOT LIKE 'BRASS-%' AND q.qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_verified_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'UNUSED' THEN 1 ELSE 0 END), 0) AS unused_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'UNUSED' AND (q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_unused_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'UNUSED' AND q.pass_type != 'GOLDEN' AND q.qr_number NOT LIKE 'BRASS-%' AND q.qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END), 0) AS normal_unused_qrs,
        COALESCE(SUM(CASE WHEN q.status = 'REVOKED' THEN 1 ELSE 0 END), 0) AS revoked_qrs,
        (
          SELECT COUNT(*) 
          FROM verification_logs vl 
          WHERE vl.event_id = e.id AND vl.scan_result = 'ALREADY_USED'
        ) AS duplicate_attempts,
        (
          SELECT COUNT(*) 
          FROM verification_logs vl 
          WHERE vl.event_id = e.id AND vl.scan_result = 'ALREADY_USED' AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%')
        ) AS golden_duplicate_attempts,
        (
          SELECT COUNT(*) 
          FROM verification_logs vl 
          WHERE vl.event_id = e.id AND vl.scan_result = 'ALREADY_USED' AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%'))
        ) AS normal_duplicate_attempts
      FROM events e
      LEFT JOIN users u ON e.created_by = u.id
      LEFT JOIN qr_codes q ON e.id = q.event_id
      GROUP BY e.id
      ORDER BY e.created_at DESC`
    );

    return successResponse(res, rows, 'Events retrieved successfully');
  } catch (error) {
    console.error('Get events error:', error);
    return errorResponse(res, 'Failed to retrieve events', 500);
  }
};

/**
 * Get single event by ID with full details
 * GET /api/events/:id
 */
export const getEventById = async (req, res) => {
  try {
    const eventId = parseInt(req.params.id, 10);
    if (isNaN(eventId)) {
      return errorResponse(res, 'Invalid event ID', 400);
    }

    const [eventRows] = await pool.query(
      `SELECT e.*, u.full_name AS created_by_name 
       FROM events e 
       LEFT JOIN users u ON e.created_by = u.id 
       WHERE e.id = ? LIMIT 1`,
      [eventId]
    );

    if (eventRows.length === 0) {
      return errorResponse(res, 'Event not found', 404);
    }

    const event = eventRows[0];

    // Compute stats
    const [statsRows] = await pool.query(
      `SELECT 
        COUNT(id) AS total_qrs,
        SUM(CASE WHEN status = 'VERIFIED' THEN 1 ELSE 0 END) AS verified_qrs,
        SUM(CASE WHEN status = 'UNUSED' THEN 1 ELSE 0 END) AS unused_qrs,
        SUM(CASE WHEN status = 'REVOKED' THEN 1 ELSE 0 END) AS revoked_qrs
       FROM qr_codes WHERE event_id = ?`,
      [eventId]
    );

    const [dupRows] = await pool.query(
      `SELECT COUNT(*) AS duplicate_attempts 
       FROM verification_logs 
       WHERE event_id = ? AND scan_result = 'ALREADY_USED'`,
      [eventId]
    );

    return successResponse(
      res,
      {
        ...event,
        stats: {
          total: statsRows[0].total_qrs || 0,
          verified: statsRows[0].verified_qrs || 0,
          unused: statsRows[0].unused_qrs || 0,
          revoked: statsRows[0].revoked_qrs || 0,
          duplicates: dupRows[0].duplicate_attempts || 0
        }
      },
      'Event details retrieved'
    );
  } catch (error) {
    console.error('Get event error:', error);
    return errorResponse(res, 'Failed to retrieve event details', 500);
  }
};

/**
 * Update event
 * PUT /api/events/:id
 */
export const updateEvent = async (req, res) => {
  try {
    const eventId = parseInt(req.params.id, 10);
    const { name, description, venue, event_date, status, require_aadhaar } = req.body;

    const [exists] = await pool.query('SELECT id FROM events WHERE id = ?', [eventId]);
    if (exists.length === 0) {
      return errorResponse(res, 'Event not found', 404);
    }

    const requireAadhaarVal =
      require_aadhaar === undefined || require_aadhaar === null
        ? null
        : require_aadhaar === true || require_aadhaar === 1 || require_aadhaar === '1'
          ? 1
          : 0;

    await pool.query(
      `UPDATE events 
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           venue = COALESCE(?, venue),
           event_date = COALESCE(?, event_date),
           status = COALESCE(?, status),
           require_aadhaar = COALESCE(?, require_aadhaar)
       WHERE id = ?`,
      [name ?? null, description ?? null, venue ?? null, event_date ?? null, status ?? null, requireAadhaarVal, eventId]
    );

    const [updated] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    return successResponse(res, updated[0], 'Event updated successfully');
  } catch (error) {
    console.error('Update event error:', error);
    return errorResponse(res, 'Failed to update event', 500);
  }
};

/**
 * Delete event and all its associated QR codes and verification logs
 * DELETE /api/events/:id
 */
export const deleteEvent = async (req, res) => {
  try {
    const eventId = parseInt(req.params.id, 10);
    const [photoRows] = await pool.query(
      'SELECT aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE event_id = ? AND (aadhaar_photo_path IS NOT NULL OR selfie_photo_path IS NOT NULL)',
      [eventId]
    );
    await pool.query('DELETE FROM verification_logs WHERE event_id = ?', [eventId]);
    await pool.query('DELETE FROM qr_codes WHERE event_id = ?', [eventId]);
    const [result] = await pool.query('DELETE FROM events WHERE id = ?', [eventId]);

    if (result.affectedRows === 0) {
      return errorResponse(res, 'Event not found', 404);
    }

    for (const p of photoRows) {
      if (p.aadhaar_photo_path) deleteAadhaarPhotoFile(p.aadhaar_photo_path);
      if (p.selfie_photo_path) deleteAadhaarPhotoFile(p.selfie_photo_path);
    }

    purgeEventExports(eventId);
    await resequenceQRCodeIds();

    return successResponse(res, { id: eventId }, 'Event and all its QR codes deleted successfully');
  } catch (error) {
    console.error('Delete event error:', error);
    return errorResponse(res, 'Failed to delete event', 500);
  }
};
