import { Router } from 'express';
import * as feedback from '../controllers/feedback.js';
import { validate } from '../middleware/validate.js';
import { validateFeedback } from '../validators/feedback.js';

const router = Router();

router.get('/', feedback.list);
router.post('/', validate(validateFeedback), feedback.send);

export default router;
