import { Router } from 'express';
import { proxy, status } from '../controllers/exerciseApi.controller.js';

const router = Router();

router.get('/status', status);
router.get('/exercises', proxy('/exercises'));
router.get('/exercises/:exerciseId', proxy(({ exerciseId }) => `/exercises/${encodeURIComponent(exerciseId)}`));
router.get('/categories', proxy('/categories'));
router.get('/muscles', proxy('/muscles'));
router.get('/equipment', proxy('/equipment'));

export default router;
