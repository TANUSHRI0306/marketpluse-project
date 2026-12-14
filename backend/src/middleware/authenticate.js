import mongoose from 'mongoose';
import { AuthConfigurationError, verifyAccessToken } from '../config/auth.js';
import User from '../models/User.js';

function unauthorized(response) {
  return response.status(401).json({
    success: false,
    error: { message: 'Authentication is required or the token is invalid.' },
  });
}

export function createAuthenticate({
  findUser = (id) => User.findById(id).select('+authVersion'),
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
} = {}) {
  return async function authenticate(request, response, next) {
    const authorization = request.get('authorization') || '';
    const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) return unauthorized(response);

    let payload;
    try {
      payload = verifyAccessToken(match[1]);
    } catch (error) {
      if (error instanceof AuthConfigurationError) {
        return response.status(503).json({
          success: false,
          error: { message: 'Authentication is temporarily unavailable.' },
        });
      }
      return unauthorized(response);
    }

    if (
      typeof payload === 'string' ||
      !mongoose.isObjectIdOrHexString(payload.sub) ||
      !Number.isInteger(payload.ver)
    ) return unauthorized(response);
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    try {
      const user = await findUser(payload.sub);
      if (!user || (user.authVersion || 0) !== payload.ver) return unauthorized(response);
      request.auth = { userId: payload.sub, role: user.role || 'user' };
      return next();
    } catch {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }
  };
}

const authenticate = createAuthenticate();

export default authenticate;
