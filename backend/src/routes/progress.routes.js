import { Router } from 'express';
import * as progress from '../controllers/progress.controller.js';

const router = Router();

router.get('/progress', progress.stats);
router.get('/progress/balance', progress.balance);
router.get('/search', progress.search);
router.get('/export', progress.exportData);

export default router;
