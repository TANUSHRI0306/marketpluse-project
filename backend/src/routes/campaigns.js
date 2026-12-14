import { Router } from 'express';
import campaignController from '../controllers/campaignController.js';

const router = Router();

router.route('/').get(campaignController.list).post(campaignController.create);
router
  .route('/:id')
  .get(campaignController.getById)
  .put(campaignController.update)
  .delete(campaignController.remove);

export default router;
