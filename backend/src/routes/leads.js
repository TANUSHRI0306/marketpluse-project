import { Router } from 'express';
import leadController from '../controllers/leadController.js';
import { assignLead } from '../controllers/leadAssignmentController.js';
import authorizeRoles from '../middleware/authorizeRoles.js';
import { updateLeadPriority } from '../controllers/leadPriorityController.js';
import leadActivityRoutes from './leadActivities.js';

const router = Router();

router.route('/').get(leadController.list).post(leadController.create);
router.patch('/:id/priority', updateLeadPriority);
router.use('/', leadActivityRoutes);
router.patch('/:id/assignment', authorizeRoles('admin'), assignLead);
router
  .route('/:id')
  .get(leadController.getById)
  .put(leadController.update)
  .delete(leadController.remove);

export default router;
