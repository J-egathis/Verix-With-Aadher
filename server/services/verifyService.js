import pool, { getISTDateTimeString } from '../config/database.js';
import { hashToken, extractTokenFromScan, isGoldenPassNumber } from '../utils/crypto.js';
import { decryptAadhaar, formatAadhaarNumber, maskAadhaarNumber } from '../utils/aadhaarCrypto.js';

const normalizeScannedPassNumber = (rawNum) => {
  if (!rawNum || typeof rawNum !== 'string') return null;
  const upper = rawNum.trim().toUpperCase();
  const qrMatch = upper.match(/^QR-(\d+)$/);
  if (qrMatch) {
    const n = parseInt(qrMatch[1], 10);
    return `SILVER-${String(n).padStart(4, '0')}`;
  }
  const goldMatch = upper.match(/^GOLD-(\d+)$/);
  if (goldMatch) {
    const n = parseInt(goldMatch[1], 10);
    return `BRASS-${String(n).padStart(3, '0')}`;
  }
  const brassMatch = upper.match(/^BRASS-(\d+)$/);
  if (brassMatch) {
    const n = parseInt(brassMatch[1], 10);
    return `BRASS-${String(n).padStart(3, '0')}`;
  }
  const silverMatch = upper.match(/^SILVER-(\d+)$/);
  if (silverMatch) {
    const n = parseInt(silverMatch[1], 10);
    return `SILVER-${String(n).padStart(4, '0')}`;
  }
  return upper;
};

const extractAadhaarIdentity = (qrRow) => {
  const decrypted = qrRow.aadhaar_encrypted ? decryptAadhaar(qrRow.aadhaar_encrypted) : null;
  const aadhaarLinked = Boolean(qrRow.aadhaar_hash);
  return {
    aadhaarLinked,
    holderName: qrRow.holder_name || null,
    aadhaarMasked: qrRow.aadhaar_masked || (decrypted ? maskAadhaarNumber(decrypted) : null),
    aadhaarFull: decrypted ? formatAadhaarNumber(decrypted) : null,
    hasAadhaarPhoto: Boolean(qrRow.aadhaar_photo_path),
    hasSelfiePhoto: Boolean(qrRow.selfie_photo_path),
    aadhaarBoundAt: qrRow.aadhaar_bound_at || null
  };
};

const resolveScannerName = async (connection, scannerId) => {
  if (!scannerId) return 'Entrance Scanner Officer';
  const [rows] = await connection.query('SELECT full_name FROM users WHERE id = ? LIMIT 1', [
    scannerId
  ]);
  return rows[0]?.full_name || 'Entrance Scanner Officer';
};

const diagnoseNotFound = async (connection, qrNumber, eventId, rawScan, extracted) => {
  let diagEventId = null;
  let diagEventName = null;
  let reason;
  let userMessage;
  const scannedPassType =
    extracted?.passType === 'GOLDEN' || isGoldenPassNumber(qrNumber) ? 'GOLDEN' : 'NORMAL';

  if (qrNumber && /^(SILVER|BRASS)-\d+$/.test(qrNumber)) {
    const [evRows] = await connection.query('SELECT id, name FROM events WHERE id = ? LIMIT 1', [
      eventId
    ]);
    if (evRows.length === 0) {
      const [currentEvents] = await connection.query(
        'SELECT id, name FROM events ORDER BY created_at DESC LIMIT 1'
      );
      const current = currentEvents[0];
      const currentText = current ? ` Current event is #${current.id} (${current.name}).` : '';
      reason = `${qrNumber} belongs to Event #${eventId}, which no longer exists (old/deleted event PDF).${currentText}`;
      userMessage = `Pass ${qrNumber} belongs to old Event #${eventId}, which was deleted.${
        current
          ? ` Download fresh passes from Event #${current.id}.`
          : ' Please use the newly downloaded passes.'
      }`;
    } else {
      diagEventId = evRows[0].id;
      diagEventName = evRows[0].name;
      reason = `${qrNumber} not found in "${evRows[0].name}" (pass deleted or regenerated - old PDF)`;
      userMessage = `Pass ${qrNumber} was deleted or regenerated. Please use the latest downloaded PDF passes.`;
    }
  } else {
    const snippet = String(rawScan || '').replace(/\s+/g, ' ').slice(0, 60);
    reason = `Not an MS VERIX pass. Scanned: ${snippet}`;
    userMessage = 'This QR code is not an MS VERIX entry pass.';
  }

  return { diagEventId, diagEventName, reason, userMessage, scannedPassType };
};

/**
 * STEP 1 (2-Step Gate Verification): Inspect QR pass & return linked Live Selfie + Aadhaar Photo + Masked/Full Aadhaar
 * Does NOT mark the pass as VERIFIED until the officer taps "Confirm & Grant Entry".
 */
export const inspectQRCode = async ({
  rawScan,
  scannerId,
  ipAddress = null,
  userAgent = null
}) => {
  const extracted = extractTokenFromScan(rawScan);
  if (!extracted || !extracted.token) {
    return {
      success: false,
      result: 'INVALID',
      message: 'Invalid QR format. Could not decode verification token.',
      data: null
    };
  }

  const rawToken = extracted.token.trim();
  const tokenHash = hashToken(rawToken);
  const rawQrNumber = extracted.qrNumber
    ? extracted.qrNumber.trim().toUpperCase()
    : /^(SILVER|BRASS|QR|GOLD)-\d+$/i.test(rawToken)
      ? rawToken.toUpperCase()
      : null;
  const qrNumber = normalizeScannedPassNumber(rawQrNumber);
  const eventId = extracted.eventId ? parseInt(extracted.eventId, 10) : 1;

  const connection = await pool.getConnection();
  const nowIST = getISTDateTimeString();

  try {
    await connection.query("SET time_zone = '+05:30'");
    await connection.beginTransaction();

    const scannerName = await resolveScannerName(connection, scannerId);

    const [rows] = await connection.query(
      `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.token_hash, q.status,
              q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
              q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
              q.verified_at, q.verified_by,
              e.name AS event_name, e.venue AS event_venue, e.event_date, e.require_aadhaar,
              u.full_name AS first_verified_by_name
       FROM qr_codes q
       JOIN events e ON q.event_id = e.id
       LEFT JOIN users u ON q.verified_by = u.id
       WHERE (
         q.token_hash = ?
         OR q.token_hash = ?
         OR (? IS NOT NULL AND q.event_id = ? AND (q.qr_number = ? OR q.qr_number = ?))
       )
       LIMIT 1`,
      [tokenHash, rawToken, qrNumber, eventId, qrNumber, rawQrNumber]
    );

    // Not found -> Log INVALID immediately
    if (rows.length === 0) {
      const diag = await diagnoseNotFound(connection, qrNumber, eventId, rawScan, extracted);
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, notes, ip_address, user_agent, scanned_at)
         VALUES (?, NULL, ?, ?, 'INVALID', ?, ?, ?, ?, ?, ?, ?)`,
        [
          diag.diagEventId,
          scannerId,
          scannerName,
          tokenHash,
          qrNumber ? qrNumber.slice(0, 30) : null,
          diag.scannedPassType,
          diag.reason.slice(0, 255),
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'INVALID',
        message: `Entry Denied: ${diag.userMessage}`,
        data: {
          qrNumber: qrNumber || null,
          passType: diag.scannedPassType,
          eventId: diag.diagEventId,
          eventName: diag.diagEventName,
          reason: diag.reason
        }
      };
    }

    const qr = rows[0];
    const passType =
      qr.pass_type === 'GOLDEN' ||
      isGoldenPassNumber(qr.qr_number) ||
      extracted.passType === 'GOLDEN'
        ? 'GOLDEN'
        : 'NORMAL';
    const identity = extractAadhaarIdentity(qr);
    const requireAadhaar = qr.require_aadhaar !== undefined ? Boolean(qr.require_aadhaar) : true;

    // ALREADY_USED -> Log duplicate attempt immediately & show original holder's Aadhaar + Selfie
    if (qr.status === 'VERIFIED') {
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'ALREADY_USED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          identity.holderName,
          identity.aadhaarMasked,
          `Duplicate scan attempt. Previously verified by ${qr.first_verified_by_name || 'Scanner'} at ${qr.verified_at}`,
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'ALREADY_USED',
        message: 'Entry Denied: This QR code has ALREADY been used.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          firstVerifiedAt: qr.verified_at,
          firstVerifiedBy: qr.first_verified_by_name || 'Unknown',
          ...identity
        }
      };
    }

    // REVOKED -> Log revoked attempt immediately
    if (qr.status === 'REVOKED') {
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'REVOKED', ?, ?, ?, ?, ?, 'Attempt to scan revoked QR code', ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          identity.holderName,
          identity.aadhaarMasked,
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'REVOKED',
        message: 'Entry Denied: This QR code has been revoked by administration.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          ...identity
        }
      };
    }

    // UNUSED + Unlinked + Strict Aadhaar Mode -> Block entry & log AADHAAR_UNLINKED
    if (!identity.aadhaarLinked && requireAadhaar) {
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'AADHAAR_UNLINKED', ?, ?, ?, 'Entry Blocked: Pass has no Aadhaar & Live Selfie linked (Strict Mode)', ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'AADHAAR_UNLINKED',
        message:
          'Entry Blocked: Aadhaar & Live Selfie are not linked to this pass. Direct attendee to the Pass Binding Desk.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          requireAadhaar: true,
          ...identity
        }
      };
    }

    // UNUSED + (Aadhaar Linked OR Warning Override Mode enabled) -> Return PENDING_CONFIRMATION for officer visual check
    await connection.commit();
    return {
      success: true,
      result: 'PENDING_CONFIRMATION',
      message: identity.aadhaarLinked
        ? 'Compare Live Selfie & Aadhaar Card Photo before granting entry.'
        : 'Warning: Aadhaar is not linked to this pass. Verify identity manually before confirming.',
      data: {
        qrId: qr.id,
        qrNumber: qr.qr_number,
        passType,
        eventId: qr.event_id,
        eventName: qr.event_name,
        venue: qr.event_venue,
        eventDate: qr.event_date,
        requireAadhaar,
        rawScan,
        ...identity
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

/**
 * STEP 2A (2-Step Gate Verification): Officer confirmed visual face/Aadhaar match -> Atomically mark pass VERIFIED
 */
export const confirmQRCode = async ({
  qrId,
  scannerId,
  ipAddress = null,
  userAgent = null
}) => {
  const id = parseInt(qrId, 10);
  if (isNaN(id)) {
    return {
      success: false,
      result: 'INVALID',
      message: 'Invalid QR Pass ID.',
      data: null
    };
  }

  const connection = await pool.getConnection();
  const nowIST = getISTDateTimeString();

  try {
    await connection.query("SET time_zone = '+05:30'");
    const scannerName = await resolveScannerName(connection, scannerId);
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();

    const [preRows] = await connection.query(
      `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.token_hash, q.status,
              q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
              q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
              q.verified_at, q.verified_by,
              e.name AS event_name, e.venue AS event_venue, e.event_date, e.require_aadhaar,
              u.full_name AS first_verified_by_name
       FROM qr_codes q
       JOIN events e ON q.event_id = e.id
       LEFT JOIN users u ON q.verified_by = u.id
       WHERE q.id = ?
       LIMIT 1`,
      [id]
    );

    if (preRows.length === 0) {
      await connection.rollback();
      return {
        success: false,
        result: 'INVALID',
        message: 'Pass no longer exists in database.',
        data: null
      };
    }

    const qr = preRows[0];
    const passType =
      qr.pass_type === 'GOLDEN' || isGoldenPassNumber(qr.qr_number) ? 'GOLDEN' : 'NORMAL';
    const identity = extractAadhaarIdentity(qr);
    const requireAadhaar = qr.require_aadhaar !== undefined ? Boolean(qr.require_aadhaar) : true;

    // Enforce Strict Aadhaar Mode on confirm as well (cannot bypass via API)
    if (!identity.aadhaarLinked && requireAadhaar) {
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'AADHAAR_UNLINKED', ?, ?, ?, 'Entry Blocked on Confirm: Aadhaar not linked (Strict Mode)', ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'AADHAAR_UNLINKED',
        message: 'Entry Blocked: Aadhaar & Live Selfie must be linked before confirming entry.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          requireAadhaar: true,
          ...identity
        }
      };
    }

    // Critical Atomic Conditional Update (race-condition proof)
    const [updateResult] = await connection.query(
      `UPDATE qr_codes
       SET status = 'VERIFIED',
           verified_at = ?,
           verified_by = ?
       WHERE id = ? AND status = 'UNUSED'`,
      [nowIST, scannerId, id]
    );

    if (updateResult.affectedRows === 1) {
      const passLabel = passType === 'GOLDEN' ? 'Brass Pass' : 'Silver Pass';
      const auditNote = identity.aadhaarLinked
        ? `${passLabel} verified (Aadhaar + Photo Confirmed)`
        : `${passLabel} verified (Unlinked Aadhaar Warning Override)`;

      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'VERIFIED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          identity.holderName,
          identity.aadhaarMasked,
          auditNote,
          ipAddress,
          userAgent,
          nowIST
        ]
      );

      await connection.commit();

      return {
        success: true,
        result: 'VERIFIED',
        message:
          passType === 'GOLDEN'
            ? 'Brass Pass & Identity confirmed. VIP Entry granted.'
            : 'Silver Pass & Identity confirmed. Entry granted.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          eventDate: qr.event_date,
          verifiedAt: nowIST,
          scannerName,
          ...identity
        }
      };
    }

    // Affected rows = 0 -> Re-read latest status (e.g., another officer confirmed milliseconds ago)
    const [latestRows] = await connection.query(
      `SELECT q.status, q.verified_at, u.full_name AS first_verified_by_name
       FROM qr_codes q
       LEFT JOIN users u ON q.verified_by = u.id
       WHERE q.id = ? LIMIT 1`,
      [id]
    );
    const latest = latestRows[0] || qr;

    if (latest.status === 'VERIFIED') {
      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'ALREADY_USED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          identity.holderName,
          identity.aadhaarMasked,
          `Duplicate confirm attempt. Already verified by ${latest.first_verified_by_name || 'Scanner'} at ${latest.verified_at}`,
          ipAddress,
          userAgent,
          nowIST
        ]
      );
      await connection.commit();
      return {
        success: false,
        result: 'ALREADY_USED',
        message: 'Entry Denied: This QR code has ALREADY been used.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          firstVerifiedAt: latest.verified_at,
          firstVerifiedBy: latest.first_verified_by_name || 'Unknown',
          ...identity
        }
      };
    }

    await connection.query(
      `INSERT INTO verification_logs
       (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
       VALUES (?, ?, ?, ?, 'REVOKED', ?, ?, ?, ?, ?, 'Pass revoked before confirmation', ?, ?, ?)`,
      [
        qr.event_id,
        qr.id,
        scannerId,
        scannerName,
        qr.token_hash,
        qr.qr_number,
        passType,
        identity.holderName,
        identity.aadhaarMasked,
        ipAddress,
        userAgent,
        nowIST
      ]
    );
    await connection.commit();
    return {
      success: false,
      result: 'REVOKED',
      message: 'Entry Denied: This QR code has been revoked by administration.',
      data: {
        qrId: qr.id,
        qrNumber: qr.qr_number,
        passType,
        eventId: qr.event_id,
        eventName: qr.event_name,
        ...identity
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

/**
 * STEP 2B (2-Step Gate Verification): Officer rejected entry due to Face / Aadhaar mismatch
 * Keeps pass UNUSED and records an ID_MISMATCH audit log entry.
 */
export const rejectQRCode = async ({
  qrId,
  reason = 'Face / Aadhaar photo mismatch at entrance',
  scannerId,
  ipAddress = null,
  userAgent = null
}) => {
  const id = parseInt(qrId, 10);
  if (isNaN(id)) {
    return {
      success: false,
      result: 'INVALID',
      message: 'Invalid QR Pass ID.',
      data: null
    };
  }

  const connection = await pool.getConnection();
  const nowIST = getISTDateTimeString();

  try {
    await connection.query("SET time_zone = '+05:30'");
    await connection.beginTransaction();

    const scannerName = await resolveScannerName(connection, scannerId);

    const [rows] = await connection.query(
      `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.token_hash, q.status,
              q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
              q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
              e.name AS event_name, e.venue AS event_venue
       FROM qr_codes q
       JOIN events e ON q.event_id = e.id
       WHERE q.id = ? LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return {
        success: false,
        result: 'INVALID',
        message: 'Pass not found.',
        data: null
      };
    }

    const qr = rows[0];
    const passType =
      qr.pass_type === 'GOLDEN' || isGoldenPassNumber(qr.qr_number) ? 'GOLDEN' : 'NORMAL';
    const identity = extractAadhaarIdentity(qr);
    const cleanReason = String(reason || 'Face / Aadhaar photo mismatch at entrance')
      .trim()
      .slice(0, 220);

    await connection.query(
      `INSERT INTO verification_logs
       (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
       VALUES (?, ?, ?, ?, 'ID_MISMATCH', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        qr.event_id,
        qr.id,
        scannerId,
        scannerName,
        qr.token_hash,
        qr.qr_number,
        passType,
        identity.holderName,
        identity.aadhaarMasked,
        `Rejected by ${scannerName}: ${cleanReason}`,
        ipAddress,
        userAgent,
        nowIST
      ]
    );

    await connection.commit();

    return {
      success: false,
      result: 'ID_MISMATCH',
      message: 'Entry Rejected: Identity mismatch logged. Pass remains unused.',
      data: {
        qrId: qr.id,
        qrNumber: qr.qr_number,
        passType,
        eventId: qr.event_id,
        eventName: qr.event_name,
        venue: qr.event_venue,
        reason: cleanReason,
        rejectedAt: nowIST,
        scannerName,
        ...identity
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

/**
 * Legacy Single-Step Atomic One-Time Verification (kept for API & test-suite compatibility)
 */
export const verifyQRCode = async ({
  rawScan,
  scannerId,
  expectedEventId = null,
  ipAddress = null,
  userAgent = null
}) => {
  const extracted = extractTokenFromScan(rawScan);
  if (!extracted || !extracted.token) {
    return {
      result: 'INVALID',
      message: 'Invalid QR format. Could not decode verification token.',
      data: null
    };
  }

  const rawToken = extracted.token.trim();
  const tokenHash = hashToken(rawToken);
  const rawQrNumber = extracted.qrNumber
    ? extracted.qrNumber.trim().toUpperCase()
    : /^(SILVER|BRASS|QR|GOLD)-\d+$/i.test(rawToken)
      ? rawToken.toUpperCase()
      : null;
  const qrNumber = normalizeScannedPassNumber(rawQrNumber);
  const eventId = extracted.eventId ? parseInt(extracted.eventId, 10) : 1;

  const connection = await pool.getConnection();
  const nowIST = getISTDateTimeString();

  try {
    await connection.query("SET time_zone = '+05:30'");
    const scannerName = await resolveScannerName(connection, scannerId);
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();

    const [updateResult] = await connection.query(
      `UPDATE qr_codes
       SET status = 'VERIFIED',
           verified_at = ?,
           verified_by = ?
       WHERE (
         token_hash = ?
         OR token_hash = ?
         OR (? IS NOT NULL AND event_id = ? AND (qr_number = ? OR qr_number = ?))
       )
       AND status = 'UNUSED'`,
      [nowIST, scannerId, tokenHash, rawToken, qrNumber, eventId, qrNumber, rawQrNumber]
    );

    if (updateResult.affectedRows === 1) {
      const [qrRows] = await connection.query(
        `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.token_hash, q.status, q.verified_at,
                q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
                q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
                e.name AS event_name, e.venue AS event_venue, e.event_date,
                u.full_name AS scanner_name
         FROM qr_codes q
         JOIN events e ON q.event_id = e.id
         LEFT JOIN users u ON q.verified_by = u.id
         WHERE (
           q.token_hash = ?
           OR q.token_hash = ?
           OR (? IS NOT NULL AND q.event_id = ? AND (q.qr_number = ? OR q.qr_number = ?))
         )
         LIMIT 1`,
        [tokenHash, rawToken, qrNumber, eventId, qrNumber, rawQrNumber]
      );

      const qr = qrRows[0];
      const passType =
        qr.pass_type === 'GOLDEN' ||
        isGoldenPassNumber(qr.qr_number) ||
        extracted.passType === 'GOLDEN'
          ? 'GOLDEN'
          : 'NORMAL';
      const identity = extractAadhaarIdentity(qr);

      await connection.query(
        `INSERT INTO verification_logs
         (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
         VALUES (?, ?, ?, ?, 'VERIFIED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          qr.event_id,
          qr.id,
          scannerId,
          qr.scanner_name || scannerName,
          qr.token_hash,
          qr.qr_number,
          passType,
          identity.holderName,
          identity.aadhaarMasked,
          passType === 'GOLDEN' ? 'Brass Pass verified' : 'Silver Pass verified',
          ipAddress,
          userAgent,
          nowIST
        ]
      );

      await connection.commit();

      return {
        success: true,
        result: 'VERIFIED',
        message:
          passType === 'GOLDEN'
            ? 'Brass Pass verified successfully. VIP Entry granted.'
            : 'Silver Pass verified successfully. Entry granted.',
        data: {
          qrId: qr.id,
          qrNumber: qr.qr_number,
          passType,
          eventId: qr.event_id,
          eventName: qr.event_name,
          venue: qr.event_venue,
          eventDate: qr.event_date,
          verifiedAt: qr.verified_at,
          scannerName: qr.scanner_name || scannerName,
          ...identity
        }
      };
    }

    const [existingRows] = await connection.query(
      `SELECT q.id, q.event_id, q.qr_number, q.pass_type, q.token_hash, q.status, q.verified_at, q.verified_by,
              q.holder_name, q.aadhaar_encrypted, q.aadhaar_masked, q.aadhaar_hash,
              q.aadhaar_photo_path, q.selfie_photo_path, q.aadhaar_bound_at,
              e.name AS event_name, e.venue AS event_venue,
              u.full_name AS first_verified_by_name
       FROM qr_codes q
       LEFT JOIN events e ON q.event_id = e.id
       LEFT JOIN users u ON q.verified_by = u.id
       WHERE (
         q.token_hash = ?
         OR q.token_hash = ?
         OR (? IS NOT NULL AND q.event_id = ? AND (q.qr_number = ? OR q.qr_number = ?))
       )
       LIMIT 1`,
      [tokenHash, rawToken, qrNumber, eventId, qrNumber, rawQrNumber]
    );

    if (existingRows.length > 0) {
      const qr = existingRows[0];
      const passType =
        qr.pass_type === 'GOLDEN' ||
        isGoldenPassNumber(qr.qr_number) ||
        extracted.passType === 'GOLDEN'
          ? 'GOLDEN'
          : 'NORMAL';
      const identity = extractAadhaarIdentity(qr);

      if (qr.status === 'VERIFIED') {
        await connection.query(
          `INSERT INTO verification_logs
           (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
           VALUES (?, ?, ?, ?, 'ALREADY_USED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            qr.event_id,
            qr.id,
            scannerId,
            scannerName,
            qr.token_hash,
            qr.qr_number,
            passType,
            identity.holderName,
            identity.aadhaarMasked,
            `Duplicate scan attempt. Previously verified by ${qr.first_verified_by_name || 'Scanner'} at ${qr.verified_at}`,
            ipAddress,
            userAgent,
            nowIST
          ]
        );
        await connection.commit();
        return {
          success: false,
          result: 'ALREADY_USED',
          message: 'Entry Denied: This QR code has ALREADY been used.',
          data: {
            qrId: qr.id,
            qrNumber: qr.qr_number,
            passType,
            eventId: qr.event_id,
            eventName: qr.event_name,
            venue: qr.event_venue,
            firstVerifiedAt: qr.verified_at,
            firstVerifiedBy: qr.first_verified_by_name || 'Unknown',
            ...identity
          }
        };
      }

      if (qr.status === 'REVOKED') {
        await connection.query(
          `INSERT INTO verification_logs
           (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, holder_name, aadhaar_masked, notes, ip_address, user_agent, scanned_at)
           VALUES (?, ?, ?, ?, 'REVOKED', ?, ?, ?, ?, ?, 'Attempt to scan revoked QR code', ?, ?, ?)`,
          [
            qr.event_id,
            qr.id,
            scannerId,
            scannerName,
            qr.token_hash,
            qr.qr_number,
            passType,
            identity.holderName,
            identity.aadhaarMasked,
            ipAddress,
            userAgent,
            nowIST
          ]
        );
        await connection.commit();
        return {
          success: false,
          result: 'REVOKED',
          message: 'Entry Denied: This QR code has been revoked by administration.',
          data: {
            qrId: qr.id,
            qrNumber: qr.qr_number,
            passType,
            eventId: qr.event_id,
            eventName: qr.event_name,
            ...identity
          }
        };
      }
    }

    const diag = await diagnoseNotFound(connection, qrNumber, eventId, rawScan, extracted);
    await connection.query(
      `INSERT INTO verification_logs
       (event_id, qr_code_id, scanner_id, scanner_name, scan_result, scanned_token_hash, qr_number, pass_type, notes, ip_address, user_agent, scanned_at)
       VALUES (?, NULL, ?, ?, 'INVALID', ?, ?, ?, ?, ?, ?, ?)`,
      [
        diag.diagEventId,
        scannerId,
        scannerName,
        tokenHash,
        qrNumber ? qrNumber.slice(0, 30) : null,
        diag.scannedPassType,
        diag.reason.slice(0, 255),
        ipAddress,
        userAgent,
        nowIST
      ]
    );
    await connection.commit();

    return {
      success: false,
      result: 'INVALID',
      message: `Entry Denied: ${diag.userMessage}`,
      data: {
        qrNumber: qrNumber || null,
        passType: diag.scannedPassType,
        eventId: diag.diagEventId,
        eventName: diag.diagEventName,
        reason: diag.reason
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
