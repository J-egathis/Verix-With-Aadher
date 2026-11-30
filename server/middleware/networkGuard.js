/**
 * Stage 2 (Option C): Network / IP Lock & Private Wi-Fi (LAN) Guard
 * Modes (configured via NETWORK_ACCESS_MODE in server/.env):
 * - LAN_ONLY: Blocks all external public IPs; allows only localhost & private Wi-Fi/Hotspot LAN (192.168.x.x, 10.x.x.x, 172.16-31.x.x) + ALLOWED_IPS
 * - IP_ALLOWLIST: Allows only localhost, private LAN, and explicit IPs/prefixes in ALLOWED_IPS
 * - GATE_PROTECTED: Allows non-blocked IPs through to the Secret Security Gate PIN (for Cloud/Hostinger with mobile 4G/5G scanners)
 */

const normalizeIp = (rawIp) => {
  if (!rawIp || typeof rawIp !== 'string') return '';
  let ip = rawIp.split(',')[0].trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip;
};

export const extractClientIp = (req) => {
  // Only trust X-Forwarded-For when running behind a reverse proxy in production
  if (process.env.NODE_ENV === 'production' && req.headers['x-forwarded-for']) {
    return normalizeIp(String(req.headers['x-forwarded-for']));
  }
  return normalizeIp(req.socket?.remoteAddress || req.ip || '');
};

export const isPrivateOrLoopbackIp = (ip) => {
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;

  // 172.16.0.0 – 172.31.255.255
  const match172 = ip.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const secondOctet = parseInt(match172[1], 10);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }

  // IPv6 ULA / Link-local
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return false;
};

const matchesIpList = (ip, rawList) => {
  if (!ip || !rawList) return false;
  const entries = rawList
    .split(',')
    .map((e) => normalizeIp(e))
    .filter(Boolean);

  return entries.some((entry) => {
    if (entry === ip) return true;
    // Prefix match support (e.g. "49.37." or "192.168.1.")
    if (entry.endsWith('.') && ip.startsWith(entry)) return true;
    return false;
  });
};

export const networkGuard = (req, res, next) => {
  const clientIp = extractClientIp(req);
  const mode = (process.env.NETWORK_ACCESS_MODE || 'GATE_PROTECTED').trim().toUpperCase();
  const allowedIps = process.env.ALLOWED_IPS || '';
  const blockedIps = process.env.BLOCKED_IPS || '';

  // 1. Explicit Blocklist always denied immediately
  if (matchesIpList(clientIp, blockedIps)) {
    return denyNetworkAccess(req, res, 'Your IP address has been blocked by security policy.');
  }

  // 2. LAN_ONLY Mode: Only localhost, Private Wi-Fi/Hotspot LAN, or explicitly allowlisted IPs
  if (mode === 'LAN_ONLY') {
    if (isPrivateOrLoopbackIp(clientIp) || matchesIpList(clientIp, allowedIps)) {
      return next();
    }
    return denyNetworkAccess(
      req,
      res,
      'Restricted Network: Access is permitted only from the authorized Private Wi-Fi / LAN.'
    );
  }

  // 3. IP_ALLOWLIST Mode: Strict IP allowlist (+ loopback/private LAN)
  if (mode === 'IP_ALLOWLIST') {
    if (isPrivateOrLoopbackIp(clientIp) || matchesIpList(clientIp, allowedIps)) {
      return next();
    }
    return denyNetworkAccess(
      req,
      res,
      'Restricted IP: Your network address is not on the authorized allowlist.'
    );
  }

  // 4. GATE_PROTECTED Mode: Proceed to Secret Security Gate PIN layer
  return next();
};

const denyNetworkAccess = (req, res, reason) => {
  if (req.path.startsWith('/api')) {
    return res.status(403).json({
      success: false,
      code: 'NETWORK_RESTRICTED',
      message: reason
    });
  }

  return res.status(403).send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>403 – Restricted Network</title>
      </head>
      <body style="font-family:system-ui,sans-serif;background:#0B1320;color:#F8FAFC;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;">
        <div style="background:#111C2E;border:1px solid #1E293B;border-radius:16px;padding:32px;max-width:440px;text-align:center;">
          <h2 style="margin:0 0 10px;color:#F87171;">403 – Access Restricted</h2>
          <p style="margin:0;font-size:14px;color:#94A3B8;line-height:1.5;">${reason}</p>
        </div>
      </body>
    </html>
  `);
};
