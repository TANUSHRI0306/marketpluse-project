import jwt from 'jsonwebtoken';

const TOKEN_ISSUER = 'marketpulse-api';
const TOKEN_AUDIENCE = 'marketpulse-client';

export class AuthConfigurationError extends Error {
  constructor() {
    super('Authentication is not configured. Set JWT_SECRET in backend/.env.');
    this.name = 'AuthConfigurationError';
  }
}

export function getJwtConfig() {
  const secret = process.env.JWT_SECRET?.trim();
  const expiresIn = process.env.JWT_EXPIRES_IN?.trim() || '1h';
  const expiryMatch = expiresIn.match(/^(\d+)(?:s|m|h|d|w)$/);
  const expiryUnit = expiresIn.at(-1);
  const secondsPerUnit = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

  if (
    !secret ||
    Buffer.byteLength(secret, 'utf8') < 32 ||
    /replace|placeholder|paste[-_ ]?here|<|>/i.test(secret) ||
    !expiryMatch ||
    Number(expiryMatch[1]) < 1 ||
    Number(expiryMatch[1]) * secondsPerUnit[expiryUnit] > 86400
  ) {
    throw new AuthConfigurationError();
  }

  return { secret, expiresIn };
}

export function createAccessToken(userId, config = getJwtConfig(), authVersion = 0) {
  return jwt.sign(
    { sub: String(userId), ver: authVersion },
    config.secret,
    {
      algorithm: 'HS256',
      expiresIn: config.expiresIn,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    },
  );
}

export function verifyAccessToken(token) {
  const { secret } = getJwtConfig();
  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}
