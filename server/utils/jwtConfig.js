import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// Ephemeral fallback secret generated once per process ONLY if JWT_SECRET is missing/weak in .env.
let runtimeFallbackSecret = null;

export const getJwtSecret = () => {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (
    envSecret &&
    envSecret.length >= 32 &&
    envSecret !== 'verix_default_jwt_secret' &&
    envSecret !== 'replace_with_a_secure_random_string_in_production'
  ) {
    return envSecret;
  }

  if (!runtimeFallbackSecret) {
    runtimeFallbackSecret = crypto.randomBytes(64).toString('hex');
    console.warn(
      '[SECURITY WARNING] Strong JWT_SECRET (>=32 chars) not found in .env. Using a random per-boot secret.'
    );
  }
  return runtimeFallbackSecret;
};

// Full-time active session: no time-based expiration (session stays active until explicit Logout or Admin Kick-Out)
export const signAuthToken = (payload) => {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256'
  });
};

export const verifyAuthToken = (token) => {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256']
  });
};
