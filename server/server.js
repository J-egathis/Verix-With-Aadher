import express from 'express';
import http from 'http';
import https from 'https';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';

import { testDatabaseConnection } from './config/database.js';
import { ensureDatabaseUpgrades, resequenceQRCodeIds } from './services/qrService.js';
import { globalLimiter } from './middleware/rateLimiter.js';
import { networkGuard } from './middleware/networkGuard.js';
import { requireSecurityGate } from './middleware/securityGate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { purgeLegacyExports } from './utils/exportCache.js';
import { prewarmAllEventExports } from './services/exportService.js';

import authRoutes from './routes/authRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import qrRoutes from './routes/qrRoutes.js';
import verifyRoutes from './routes/verifyRoutes.js';
import userRoutes from './routes/userRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from both working directory (Hostinger root) and server directory
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '.env') });

let isMysqlConnected = false;

const clientDistPath = fs.existsSync(path.resolve(__dirname, '../client/dist'))
  ? path.resolve(__dirname, '../client/dist')
  : path.resolve(__dirname, '../dist');

const app = express();
app.disable('x-powered-by');

const PORT = parseInt(process.env.PORT || '5000', 10);
const HTTPS_PORT = parseInt(process.env.HTTPS_PORT || '5443', 10);

// Helper to get LAN IPv4 address (used only for local development console & LAN dev CORS)
const getLocalIpAddress = () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
};

// Build strict allowlist of trusted origins from .env
const getAllowedOrigins = () => {
  const raw = [process.env.CLIENT_URL, process.env.ALLOWED_ORIGINS]
    .filter(Boolean)
    .join(',');
  const configured = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    const lanIp = getLocalIpAddress();
    const devOrigins = [
      `http://localhost:5173`,
      `http://127.0.0.1:5173`,
      `http://localhost:${PORT}`,
      `http://127.0.0.1:${PORT}`,
      `https://localhost:${HTTPS_PORT}`,
      `https://127.0.0.1:${HTTPS_PORT}`,
      `http://${lanIp}:5173`,
      `http://${lanIp}:${PORT}`,
      `https://${lanIp}:${HTTPS_PORT}`
    ];
    return new Set([...configured, ...devOrigins]);
  }

  return new Set(configured);
};

// Hardened Security Headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: false
  })
);

// Strict Domain-Locked CORS Configuration
app.use((req, res, next) => {
  const allowedOrigins = getAllowedOrigins();
  const reqHost = req.headers.host ? `${req.protocol}://${req.headers.host}` : null;
  const reqHttpsHost = req.headers.host ? `https://${req.headers.host}` : null;

  cors({
    origin: (origin, callback) => {
      // Allow same-origin requests without Origin header (e.g. direct page navigation)
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      if (
        allowedOrigins.has(normalizedOrigin) ||
        normalizedOrigin === reqHost ||
        normalizedOrigin === reqHttpsHost
      ) {
        return callback(null, true);
      }

      return callback(new Error('CORS policy: Origin is not authorized to access MS VERIX API'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Verix-Gate-Token',
      'X-Verix-Auth-Token',
      'Cache-Control',
      'Pragma'
    ]
  })(req, res, (err) => {
    if (err) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Unauthorized request origin'
      });
    }
    return next();
  });
});

// Request Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// CRITICAL: Never let Hostinger LiteSpeed / CDN / browser cache ANY API response.
// Auth uses custom X-Verix-Auth-Token header, so a proxy cache keyed only by URL could
// serve another user's /auth/me, a stale /events list, or an old PDF with old QR tokens.
app.use('/api', (req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
    'Surrogate-Control': 'no-store',
    'X-LiteSpeed-Cache-Control': 'no-cache',
    'CDN-Cache-Control': 'no-store',
    Vary: 'X-Verix-Auth-Token, X-Verix-Gate-Token, Authorization'
  });
  next();
});

// Strict Body Parsers: allow up to 8mb ONLY for Aadhaar + Selfie photo binding, 512kb everywhere else
const defaultJsonParser = express.json({ limit: '512kb' });
const aadhaarPhotoJsonParser = express.json({ limit: '8mb' });
app.use((req, res, next) => {
  if (req.path.startsWith('/api/qr') && req.path.includes('/aadhaar')) {
    return aadhaarPhotoJsonParser(req, res, next);
  }
  return defaultJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '512kb' }));

// Stage 2 (Option C): Network / IP & Private Wi-Fi Guard (Blocks unauthorized external networks)
app.use(networkGuard);

// Global Rate Limiter for API
app.use('/api', globalLimiter);

// Stage 2 (Option A): Secret Security Gate PIN Shield (Blocks API + Login until Gate PIN verified)
app.use('/api', requireSecurityGate);

// Minimal Health Check API (zero internal IP or architecture disclosure)
app.get('/api/health', (req, res) => {
  res.json({
    status: isMysqlConnected ? 'online' : 'degraded',
    timestamp: new Date().toISOString()
  });
});

// Enforce strict MySQL database connection — never fall back to an insecure demo JSON store
app.use('/api', (req, res, next) => {
  if (req.path === '/health') return next();
  if (!isMysqlConnected) {
    return res.status(503).json({
      success: false,
      message: 'Secure database service is temporarily unavailable. Please verify MySQL is running.'
    });
  }
  return next();
});

// Mount API Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/verify', verifyRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Serve Frontend Static Files from client/dist if present
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
}

// Catch-all route: Serve React Single Page Application
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }

  const indexPath = path.join(clientDistPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }

  res.status(200).send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>MS VERIX – Secure Backend</title>
      </head>
      <body style="font-family:sans-serif;background:#F7F9FC;color:#172033;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
        <div style="background:#FFF;border:1px solid #E2E8F0;border-radius:16px;padding:32px;max-width:460px;text-align:center;">
          <h2>MS VERIX Secure API Active</h2>
          <p>Authorized client access required.</p>
        </div>
      </body>
    </html>
  `);
});

// Error Handling Middleware
app.use(errorHandler);

// Start HTTP & HTTPS Servers
const startServer = async () => {
  try {
    await testDatabaseConnection();
    isMysqlConnected = true;
    await ensureDatabaseUpgrades();
    await resequenceQRCodeIds();
    // Remove stale ticket files from older builds, then pre-build current PDFs/ZIPs in background
    const purged = purgeLegacyExports();
    if (purged > 0) console.log(` Cleared ${purged} stale cached ticket export file(s)`);
    prewarmAllEventExports();
  } catch (dbErr) {
    isMysqlConnected = false;
    console.error('CRITICAL: MySQL Database connection failed:', dbErr.message);
  }

  try {
    const lanIp = getLocalIpAddress();

    http.createServer(app).listen(PORT, '0.0.0.0', () => {
      console.log(`===============================================`);
      console.log(` MS VERIX Secure HTTP Server Running`);
      console.log(` Local:   http://localhost:${PORT}`);
      if (process.env.NODE_ENV !== 'production') {
        console.log(` Network: http://${lanIp}:${PORT}`);
      }
      console.log(`===============================================`);
    });

    const keyPath = path.resolve(__dirname, './config/key.pem');
    const certPath = path.resolve(__dirname, './config/cert.pem');
    if (process.env.NODE_ENV !== 'production' && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
      const httpsOptions = {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath)
      };
      https.createServer(httpsOptions, app).listen(HTTPS_PORT, '0.0.0.0', () => {
        console.log(` MS VERIX HTTPS Server (Live Mobile Camera) Running`);
        console.log(` HTTPS LAN: https://${lanIp}:${HTTPS_PORT}`);
        console.log(`===============================================`);
      });
    }
  } catch (error) {
    console.error('Failed to start server:', error.message);
  }
};

startServer();

export default app;
