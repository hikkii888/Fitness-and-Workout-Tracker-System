import { Router } from 'express';
import * as notification from '../controllers/notification.controller.js';
import { validate } from '../middleware/validate.js';
import { validateNotificationPreferences } from '../validators/notification.validator.js';

const router = Router();

router.get('/', notification.list);
router.put('/preferences', validate(validateNotificationPreferences), notification.savePreferences);
router.post('/read-all', notification.markAllRead);
router.patch('/:id/read', notification.markRead);

export default router;
