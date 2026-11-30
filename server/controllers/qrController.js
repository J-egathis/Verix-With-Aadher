import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '../config/database.js';
import { generateBulkQRCodes, generateQRCodeBuffer, generateQRCodeDataURL, resequenceQRCodeIds } from '../services/qrService.js';
import { generateTicketsPDF, generateEventReportPDF } from '../services/pdfService.js';
import { generateQRCodesZip } from '../services/zipService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { createQRPayload, isGoldenPassNumber } from '../utils/crypto.js';
import { decryptAadhaar, formatAadhaarNumber, maskAadhaarNumber } from '../utils/aadhaarCrypto.js';
import { deleteAadhaarPhotoFile } from '../utils/aadhaarStorage.js';
import { buildExportFingerprint, purgeEventExports } from '../utils/exportCache.js';
import { sendExport, prewarmEventExports } from '../services/exportService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const storageDir = path.resolve(__dirname, '../storage/exports');

if (!fs.existsSync(storageDir)) {
  fs.mkdirSync(storageDir, { recursive: true });
}

/**
 * Generate bulk QR codes for an event
 * POST /api/qr/generate
 */
export const generateQRCodes = async (req, res) => {
  try {
    const { eventId, quantity = 1000, passType = 'NORMAL' } = req.body;
    const normalizedPassType = String(passType || 'NORMAL').toUpperCase() === 'GOLDEN' ? 'GOLDEN' : 'NORMAL';

    if (!eventId) {
      return errorResponse(res, 'Event ID is required', 400);
    }

    const qty = parseInt(quantity, 10) || 1000;
    if (qty <= 0 || qty > 10000) {
      return errorResponse(res, 'Quantity must be between 1 and 10,000', 400);
    }

    // Check if event exists
    const [events] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (events.length === 0) {
      return errorResponse(res, 'Event not found', 404);
    }

    const event = events[0];

    // Generate bulk QR codes
    const result = await generateBulkQRCodes(eventId, qty, normalizedPassType);
    purgeEventExports(eventId);
    // Build PDF + ZIP in the background now, so the first download click is instant
    prewarmEventExports(eventId);

    // Prepare tickets list for sample previews
    const tickets = result.generatedTokens.map(t => ({
      qrNumber: t.qrNumber,
      passType: t.passType,
      payload: t.payload
    }));

    // Provide sample preview tickets (first 5) so frontend can preview immediately
    const samplePreviews = [];
    for (let i = 0; i < Math.min(tickets.length, 5); i++) {
      const dataUrl = await generateQRCodeDataURL(tickets[i].payload, { width: 200 });
      samplePreviews.push({
        qrNumber: tickets[i].qrNumber,
        passType: tickets[i].passType,
        previewDataUrl: dataUrl
      });
    }

    return successResponse(
      res,
      {
        eventId,
        eventName: event.name,
        passType: normalizedPassType,
        quantityGenerated: result.quantity,
        startNumber: result.startNumber,
        endNumber: result.endNumber,
        durationMs: result.durationMs,
        samplePreviews,
        downloadInfo: {
          batchId: `${normalizedPassType}_${result.startIndex}_${result.endIndex}`,
          pdfAvailable: true,
          zipAvailable: true
        }
      },
      `Successfully generated ${result.quantity} unique ${normalizedPassType === 'GOLDEN' ? 'Brass Pass' : 'Silver Pass'} QR codes for event: ${event.name}`
    );
  } catch (error) {
    console.error('QR generation error:', error);
    return errorResponse(res, 'Failed to generate QR codes: ' + error.message, 500);
  }
};

/**
 * List QR codes for an event (with pagination, search, status filter, passType filter)
 * GET /api/qr/event/:eventId
 */
export const getQRCodesByEvent = async (req, res) => {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;
    const status = req.query.status; // 'UNUSED', 'VERIFIED', 'REVOKED'
    const passType = req.query.passType; // 'NORMAL', 'GOLDEN'
    const aadhaarStatus = req.query.aadhaarStatus; // 'LINKED', 'UNLINKED'
    const search = req.query.search; // e.g. "SILVER-0042", "BRASS-001", holder name, or last 4 digits

    let query = `
      SELECT q.id, q.event_id, q.qr_number, q.status, q.verified_at, q.created_at,
             q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
             q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
             CASE WHEN q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END AS pass_type,
             u.full_name AS verified_by_name,
             ub.full_name AS bound_by_name
      FROM qr_codes q
      LEFT JOIN users u ON q.verified_by = u.id
      LEFT JOIN users ub ON q.aadhaar_bound_by = ub.id
      WHERE q.event_id = ?
    `;
    const params = [eventId];

    if (status && ['UNUSED', 'VERIFIED', 'REVOKED'].includes(status.toUpperCase())) {
      query += ` AND q.status = ?`;
      params.push(status.toUpperCase());
    }

    if (passType && passType.toUpperCase() === 'GOLDEN') {
      query += ` AND (q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%')`;
    } else if (passType && passType.toUpperCase() === 'NORMAL') {
      query += ` AND q.pass_type != 'GOLDEN' AND q.qr_number NOT LIKE 'BRASS-%' AND q.qr_number NOT LIKE 'GOLD-%'`;
    }

    if (aadhaarStatus && aadhaarStatus.toUpperCase() === 'LINKED') {
      query += ` AND q.aadhaar_hash IS NOT NULL`;
    } else if (aadhaarStatus && aadhaarStatus.toUpperCase() === 'UNLINKED') {
      query += ` AND q.aadhaar_hash IS NULL`;
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      query += ` AND (q.qr_number LIKE ? OR q.holder_name LIKE ? OR q.aadhaar_masked LIKE ?)`;
      params.push(term, term, term);
    }

    // Count total query
    let countQuery = `SELECT COUNT(*) AS total FROM qr_codes q WHERE q.event_id = ?`;
    const countParams = [eventId];
    if (status && ['UNUSED', 'VERIFIED', 'REVOKED'].includes(status.toUpperCase())) {
      countQuery += ` AND q.status = ?`;
      countParams.push(status.toUpperCase());
    }
    if (passType && passType.toUpperCase() === 'GOLDEN') {
      countQuery += ` AND (q.pass_type = 'GOLDEN' OR q.qr_number LIKE 'BRASS-%' OR q.qr_number LIKE 'GOLD-%')`;
    } else if (passType && passType.toUpperCase() === 'NORMAL') {
      countQuery += ` AND q.pass_type != 'GOLDEN' AND q.qr_number NOT LIKE 'BRASS-%' AND q.qr_number NOT LIKE 'GOLD-%'`;
    }
    if (aadhaarStatus && aadhaarStatus.toUpperCase() === 'LINKED') {
      countQuery += ` AND q.aadhaar_hash IS NOT NULL`;
    } else if (aadhaarStatus && aadhaarStatus.toUpperCase() === 'UNLINKED') {
      countQuery += ` AND q.aadhaar_hash IS NULL`;
    }
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      countQuery += ` AND (q.qr_number LIKE ? OR q.holder_name LIKE ? OR q.aadhaar_masked LIKE ?)`;
      countParams.push(term, term, term);
    }

    const orderClause =
      aadhaarStatus && aadhaarStatus.toUpperCase() === 'LINKED'
        ? ' ORDER BY q.aadhaar_bound_at DESC, q.id ASC LIMIT ? OFFSET ?'
        : ' ORDER BY q.id ASC LIMIT ? OFFSET ?';
    query += orderClause;
    params.push(limit, offset);

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countQuery, countParams),
      pool.query(query, params)
    ]);

    const total = countRows[0]?.total || 0;
    const enrichedItems = rows.map((row) => {
      const decrypted = row.aadhaar_encrypted ? decryptAadhaar(row.aadhaar_encrypted) : null;
      const { aadhaar_encrypted, aadhaar_hash, aadhaar_photo_path, selfie_photo_path, ...rest } = row;
      return {
        ...rest,
        aadhaar_linked: Boolean(aadhaar_hash),
        aadhaar_masked: row.aadhaar_masked || (decrypted ? maskAadhaarNumber(decrypted) : null),
        aadhaar_full: decrypted ? formatAadhaarNumber(decrypted) : null,
        has_aadhaar_photo: Boolean(aadhaar_photo_path),
        has_selfie_photo: Boolean(selfie_photo_path)
      };
    });

    return successResponse(res, {
      items: enrichedItems,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get QR codes error:', error);
    return errorResponse(res, 'Failed to fetch QR codes', 500);
  }
};

/**
 * Download Printable Tickets PDF (All QR codes for the event or filtered by passType)
 * GET /api/qr/download/:eventId/pdf
 */
export const downloadPDF = async (req, res) => {
  try {
    return await sendExport(req, res, 'pdf');
  } catch (error) {
    console.error('PDF download error:', error);
    if (!res.headersSent) return errorResponse(res, 'Failed to download PDF tickets', 500);
  }
};

/**
 * Download QR Codes ZIP archive (All QR codes for the event or filtered by passType)
 * GET /api/qr/download/:eventId/zip
 */
export const downloadZIP = async (req, res) => {
  try {
    return await sendExport(req, res, 'zip');
  } catch (error) {
    console.error('ZIP download error:', error);
    if (!res.headersSent) return errorResponse(res, 'Failed to download ZIP archive', 500);
  }
};

/**
 * Download single QR code PNG
 * GET /api/qr/single/:id/png
 */
export const downloadSinglePNG = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);

    const [rows] = await pool.query(
      `SELECT q.qr_number, q.pass_type, q.token_hash, e.name AS event_name, e.id AS event_id 
       FROM qr_codes q 
       JOIN events e ON q.event_id = e.id 
       WHERE q.id = ? LIMIT 1`,
      [qrId]
    );

    if (rows.length === 0) {
      return errorResponse(res, 'QR Code not found', 404);
    }

    const qr = rows[0];
    const pType = qr.pass_type === 'GOLDEN' || isGoldenPassNumber(qr.qr_number) ? 'GOLDEN' : 'NORMAL';
    const payload = createQRPayload(qr.event_id, qr.qr_number, qr.token_hash, pType);
    const buffer = await generateQRCodeBuffer(payload, { width: 500 });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${qr.qr_number}.png"`);
    return res.send(buffer);
  } catch (error) {
    console.error('Single PNG download error:', error);
    return errorResponse(res, 'Failed to download PNG', 500);
  }
};

/**
 * Revoke an UNUSED QR code
 * POST /api/qr/:id/revoke
 */
export const revokeQRCode = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);
    const [result] = await pool.query(
      "UPDATE qr_codes SET status = 'REVOKED' WHERE id = ? AND status = 'UNUSED'",
      [qrId]
    );

    if (result.affectedRows === 0) {
      return errorResponse(res, 'QR Code not found or cannot be revoked (already verified or revoked)', 400);
    }

    return successResponse(res, { id: qrId, status: 'REVOKED' }, 'QR Code has been revoked');
  } catch (error) {
    console.error('Revoke QR error:', error);
    return errorResponse(res, 'Failed to revoke QR code', 500);
  }
};

/**
 * Restore or Refresh a QR code back to UNUSED so it can be scanned and verified again
 * POST /api/qr/:id/restore & POST /api/qr/:id/reset
 */
export const restoreQRCode = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);
    const [qrRows] = await pool.query(
      'SELECT id, event_id, qr_number FROM qr_codes WHERE id = ? LIMIT 1',
      [qrId]
    );
    if (qrRows.length === 0) {
      return errorResponse(res, 'QR Code not found', 404);
    }

    const qr = qrRows[0];

    await pool.query(
      "UPDATE qr_codes SET status = 'UNUSED', verified_at = NULL, verified_by = NULL WHERE id = ?",
      [qrId]
    );

    // Clear previous verification/duplicate logs for this refreshed pass so counts remain 100% accurate
    await pool.query(
      'DELETE FROM verification_logs WHERE qr_code_id = ? OR (event_id = ? AND qr_number = ?)',
      [qrId, qr.event_id, qr.qr_number]
    );

    return successResponse(
      res,
      { id: qrId, status: 'UNUSED', verified_at: null, verified_by: null },
      'QR Code refreshed and reset to Unused'
    );
  } catch (error) {
    console.error('Restore/Reset QR error:', error);
    return errorResponse(res, 'Failed to reset QR code', 500);
  }
};

export const resetQRCode = restoreQRCode;

/**
 * Delete all QR codes of a specific pass category (NORMAL or GOLDEN) for an event
 * DELETE /api/qr/event/:eventId/pass-type/:passType
 */
export const deleteQRCodesByPassType = async (req, res) => {
  try {
    const eventId = parseInt(req.params.eventId, 10);
    const passType = String(req.params.passType || '').toUpperCase();

    if (isNaN(eventId) || !['NORMAL', 'GOLDEN'].includes(passType)) {
      return errorResponse(res, 'Valid eventId and passType (NORMAL or GOLDEN) are required', 400);
    }

    purgeEventExports(eventId);

    if (passType === 'GOLDEN') {
      const [photoRows] = await pool.query(
        "SELECT aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE event_id = ? AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') AND (aadhaar_photo_path IS NOT NULL OR selfie_photo_path IS NOT NULL)",
        [eventId]
      );
      await pool.query(
        "DELETE FROM verification_logs WHERE event_id = ? AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%')",
        [eventId]
      );
      const [delRes] = await pool.query(
        "DELETE FROM qr_codes WHERE event_id = ? AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%')",
        [eventId]
      );
      for (const p of photoRows) {
        if (p.aadhaar_photo_path) deleteAadhaarPhotoFile(p.aadhaar_photo_path);
        if (p.selfie_photo_path) deleteAadhaarPhotoFile(p.selfie_photo_path);
      }
      await resequenceQRCodeIds();
      prewarmEventExports(eventId);
      return successResponse(
        res,
        { eventId, passType, deletedCount: delRes.affectedRows || 0 },
        `Deleted all Brass Pass QR codes for this event`
      );
    } else {
      const [photoRows] = await pool.query(
        "SELECT aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE event_id = ? AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' AND (aadhaar_photo_path IS NOT NULL OR selfie_photo_path IS NOT NULL)",
        [eventId]
      );
      await pool.query(
        "DELETE FROM verification_logs WHERE event_id = ? AND (qr_number IS NULL OR (pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%'))",
        [eventId]
      );
      const [delRes] = await pool.query(
        "DELETE FROM qr_codes WHERE event_id = ? AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%'",
        [eventId]
      );
      for (const p of photoRows) {
        if (p.aadhaar_photo_path) deleteAadhaarPhotoFile(p.aadhaar_photo_path);
        if (p.selfie_photo_path) deleteAadhaarPhotoFile(p.selfie_photo_path);
      }
      await resequenceQRCodeIds();
      prewarmEventExports(eventId);
      return successResponse(
        res,
        { eventId, passType, deletedCount: delRes.affectedRows || 0 },
        `Deleted all Silver Pass QR codes for this event`
      );
    }
  } catch (error) {
    console.error('Delete QR codes by passType error:', error);
    return errorResponse(res, 'Failed to delete QR codes for pass category', 500);
  }
};

/**
 * Delete a single QR code
 * DELETE /api/qr/:id
 */
export const deleteSingleQRCode = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);
    const [qrRows] = await pool.query(
      'SELECT id, event_id, qr_number, aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE id = ? LIMIT 1',
      [qrId]
    );
    if (qrRows.length === 0) {
      return errorResponse(res, 'QR Code not found', 404);
    }
    const qr = qrRows[0];
    await pool.query(
      'DELETE FROM verification_logs WHERE qr_code_id = ? OR (event_id = ? AND qr_number = ?)',
      [qrId, qr.event_id, qr.qr_number]
    );
    await pool.query('DELETE FROM qr_codes WHERE id = ?', [qrId]);
    if (qr.aadhaar_photo_path) deleteAadhaarPhotoFile(qr.aadhaar_photo_path);
    if (qr.selfie_photo_path) deleteAadhaarPhotoFile(qr.selfie_photo_path);
    purgeEventExports(qr.event_id);
    await resequenceQRCodeIds();
    return successResponse(res, { id: qrId }, 'QR Code deleted successfully');
  } catch (error) {
    console.error('Delete single QR error:', error);
    return errorResponse(res, 'Failed to delete QR code', 500);
  }
};

/**
 * Download Modern Executive Event Audit & Verification Summary Report PDF
 * GET /api/qr/download/:eventId/report-pdf
 */
export const downloadReportPDF = async (req, res) => {
  try {
    const eventId = parseInt(req.params.eventId, 10) || 1;

    const [events] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (events.length === 0) {
      return errorResponse(res, 'Event not found', 404);
    }
    const event = events[0];

    const [qrStatsRows] = await pool.query(
      `SELECT 
        COUNT(*) AS total_qrs,
        SUM(CASE WHEN pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%' THEN 1 ELSE 0 END) AS golden_qrs,
        SUM(CASE WHEN pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END) AS normal_qrs,
        SUM(CASE WHEN status = 'VERIFIED' THEN 1 ELSE 0 END) AS verified_qrs,
        SUM(CASE WHEN status = 'VERIFIED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END) AS golden_verified_qrs,
        SUM(CASE WHEN status = 'VERIFIED' AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END) AS normal_verified_qrs,
        SUM(CASE WHEN status = 'UNUSED' THEN 1 ELSE 0 END) AS unused_qrs,
        SUM(CASE WHEN status = 'UNUSED' AND (pass_type = 'GOLDEN' OR qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END) AS golden_unused_qrs,
        SUM(CASE WHEN status = 'UNUSED' AND pass_type != 'GOLDEN' AND qr_number NOT LIKE 'BRASS-%' AND qr_number NOT LIKE 'GOLD-%' THEN 1 ELSE 0 END) AS normal_unused_qrs,
        SUM(CASE WHEN status = 'REVOKED' THEN 1 ELSE 0 END) AS revoked_qrs
      FROM qr_codes
      WHERE event_id = ?`,
      [eventId]
    );

    const [logStatsRows] = await pool.query(
      `SELECT 
        COALESCE(SUM(CASE WHEN vl.scan_result = 'ALREADY_USED' THEN 1 ELSE 0 END), 0) AS duplicate_attempts,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'ALREADY_USED' AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_duplicate_attempts,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'ALREADY_USED' AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%')) THEN 1 ELSE 0 END), 0) AS normal_duplicate_attempts,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'INVALID' THEN 1 ELSE 0 END), 0) AS invalid_scans
      FROM verification_logs vl
      WHERE vl.event_id = ?`,
      [eventId]
    );

    const [scannerActivity] = await pool.query(
      `SELECT 
        u.id, u.full_name, u.username,
        COUNT(vl.id) AS total_scans,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS verified_count,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'VERIFIED' AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%') THEN 1 ELSE 0 END), 0) AS golden_verified_count,
        COALESCE(SUM(CASE WHEN vl.scan_result = 'VERIFIED' AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%')) THEN 1 ELSE 0 END), 0) AS normal_verified_count
      FROM users u
      LEFT JOIN verification_logs vl ON u.id = vl.scanner_id AND vl.event_id = ?
      WHERE u.role = 'SCANNER'
      GROUP BY u.id
      ORDER BY verified_count DESC`,
      [eventId]
    );

    const qrStats = qrStatsRows[0] || {};
    const logStats = logStatsRows[0] || {};

    const summary = {
      totalQRs: Number(qrStats.total_qrs) || 0,
      goldenQRs: Number(qrStats.golden_qrs) || 0,
      normalQRs: Number(qrStats.normal_qrs) || 0,
      verifiedQRs: Number(qrStats.verified_qrs) || 0,
      goldenVerifiedQRs: Number(qrStats.golden_verified_qrs) || 0,
      normalVerifiedQRs: Number(qrStats.normal_verified_qrs) || 0,
      unusedQRs: Number(qrStats.unused_qrs) || 0,
      goldenUnusedQRs: Number(qrStats.golden_unused_qrs) || 0,
      normalUnusedQRs: Number(qrStats.normal_unused_qrs) || 0,
      revokedQRs: Number(qrStats.revoked_qrs) || 0,
      duplicateAttempts: Number(logStats.duplicate_attempts) || 0,
      goldenDuplicateAttempts: Number(logStats.golden_duplicate_attempts) || 0,
      normalDuplicateAttempts: Number(logStats.normal_duplicate_attempts) || 0,
      invalidScans: Number(logStats.invalid_scans) || 0
    };

    const safeName = event.name.replace(/[^a-z0-9]/gi, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="MS_VERIX_Audit_Report_${safeName}.pdf"`
    );

    await generateEventReportPDF({
      event,
      summary,
      topScanners: scannerActivity,
      stream: res
    });
  } catch (error) {
    console.error('Report PDF download error:', error);
    if (!res.headersSent) return errorResponse(res, 'Failed to download Event Report PDF', 500);
    res.destroy();
  }
};
