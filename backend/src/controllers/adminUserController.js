import mongoose from 'mongoose';
import User from '../models/User.js';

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
    if (String(target._id) === String(request.auth.userId) && target.role !== body.role) {
      return response.status(409).json({ success: false, error: { message: 'You cannot change your own role.' } });
    }
    if (target.role === body.role) return response.json({ success: true, data: { user: safeUser(target) } });

    if (target.role === 'admin' && body.role === 'user') {
      const adminCount = await UserModel.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        return response.status(409).json({ success: false, error: { message: 'The last administrator cannot be removed.' } });
      }
    }

    const updatedUser = await UserModel.findOneAndUpdate(
      { _id: target._id, role: target.role, authVersion: target.authVersion || 0 },
      { $set: { role: body.role }, $inc: { authVersion: 1 } },
      { new: true, runValidators: true },
    );
    if (!updatedUser) {
      return response.status(409).json({ success: false, error: { message: 'This user changed while the update was being processed. Refresh and try again.' } });
    }
    return response.json({ success: true, data: { user: safeUser(updatedUser) } });
  }

  return { listUsers, changeUserRole };
}

const handlers = createAdminUserHandlers();
export const listUsers = handlers.listUsers;
export const changeUserRole = handlers.changeUserRole;
