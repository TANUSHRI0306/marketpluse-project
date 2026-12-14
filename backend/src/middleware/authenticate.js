import mongoose from 'mongoose';
import { AuthConfigurationError, verifyAccessToken } from '../config/auth.js';

function unauthorized(response) {
  return response.status(401).json({
    success: false,
    error: { message: 'Authentication is required or the token is invalid.' },
  });
}

export default function authenticate(request, response, next) {
  const authorization = request.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return unauthorized(response);

  try {
    const payload = verifyAccessToken(match[1]);
    if (typeof payload === 'string' || !mongoose.isObjectIdOrHexString(payload.sub)) {
      return unauthorized(response);
    }
    request.auth = { userId: payload.sub };
    return next();
  } catch (error) {
    if (error instanceof AuthConfigurationError) {
      return response.status(503).json({
        success: false,
        error: { message: 'Authentication is temporarily unavailable.' },
      });
    }
    return unauthorized(response);
  }
}
