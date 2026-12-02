import { Router } from 'express';
import * as exercise from '../controllers/exercise.js';
import { rejectBody, validate } from '../middleware/validate.js';
import { validateCustomExercise, validateExternalExercise, validateNewCustomExercise } from '../validators/exercise.js';

const router = Router();

router.get('/exercises', exercise.list);
router.get('/exercises/:exerciseId', exercise.get);
router.post('/exercises', validate(validateNewCustomExercise), exercise.create);
router.put('/exercises/:exerciseId', validate(validateCustomExercise), exercise.update);
router.delete('/exercises/:exerciseId', exercise.remove);

router.get('/favorites', exercise.listFavorites);
router.post('/favorites/external-exercises', validate(validateExternalExercise), exercise.importFavorite);
router.put('/favorites/:exerciseId', rejectBody, exercise.addFavorite);
router.delete('/favorites/:exerciseId', exercise.removeFavorite);

router.get('/plan/exercises', exercise.listPlanExercises);
router.post('/plan/external-exercises', validate(validateExternalExercise), exercise.importPlanExercise);
router.put('/plan/exercises/:exerciseId', rejectBody, exercise.addPlanExercise);
router.delete('/plan/exercises/:exerciseId', exercise.removePlanExercise);

router.get('/exercise-api/status', exercise.apiStatus);
router.get('/exercise-api/exercises', exercise.apiProxy('/exercises'));
router.get('/exercise-api/exercises/:exerciseId', exercise.apiProxy(({ exerciseId }) => `/exercises/${encodeURIComponent(exerciseId)}`));
router.get('/exercise-api/categories', exercise.apiProxy('/categories'));
router.get('/exercise-api/muscles', exercise.apiProxy('/muscles'));
router.get('/exercise-api/equipment', exercise.apiProxy('/equipment'));

export default router;
