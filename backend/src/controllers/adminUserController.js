import mongoose from 'mongoose';
import User from '../models/User.js';
import { auditOrRespond } from '../services/auditLog.js';

const MAX_LIMIT = 100;
const VALID_ROLES = ['user', 'admin'];

function safeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function parsePositiveInteger(value, fallback, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${field} must be a positive whole number.` };
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) return { error: `${field} must be a positive whole number.` };
  return { value: number };
}

export function createAdminUserHandlers({
  UserModel = User,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  audit = auditOrRespond,
} = {}) {
  async function listUsers(request, response) {
    const page = parsePositiveInteger(request.query.page, 1, 'page');
    const requestedLimit = parsePositiveInteger(request.query.limit, 20, 'limit');
    if (page.error || requestedLimit.error) {
      return response.status(400).json({ success: false, error: { message: page.error || requestedLimit.error } });
    }
    const limit = Math.min(requestedLimit.value, MAX_LIMIT);
    const skip = (page.value - 1) * limit;
    if (!Number.isSafeInteger(skip)) {
      return response.status(400).json({ success: false, error: { message: 'page is too large.' } });
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const [users, total] = await Promise.all([
      UserModel.find()
        .select('_id name email role createdAt updatedAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      UserModel.countDocuments(),
    ]);
    return response.json({
      success: true,
      data: users.map(safeUser),
      pagination: { page: page.value, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  async function changeUserRole(request, response) {
    const { id } = request.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid user ID.' } });
    }
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response.status(400).json({ success: false, error: { message: 'Request body must be a JSON object.' } });
    }
    if (Object.keys(body).some((field) => field !== 'role') || !VALID_ROLES.includes(body.role)) {
      return response.status(400).json({ success: false, error: { message: 'Role must be either user or admin.', fields: ['role'] } });
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const target = await UserModel.findById(id).select('+authVersion');
    if (!target) return response.status(404).json({ success: false, error: { message: 'User not found.' } });
    const previousRole = target.role || 'user';
    if (String(target._id) === String(request.auth.userId) && previousRole !== body.role) {
      return response.status(409).json({ success: false, error: { message: 'You cannot change your own role.' } });
    }
    if (previousRole === body.role) return response.json({ success: true, data: { user: safeUser(target) } });

    if (previousRole === 'admin' && body.role === 'user') {
      const adminCount = await UserModel.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        return response.status(409).json({ success: false, error: { message: 'The last administrator cannot be removed.' } });
      }
    }

    const previousAuthVersion = target.authVersion || 0;
    const updatedUser = await UserModel.findOneAndUpdate(
      { _id: target._id, role: previousRole, authVersion: previousAuthVersion },
      { $set: { role: body.role }, $inc: { authVersion: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updatedUser) {
      return response.status(409).json({ success: false, error: { message: 'This user changed while the update was being processed. Refresh and try again.' } });
    }
    if (previousRole === 'admin' && body.role === 'user'
      && await UserModel.countDocuments({ role: 'admin' }) === 0) {
      // The count before the update is not sufficient when two administrators
      // demote one another concurrently. Restore this target unless another
      // concurrent request has already restored an administrator.
      const restoredUser = await UserModel.findOneAndUpdate(
        { _id: target._id, role: 'user', authVersion: previousAuthVersion + 1 },
        { $set: { role: 'admin' }, $inc: { authVersion: 1 } },
        { returnDocument: 'after', runValidators: true },
      );
      if (!restoredUser) {
        const remainingAdmins = await UserModel.countDocuments({ role: 'admin' });
        if (remainingAdmins === 0) {
          return response.status(503).json({ success: false, error: { message: 'Administrator status could not be preserved. Contact support before retrying.' } });
        }
      }
      return response.status(409).json({ success: false, error: { message: 'The last administrator cannot be removed.' } });
    }
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'admin.user_role_changed',
      entityType: 'User',
      targetEntityId: updatedUser._id,
      metadata: { previousRole, newRole: updatedUser.role },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: { user: safeUser(updatedUser) } });
  }

  return { listUsers, changeUserRole };
}

const handlers = createAdminUserHandlers();
export const listUsers = handlers.listUsers;
export const changeUserRole = handlers.changeUserRole;
