import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { createAccessToken, getJwtConfig } from '../config/auth.js';
import User from '../models/User.js';
import { comparePassword, hashPassword } from '../utils/passwords.js';
import { auditOrRespond } from '../services/auditLog.js';

const dummyPasswordHash = hashPassword(randomBytes(32).toString('hex'));

function databaseUnavailable(response) {
  return response.status(503).json({
    success: false,
    error: { message: 'Database is unavailable. Please try again later.' },
  });
}

function validationFailure(response, error) {
  return response.status(400).json({
    success: false,
    error: { message: 'Request validation failed.', fields: Object.keys(error.errors || {}) },
  });
}

function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email, role: user.role || 'user', createdAt: user.createdAt };
}

export function createRegistrationUser(body) {
  return new User({ name: body.name, email: body.email, password: body.password });
}

export async function register(request, response) {
  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, error: { message: 'Request body must be a JSON object.' } });
  }

  const user = createRegistrationUser(body);
  try {
    await user.validate();
  } catch (error) {
    if (error.name !== 'ValidationError') throw error;
    return validationFailure(response, error);
  }

  const jwtConfig = getJwtConfig();
  if (mongoose.connection.readyState !== 1) return databaseUnavailable(response);

  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({
        success: false,
        error: { message: 'An account with this email already exists.' },
      });
    }
    throw error;
  }

  const token = createAccessToken(user._id, jwtConfig, user.authVersion || 0);
  return response.status(201).json({ success: true, data: { user: publicUser(user), token } });
}

export async function login(request, response) {
  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, error: { message: 'Request body must be a JSON object.' } });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || Buffer.byteLength(password, 'utf8') > 72) {
    return response.status(400).json({
      success: false,
      error: { message: 'Enter a valid email and password.', fields: ['email', 'password'] },
    });
  }

  const jwtConfig = getJwtConfig();
  if (mongoose.connection.readyState !== 1) return databaseUnavailable(response);

  const user = await User.findOne({ email }).select('+password +authVersion');
  const fallbackHash = await dummyPasswordHash;
  const passwordMatches = await comparePassword(password, user?.password || fallbackHash);
  if (!user || !passwordMatches) {
    return response.status(401).json({
      success: false,
      error: { message: 'Email or password is incorrect.' },
    });
  }

  const auditFailure = await auditOrRespond(response, {
    actorId: user._id,
    action: 'auth.login',
    entityType: 'User',
    targetEntityId: user._id,
    metadata: { method: 'password' },
  });
  if (auditFailure) return auditFailure;

  const token = createAccessToken(user._id, jwtConfig, user.authVersion || 0);
  return response.json({ success: true, data: { user: publicUser(user), token } });
}
