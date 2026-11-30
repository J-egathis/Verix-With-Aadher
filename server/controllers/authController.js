import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import pool from '../config/database.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { markScannerOnline, markScannerOffline } from '../utils/sessionTracker.js';
import { signAuthToken } from '../utils/jwtConfig.js';
import { extractClientIp } from '../middleware/networkGuard.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const failedLoginAttempts = new Map();

const checkBruteForceLock = (ip) => {
  const entry = failedLoginAttempts.get(ip);
  if (!entry) return null;
  const now = Date.now();
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const minsLeft = Math.max(1, Math.ceil((entry.lockedUntil - now) / 60000));
    return minsLeft;
  }
  if (now - entry.firstFailedAt > LOCKOUT_WINDOW_MS) {
    failedLoginAttempts.delete(ip);
  }
  return null;
};

const recordFailedAttempt = (ip) => {
  const now = Date.now();
  const existing = failedLoginAttempts.get(ip);
  if (!existing || now - existing.firstFailedAt > LOCKOUT_WINDOW_MS) {
    failedLoginAttempts.set(ip, { count: 1, firstFailedAt: now, lockedUntil: null });
    return 1;
  }
  existing.count += 1;
  if (existing.count >= MAX_FAILED_ATTEMPTS) {
    existing.lockedUntil = now + LOCKOUT_WINDOW_MS;
  }
  failedLoginAttempts.set(ip, existing);
  return existing.count;
};

const clearFailedAttempts = (ip) => {
  failedLoginAttempts.delete(ip);
};

// Dummy bcrypt hash used to equalize response timing when username does not exist
const DUMMY_BCRYPT_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';

/**
 * Login User (Super Admin, Admin, or Scanner) with Single-Device Session Lock
 * POST /api/auth/login
 */
export const login = async (req, res) => {
  try {
    const clientIp = extractClientIp(req);
    const lockedMinutes = checkBruteForceLock(clientIp);
    if (lockedMinutes) {
      return errorResponse(
        res,
        `Too many failed login attempts. Access blocked for ${lockedMinutes} minute(s).`,
        429
      );
    }

    const { loginIdentifier, password } = req.body;

    if (
      !loginIdentifier ||
      !password ||
      typeof loginIdentifier !== 'string' ||
      typeof password !== 'string'
    ) {
      return errorResponse(res, 'Please provide both username/email and password', 400);
    }

    const trimmedIdentifier = loginIdentifier.trim().toLowerCase();

    // Query user by username or email
    const [rows] = await pool.query(
      `SELECT id, username, email, password_hash, role, full_name, is_active 
       FROM users 
       WHERE LOWER(username) = ? OR LOWER(email) = ? 
       LIMIT 1`,
      [trimmedIdentifier, trimmedIdentifier]
    );

    if (rows.length === 0) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      const count = recordFailedAttempt(clientIp);
      if (count >= MAX_FAILED_ATTEMPTS) {
        return errorResponse(
          res,
          'Too many failed login attempts. Access from this IP is blocked for 15 minutes.',
          429
        );
      }
      return errorResponse(res, 'Invalid credentials. Access denied.', 401);
    }

    const user = rows[0];

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const count = recordFailedAttempt(clientIp);
      if (count >= MAX_FAILED_ATTEMPTS) {
        return errorResponse(
          res,
          'Too many failed login attempts. Access from this IP is blocked for 15 minutes.',
          429
        );
      }
      return errorResponse(res, 'Invalid credentials. Access denied.', 401);
    }

    if (!user.is_active) {
      return errorResponse(res, 'Account is disabled. Please contact administrator.', 403);
    }

    // Guarantee Super Admin ('MSVERIX') always authenticates with SUPER_ADMIN role
    const superAdminUsername = (process.env.SUPER_ADMIN_USERNAME || 'MSVERIX')
      .trim()
      .toLowerCase();
    if (
      String(user.username || '').trim().toLowerCase() === superAdminUsername &&
      user.role !== 'SUPER_ADMIN'
    ) {
      try {
        await pool.query(
          "ALTER TABLE users MODIFY COLUMN role ENUM('SUPER_ADMIN', 'ADMIN', 'SCANNER') NOT NULL DEFAULT 'SCANNER'"
        );
        await pool.query(
          "UPDATE users SET role = 'SUPER_ADMIN', full_name = 'Super Administrator' WHERE id = ?",
          [user.id]
        );
      } catch {}
      user.role = 'SUPER_ADMIN';
      user.full_name = 'Super Administrator';
    }

    clearFailedAttempts(clientIp);

    // Option B: Issue unique Single-Device session ID (automatically invalidates any previous device session!)
    const sessionId = crypto.randomBytes(24).toString('hex');
    await pool.query('UPDATE users SET active_session_id = ? WHERE id = ?', [sessionId, user.id]);

    // Generate cryptographically signed HS256 JWT bound to this single sessionId
    const token = signAuthToken({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      full_name: user.full_name,
      sid: sessionId
    });

    if (user.role === 'SCANNER') {
      markScannerOnline(user);
    }

    return successResponse(
      res,
      {
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          full_name: user.full_name
        }
      },
      'Login successful'
    );
  } catch (error) {
    console.error('Login error:', error);
    return errorResponse(res, 'Login failed due to server error', 500);
  }
};

/**
 * Get Current Authenticated User Profile
 * GET /api/auth/me
 */
export const getMe = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    return successResponse(res, { user: req.user }, 'User profile retrieved');
  } catch (error) {
    return errorResponse(res, 'Failed to fetch user profile', 500);
  }
};

/**
 * Logout User (Revokes server-side session ID & marks scanner offline immediately)
 * POST /api/auth/logout
 */
export const logout = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (userId) {
      await pool.query('UPDATE users SET active_session_id = NULL WHERE id = ?', [userId]);
      markScannerOffline(userId);
    }
    return successResponse(res, { loggedOut: true }, 'Logged out successfully');
  } catch (error) {
    return errorResponse(res, 'Logout failed', 500);
  }
};

/**
 * Scanner Session Heartbeat
 * POST /api/auth/heartbeat
 */
export const heartbeat = async (req, res) => {
  try {
    if (req.user?.role === 'SCANNER') {
      markScannerOnline(req.user);
    }
    return successResponse(res, { active: true }, 'Heartbeat recorded');
  } catch (error) {
    return errorResponse(res, 'Heartbeat failed', 500);
  }
};
