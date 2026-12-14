import { Router } from 'express';
import { login, register } from '../controllers/authController.js';
import { changePassword, getMe, updateMe } from '../controllers/accountController.js';
import { forgotPassword, resetPassword } from '../controllers/passwordResetController.js';
import authenticate from '../middleware/authenticate.js';
import {
  forgotPasswordRateLimit,
  loginRateLimit,
  passwordChangeRateLimit,
  registerRateLimit,
  resetPasswordRateLimit,
} from '../middleware/authRateLimit.js';

const router = Router();

router.post('/register', registerRateLimit, register);
router.post('/login', loginRateLimit, login);
router.post('/forgot-password', forgotPasswordRateLimit, forgotPassword);
router.post('/reset-password', resetPasswordRateLimit, resetPassword);
router.get('/me', authenticate, getMe);
router.patch('/me', authenticate, updateMe);
router.post('/change-password', authenticate, passwordChangeRateLimit, changePassword);

export default router;
