import pool from '../config/database.js';
import { errorResponse } from '../utils/response.js';
import { verifyAuthToken } from '../utils/jwtConfig.js';

const extractBearerOrCustomToken = (req) => {
  // 1. Proxy-safe custom header (never stripped by Apache / LiteSpeed / Hostinger reverse proxies)
  const customHeader = req.headers['x-verix-auth-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    const raw = customHeader.trim();
    return raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
  }

  // 2. Standard Authorization or X-Forwarded-Authorization header
  const authHeader =
    req.headers.authorization ||
    req.headers['x-forwarded-authorization'] ||
    req.headers['http_authorization'] ||
    '';

  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  return '';
};

export const authenticate = async (req, res, next) => {
  try {
    const token = extractBearerOrCustomToken(req);
    if (!token) {
      return errorResponse(res, 'Please sign in to continue.', 401);
    }

    // Strict cryptographic JWT verification ONLY (HS256)
    const decoded = verifyAuthToken(token);

    if (!decoded || !decoded.id || !decoded.sid) {
      return errorResponse(res, 'Session updated. Please sign in again.', 401);
    }

    // Fetch live user record + active_session_id for Single-Device & Instant Kick-Out enforcement
    let [rows] = await pool.query(
      'SELECT id, username, email, role, full_name, is_active, active_session_id FROM users WHERE id = ? LIMIT 1',
      [decoded.id]
    );

    // Guard against legacy ID reassignment (e.g., if id=1 was migrated from MSVERIX to Admin)
    if (
      decoded.username &&
      (rows.length === 0 ||
        String(rows[0].username || '').trim().toLowerCase() !==
          String(decoded.username).trim().toLowerCase())
    ) {
      const [byUsername] = await pool.query(
        'SELECT id, username, email, role, full_name, is_active, active_session_id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
        [String(decoded.username).trim()]
      );
      if (byUsername.length === 0) {
        return errorResponse(res, 'Session updated. Please sign Out and sign in again.', 401);
      }
      // Adopt active session if this token belonged to MSVERIX before account migration
      if (!byUsername[0].active_session_id && rows[0]?.active_session_id === decoded.sid) {
        await pool.query('UPDATE users SET active_session_id = ? WHERE id = ?', [
          decoded.sid,
          byUsername[0].id
        ]);
        await pool.query('UPDATE users SET active_session_id = NULL WHERE id = ?', [rows[0].id]);
        byUsername[0].active_session_id = decoded.sid;
      }
      rows = byUsername;
    }

    if (rows.length === 0) {
      return errorResponse(res, 'User account no longer exists', 401);
    }

    const user = rows[0];
    if (!user.is_active) {
      return errorResponse(
        res,
        'User account has been deactivated. Please contact an administrator.',
        403
      );
    }

    // Self-heal Super Admin role if MSVERIX ever had legacy 'ADMIN' role in DB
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
      } catch {
        // Ignore DDL warning if restricted, still grant SUPER_ADMIN in-memory for verified MSVERIX
      }
      user.role = 'SUPER_ADMIN';
    }

    // Option B: Single-Device Lock & Instant Admin Kick-Out check
    if (!user.active_session_id || user.active_session_id !== decoded.sid) {
      return errorResponse(
        res,
        'Session ended: Account logged in on another device or disconnected by Administrator.',
        401
      );
    }

    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      full_name: user.full_name,
      is_active: user.is_active
    };
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return errorResponse(res, 'Session expired. Please log in again.', 401);
    }
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return errorResponse(res, 'Invalid authentication token. Please sign in again.', 401);
    }
    return errorResponse(res, 'Authentication failed', 500);
  }
};
