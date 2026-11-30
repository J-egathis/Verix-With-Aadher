import pool from '../config/database.js';
import {
  verifyQRCode,
  inspectQRCode,
  confirmQRCode,
  rejectQRCode
} from '../services/verifyService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { markScannerOnline } from '../utils/sessionTracker.js';
import { extractClientIp } from '../middleware/networkGuard.js';

/**
 * Step 1 (2-Step Photo + Aadhaar Gate Flow): Inspect QR Pass before Confirm/Reject
 * POST /api/verify/inspect
 */
export const inspect = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    const { rawScan, token } = req.body;
    const scanInput = rawScan || token;

    if (!scanInput) {
      return errorResponse(res, 'QR data or token is required for inspection', 400);
    }

    const ipAddress = extractClientIp(req) || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Unknown';

    const result = await inspectQRCode({
      rawScan: scanInput,
      scannerId: req.user.id,
      ipAddress,
      userAgent
    });

    const statusCode = result.result === 'PENDING_CONFIRMATION' ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error('Inspect verification error:', error);
    return errorResponse(res, 'Inspection failed due to an internal error', 500);
  }
};

/**
 * Step 2A (2-Step Photo + Aadhaar Gate Flow): Officer confirmed visual match -> Atomically grant entry
 * POST /api/verify/confirm
 */
export const confirm = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    const { qrId } = req.body;
    if (!qrId) {
      return errorResponse(res, 'QR Pass ID is required to confirm entry', 400);
    }

    const ipAddress = extractClientIp(req) || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Unknown';

    const result = await confirmQRCode({
      qrId,
      scannerId: req.user.id,
      ipAddress,
      userAgent
    });

    const statusCode = result.result === 'VERIFIED' ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error('Confirm verification error:', error);
    return errorResponse(res, 'Entry confirmation failed due to an internal error', 500);
  }
};

/**
 * Step 2B (2-Step Photo + Aadhaar Gate Flow): Officer rejected entry (Face / Aadhaar mismatch)
 * POST /api/verify/reject
 */
export const reject = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    const { qrId, reason } = req.body;
    if (!qrId) {
      return errorResponse(res, 'QR Pass ID is required to record rejection', 400);
    }

    const ipAddress = extractClientIp(req) || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Unknown';

    const result = await rejectQRCode({
      qrId,
      reason,
      scannerId: req.user.id,
      ipAddress,
      userAgent
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Reject verification error:', error);
    return errorResponse(res, 'Failed to log rejection due to an internal error', 500);
  }
};

/**
 * One-Time Atomic QR Verification
 * POST /api/verify
 */
export const verify = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    const { rawScan, token, eventId } = req.body;

    const scanInput = rawScan || token;

    if (!scanInput) {
      return errorResponse(res, 'QR data or token is required for verification', 400);
    }

    const ipAddress = extractClientIp(req) || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Unknown';

    const verificationResult = await verifyQRCode({
      rawScan: scanInput,
      scannerId: req.user.id,
      expectedEventId: eventId ? parseInt(eventId, 10) : null,
      ipAddress,
      userAgent
    });

    const statusCode = verificationResult.result === 'VERIFIED' ? 200 : 400;

    return res.status(statusCode).json(verificationResult);
  } catch (error) {
    console.error('Verification error:', error);
    return errorResponse(res, 'Verification failed due to an internal error', 500);
  }
};

/**
 * Get all verification audit logs (Admin)
 * GET /api/verify/logs
 */
export const getLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(10000, Math.max(10, parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;

    const { eventId, result, scannerId, search, passType } = req.query;

    let query = `
      SELECT vl.id, vl.event_id, vl.qr_code_id, vl.scanner_id, vl.scan_result,
             vl.qr_number, vl.holder_name, vl.aadhaar_masked, vl.notes, vl.ip_address, vl.scanned_at,
             CASE WHEN vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END AS pass_type,
             e.name AS event_name,
             COALESCE(u.full_name, vl.scanner_name, 'Entrance Officer') AS scanner_name,
             u.username AS scanner_username
      FROM verification_logs vl
      LEFT JOIN events e ON vl.event_id = e.id
      LEFT JOIN users u ON vl.scanner_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (eventId) {
      query += ` AND vl.event_id = ?`;
      params.push(parseInt(eventId, 10));
    }

    const validResults = ['VERIFIED', 'ALREADY_USED', 'INVALID', 'REVOKED', 'ID_MISMATCH', 'AADHAAR_UNLINKED'];
    if (result && validResults.includes(result.toUpperCase())) {
      query += ` AND vl.scan_result = ?`;
      params.push(result.toUpperCase());
    }

    if (passType && passType.toUpperCase() === 'GOLDEN') {
      query += ` AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%')`;
    } else if (passType && passType.toUpperCase() === 'NORMAL') {
      query += ` AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%'))`;
    }

    if (scannerId) {
      query += ` AND vl.scanner_id = ?`;
      params.push(parseInt(scannerId, 10));
    }

    if (search && search.trim()) {
      query += ` AND (vl.qr_number LIKE ? OR vl.notes LIKE ? OR u.full_name LIKE ? OR vl.holder_name LIKE ? OR vl.aadhaar_masked LIKE ?)`;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term);
    }

    // Count
    let countQuery = `
      SELECT COUNT(*) AS total 
      FROM verification_logs vl
      LEFT JOIN users u ON vl.scanner_id = u.id
      WHERE 1=1
    `;
    const countParams = [];

    if (eventId) {
      countQuery += ` AND vl.event_id = ?`;
      countParams.push(parseInt(eventId, 10));
    }
    if (result && validResults.includes(result.toUpperCase())) {
      countQuery += ` AND vl.scan_result = ?`;
      countParams.push(result.toUpperCase());
    }
    if (passType && passType.toUpperCase() === 'GOLDEN') {
      countQuery += ` AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%')`;
    } else if (passType && passType.toUpperCase() === 'NORMAL') {
      countQuery += ` AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%'))`;
    }
    if (scannerId) {
      countQuery += ` AND vl.scanner_id = ?`;
      countParams.push(parseInt(scannerId, 10));
    }
    if (search && search.trim()) {
      countQuery += ` AND (vl.qr_number LIKE ? OR vl.notes LIKE ? OR u.full_name LIKE ? OR vl.holder_name LIKE ? OR vl.aadhaar_masked LIKE ?)`;
      const term = `%${search.trim()}%`;
      countParams.push(term, term, term, term, term);
    }

    query += ` ORDER BY vl.scanned_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countQuery, countParams),
      pool.query(query, params)
    ]);
    const total = countRows[0]?.total || 0;

    return successResponse(res, {
      items: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get logs error:', error);
    return errorResponse(res, 'Failed to fetch verification logs', 500);
  }
};

/**
 * Get personal scan history for the logged-in scanner
 * GET /api/verify/my-scans
 */
export const getMyScans = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    const scannerId = req.user.id;
    const limit = Math.min(50, parseInt(req.query.limit, 10) || 20);

    const [[rows], [statsRows]] = await Promise.all([
      pool.query(
        `SELECT vl.id, vl.event_id, vl.scan_result, vl.qr_number, vl.holder_name, vl.aadhaar_masked, vl.scanned_at,
                CASE WHEN vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END AS pass_type,
                e.name AS event_name
         FROM verification_logs vl
         LEFT JOIN events e ON vl.event_id = e.id
         WHERE vl.scanner_id = ?
         ORDER BY vl.scanned_at DESC
         LIMIT ?`,
        [scannerId, limit]
      ),
      pool.query(
        `SELECT 
          COUNT(*) AS total_scans,
          COALESCE(SUM(CASE WHEN scan_result = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS verified_count,
          COALESCE(SUM(CASE WHEN scan_result = 'VERIFIED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_verified_count,
          COALESCE(SUM(CASE WHEN scan_result = 'VERIFIED' AND (qr_number IS NULL OR (pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%')) THEN 1 ELSE 0 END), 0) AS normal_verified_count,
          COALESCE(SUM(CASE WHEN scan_result = 'ALREADY_USED' THEN 1 ELSE 0 END), 0) AS duplicate_count,
          COALESCE(SUM(CASE WHEN scan_result = 'INVALID' THEN 1 ELSE 0 END), 0) AS invalid_count
         FROM verification_logs
         WHERE scanner_id = ? AND DATE(scanned_at) = CURDATE()`,
        [scannerId]
      )
    ]);

    return successResponse(res, {
      recentScans: rows,
      todayStats: {
        total: statsRows[0].total_scans || 0,
        verified: statsRows[0].verified_count || 0,
        goldenVerified: statsRows[0].golden_verified_count || 0,
        normalVerified: statsRows[0].normal_verified_count || 0,
        duplicates: statsRows[0].duplicate_count || 0,
        invalid: statsRows[0].invalid_count || 0
      }
    });
  } catch (error) {
    console.error('Get my scans error:', error);
    return errorResponse(res, 'Failed to retrieve scan history', 500);
  }
};
