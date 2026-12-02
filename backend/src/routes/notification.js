import { Router } from 'express';
import * as notification from '../controllers/notification.js';
import { rejectBody, validate } from '../middleware/validate.js';
import { validateNotificationPreferences } from '../validators/notification.js';

const router = Router();

router.get('/', notification.list);
router.put('/preferences', validate(validateNotificationPreferences), notification.savePreferences);
router.post('/read-all', rejectBody, notification.markAllRead);
router.patch('/:id/read', rejectBody, notification.markRead);

export default router;
