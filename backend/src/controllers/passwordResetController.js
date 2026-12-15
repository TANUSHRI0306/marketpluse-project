import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { hashPassword } from '../utils/passwords.js';
import { isPasswordResetEmailConfigured, sendPasswordResetEmail } from '../services/passwordResetEmail.js';
import { auditOrRespond } from '../services/auditLog.js';

export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const RESET_RESPONSE = {
  success: true,
  message: 'If an account exists for that email, password reset instructions will be sent when email delivery is configured.',
};

export function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function validEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validPassword(password) {
  return typeof password === 'string'
    && password.length >= 12
    && Buffer.byteLength(password, 'utf8') <= 72;
}

function badRequest(response, message, fields) {
  return response.status(400).json({ success: false, error: { message, ...(fields ? { fields } : {}) } });
}

export function createPasswordResetHandlers({
  UserModel = User,
  emailConfigured = isPasswordResetEmailConfigured,
  deliverEmail = sendPasswordResetEmail,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  now = () => Date.now(),
  createToken = () => randomBytes(32).toString('base64url'),
  hashPasswordValue = hashPassword,
  audit = auditOrRespond,
} = {}) {
  async function forgotPassword(request, response) {
    const emailInput = request.body?.email;
    if (!validEmail(emailInput)) return badRequest(response, 'Enter a valid email address.', ['email']);
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const email = emailInput.trim().toLowerCase();
    if (emailConfigured()) {
      const user = await UserModel.findOne({ email }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');
      if (user) {
        const token = createToken();
        user.resetPasswordTokenHash = hashResetToken(token);
        user.resetPasswordExpiresAt = new Date(now() + PASSWORD_RESET_TTL_MS);
        await user.save();

        const delivered = await deliverEmail(user.email, token);
        if (!delivered) {
          await UserModel.findOneAndUpdate(
            { _id: user._id, resetPasswordTokenHash: hashResetToken(token) },
            { $unset: { resetPasswordTokenHash: 1, resetPasswordExpiresAt: 1 } },
          );
        }
      }
    }

    return response.status(200).json(RESET_RESPONSE);
  }

  async function resetPassword(request, response) {
    const { token, password } = request.body || {};
    if (!validPassword(password)) {
      return badRequest(response, 'Use a password with at least 12 characters and no more than 72 UTF-8 bytes.', ['password']);
    }
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return badRequest(response, 'This password reset link is invalid or has expired. Request a new link.');
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const tokenHash = hashResetToken(token);
    const user = await UserModel.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date(now()) },
    }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');
    if (!user) return badRequest(response, 'This password reset link is invalid or has expired. Request a new link.');

    const passwordHash = await hashPasswordValue(password);
    const updatedUser = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: new Date(now()) },
      },
      {
        $set: {
          password: passwordHash,
          resetPasswordTokenHash: null,
          resetPasswordExpiresAt: null,
        },
        $inc: { authVersion: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    );

    if (!updatedUser) return badRequest(response, 'This password reset link is invalid or has expired. Request a new link.');
    const auditFailure = await audit(response, {
      actorId: updatedUser._id,
      action: 'account.password_reset',
      entityType: 'User',
      targetEntityId: updatedUser._id,
      metadata: { method: 'password' },
    });
    if (auditFailure) return auditFailure;
    return response.status(200).json({ success: true, message: 'Your password has been reset. Please sign in with your new password.' });
  }

  return { forgotPassword, resetPassword };
}

const handlers = createPasswordResetHandlers();
export const forgotPassword = handlers.forgotPassword;
export const resetPassword = handlers.resetPassword;
