import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { extractClientIp } from './networkGuard.js';

/**
 * Stage 2 (Option A): Secret Security Gate PIN Shield
 * Blocks all API access (including /api/auth/login) until the caller proves knowledge
 * of SECURITY_GATE_PIN and presents a valid HS256-signed X-Verix-Gate-Token header.
 */

const GATE_MAX_ATTEMPTS = 5;
const GATE_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const gateFailedAttempts = new Map();

export const isSecurityGateEnabled = () => {
  const pin = process.env.SECURITY_GATE_PIN?.trim();
  return Boolean(pin && pin.length >= 4 && pin !== 'Set_Secret_Gate_PIN_Here');
};

export const verifyConstantTimePin = (submittedPin) => {
  const configuredPin = process.env.SECURITY_GATE_PIN?.trim();
  if (!configuredPin || !submittedPin || typeof submittedPin !== 'string') {
    return false;
  }
  const hashA = crypto.createHash('sha256').update(submittedPin.trim()).digest();
  const hashB = crypto.createHash('sha256').update(configuredPin).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

export const signGateToken = () => {
  return jwt.sign(
    {
      purpose: 'SECURITY_GATE',
      nonce: crypto.randomBytes(12).toString('hex')
    },
    getJwtSecret(),
    {
      algorithm: 'HS256'
    }
  );
};

export const isValidGateToken = (token) => {
  if (!token || typeof token !== 'string') return false;
  try {
    const decoded = jwt.verify(token.trim(), getJwtSecret(), { algorithms: ['HS256'] });
    return decoded?.purpose === 'SECURITY_GATE';
  } catch {
    return false;
  }
};

export const checkGateLockout = (ip) => {
  const entry = gateFailedAttempts.get(ip);
  if (!entry) return null;
  const now = Date.now();
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return Math.max(1, Math.ceil((entry.lockedUntil - now) / 60000));
  }
  if (now - entry.firstFailedAt > GATE_LOCKOUT_MS) {
    gateFailedAttempts.delete(ip);
  }
  return null;
};

export const recordGateFailure = (ip) => {
  const now = Date.now();
  const existing = gateFailedAttempts.get(ip);
  if (!existing || now - existing.firstFailedAt > GATE_LOCKOUT_MS) {
    gateFailedAttempts.set(ip, { count: 1, firstFailedAt: now, lockedUntil: null });
    return 1;
  }
  existing.count += 1;
  if (existing.count >= GATE_MAX_ATTEMPTS) {
    existing.lockedUntil = now + GATE_LOCKOUT_MS;
  }
  gateFailedAttempts.set(ip, existing);
  return existing.count;
};

export const clearGateFailures = (ip) => {
  gateFailedAttempts.delete(ip);
};

export const requireSecurityGate = (req, res, next) => {
  if (!isSecurityGateEnabled()) {
    return next();
  }

  // Public gate handshake endpoints only
  if (
    req.path === '/health' ||
    req.path === '/auth/verify-gate' ||
    req.path === '/auth/gate-status'
  ) {
    return next();
  }

  const gateToken = req.headers['x-verix-gate-token'];
  if (!isValidGateToken(gateToken)) {
    return res.status(403).json({
      success: false,
      code: 'GATE_LOCKED',
      message: 'Restricted System: Secret Security Gate PIN verification required.'
    });
  }

  return next();
};

export const handleVerifyGatePin = (req, res) => {
  if (!isSecurityGateEnabled()) {
    return res.json({
      success: true,
      data: { unlocked: true, gateToken: signGateToken() }
    });
  }

  const clientIp = extractClientIp(req);
  const lockedMinutes = checkGateLockout(clientIp);
  if (lockedMinutes) {
    return res.status(429).json({
      success: false,
      message: `Too many invalid Gate PIN attempts. Blocked for ${lockedMinutes} minute(s).`
    });
  }

  const { pin } = req.body || {};
  if (!verifyConstantTimePin(pin)) {
    const count = recordGateFailure(clientIp);
    if (count >= GATE_MAX_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        message: 'Too many invalid Gate PIN attempts. Access blocked for 15 minutes.'
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Invalid Security Access Key / PIN.'
    });
  }

  clearGateFailures(clientIp);
  const gateToken = signGateToken();
  return res.json({
    success: true,
    message: 'Security Gate unlocked.',
    data: {
      unlocked: true,
      gateToken
    }
  });
};

export const handleGetGateStatus = (req, res) => {
  if (!isSecurityGateEnabled()) {
    return res.json({
      success: true,
      data: {
        gateEnabled: false,
        unlocked: true,
        networkMode: (process.env.NETWORK_ACCESS_MODE || 'GATE_PROTECTED').toUpperCase()
      }
    });
  }

  const gateToken = req.headers['x-verix-gate-token'];
  const unlocked = isValidGateToken(gateToken);
  return res.json({
    success: true,
    data: {
      gateEnabled: true,
      unlocked,
      networkMode: (process.env.NETWORK_ACCESS_MODE || 'GATE_PROTECTED').toUpperCase()
    }
  });
};
