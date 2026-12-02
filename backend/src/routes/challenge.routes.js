import { Router } from 'express';
import * as challenge from '../controllers/challenge.controller.js';
import { validate } from '../middleware/validate.js';
import { validateChallenge } from '../validators/challenge.validator.js';

const router = Router();

router.get('/', challenge.get);
router.put('/', validate(validateChallenge), challenge.start);
router.delete('/', challenge.end);

export default router;
