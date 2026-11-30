import express from 'express';
import { login, getMe, logout, heartbeat } from '../controllers/authController.js';
import { handleVerifyGatePin, handleGetGateStatus } from '../middleware/securityGate.js';
import { authenticate } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Stage 2 (Option A): Secret Security Gate PIN verification & status
router.get('/gate-status', handleGetGateStatus);
router.post('/verify-gate', authLimiter, handleVerifyGatePin);

// User authentication & session lifecycle
router.post('/login', authLimiter, login);
router.get('/me', authenticate, getMe);
router.post('/logout', authenticate, logout);
router.post('/heartbeat', authenticate, heartbeat);

export default router;
