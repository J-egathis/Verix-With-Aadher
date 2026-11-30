import bcrypt from 'bcryptjs';
import pool from '../config/database.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { isScannerOnline, markScannerOffline } from '../utils/sessionTracker.js';
import { validateStrongPassword } from '../utils/passwordValidator.js';

let plainPwdEnsured = false;
const ensurePlainPasswordColumn = async () => {
  if (plainPwdEnsured) return;
  try {
    const [cols] = await pool.query("SHOW COLUMNS FROM users LIKE 'plain_password'");
    if (cols.length === 0) {
      await pool.query(
        'ALTER TABLE users ADD COLUMN plain_password VARCHAR(100) NULL DEFAULT NULL AFTER password_hash'
      );
    }
    plainPwdEnsured = true;
  } catch {}
};

/**
 * Get all scanner accounts with performance metrics and live login status
 * GET /api/users/scanners
 */
export const getScanners = async (req, res) => {
  try {
    await ensurePlainPasswordColumn();
    const [rows] = await pool.query(
      `SELECT 
        u.id, u.username, u.email, u.full_name, u.role, u.is_active, u.active_session_id, u.created_at,
        u.plain_password,
        COUNT(vl.id) AS total_scans,
        COUNT(CASE WHEN vl.scan_result = 'VERIFIED' THEN 1 END) AS verified_scans,
        COUNT(CASE WHEN vl.scan_result = 'VERIFIED' AND (vl.pass_type = 'GOLDEN' OR vl.qr_number LIKE 'BRASS-%' OR vl.qr_number LIKE 'GOLD-%') THEN 1 END) AS golden_verified_scans,
        COUNT(CASE WHEN vl.scan_result = 'VERIFIED' AND (vl.qr_number IS NULL OR (vl.pass_type != 'GOLDEN' AND vl.qr_number NOT LIKE 'BRASS-%' AND vl.qr_number NOT LIKE 'GOLD-%')) THEN 1 END) AS normal_verified_scans,
        COUNT(CASE WHEN vl.scan_result = 'ALREADY_USED' THEN 1 END) AS duplicate_scans,
        MAX(vl.scanned_at) AS last_scan_at
       FROM users u
       LEFT JOIN verification_logs vl ON u.id = vl.scanner_id
       WHERE u.role = 'SCANNER'
       GROUP BY u.id
       ORDER BY u.id ASC`
    );

    const enriched = rows.map((r) => {
      const hasLiveSession =
        Boolean(r.is_active) && Boolean(r.active_session_id) && isScannerOnline(r.id);
      const { active_session_id, ...safeRow } = r;
      return {
        ...safeRow,
        plain_password: r.plain_password || '••••••••',
        has_session_token: Boolean(active_session_id),
        is_logged_in: hasLiveSession
      };
    });

    return successResponse(res, enriched, 'Scanners retrieved successfully');
  } catch (error) {
    console.error('Get scanners error:', error);
    return errorResponse(res, 'Failed to fetch scanner accounts', 500);
  }
};

/**
 * Create a new scanner account (Admin only)
 * POST /api/users/scanners
 */
export const createScanner = async (req, res) => {
  try {
    await ensurePlainPasswordColumn();
    const { username, email, password, full_name } = req.body;

    if (!username || !email || !password || !full_name) {
      return errorResponse(res, 'Username, email, password, and full name are required', 400);
    }

    const pwdCheck = validateStrongPassword(password);
    if (!pwdCheck.valid) {
      return errorResponse(res, pwdCheck.message, 400);
    }

    // Check if username or email already exists
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1',
      [username.trim().toLowerCase(), email.trim().toLowerCase()]
    );

    if (existing.length > 0) {
      return errorResponse(res, 'Username or email already in use', 400);
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const [result] = await pool.query(
      `INSERT INTO users (username, email, password_hash, plain_password, role, full_name, is_active)
       VALUES (?, ?, ?, ?, 'SCANNER', ?, TRUE)`,
      [username.trim(), email.trim().toLowerCase(), passwordHash, password, full_name.trim()]
    );

    const [created] = await pool.query(
      'SELECT id, username, email, full_name, role, is_active, plain_password, created_at FROM users WHERE id = ?',
      [result.insertId]
    );

    return successResponse(res, created[0], 'Scanner account created successfully', 201);
  } catch (error) {
    console.error('Create scanner error:', error);
    return errorResponse(res, 'Failed to create scanner account', 500);
  }
};

/**
 * Toggle Scanner active status (Strictly restricted to SCANNER role)
 * PATCH /api/users/scanners/:id/status
 */
export const toggleScannerStatus = async (req, res) => {
  try {
    const scannerId = parseInt(req.params.id, 10);
    const { isActive } = req.body;

    const [rows] = await pool.query(
      "SELECT id, role FROM users WHERE id = ? AND role = 'SCANNER'",
      [scannerId]
    );
    if (rows.length === 0) {
      return errorResponse(res, 'Scanner account not found', 404);
    }

    if (Boolean(isActive)) {
      await pool.query("UPDATE users SET is_active = TRUE WHERE id = ? AND role = 'SCANNER'", [
        scannerId
      ]);
    } else {
      await pool.query(
        "UPDATE users SET is_active = FALSE, active_session_id = NULL WHERE id = ? AND role = 'SCANNER'",
        [scannerId]
      );
      markScannerOffline(scannerId);
    }

    return successResponse(
      res,
      { id: scannerId, is_active: Boolean(isActive) },
      'Scanner status updated'
    );
  } catch (error) {
    console.error('Toggle status error:', error);
    return errorResponse(res, 'Failed to update scanner status', 500);
  }
};

/**
 * Reset Scanner Password (Strictly restricted to SCANNER role)
 * POST /api/users/scanners/:id/reset-password
 */
export const resetScannerPassword = async (req, res) => {
  try {
    await ensurePlainPasswordColumn();
    const scannerId = parseInt(req.params.id, 10);
    const { newPassword } = req.body;

    const pwdCheck = validateStrongPassword(newPassword);
    if (!pwdCheck.valid) {
      return errorResponse(res, pwdCheck.message, 400);
    }

    const [rows] = await pool.query(
      "SELECT id FROM users WHERE id = ? AND role = 'SCANNER'",
      [scannerId]
    );
    if (rows.length === 0) {
      return errorResponse(res, 'Scanner account not found', 404);
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Resetting password also terminates any active device session immediately
    await pool.query(
      "UPDATE users SET password_hash = ?, plain_password = ?, active_session_id = NULL WHERE id = ? AND role = 'SCANNER'",
      [passwordHash, newPassword, scannerId]
    );
    markScannerOffline(scannerId);

    return successResponse(
      res,
      { id: scannerId, plain_password: newPassword },
      'Password reset successfully'
    );
  } catch (error) {
    console.error('Reset password error:', error);
    return errorResponse(res, 'Failed to reset password', 500);
  }
};

/**
 * Force Logout / Kick Out Active Scanner Device Session (Option B)
 * POST /api/users/scanners/:id/kick
 */
export const kickScannerSession = async (req, res) => {
  try {
    const scannerId = parseInt(req.params.id, 10);
    const [rows] = await pool.query(
      "SELECT id, full_name FROM users WHERE id = ? AND role = 'SCANNER'",
      [scannerId]
    );
    if (rows.length === 0) {
      return errorResponse(res, 'Scanner account not found', 404);
    }

    await pool.query(
      "UPDATE users SET active_session_id = NULL WHERE id = ? AND role = 'SCANNER'",
      [scannerId]
    );
    markScannerOffline(scannerId);

    return successResponse(
      res,
      { id: scannerId, kicked: true },
      `Active session for ${rows[0].full_name} has been terminated immediately.`
    );
  } catch (error) {
    console.error('Kick scanner error:', error);
    return errorResponse(res, 'Failed to terminate scanner session', 500);
  }
};

/**
 * Delete Scanner Account
 * DELETE /api/users/scanners/:id
 */
export const deleteScanner = async (req, res) => {
  try {
    const scannerId = parseInt(req.params.id, 10);
    markScannerOffline(scannerId);

    const [scRows] = await pool.query(
      "SELECT id, full_name FROM users WHERE id = ? AND role = 'SCANNER'",
      [scannerId]
    );
    if (scRows.length === 0) {
      return errorResponse(res, 'Scanner account not found', 404);
    }

    const officerName = scRows[0].full_name;

    await pool.query('SET FOREIGN_KEY_CHECKS = 0');
    await pool.query('ALTER TABLE verification_logs MODIFY COLUMN scanner_id INT NULL');
    await pool.query(
      'UPDATE verification_logs SET scanner_name = COALESCE(scanner_name, ?), scanner_id = NULL WHERE scanner_id = ?',
      [officerName, scannerId]
    );
    await pool.query('UPDATE qr_codes SET verified_by = NULL WHERE verified_by = ?', [scannerId]);
    await pool.query("DELETE FROM users WHERE id = ? AND role = 'SCANNER'", [scannerId]);
    await pool.query('SET FOREIGN_KEY_CHECKS = 1');

    return successResponse(res, { id: scannerId }, 'Scanner account deleted successfully');
  } catch (error) {
    try {
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {}
    console.error('Delete scanner error:', error);
    return errorResponse(res, 'Failed to delete scanner account', 500);
  }
};
