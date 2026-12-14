import assert from 'node:assert/strict';
import test from 'node:test';
import { getAllowedOrigins } from '../src/config/cors.js';

test('development CORS defaults to local Vite origins', () => {
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'development' }), [
    'http://localhost:5173', 'http://127.0.0.1:5173',
  ]);
});

test('production CORS requires explicit unique HTTPS origins', () => {
  assert.deepEqual(getAllowedOrigins({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://marketpulse.example,https://marketpulse.example',
  }), ['https://marketpulse.example']);
  assert.throws(() => getAllowedOrigins({ NODE_ENV: 'production' }), /CORS_ORIGINS/);
  assert.throws(() => getAllowedOrigins({ NODE_ENV: 'production', CORS_ORIGINS: '*' }), /invalid origin/);
  assert.throws(() => getAllowedOrigins({ NODE_ENV: 'production', CORS_ORIGINS: 'http://marketpulse.example' }), /HTTPS/);
  assert.throws(() => getAllowedOrigins({ NODE_ENV: 'production', CORS_ORIGINS: 'https://marketpulse.example/app' }), /without paths/);
});
