import { Router } from 'express';
import * as feedback from '../controllers/feedback.controller.js';
import { validate } from '../middleware/validate.js';
import { validateFeedback } from '../validators/feedback.validator.js';

const router = Router();

router.get('/', feedback.list);
router.post('/', feedback.checkEnabled, validate(validateFeedback), feedback.send);

export default router;
