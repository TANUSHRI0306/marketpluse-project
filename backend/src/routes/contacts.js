import { Router } from 'express';
import contactController from '../controllers/contactController.js';

const router = Router();

router.route('/').get(contactController.list).post(contactController.create);
router
  .route('/:id')
  .get(contactController.getById)
  .put(contactController.update)
  .delete(contactController.remove);

export default router;
