import { rateLimit } from 'express-rate-limit';

function createAuthLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: { message: 'Too many authentication attempts. Please try again later.' },
      });
    },
  });
}

export const registerRateLimit = createAuthLimiter(5);
export const loginRateLimit = createAuthLimiter(10);
export const forgotPasswordRateLimit = createAuthLimiter(5);
export const resetPasswordRateLimit = createAuthLimiter(10);
export const passwordChangeRateLimit = createAuthLimiter(5);
