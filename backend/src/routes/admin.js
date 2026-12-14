import { Router } from 'express';
import { changeUserRole, listUsers } from '../controllers/adminUserController.js';
import { listAuditLogs } from '../controllers/auditLogController.js';
import authenticate from '../middleware/authenticate.js';
import authorizeRoles from '../middleware/authorizeRoles.js';

const router = Router();

router.use(authenticate, authorizeRoles('admin'));
router.get('/users', listUsers);
router.patch('/users/:id/role', changeUserRole);
router.get('/audit-logs', listAuditLogs);

export default router;
