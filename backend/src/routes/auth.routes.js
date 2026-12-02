import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validatePasswordChange, validateProfile, validateRegistration } from '../validators/auth.validator.js';

const router = Router();

router.post('/register', auth.checkSignupAllowed, validate(validateRegistration), auth.register);
router.post('/login', auth.login);
router.get('/me', auth.me);
router.post('/logout', auth.logout);
router.patch('/profile', requireAuth, validate(validateProfile), auth.updateProfile);
router.patch('/password', requireAuth, validate(validatePasswordChange), auth.changePassword);
router.delete('/account', requireAuth, auth.deleteAccount);

export default router;
