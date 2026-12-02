import { Router } from 'express';
import { currentAnnouncements, health, publicSettings } from '../controllers/system.controller.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import adminRoutes from './admin.routes.js';
import authRoutes from './auth.routes.js';
import bodyRoutes from './body.routes.js';
import challengeRoutes from './challenge.routes.js';
import exerciseRoutes from './exercise.routes.js';
import exerciseApiRoutes from './exerciseApi.routes.js';
import feedbackRoutes from './feedback.routes.js';
import notificationRoutes from './notification.routes.js';
import planRoutes from './plan.routes.js';
import progressRoutes from './progress.routes.js';
import routineRoutes from './routine.routes.js';
import workoutRoutes from './workout.routes.js';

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
router.use('/exercise-api', exerciseApiRoutes);
router.use('/workouts', workoutRoutes);
router.use('/routines', routineRoutes);
router.use('/challenge', challengeRoutes);
router.use(bodyRoutes);
router.use(exerciseRoutes);
router.use(planRoutes);
router.use(progressRoutes);

export default router;
