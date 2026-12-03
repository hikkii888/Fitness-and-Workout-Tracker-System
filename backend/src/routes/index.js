import { Router } from 'express';
import { currentAnnouncements, health, publicSettings } from '../controllers/system.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import adminRoutes from './admin.js';
import authRoutes from './auth.js';
import bodyRoutes from './body.js';
import exerciseRoutes from './exercise.js';
import feedbackRoutes from './feedback.js';
import notificationRoutes from './notification.js';
import planRoutes from './plan.js';
import progressRoutes from './progress.js';
import routineRoutes from './routine.js';
import workoutRoutes from './workout.js';

const router = Router();

// Public
router.get('/health', health);
router.get('/settings', publicSettings);
router.use('/auth', authRoutes);

// Signed-in users only
router.use(requireAuth);
router.use('/admin', requireAdmin, adminRoutes);
router.get('/announcements', currentAnnouncements);
router.use('/feedback', feedbackRoutes);
router.use('/notifications', notificationRoutes);
router.use('/workouts', workoutRoutes);
router.use('/routines', routineRoutes);
router.use(bodyRoutes);
router.use(exerciseRoutes);
router.use(planRoutes);
router.use(progressRoutes);

export default router;
