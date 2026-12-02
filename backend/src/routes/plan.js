import { Router } from 'express';
import * as plan from '../controllers/plan.js';
import { validate } from '../middleware/validate.js';
import { validateChallenge, validateFitnessGoal, validateWorkoutPlan } from '../validators/plan.js';

const router = Router();

router.get('/fitness-goal', plan.getGoal);
router.put('/fitness-goal', validate(validateFitnessGoal), plan.saveGoal);
router.get('/workout-plan', plan.getPlan);
router.put('/workout-plan', validate(validateWorkoutPlan), plan.savePlan);

router.get('/challenge', plan.getChallenge);
router.put('/challenge', validate(validateChallenge), plan.startChallenge);
router.delete('/challenge', plan.endChallenge);

export default router;
