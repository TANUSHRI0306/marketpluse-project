import mongoose from 'mongoose';
import { createAccessToken, getJwtConfig } from '../config/auth.js';
import User from '../models/User.js';
import { comparePassword, hashPassword } from '../utils/passwords.js';
import { auditOrRespond } from '../services/auditLog.js';

function databaseUnavailable(response) {
  return response.status(503).json({
    success: false,
    error: { message: 'Database is unavailable. Please try again later.' },
  });
}

function safeProfile(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function badRequest(response, message, fields = []) {
  return response.status(400).json({ success: false, error: { message, ...(fields.length ? { fields } : {}) } });
}

function validPassword(password) {
  return typeof password === 'string'
    && password.length >= 12
    && Buffer.byteLength(password, 'utf8') <= 72;
}

export function createAccountHandlers({
  UserModel = User,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  comparePasswordValue = comparePassword,
  hashPasswordValue = hashPassword,
  getJwtConfigValue = getJwtConfig,
  createAccessTokenValue = createAccessToken,
  audit = auditOrRespond,
} = {}) {
  async function getMe(request, response) {
    if (!isDatabaseConnected()) return databaseUnavailable(response);
    const user = await UserModel.findById(request.auth.userId);
    if (!user) return response.status(404).json({ success: false, error: { message: 'Account not found.' } });
    return response.json({ success: true, data: { user: safeProfile(user) } });
  }

  async function updateMe(request, response) {
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return badRequest(response, 'Request body must be a JSON object.');
    }
    const unsupportedFields = Object.keys(body).filter((field) => field !== 'name');
    if (unsupportedFields.length) return badRequest(response, 'Only the name field can be updated.', unsupportedFields);
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) {
      return badRequest(response, 'Enter a name between 1 and 120 characters.', ['name']);
    }
    if (!isDatabaseConnected()) return databaseUnavailable(response);

    const user = await UserModel.findById(request.auth.userId);
    if (!user) return response.status(404).json({ success: false, error: { message: 'Account not found.' } });
    user.name = body.name.trim();
    await user.save();
    const auditFailure = await audit(response, {
      actorId: user._id,
      action: 'account.profile_updated',
      entityType: 'User',
      targetEntityId: user._id,
      metadata: { changedFields: ['name'] },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: { user: safeProfile(user) } });
  }

  async function changePassword(request, response) {
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return badRequest(response, 'Request body must be a JSON object.');
    }
    const unsupportedFields = Object.keys(body).filter((field) => !['currentPassword', 'newPassword'].includes(field));
    if (unsupportedFields.length) return badRequest(response, 'Only currentPassword and newPassword are accepted.', unsupportedFields);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = body.newPassword;
    if (!currentPassword || Buffer.byteLength(currentPassword, 'utf8') > 72) {
      return badRequest(response, 'Enter your current password.', ['currentPassword']);
    }
    if (!validPassword(newPassword)) {
      return badRequest(response, 'Use a new password with at least 12 characters and no more than 72 UTF-8 bytes.', ['newPassword']);
    }
    if (!isDatabaseConnected()) return databaseUnavailable(response);

    const user = await UserModel.findById(request.auth.userId).select('+password +authVersion');
    if (!user) return response.status(404).json({ success: false, error: { message: 'Account not found.' } });
    if (!(await comparePasswordValue(currentPassword, user.password))) {
      return response.status(400).json({ success: false, error: { message: 'Current password is incorrect.', fields: ['currentPassword'] } });
    }

    const jwtConfig = getJwtConfigValue();
    const passwordHash = await hashPasswordValue(newPassword);
    const currentVersion = user.authVersion || 0;
    const updatedUser = await UserModel.findOneAndUpdate(
      { _id: user._id, authVersion: currentVersion },
      { $set: { password: passwordHash }, $inc: { authVersion: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updatedUser) {
      return response.status(401).json({ success: false, error: { message: 'Your session changed. Sign in again and retry.' } });
    }

    const auditFailure = await audit(response, {
      actorId: updatedUser._id,
      action: 'account.password_changed',
      entityType: 'User',
      targetEntityId: updatedUser._id,
      metadata: { method: 'password' },
    });
    if (auditFailure) return auditFailure;

    const token = createAccessTokenValue(updatedUser._id, jwtConfig, currentVersion + 1);
    return response.json({
      success: true,
      data: { user: safeProfile(updatedUser), token },
      message: 'Password changed. Other active sessions have been signed out.',
    });
  }

  return { getMe, updateMe, changePassword };
}

const handlers = createAccountHandlers();
export const getMe = handlers.getMe;
export const updateMe = handlers.updateMe;
export const changePassword = handlers.changePassword;
