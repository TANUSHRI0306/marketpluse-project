import { Router } from 'express';
import leadController from '../controllers/leadController.js';
import { assignLead } from '../controllers/leadAssignmentController.js';
import authorizeRoles from '../middleware/authorizeRoles.js';

const router = Router();

router.route('/').get(leadController.list).post(leadController.create);
router.patch('/:id/assignment', authorizeRoles('admin'), assignLead);
router
  .route('/:id')
  .get(leadController.getById)
  .put(leadController.update)
  .delete(leadController.remove);

export default router;
