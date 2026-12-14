import { Router } from 'express';
import companyController from '../controllers/companyController.js';

const router = Router();

router.route('/').get(companyController.list).post(companyController.create);
router
  .route('/:id')
  .get(companyController.getById)
  .put(companyController.update)
  .delete(companyController.remove);

export default router;
