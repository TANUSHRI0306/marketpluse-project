import { Router } from 'express';
import {
  createLeadActivity,
  deleteLeadActivity,
  listLeadActivities,
  setLeadActivityCompletion,
  updateLeadActivity,
} from '../controllers/leadActivityController.js';

const router = Router();

router.get('/:leadId/activities', listLeadActivities);
router.post('/:leadId/activities', createLeadActivity);
router.put('/:leadId/activities/:activityId', updateLeadActivity);
router.patch('/:leadId/activities/:activityId/completion', setLeadActivityCompletion);
router.delete('/:leadId/activities/:activityId', deleteLeadActivity);

export default router;
