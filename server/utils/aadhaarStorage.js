import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const aadhaarStorageDir = path.resolve(__dirname, '../storage/aadhaar');

if (!fs.existsSync(aadhaarStorageDir)) {
  fs.mkdirSync(aadhaarStorageDir, { recursive: true });
}

const MAX_PHOTO_BYTES = 3 * 1024 * 1024; // 3 MB per image

const ALLOWED_MIME_EXT = {
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/webp': { ext: 'webp', mime: 'image/webp' }
};

/**
 * Verify image magic bytes so arbitrary non-image payloads cannot be stored
 */
const matchesImageMagicBytes = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return false;
};

/**
 * Decode a base64 Data URL and store it securely inside server/storage/aadhaar/event_<id>/
 * Returns the relative storage path (forward slashes) to save in MySQL.
 */
export const saveAadhaarPhotoDataUrl = ({ dataUrl, eventId, qrId, kind }) => {
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new Error(`${kind} photo is required.`);
  }

  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) {
    throw new Error(`Invalid ${kind} image format. Only JPEG, PNG, or WebP images are supported.`);
  }

  const mimeKey = match[1].toLowerCase();
  if (!ALLOWED_MIME_EXT[mimeKey]) {
    throw new Error(`Unsupported ${kind} image type.`);
  }

  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) {
    throw new Error(`${kind} photo data is empty.`);
  }
  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new Error(`${kind} photo exceeds 3 MB limit. Please capture or upload a smaller image.`);
  }

  const detectedExt = matchesImageMagicBytes(buffer);
  if (!detectedExt) {
    throw new Error(`Uploaded ${kind} file is not a valid JPEG, PNG, or WebP image.`);
  }

  const safeEventId = parseInt(eventId, 10) || 0;
  const safeQrId = parseInt(qrId, 10) || 0;
  const safeKind = kind === 'selfie' ? 'selfie' : 'aadhaar';

  const eventDirName = `event_${safeEventId}`;
  const eventDirAbs = path.join(aadhaarStorageDir, eventDirName);
  if (!fs.existsSync(eventDirAbs)) {
    fs.mkdirSync(eventDirAbs, { recursive: true });
  }

  const rand = crypto.randomBytes(6).toString('hex');
  const fileName = `qr_${safeQrId}_${safeKind}_${Date.now()}_${rand}.${detectedExt}`;
  const relPath = `${eventDirName}/${fileName}`;
  const absPath = resolveSafePhotoPath(relPath);

  fs.writeFileSync(absPath, buffer);
  return relPath;
};

/**
 * Safely resolve a stored relative photo path strictly inside aadhaarStorageDir
 */
export const resolveSafePhotoPath = (relPath) => {
  if (!relPath || typeof relPath !== 'string') return null;
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(aadhaarStorageDir, cleaned);
  if (!resolved.startsWith(aadhaarStorageDir + path.sep)) {
    return null;
  }
  return resolved;
};

/**
 * Delete a stored Aadhaar/Selfie photo file safely
 */
export const deleteAadhaarPhotoFile = (relPath) => {
  try {
    const abs = resolveSafePhotoPath(relPath);
    if (abs && fs.existsSync(abs)) {
      fs.unlinkSync(abs);
    }
  } catch {
    // Ignore missing file errors
  }
};

/**
 * Determine Content-Type from stored filename extension
 */
export const getPhotoContentType = (filePath) => {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
};
