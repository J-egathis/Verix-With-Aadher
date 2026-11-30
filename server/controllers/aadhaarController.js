import fs from 'fs';
import pool, { getISTDateTimeString } from '../config/database.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { extractTokenFromScan, hashToken } from '../utils/crypto.js';
import {
  validateAadhaarNumber,
  formatAadhaarNumber,
  maskAadhaarNumber,
  encryptAadhaar,
  decryptAadhaar,
  hashAadhaar
} from '../utils/aadhaarCrypto.js';
import {
  saveAadhaarPhotoDataUrl,
  resolveSafePhotoPath,
  deleteAadhaarPhotoFile,
  getPhotoContentType
} from '../utils/aadhaarStorage.js';

const normalizePassNumberLookup = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  const qrMatch = upper.match(/^QR-(\d+)$/);
  if (qrMatch) return `SILVER-${String(parseInt(qrMatch[1], 10)).padStart(4, '0')}`;
  const goldMatch = upper.match(/^GOLD-(\d+)$/);
  if (goldMatch) return `BRASS-${String(parseInt(goldMatch[1], 10)).padStart(3, '0')}`;
  const silverMatch = upper.match(/^SILVER-(\d+)$/);
  if (silverMatch) return `SILVER-${String(parseInt(silverMatch[1], 10)).padStart(4, '0')}`;
  const brassMatch = upper.match(/^BRASS-(\d+)$/);
  if (brassMatch) return `BRASS-${String(parseInt(brassMatch[1], 10)).padStart(3, '0')}`;
  return upper;
};

const formatPassAadhaarResponse = (row) => {
  const decrypted = row.aadhaar_encrypted ? decryptAadhaar(row.aadhaar_encrypted) : null;
  const isGolden =
    row.pass_type === 'GOLDEN' || /^(BRASS|GOLD)-/i.test(String(row.qr_number || '').trim());

  return {
    id: row.id,
    event_id: row.event_id,
    event_name: row.event_name || null,
    venue: row.venue || null,
    require_aadhaar: row.require_aadhaar !== undefined ? Boolean(row.require_aadhaar) : true,
    qr_number: row.qr_number,
    pass_type: isGolden ? 'GOLDEN' : 'NORMAL',
    status: row.status,
    verified_at: row.verified_at || null,
    verified_by_name: row.verified_by_name || null,
    holder_name: row.holder_name || null,
    aadhaar_linked: Boolean(row.aadhaar_hash),
    aadhaar_masked: row.aadhaar_masked || (decrypted ? maskAadhaarNumber(decrypted) : null),
    aadhaar_full: decrypted ? formatAadhaarNumber(decrypted) : null,
    has_aadhaar_photo: Boolean(row.aadhaar_photo_path),
    has_selfie_photo: Boolean(row.selfie_photo_path),
    aadhaar_bound_at: row.aadhaar_bound_at || null,
    bound_by_name: row.bound_by_name || null
  };
};

/**
 * Lookup a QR Pass by scanned QR payload OR by eventId + qrNumber (for Registration / Binding Desk)
 * POST /api/qr/aadhaar/lookup
 */
export const lookupPassForAadhaar = async (req, res) => {
  try {
    const { rawScan, eventId, qrNumber } = req.body || {};

    let rows = [];
    const baseSelect = `
      SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.status, q.verified_at,
             q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
             q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
             e.name AS event_name, e.venue, e.require_aadhaar,
             uv.full_name AS verified_by_name,
             ub.full_name AS bound_by_name
      FROM qr_codes q
      JOIN events e ON q.event_id = e.id
      LEFT JOIN users uv ON q.verified_by = uv.id
      LEFT JOIN users ub ON q.aadhaar_bound_by = ub.id
    `;

    if (rawScan && typeof rawScan === 'string' && rawScan.trim()) {
      const extracted = extractTokenFromScan(rawScan);
      if (!extracted || !extracted.token) {
        return errorResponse(res, 'Could not recognize MS VERIX QR pass.', 400);
      }
      const rawToken = extracted.token.trim();
      const tokenHash = hashToken(rawToken);
      const rawNum = extracted.qrNumber
        ? extracted.qrNumber.trim().toUpperCase()
        : /^(SILVER|BRASS|QR|GOLD)-\d+$/i.test(rawToken)
          ? rawToken.toUpperCase()
          : null;
      const normNum = normalizePassNumberLookup(rawNum);
      const targetEventId =
        extracted.eventId || (eventId ? parseInt(eventId, 10) : null) || 1;

      const [found] = await pool.query(
        `${baseSelect}
         WHERE q.token_hash = ?
            OR q.token_hash = ?
            OR (? IS NOT NULL AND q.event_id = ? AND (q.qr_number = ? OR q.qr_number = ?))
         LIMIT 1`,
        [tokenHash, rawToken, normNum, targetEventId, normNum, rawNum]
      );
      rows = found;
    } else if (qrNumber && typeof qrNumber === 'string' && qrNumber.trim()) {
      const rawNum = qrNumber.trim().toUpperCase();
      const normNum = normalizePassNumberLookup(rawNum);
      const params = [normNum, rawNum];
      let where = 'WHERE (q.qr_number = ? OR q.qr_number = ?)';
      if (eventId) {
        where += ' AND q.event_id = ?';
        params.push(parseInt(eventId, 10));
      }
      const [found] = await pool.query(`${baseSelect} ${where} ORDER BY q.id ASC LIMIT 1`, params);
      rows = found;
    } else {
      return errorResponse(res, 'Please scan a QR code or enter a pass number (e.g. SILVER-0001).', 400);
    }

    if (rows.length === 0) {
      return errorResponse(res, 'Pass not found in MS VERIX database.', 404);
    }

    return successResponse(res, formatPassAadhaarResponse(rows[0]), 'Pass details retrieved');
  } catch (error) {
    console.error('Lookup pass for Aadhaar error:', error);
    return errorResponse(res, 'Failed to look up QR pass', 500);
  }
};

/**
 * Bind or update Attendee Aadhaar Number + Aadhaar Card Photo + Live Selfie on a QR Pass
 * POST /api/qr/:id/aadhaar
 */
export const bindAadhaarToQR = async (req, res) => {
  const newFilesWritten = [];
  try {
    const qrId = parseInt(req.params.id, 10);
    if (isNaN(qrId)) {
      return errorResponse(res, 'Invalid QR Pass ID', 400);
    }

    const { holderName = '', aadhaarNumber, aadhaarPhoto, selfiePhoto } = req.body || {};

    // 1. Validate 12-digit Aadhaar (format + UIDAI Verhoeff checksum)
    const validation = validateAadhaarNumber(aadhaarNumber);
    if (!validation.valid) {
      return errorResponse(res, validation.message, 400);
    }
    const cleanDigits = validation.digits;

    // 2. Fetch pass record
    const [existingRows] = await pool.query(
      `SELECT id, event_id, qr_number, pass_type, status,
              aadhaar_hash, aadhaar_photo_path, selfie_photo_path
       FROM qr_codes WHERE id = ? LIMIT 1`,
      [qrId]
    );

    if (existingRows.length === 0) {
      return errorResponse(res, 'QR Pass not found', 404);
    }

    const pass = existingRows[0];
    if (pass.status === 'VERIFIED') {
      return errorResponse(
        res,
        `Pass ${pass.qr_number} has already been verified at the gate and cannot be modified.`,
        400
      );
    }
    if (pass.status === 'REVOKED') {
      return errorResponse(
        res,
        `Pass ${pass.qr_number} is revoked. Restore it before linking Aadhaar.`,
        400
      );
    }

    // 3. Enforce BOTH photos: Live Selfie + Aadhaar Card Photo
    const hasExistingAadhaarPhoto = Boolean(pass.aadhaar_photo_path);
    const hasExistingSelfiePhoto = Boolean(pass.selfie_photo_path);

    if (!aadhaarPhoto && !hasExistingAadhaarPhoto) {
      return errorResponse(res, 'Aadhaar card photo is required.', 400);
    }
    if (!selfiePhoto && !hasExistingSelfiePhoto) {
      return errorResponse(res, 'Attendee live selfie photo is required.', 400);
    }

    // 4. Duplicate Aadhaar per Event Check (One Aadhaar -> One Pass per Event)
    const aadhaarHash = hashAadhaar(cleanDigits);
    const [dupRows] = await pool.query(
      `SELECT id, qr_number, holder_name
       FROM qr_codes
       WHERE event_id = ? AND aadhaar_hash = ? AND id != ?
       LIMIT 1`,
      [pass.event_id, aadhaarHash, qrId]
    );

    if (dupRows.length > 0) {
      const existingPass = dupRows[0];
      return errorResponse(
        res,
        `Duplicate Aadhaar Blocked: This Aadhaar number is already linked to pass ${existingPass.qr_number}${
          existingPass.holder_name ? ` (${existingPass.holder_name})` : ''
        } in this event.`,
        409
      );
    }

    // 5. Save uploaded/captured images securely on disk
    let nextAadhaarPhotoPath = pass.aadhaar_photo_path;
    let nextSelfiePhotoPath = pass.selfie_photo_path;

    if (aadhaarPhoto) {
      nextAadhaarPhotoPath = saveAadhaarPhotoDataUrl({
        dataUrl: aadhaarPhoto,
        eventId: pass.event_id,
        qrId,
        kind: 'aadhaar'
      });
      newFilesWritten.push(nextAadhaarPhotoPath);
    }

    if (selfiePhoto) {
      nextSelfiePhotoPath = saveAadhaarPhotoDataUrl({
        dataUrl: selfiePhoto,
        eventId: pass.event_id,
        qrId,
        kind: 'selfie'
      });
      newFilesWritten.push(nextSelfiePhotoPath);
    }

    // 6. Encrypt Aadhaar & persist to MySQL
    const aadhaarEncrypted = encryptAadhaar(cleanDigits);
    const aadhaarMasked = maskAadhaarNumber(cleanDigits);
    const safeHolderName = String(holderName || '').trim().slice(0, 120) || null;
    const nowIST = getISTDateTimeString();

    await pool.query(
      `UPDATE qr_codes
       SET holder_name = ?,
           aadhaar_encrypted = ?,
           aadhaar_masked = ?,
           aadhaar_hash = ?,
           aadhaar_photo_path = ?,
           selfie_photo_path = ?,
           aadhaar_bound_at = ?,
           aadhaar_bound_by = ?
       WHERE id = ?`,
      [
        safeHolderName,
        aadhaarEncrypted,
        aadhaarMasked,
        aadhaarHash,
        nextAadhaarPhotoPath,
        nextSelfiePhotoPath,
        nowIST,
        req.user.id,
        qrId
      ]
    );

    // 7. Delete replaced old photo files only after DB commit succeeds
    if (aadhaarPhoto && pass.aadhaar_photo_path && pass.aadhaar_photo_path !== nextAadhaarPhotoPath) {
      deleteAadhaarPhotoFile(pass.aadhaar_photo_path);
    }
    if (selfiePhoto && pass.selfie_photo_path && pass.selfie_photo_path !== nextSelfiePhotoPath) {
      deleteAadhaarPhotoFile(pass.selfie_photo_path);
    }

    const [updatedRows] = await pool.query(
      `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.status, q.verified_at,
              q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
              q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
              e.name AS event_name, e.venue, e.require_aadhaar,
              uv.full_name AS verified_by_name,
              ub.full_name AS bound_by_name
       FROM qr_codes q
       JOIN events e ON q.event_id = e.id
       LEFT JOIN users uv ON q.verified_by = uv.id
       LEFT JOIN users ub ON q.aadhaar_bound_by = ub.id
       WHERE q.id = ? LIMIT 1`,
      [qrId]
    );

    return successResponse(
      res,
      formatPassAadhaarResponse(updatedRows[0]),
      `Aadhaar & Live Selfie linked to pass ${pass.qr_number} successfully`
    );
  } catch (error) {
    // Roll back any newly written files if DB or validation threw
    for (const rel of newFilesWritten) {
      deleteAadhaarPhotoFile(rel);
    }
    if (error?.code === 'ER_DUP_ENTRY') {
      return errorResponse(
        res,
        'Duplicate Aadhaar Blocked: This Aadhaar number is already linked to another pass in this event.',
        409
      );
    }
    console.error('Bind Aadhaar error:', error);
    return errorResponse(res, error.message || 'Failed to link Aadhaar to QR pass', 400);
  }
};

/**
 * Unlink Aadhaar & Selfie from an UNUSED QR pass
 * DELETE /api/qr/:id/aadhaar
 */
export const unlinkAadhaarFromQR = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);
    if (isNaN(qrId)) {
      return errorResponse(res, 'Invalid QR Pass ID', 400);
    }

    const [rows] = await pool.query(
      'SELECT id, qr_number, status, aadhaar_photo_path, selfie_photo_path FROM qr_codes WHERE id = ? LIMIT 1',
      [qrId]
    );
    if (rows.length === 0) {
      return errorResponse(res, 'QR Pass not found', 404);
    }

    const pass = rows[0];
    if (pass.status === 'VERIFIED') {
      return errorResponse(
        res,
        'Cannot unlink Aadhaar from an already verified pass.',
        400
      );
    }

    await pool.query(
      `UPDATE qr_codes
       SET holder_name = NULL,
           aadhaar_encrypted = NULL,
           aadhaar_masked = NULL,
           aadhaar_hash = NULL,
           aadhaar_photo_path = NULL,
           selfie_photo_path = NULL,
           aadhaar_bound_at = NULL,
           aadhaar_bound_by = NULL
       WHERE id = ?`,
      [qrId]
    );

    if (pass.aadhaar_photo_path) deleteAadhaarPhotoFile(pass.aadhaar_photo_path);
    if (pass.selfie_photo_path) deleteAadhaarPhotoFile(pass.selfie_photo_path);

    return successResponse(
      res,
      { id: qrId, qr_number: pass.qr_number, aadhaar_linked: false },
      `Aadhaar unlinked from pass ${pass.qr_number}`
    );
  } catch (error) {
    console.error('Unlink Aadhaar error:', error);
    return errorResponse(res, 'Failed to unlink Aadhaar from pass', 500);
  }
};

/**
 * Stream private Aadhaar Card or Live Selfie photo (Protected: Authenticated Admin, Super Admin & Scanner)
 * GET /api/qr/:id/aadhaar-photo/:kind   (kind = 'aadhaar' | 'selfie')
 */
export const streamAadhaarPhoto = async (req, res) => {
  try {
    const qrId = parseInt(req.params.id, 10);
    const kind = String(req.params.kind || '').toLowerCase();

    if (isNaN(qrId) || !['aadhaar', 'selfie'].includes(kind)) {
      return errorResponse(res, 'Invalid photo request', 400);
    }

    const col = kind === 'selfie' ? 'selfie_photo_path' : 'aadhaar_photo_path';
    const [rows] = await pool.query(`SELECT ${col} AS photo_path FROM qr_codes WHERE id = ? LIMIT 1`, [
      qrId
    ]);

    if (rows.length === 0 || !rows[0].photo_path) {
      return errorResponse(res, 'Photo not found', 404);
    }

    const absPath = resolveSafePhotoPath(rows[0].photo_path);
    if (!absPath || !fs.existsSync(absPath)) {
      return errorResponse(res, 'Photo file missing on server', 404);
    }

    res.setHeader('Content-Type', getPhotoContentType(absPath));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const stream = fs.createReadStream(absPath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.destroy();
    });
    return stream.pipe(res);
  } catch (error) {
    console.error('Stream Aadhaar photo error:', error);
    if (!res.headersSent) return errorResponse(res, 'Failed to load photo', 500);
  }
};
