const DEVELOPMENT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function getAllowedOrigins(env = process.env) {
  if (env.NODE_ENV !== 'production' && !env.CORS_ORIGINS?.trim()) return DEVELOPMENT_ORIGINS;

  const configured = env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean) || [];
  if (!configured.length) {
    throw new Error('CORS_ORIGINS must contain the HTTPS frontend origin in production.');
  }

  const origins = configured.map((origin) => {
    let parsed;
    try { parsed = new URL(origin); } catch { throw new Error('CORS_ORIGINS contains an invalid origin.'); }
    if (parsed.protocol !== 'https:' || parsed.origin !== origin) {
      throw new Error('Production CORS_ORIGINS entries must be HTTPS origins without paths.');
    }
    return origin;
  });
  return [...new Set(origins)];
}
