import { Router } from 'express';
import leadController from '../controllers/leadController.js';

const router = Router();

router.route('/').get(leadController.list).post(leadController.create);
router
  .route('/:id')
  .get(leadController.getById)
  .put(leadController.update)
  .delete(leadController.remove);

export default router;
