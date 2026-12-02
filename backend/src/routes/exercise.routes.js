import { Router } from 'express';
import * as exercise from '../controllers/exercise.controller.js';
import { validate } from '../middleware/validate.js';
import { validateCustomExercise, validateExternalExercise, validateNewCustomExercise } from '../validators/exercise.validator.js';

const router = Router();

router.get('/exercises', exercise.list);
router.get('/exercises/:exerciseId', exercise.get);
router.post('/exercises', validate(validateNewCustomExercise), exercise.create);
router.put('/exercises/:exerciseId', validate(validateCustomExercise), exercise.update);
router.delete('/exercises/:exerciseId', exercise.remove);

router.get('/favorites', exercise.listFavorites);
router.post('/favorites/external-exercises', validate(validateExternalExercise), exercise.importFavorite);
router.put('/favorites/:exerciseId', exercise.addFavorite);
router.delete('/favorites/:exerciseId', exercise.removeFavorite);

router.get('/plan/exercises', exercise.listPlanExercises);
router.post('/plan/external-exercises', validate(validateExternalExercise), exercise.importPlanExercise);
router.put('/plan/exercises/:exerciseId', exercise.addPlanExercise);
router.delete('/plan/exercises/:exerciseId', exercise.removePlanExercise);

export default router;
