import { Router } from 'express';
import * as workout from '../controllers/workout.controller.js';
import { validate } from '../middleware/validate.js';
import { validateNewWorkout, validateWorkoutUpdate } from '../validators/workout.validator.js';

const router = Router();

router.get('/', workout.list);
router.get('/:id', workout.get);
router.post('/', validate(validateNewWorkout), workout.create);
router.put('/:id', validate(validateWorkoutUpdate), workout.update);
router.delete('/:id', workout.remove);

export default router;
