import QRCode from 'qrcode';
import bcrypt from 'bcryptjs';
import pool from '../config/database.js';
import { generateSecureToken, hashToken, createQRPayload } from '../utils/crypto.js';
import { validateStrongPassword } from '../utils/passwordValidator.js';

/**
 * Generate QR Data URL for a given payload
 */
export const generateQRCodeDataURL = async (payload, options = {}) => {
  return await QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'H',
    type: 'image/png',
    margin: 2,
    width: options.width || 300,
    color: {
      dark: '#101B2A',
      light: '#FFFFFF'
    }
  });
};

/**
 * Generate QR PNG Buffer for a given payload
 */
export const generateQRCodeBuffer = async (payload, options = {}) => {
  return await QRCode.toBuffer(payload, {
    errorCorrectionLevel: 'H',
    type: 'image/png',
    margin: 2,
    width: options.width || 300,
    color: {
      dark: '#101B2A',
      light: '#FFFFFF'
    }
  });
};

/**
 * Automatically upgrade MySQL schema with pass_type, scanner_name, nullable scanner_id, and composite indexes
 */
export const ensureDatabaseUpgrades = async () => {
  const conn = await pool.getConnection();
  const safeQuery = async (sql, params = []) => {
    try {
      return await conn.query(sql, params);
    } catch (e) {
      console.warn('DB upgrade step warning:', e.message);
      return [[]];
    }
  };

  try {
    await safeQuery('SET FOREIGN_KEY_CHECKS = 0');

    // A. CRITICAL FIRST: Ensure users table has plain_password, active_session_id, and SUPER_ADMIN role
    const [userPwdCols] = await safeQuery("SHOW COLUMNS FROM users LIKE 'plain_password'");
    if (userPwdCols.length === 0) {
      await safeQuery(
        'ALTER TABLE users ADD COLUMN plain_password VARCHAR(100) NULL DEFAULT NULL AFTER password_hash'
      );
    } else {
      await safeQuery(
        'ALTER TABLE users MODIFY COLUMN plain_password VARCHAR(100) NULL DEFAULT NULL'
      );
    }

    const [sessionCols] = await safeQuery("SHOW COLUMNS FROM users LIKE 'active_session_id'");
    if (sessionCols.length === 0) {
      await safeQuery(
        'ALTER TABLE users ADD COLUMN active_session_id VARCHAR(64) NULL DEFAULT NULL AFTER is_active'
      );
    }

    await safeQuery(
      "ALTER TABLE users MODIFY COLUMN role ENUM('SUPER_ADMIN', 'ADMIN', 'SCANNER') NOT NULL DEFAULT 'SCANNER'"
    );
    await safeQuery(
      "UPDATE users SET plain_password = NULL WHERE role IN ('ADMIN', 'SUPER_ADMIN')"
    );

    // 1. Add pass_type column to qr_codes if missing & migrate legacy QR-/GOLD- prefixes to SILVER-/BRASS-
    const [qrCols] = await safeQuery("SHOW COLUMNS FROM qr_codes LIKE 'pass_type'");
    if (qrCols.length === 0) {
      await safeQuery(
        "ALTER TABLE qr_codes ADD COLUMN pass_type ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL' AFTER qr_number"
      );
    }

    // Migrate legacy QR-xxxx -> SILVER-xxxx (4+ digits) & GOLD-xxxx -> BRASS-xxx (3+ digits)
    await safeQuery(`
      UPDATE qr_codes
      SET qr_number = CONCAT(
        'SILVER-',
        CASE
          WHEN CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) < 10000
            THEN LPAD(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED), 4, '0')
          ELSE CAST(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) AS CHAR)
        END
      )
      WHERE qr_number LIKE 'QR-%'
    `);
    await safeQuery(`
      UPDATE qr_codes
      SET qr_number = CONCAT(
        'BRASS-',
        CASE
          WHEN CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) < 1000
            THEN LPAD(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED), 3, '0')
          ELSE CAST(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) AS CHAR)
        END
      )
      WHERE qr_number LIKE 'GOLD-%'
    `);
    await safeQuery(
      "UPDATE qr_codes SET pass_type = CASE WHEN qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END"
    );

    // 2. Add composite index idx_qr_event_passtype_status on qr_codes if missing
    const [qrIdx] = await safeQuery("SHOW INDEX FROM qr_codes WHERE Key_name = 'idx_qr_event_passtype_status'");
    if (qrIdx.length === 0) {
      await safeQuery(
        'ALTER TABLE qr_codes ADD INDEX idx_qr_event_passtype_status (event_id, pass_type, status)'
      );
    }

    // 3. Make verification_logs.scanner_id NULLABLE so deleting a scanner never fails or deletes audit history
    await safeQuery('ALTER TABLE verification_logs MODIFY COLUMN scanner_id INT NULL');

    // 4. Add pass_type and scanner_name columns to verification_logs if missing & migrate QR-/GOLD- logs
    const [logPassCols] = await safeQuery("SHOW COLUMNS FROM verification_logs LIKE 'pass_type'");
    if (logPassCols.length === 0) {
      await safeQuery(
        "ALTER TABLE verification_logs ADD COLUMN pass_type ENUM('NORMAL', 'GOLDEN') NOT NULL DEFAULT 'NORMAL' AFTER qr_number"
      );
    }
    await safeQuery(`
      UPDATE verification_logs
      SET qr_number = CONCAT(
        'SILVER-',
        CASE
          WHEN CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) < 10000
            THEN LPAD(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED), 4, '0')
          ELSE CAST(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) AS CHAR)
        END
      )
      WHERE qr_number LIKE 'QR-%'
    `);
    await safeQuery(`
      UPDATE verification_logs
      SET qr_number = CONCAT(
        'BRASS-',
        CASE
          WHEN CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) < 1000
            THEN LPAD(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED), 3, '0')
          ELSE CAST(CAST(SUBSTRING_INDEX(qr_number, '-', -1) AS UNSIGNED) AS CHAR)
        END
      )
      WHERE qr_number LIKE 'GOLD-%'
    `);
    await safeQuery(
      "UPDATE verification_logs SET pass_type = CASE WHEN qr_number LIKE 'BRASS-%' OR qr_number LIKE 'GOLD-%' THEN 'GOLDEN' ELSE 'NORMAL' END"
    );

    const [logScannerCols] = await safeQuery("SHOW COLUMNS FROM verification_logs LIKE 'scanner_name'");
    if (logScannerCols.length === 0) {
      await safeQuery(
        'ALTER TABLE verification_logs ADD COLUMN scanner_name VARCHAR(100) NULL AFTER scanner_id'
      );
    }
    await safeQuery(
      `UPDATE verification_logs vl
       JOIN users u ON vl.scanner_id = u.id
       SET vl.scanner_name = u.full_name
       WHERE vl.scanner_name IS NULL`
    );

    // 5. Add composite index idx_logs_event_result_qr on verification_logs if missing
    const [logIdx] = await safeQuery(
      "SHOW INDEX FROM verification_logs WHERE Key_name = 'idx_logs_event_result_qr'"
    );
    if (logIdx.length === 0) {
      await safeQuery(
        'ALTER TABLE verification_logs ADD INDEX idx_logs_event_result_qr (event_id, scan_result, qr_number)'
      );
    }

    // 6. Add Aadhaar gate policy column to events table if missing (1 = Strict Block Unlinked, 0 = Allow with Warning)
    const [evAadhaarCol] = await safeQuery("SHOW COLUMNS FROM events LIKE 'require_aadhaar'");
    if (evAadhaarCol.length === 0) {
      await safeQuery(
        'ALTER TABLE events ADD COLUMN require_aadhaar BOOLEAN NOT NULL DEFAULT TRUE AFTER status'
      );
    }

    // 7. Add Aadhaar + Live Selfie binding columns & unique per-event Aadhaar index on qr_codes
    const qrAadhaarColumns = [
      ['holder_name', 'VARCHAR(120) NULL DEFAULT NULL AFTER status'],
      ['aadhaar_encrypted', 'VARCHAR(255) NULL DEFAULT NULL AFTER holder_name'],
      ['aadhaar_masked', 'VARCHAR(20) NULL DEFAULT NULL AFTER aadhaar_encrypted'],
      ['aadhaar_hash', 'CHAR(64) NULL DEFAULT NULL AFTER aadhaar_masked'],
      ['aadhaar_photo_path', 'VARCHAR(255) NULL DEFAULT NULL AFTER aadhaar_hash'],
      ['selfie_photo_path', 'VARCHAR(255) NULL DEFAULT NULL AFTER aadhaar_photo_path'],
      ['aadhaar_bound_at', 'DATETIME NULL DEFAULT NULL AFTER selfie_photo_path'],
      ['aadhaar_bound_by', 'INT NULL DEFAULT NULL AFTER aadhaar_bound_at']
    ];
    for (const [colName, colDef] of qrAadhaarColumns) {
      const [colCheck] = await safeQuery(`SHOW COLUMNS FROM qr_codes LIKE '${colName}'`);
      if (colCheck.length === 0) {
        await safeQuery(`ALTER TABLE qr_codes ADD COLUMN ${colName} ${colDef}`);
      }
    }

    const [aadhaarUqIdx] = await safeQuery(
      "SHOW INDEX FROM qr_codes WHERE Key_name = 'uq_event_aadhaar_hash'"
    );
    if (aadhaarUqIdx.length === 0) {
      await safeQuery(
        'ALTER TABLE qr_codes ADD UNIQUE KEY uq_event_aadhaar_hash (event_id, aadhaar_hash)'
      );
    }

    // 8. Upgrade verification_logs for 2-step Aadhaar verification (ID_MISMATCH, AADHAAR_UNLINKED, holder_name, aadhaar_masked)
    await safeQuery(
      "ALTER TABLE verification_logs MODIFY COLUMN scan_result ENUM('VERIFIED', 'ALREADY_USED', 'INVALID', 'REVOKED', 'ID_MISMATCH', 'AADHAAR_UNLINKED') NOT NULL"
    );
    const [logHolderCol] = await safeQuery("SHOW COLUMNS FROM verification_logs LIKE 'holder_name'");
    if (logHolderCol.length === 0) {
      await safeQuery(
        'ALTER TABLE verification_logs ADD COLUMN holder_name VARCHAR(120) NULL DEFAULT NULL AFTER pass_type'
      );
    }
    const [logAadhaarCol] = await safeQuery(
      "SHOW COLUMNS FROM verification_logs LIKE 'aadhaar_masked'"
    );
    if (logAadhaarCol.length === 0) {
      await safeQuery(
        'ALTER TABLE verification_logs ADD COLUMN aadhaar_masked VARCHAR(20) NULL DEFAULT NULL AFTER holder_name'
      );
    }

    // 9. FIRST: Guarantee Super Admin ('MSVERIX') exists with role = 'SUPER_ADMIN' (never downgraded by legacy env)
    const envSuperUser = (process.env.SUPER_ADMIN_USERNAME || 'MSVERIX').trim();
    const envSuperAdminPwd = process.env.SUPER_ADMIN_PASSWORD?.trim();
    try {
      const [existingSuper] = await conn.query(
        "SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) OR role = 'SUPER_ADMIN' ORDER BY (LOWER(username) = LOWER(?)) DESC, id ASC LIMIT 1",
        [envSuperUser, envSuperUser]
      );

      if (existingSuper.length > 0) {
        await safeQuery(
          "UPDATE users SET email = CONCAT('legacy_', id, '@verix.com') WHERE LOWER(email) = 'superadmin@verix.com' AND id != ?",
          [existingSuper[0].id]
        );
      } else {
        await safeQuery(
          "UPDATE users SET email = CONCAT('legacy_', id, '@verix.com') WHERE LOWER(email) = 'superadmin@verix.com'"
        );
      }

      if (envSuperAdminPwd && validateStrongPassword(envSuperAdminPwd).valid) {
        const superAdminHash = await bcrypt.hash(envSuperAdminPwd, 12);
        if (existingSuper.length > 0) {
          const clearSession =
            existingSuper[0].username.toLowerCase() !== envSuperUser.toLowerCase();
          await conn.query(
            `UPDATE users
             SET username = ?,
                 email = 'superadmin@verix.com',
                 password_hash = ?,
                 plain_password = NULL,
                 role = 'SUPER_ADMIN',
                 full_name = 'Super Administrator',
                 is_active = TRUE,
                 active_session_id = CASE WHEN ? THEN NULL ELSE active_session_id END
             WHERE id = ?`,
            [envSuperUser, superAdminHash, clearSession ? 1 : 0, existingSuper[0].id]
          );
        } else {
          await conn.query(
            `INSERT INTO users (username, email, password_hash, plain_password, role, full_name, is_active)
             VALUES (?, 'superadmin@verix.com', ?, NULL, 'SUPER_ADMIN', 'Super Administrator', TRUE)`,
            [envSuperUser, superAdminHash]
          );
        }
      } else if (existingSuper.length > 0) {
        await conn.query(
          `UPDATE users
           SET username = ?,
               email = 'superadmin@verix.com',
               plain_password = NULL,
               role = 'SUPER_ADMIN',
               full_name = 'Super Administrator',
               is_active = TRUE
           WHERE id = ?`,
          [envSuperUser, existingSuper[0].id]
        );
      }
    } catch (superErr) {
      console.warn('Super Admin sync warning:', superErr.message);
    }

    // 10. SECOND: Apply Chief Admin ('Admin') credentials — strictly never touching Super Admin ('MSVERIX')
    const rawAdminUser = (process.env.ADMIN_USERNAME || 'Admin').trim();
    const envAdminUser =
      rawAdminUser.toLowerCase() === envSuperUser.toLowerCase() ? 'Admin' : rawAdminUser;
    const envAdminPwd = process.env.ADMIN_PASSWORD?.trim();
    if (envAdminPwd && validateStrongPassword(envAdminPwd).valid) {
      try {
        const adminHash = await bcrypt.hash(envAdminPwd, 12);
        const [existingAdmin] = await conn.query(
          `SELECT id, username FROM users
           WHERE (LOWER(username) = LOWER(?) OR role = 'ADMIN' OR LOWER(email) = 'admin@verix.com')
             AND LOWER(username) != LOWER(?)
             AND role != 'SUPER_ADMIN'
           ORDER BY (LOWER(username) = LOWER(?)) DESC, id ASC
           LIMIT 1`,
          [envAdminUser, envSuperUser, envAdminUser]
        );

        if (existingAdmin.length > 0) {
          const clearSession =
            existingAdmin[0].username.toLowerCase() !== envAdminUser.toLowerCase();
          await safeQuery(
            "UPDATE users SET email = CONCAT('legacy_', id, '@verix.com') WHERE LOWER(email) = 'admin@verix.com' AND id != ?",
            [existingAdmin[0].id]
          );
          await conn.query(
            `UPDATE users
             SET username = ?,
                 email = 'admin@verix.com',
                 password_hash = ?,
                 plain_password = NULL,
                 role = 'ADMIN',
                 full_name = 'Chief Administrator',
                 is_active = TRUE,
                 active_session_id = CASE WHEN ? THEN NULL ELSE active_session_id END
             WHERE id = ?`,
            [envAdminUser, adminHash, clearSession ? 1 : 0, existingAdmin[0].id]
          );
        } else {
          await safeQuery(
            "UPDATE users SET email = CONCAT('legacy_', id, '@verix.com') WHERE LOWER(email) = 'admin@verix.com' AND role != 'SUPER_ADMIN'"
          );
          await conn.query(
            `INSERT INTO users (username, email, password_hash, plain_password, role, full_name, is_active)
             VALUES (?, 'admin@verix.com', ?, NULL, 'ADMIN', 'Chief Administrator', TRUE)`,
            [envAdminUser, adminHash]
          );
        }
      } catch (adminErr) {
        console.warn('Chief Admin sync warning:', adminErr.message);
      }
    }

    // 11. THIRD: Apply Official Scanner ('Scanner') credentials — strictly never touching Super Admin or Chief Admin
    const envScannerUser = (process.env.SCANNER_USERNAME || 'Scanner').trim();
    const envScannerPwd = process.env.SCANNER_DEFAULT_PASSWORD?.trim();
    if (
      envScannerPwd &&
      validateStrongPassword(envScannerPwd).valid &&
      envScannerUser.toLowerCase() !== envSuperUser.toLowerCase() &&
      envScannerUser.toLowerCase() !== envAdminUser.toLowerCase()
    ) {
      try {
        const scannerHash = await bcrypt.hash(envScannerPwd, 12);
        const [existingScanner] = await conn.query(
          'SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
          [envScannerUser]
        );
        if (existingScanner.length > 0) {
          await conn.query(
            "UPDATE users SET username = ?, password_hash = ?, plain_password = ?, role = 'SCANNER', is_active = TRUE WHERE id = ?",
            [envScannerUser, scannerHash, envScannerPwd, existingScanner[0].id]
          );
        } else {
          await conn.query(
            `INSERT INTO users (username, email, password_hash, plain_password, role, full_name, is_active)
             VALUES (?, 'scanner@verix.com', ?, ?, 'SCANNER', 'Entrance Scanner Officer', TRUE)
             ON DUPLICATE KEY UPDATE
               username = VALUES(username),
               password_hash = VALUES(password_hash),
               plain_password = VALUES(plain_password),
               role = 'SCANNER',
               is_active = TRUE`,
            [envScannerUser, scannerHash, envScannerPwd]
          );
        }

        // Also upgrade any legacy weak scanner passwords still left in DB
        await conn.query(
          "UPDATE users SET password_hash = ?, plain_password = ? WHERE role = 'SCANNER' AND (plain_password IN ('Password123!', 'Verix#Scan@2026!Gate') OR plain_password IS NULL OR plain_password = '')",
          [scannerHash, envScannerPwd]
        );
      } catch (scannerErr) {
        console.warn('Scanner sync warning:', scannerErr.message);
      }
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } catch (err) {
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {}
    console.warn('Database auto-upgrade note:', err.message);
  } finally {
    conn.release();
  }
};

/**
 * Re-sequence qr_codes.id so IDs always start at 1, 2, 3, 4, 5... without gaps
 * and re-link verification_logs.qr_code_id so audit foreign keys remain intact.
 */
export const resequenceQRCodeIds = async (existingConn = null) => {
  const conn = existingConn || (await pool.getConnection());
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    const [countRows] = await conn.query(
      'SELECT COUNT(*) AS cnt, COALESCE(MIN(id), 0) AS minId, COALESCE(MAX(id), 0) AS maxId FROM qr_codes'
    );
    const cnt = Number(countRows[0]?.cnt) || 0;
    const minId = Number(countRows[0]?.minId) || 0;
    const maxId = Number(countRows[0]?.maxId) || 0;

    if (cnt === 0) {
      await conn.query('ALTER TABLE qr_codes AUTO_INCREMENT = 1');
    } else if (minId !== 1 || maxId !== cnt) {
      await conn.query('UPDATE verification_logs SET qr_code_id = NULL');
      await conn.query('SET @verix_qr_id = 0');
      await conn.query('UPDATE qr_codes SET id = (@verix_qr_id := @verix_qr_id + 1) ORDER BY id ASC');
      await conn.query(`ALTER TABLE qr_codes AUTO_INCREMENT = ${cnt + 1}`);
    } else {
      await conn.query(`ALTER TABLE qr_codes AUTO_INCREMENT = ${cnt + 1}`);
    }

    // Always re-link verification_logs.qr_code_id to the current qr_codes.id
    if (cnt > 0) {
      await conn.query(
        `UPDATE verification_logs vl
         JOIN qr_codes q ON vl.event_id = q.event_id AND vl.qr_number = q.qr_number
         SET vl.qr_code_id = q.id
         WHERE vl.qr_code_id IS NULL OR vl.qr_code_id != q.id`
      );
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    return cnt;
  } catch (err) {
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {}
    console.warn('Resequence QR IDs warning:', err.message);
    return 0;
  } finally {
    if (!existingConn) {
      conn.release();
    }
  }
};

/**
 * Bulk generate unique QR codes for an event
 * @param {number} eventId 
 * @param {number} quantity - Default 1000
 * @param {string} passType - 'NORMAL' or 'GOLDEN'
 * @returns {Promise<object>} Results summary
 */
export const generateBulkQRCodes = async (eventId, quantity = 1000, passType = 'NORMAL') => {
  const qty = Math.max(1, Math.min(parseInt(quantity, 10) || 1000, 10000));
  const normalizedType = String(passType || 'NORMAL').toUpperCase() === 'GOLDEN' ? 'GOLDEN' : 'NORMAL';
  const prefix = normalizedType === 'GOLDEN' ? 'BRASS' : 'SILVER';
  const legacyPrefix = normalizedType === 'GOLDEN' ? 'GOLD' : 'QR';
  const padLen = normalizedType === 'GOLDEN' ? 3 : 4;

  // Ensure existing qr_codes IDs are sequential (1, 2, 3...) and get current count
  const currentTotalCount = await resequenceQRCodeIds();

  // 1. Get current maximum QR number index for this event and pass type
  const [existingRows] = await pool.query(
    'SELECT qr_number FROM qr_codes WHERE event_id = ? AND (qr_number LIKE ? OR qr_number LIKE ?)',
    [eventId, `${prefix}-%`, `${legacyPrefix}-%`]
  );

  let maxNum = 0;
  for (const row of existingRows) {
    const match = String(row.qr_number || '').match(/\d+/);
    if (match) {
      const val = parseInt(match[0], 10);
      if (val > maxNum) maxNum = val;
    }
  }
  const startIndex = maxNum + 1;

  // 2. Prepare tokens and rows in memory with sequential IDs starting from 1 (or currentTotalCount + 1)
  const rowsToInsert = [];
  const generatedTokens = [];

  for (let i = 0; i < qty; i++) {
    const nextRowId = currentTotalCount + i + 1;
    const currentIndex = startIndex + i;
    const qrNumber = `${prefix}-${String(currentIndex).padStart(padLen, '0')}`;
    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);

    rowsToInsert.push([
      nextRowId,
      eventId,
      qrNumber,
      normalizedType,
      tokenHash,
      'UNUSED'
    ]);

    // Keep token for immediate generation if caller requests
    generatedTokens.push({
      qrNumber,
      passType: normalizedType,
      rawToken,
      tokenHash,
      payload: createQRPayload(eventId, qrNumber, rawToken, normalizedType)
    });
  }

  // 3. Batch insert into MySQL in chunks of 500 to ensure fast execution
  const connection = await pool.getConnection();
  const startTime = Date.now();

  try {
    await connection.beginTransaction();

    const chunkSize = 500;
    for (let i = 0; i < rowsToInsert.length; i += chunkSize) {
      const chunk = rowsToInsert.slice(i, i + chunkSize);
      await connection.query(
        'INSERT INTO qr_codes (id, event_id, qr_number, pass_type, token_hash, status) VALUES ?',
        [chunk]
      );
    }

    await connection.commit();
    const durationMs = Date.now() - startTime;

    return {
      success: true,
      eventId,
      passType: normalizedType,
      quantity: qty,
      startIndex,
      endIndex: startIndex + qty - 1,
      startNumber: `${prefix}-${String(startIndex).padStart(padLen, '0')}`,
      endNumber: `${prefix}-${String(startIndex + qty - 1).padStart(padLen, '0')}`,
      durationMs,
      generatedTokens // Available in memory for download session
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
