import { Router } from 'express';
import * as plan from '../controllers/plan.controller.js';
import { validate } from '../middleware/validate.js';
import { validateFitnessGoal, validateWorkoutPlan } from '../validators/plan.validator.js';

const router = Router();

router.get('/fitness-goal', plan.getGoal);
router.put('/fitness-goal', validate(validateFitnessGoal), plan.saveGoal);
router.get('/workout-plan', plan.getPlan);
router.put('/workout-plan', validate(validateWorkoutPlan), plan.savePlan);

export default router;
