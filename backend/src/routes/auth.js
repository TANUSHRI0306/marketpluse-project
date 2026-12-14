import { Router } from 'express';
import { login, register } from '../controllers/authController.js';
import { loginRateLimit, registerRateLimit } from '../middleware/authRateLimit.js';

const router = Router();

router.post('/register', registerRateLimit, register);
router.post('/login', loginRateLimit, login);

export default router;
