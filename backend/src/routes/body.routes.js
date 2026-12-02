import { Router } from 'express';
import * as body from '../controllers/body.controller.js';
import { validate } from '../middleware/validate.js';
import { validateBodyMeasurement, validateBodyWeight } from '../validators/body.validator.js';

const router = Router();

router.get('/body-weights', body.listWeights);
router.put('/body-weights/:date', validate(validateBodyWeight), body.saveWeight);
router.delete('/body-weights/:date', body.deleteWeight);
router.get('/body-measurements', body.listMeasurements);
router.put('/body-measurements/:date', validate(validateBodyMeasurement), body.saveMeasurement);
router.delete('/body-measurements/:date', body.deleteMeasurement);

export default router;
