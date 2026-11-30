import express from 'express';
import { verify, inspect, confirm, reject, getLogs, getMyScans } from '../controllers/verifyController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/role.js';
import { verifyLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// 2-Step Gate Verification with Aadhaar + Live Selfie Inspection (Scanner & Admin)
router.post('/inspect', authenticate, verifyLimiter, inspect);
router.post('/confirm', authenticate, verifyLimiter, confirm);
router.post('/reject', authenticate, verifyLimiter, reject);

// Legacy single-step verification (Scanner & Admin)
router.post('/', authenticate, verifyLimiter, verify);

// Admin: full verification logs
router.get('/logs', authenticate, authorize('ADMIN'), getLogs);

// Scanner: personal scan history
router.get('/my-scans', authenticate, getMyScans);

export default router;
