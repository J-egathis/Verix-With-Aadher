import crypto from 'crypto';

/**
 * Generate cryptographically secure random 256-bit token
 * 32 bytes = 256 bits = 64 characters hex string
 */
export const generateSecureToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

/**
 * Compute SHA-256 hash of a token
 * Never store the raw token in database - only store this hash!
 */
export const hashToken = (token) => {
  if (!token || typeof token !== 'string') return '';
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
};

/**
 * Check if a pass number belongs to the VIP Golden / Brass series (BRASS-... or legacy GOLD-...)
 */
export const isGoldenPassNumber = (qrNumber) => {
  return /^(BRASS|GOLD)-/i.test(String(qrNumber || '').trim());
};

/**
 * Build the payload to encode in the QR code
 * Normal passes use SILVER-0001..., Golden passes use BRASS-001...
 */
export const createQRPayload = (eventId, qrNumber, token, passType = null) => {
  const resolvedType = passType || (isGoldenPassNumber(qrNumber) ? 'GOLDEN' : 'NORMAL');
  return JSON.stringify({
    sys: 'VERIX',
    eid: eventId,
    num: qrNumber,
    type: resolvedType,
    tok: token
  });
};

/**
 * Parse a scanned QR code text which could be:
 * 1. JSON string: {"sys":"VERIX", "eid":1, "num":"SILVER-0001", "type":"NORMAL", "tok":"..."}
 * 2. Formatted string: VERIX:<eid>:<num>:<tok>
 * 3. Direct raw token (64 hex characters) or pass number (SILVER-0004 / BRASS-004)
 */
export const extractTokenFromScan = (scannedData) => {
  if (!scannedData || typeof scannedData !== 'string') return null;

  const trimmed = scannedData.trim();

  // Case 1: JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.tok || parsed.token || parsed.num) {
        const num = parsed.num || parsed.qrNumber || null;
        return {
          token: parsed.tok || parsed.token || parsed.num,
          eventId: parsed.eid || parsed.eventId || 1,
          qrNumber: num,
          passType:
            parsed.type ||
            parsed.passType ||
            (isGoldenPassNumber(num) ? 'GOLDEN' : 'NORMAL')
        };
      }
    } catch {
      // not valid JSON, continue to next formats
    }
  }

  // Case 2: Delimited string e.g. VERIX:1:SILVER-0001:abcd...
  if (trimmed.startsWith('VERIX:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 4) {
      const num = parts[2];
      return {
        token: parts[3],
        eventId: parseInt(parts[1], 10) || null,
        qrNumber: num,
        passType: isGoldenPassNumber(num) ? 'GOLDEN' : 'NORMAL'
      };
    }
    if (parts.length === 2) {
      return { token: parts[1], eventId: null, qrNumber: null, passType: null };
    }
  }

  // Case 3: Direct token string (e.g. 64-char hex or pass number)
  return {
    token: trimmed,
    eventId: null,
    qrNumber: null,
    passType: /^(BRASS|GOLD)-\d+$/i.test(trimmed) ? 'GOLDEN' : null
  };
};
