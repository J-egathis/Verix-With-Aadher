import rateLimit from 'express-rate-limit';

export const globalLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute window
  max: 1200, // Supports real-time polling + multi-scanner traffic while blocking flood attacks
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP. Please try again shortly.'
  }
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15-minute lockout window
  max: 5, // Block IP for 15 minutes after 5 failed login attempts
  skipSuccessfulRequests: true, // Valid logins do not consume failed-attempt quota
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many failed login attempts. Access from this IP is blocked for 15 minutes.'
  }
});

export const verifyLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Verification rate limit exceeded. Please wait a moment.'
  }
});

export const downloadLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many export download requests. Please wait a minute.'
  }
});
