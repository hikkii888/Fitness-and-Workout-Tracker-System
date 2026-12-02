import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import { validate } from '../middleware/validate.js';
import { validateAnnouncement, validateMemberUpdate, validateNewMember } from '../validators/admin.validator.js';
import { validateAdminExercise } from '../validators/exercise.validator.js';
import { validateFeedbackUpdate } from '../validators/feedback.validator.js';
import { validateSettings } from '../validators/settings.validator.js';

const router = Router();
// The validator's second argument is the current time, not the route parameters.
const checkAnnouncement = validate((body) => validateAnnouncement(body));

router.get('/overview', admin.overview);
router.get('/status', admin.status);
router.get('/analytics', admin.analytics);

router.get('/exercises', admin.listCatalog);
router.post('/exercises', validate(validateAdminExercise), admin.createCatalogExercise);
router.put('/exercises/:exerciseId', validate(validateAdminExercise), admin.updateCatalogExercise);
router.delete('/exercises/:exerciseId', admin.deleteCatalogExercise);
router.get('/custom-exercises', admin.listCustomExercises);
router.delete('/custom-exercises/:exerciseId', admin.deleteCustomExercise);

router.get('/plans', admin.listPlans);
router.get('/clients', admin.listClients);
router.get('/clients/:id/progress', admin.clientProgress);
router.put('/clients/:id/plan', admin.assignPlan);

router.get('/users', admin.listMembers);
router.post('/users', validate(validateNewMember), admin.createMember);
router.get('/users/:id', admin.getMember);
router.patch('/users/:id', validate(validateMemberUpdate), admin.updateMember);
router.post('/users/:id/reset-password', admin.resetMemberPassword);
router.delete('/users/:id', admin.deleteMember);

router.get('/api-usage', admin.apiUsage);
router.delete('/api-cache', admin.clearApiCache);
router.get('/settings', admin.getAppSettings);
router.put('/settings', validate(validateSettings), admin.updateAppSettings);
router.get('/audit', admin.listAudit);

router.get('/announcements', admin.listAnnouncements);
router.post('/announcements', checkAnnouncement, admin.createAnnouncement);
router.put('/announcements/:id', checkAnnouncement, admin.updateAnnouncement);
router.delete('/announcements/:id', admin.deleteAnnouncement);

router.get('/feedback', admin.listFeedback);
router.patch('/feedback/:id', validate(validateFeedbackUpdate), admin.updateFeedback);

export default router;
