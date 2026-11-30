import express from 'express';
import {
  getScanners,
  createScanner,
  toggleScannerStatus,
  resetScannerPassword,
  kickScannerSession,
  deleteScanner
} from '../controllers/userController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/role.js';

const router = express.Router();

router.use(authenticate);
router.use(authorize('ADMIN'));

router.get('/scanners', getScanners);
router.post('/scanners', createScanner);
router.patch('/scanners/:id/status', toggleScannerStatus);
router.post('/scanners/:id/reset-password', resetScannerPassword);
router.post('/scanners/:id/kick', kickScannerSession);
router.delete('/scanners/:id', deleteScanner);

export default router;
