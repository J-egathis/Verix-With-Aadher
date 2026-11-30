import express from 'express';
import {
  generateQRCodes,
  getQRCodesByEvent,
  downloadPDF,
  downloadZIP,
  downloadReportPDF,
  downloadSinglePNG,
  revokeQRCode,
  restoreQRCode,
  resetQRCode,
  deleteQRCodesByPassType,
  deleteSingleQRCode
} from '../controllers/qrController.js';
import {
  lookupPassForAadhaar,
  bindAadhaarToQR,
  unlinkAadhaarFromQR,
  streamAadhaarPhoto
} from '../controllers/aadhaarController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/role.js';
import { downloadLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Every QR & Aadhaar endpoint strictly requires authentication
router.use(authenticate);

// Private Aadhaar Card & Live Selfie photo stream (Authorized for Scanner, Admin & Super Admin)
router.get('/:id/aadhaar-photo/:kind', streamAadhaarPhoto);

// All remaining QR management, Aadhaar binding & export endpoints require ADMIN / SUPER_ADMIN
router.use(authorize('ADMIN'));

// Aadhaar Pass Binding & Lookup
router.post('/aadhaar/lookup', lookupPassForAadhaar);
router.post('/:id/aadhaar', bindAadhaarToQR);
router.delete('/:id/aadhaar', unlinkAadhaarFromQR);

// Bulk Generation (Strictly Super Admin ONLY — hidden & blocked for regular Admin)
router.post('/generate', authorize('SUPER_ADMIN'), generateQRCodes);

// List QR codes for event
router.get('/event/:eventId', getQRCodesByEvent);

// Delete QR codes by Pass Type (NORMAL or GOLDEN) for an event
router.delete('/event/:eventId/pass-type/:passType', deleteQRCodesByPassType);

// Protected Admin-Only Downloads (PDF, ZIP, Executive Report PDF, Single QR PNG)
router.get('/download/:eventId/pdf', downloadLimiter, downloadPDF);
router.get('/download/:eventId/zip', downloadLimiter, downloadZIP);
router.get('/download/:eventId/report-pdf', downloadLimiter, downloadReportPDF);
router.get('/single/:id/png', downloadSinglePNG);

// Revocation, Restoration, Per-Row Refresh/Reset & Single Delete
router.post('/:id/revoke', revokeQRCode);
router.post('/:id/restore', restoreQRCode);
router.post('/:id/reset', resetQRCode);
router.delete('/:id', deleteSingleQRCode);

export default router;
