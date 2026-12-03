import { Router } from 'express';
import * as auth from '../controllers/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { rejectBody, validate } from '../middleware/validate.js';
import {
  validateAccountDeletion, validateLogin, validatePasswordChange, validateProfile, validateRegistration,
} from '../validators/auth.js';

const router = Router();

router.post('/register', validate(validateRegistration), auth.register);
router.post('/login', validate(validateLogin), auth.login);
router.get('/me', auth.me);
router.post('/logout', rejectBody, auth.logout);
router.patch('/profile', requireAuth, validate(validateProfile), auth.updateProfile);
router.patch('/password', requireAuth, validate(validatePasswordChange), auth.changePassword);
router.delete('/account', requireAuth, validate(validateAccountDeletion), auth.deleteAccount);

export default router;
