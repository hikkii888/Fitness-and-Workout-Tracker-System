import { Router } from 'express';
import * as routine from '../controllers/routine.js';
import { validate } from '../middleware/validate.js';
import { validateRoutine } from '../validators/routine.js';

const router = Router();

router.get('/', routine.list);
router.post('/', validate(validateRoutine), routine.create);
router.put('/:id', validate(validateRoutine), routine.update);
router.delete('/:id', routine.remove);

export default router;
