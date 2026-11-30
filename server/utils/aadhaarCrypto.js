import crypto from 'crypto';
import { getJwtSecret } from './jwtConfig.js';

// Verhoeff algorithm tables used by UIDAI for 12-digit Aadhaar checksum validation
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

const VERHOEFF_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

/**
 * Strip spaces/hyphens and return raw digits
 */
export const normalizeAadhaarDigits = (raw) => {
  return String(raw || '').replace(/[\s-]+/g, '').trim();
};

/**
 * Verify Verhoeff checksum on numeric string
 */
export const verifyVerhoeff = (digits) => {
  if (!/^\d+$/.test(digits)) return false;
  let c = 0;
  const reversed = digits.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][reversed[i]]];
  }
  return c === 0;
};

/**
 * Compute Verhoeff check digit for an 11-digit prefix (useful for automated tests)
 */
export const generateVerhoeffCheckDigit = (prefix11) => {
  let c = 0;
  const reversed = String(prefix11).split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[(i + 1) % 8][reversed[i]]];
  }
  return VERHOEFF_INV[c];
};

/**
 * Validate 12-digit Indian Aadhaar number (UIDAI format + Verhoeff checksum)
 */
export const validateAadhaarNumber = (raw) => {
  const digits = normalizeAadhaarDigits(raw);
  if (!/^\d{12}$/.test(digits)) {
    return { valid: false, digits, message: 'Aadhaar number must be exactly 12 digits.' };
  }
  if (/^[01]/.test(digits)) {
    return { valid: false, digits, message: 'A valid Aadhaar number cannot start with 0 or 1.' };
  }
  if (/^(\d)\1{11}$/.test(digits)) {
    return { valid: false, digits, message: 'Invalid Aadhaar number pattern.' };
  }
  if (!verifyVerhoeff(digits)) {
    return {
      valid: false,
      digits,
      message: 'Invalid Aadhaar number (checksum verification failed). Please re-check all 12 digits.'
    };
  }
  return { valid: true, digits, message: 'Valid Aadhaar number.' };
};

/**
 * Format 12 digits as "1234 5678 9012"
 */
export const formatAadhaarNumber = (raw) => {
  const digits = normalizeAadhaarDigits(raw);
  if (digits.length !== 12) return digits;
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
};

/**
 * Mask 12 digits as "XXXX XXXX 9012"
 */
export const maskAadhaarNumber = (raw) => {
  const digits = normalizeAadhaarDigits(raw);
  if (digits.length < 4) return 'XXXX XXXX XXXX';
  return `XXXX XXXX ${digits.slice(-4)}`;
};

/**
 * Derive a 32-byte AES-256 key for Aadhaar encryption at rest
 */
const getAadhaarKey = () => {
  const baseSecret = process.env.AADHAAR_ENCRYPTION_KEY?.trim() || getJwtSecret();
  return crypto
    .createHash('sha256')
    .update(`MSVERIX_AADHAAR_AES256_V1:${baseSecret}`)
    .digest();
};

/**
 * Encrypt 12-digit Aadhaar using AES-256-GCM (authenticated encryption)
 */
export const encryptAadhaar = (rawDigits) => {
  const digits = normalizeAadhaarDigits(rawDigits);
  const key = getAadhaarKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(digits, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypt AES-256-GCM encrypted Aadhaar string back to 12 digits
 */
export const decryptAadhaar = (encryptedValue) => {
  if (!encryptedValue || typeof encryptedValue !== 'string') return null;
  const parts = encryptedValue.split(':');
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const key = getAadhaarKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
};

/**
 * Deterministic SHA-256 hash of normalized 12-digit Aadhaar (used for unique per-event constraint)
 */
export const hashAadhaar = (rawDigits) => {
  const digits = normalizeAadhaarDigits(rawDigits);
  const pepper = process.env.AADHAAR_HASH_PEPPER?.trim() || 'MSVERIX_AADHAAR_HASH_V1';
  return crypto.createHash('sha256').update(`${pepper}:${digits}`).digest('hex');
};
