export function getApiBaseUrl(configuredUrl, isProduction) {
  const value = typeof configuredUrl === 'string' ? configuredUrl.trim() : '';
  if (!isProduction && !value) return 'http://localhost:5000/api';
  if (!value) throw new Error('VITE_API_BASE_URL must be set for a production build.');

  if (!isProduction) return value.replace(/\/+$/, '');

  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('VITE_API_BASE_URL must be a valid HTTPS API URL.'); }
  if (
    parsed.protocol !== 'https:'
    || parsed.pathname.replace(/\/+$/, '') !== '/api'
    || parsed.username
    || parsed.password
    || parsed.search
    || parsed.hash
  ) {
    throw new Error('VITE_API_BASE_URL must be an HTTPS origin ending in /api, without credentials or query parameters.');
  }
  return value.replace(/\/+$/, '');
}
