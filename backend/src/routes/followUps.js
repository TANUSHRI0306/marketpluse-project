import { Router } from 'express';
import { listFollowUps } from '../controllers/followUpController.js';

const router = Router();

router.get('/', listFollowUps);

export default router;
