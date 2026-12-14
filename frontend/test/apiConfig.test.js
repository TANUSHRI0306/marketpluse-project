import assert from 'node:assert/strict';
import test from 'node:test';
import { getApiBaseUrl } from '../src/api/config.js';

test('development keeps the localhost API default and strips trailing slashes', () => {
  assert.equal(getApiBaseUrl(undefined, false), 'http://localhost:5000/api');
  assert.equal(getApiBaseUrl('http://localhost:5000/api///', false), 'http://localhost:5000/api');
});

test('production requires an HTTPS API URL with the /api prefix', () => {
  assert.equal(getApiBaseUrl('https://api.marketpulse.example/api/', true), 'https://api.marketpulse.example/api');
  assert.throws(() => getApiBaseUrl('', true), /must be set/);
  assert.throws(() => getApiBaseUrl('http://api.marketpulse.example/api', true), /HTTPS/);
  assert.throws(() => getApiBaseUrl('https://api.marketpulse.example/', true), /ending in \/api/);
  assert.throws(() => getApiBaseUrl('https://user:password@api.marketpulse.example/api', true), /without credentials/);
  assert.throws(() => getApiBaseUrl('https://api.marketpulse.example/api?token=secret', true), /without credentials/);
});
