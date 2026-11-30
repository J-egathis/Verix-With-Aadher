import express from 'express';
import {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent
} from '../controllers/eventController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/role.js';

const router = express.Router();

// Scanner can read events, Super Admin can create events, Admin & Super Admin can update/delete
router.get('/', authenticate, getEvents);
router.get('/:id', authenticate, getEventById);

router.post('/', authenticate, authorize('SUPER_ADMIN'), createEvent);
router.put('/:id', authenticate, authorize('ADMIN'), updateEvent);
router.delete('/:id', authenticate, authorize('ADMIN'), deleteEvent);

export default router;
