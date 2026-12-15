import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import app from '../app.js';
import {
  sanitizeMongoConnectionError,
  validateMongoUri,
} from '../src/config/database.js';

test('MongoDB URI validation accepts Atlas and local driver schemes without connecting', () => {
  assert.equal(
    validateMongoUri(' mongodb+srv://marketpulse-user:example-pass@cluster.example/marketpulse?retryWrites=true '),
    'mongodb+srv://marketpulse-user:example-pass@cluster.example/marketpulse?retryWrites=true',
  );
  assert.equal(validateMongoUri('mongodb://127.0.0.1:27017/marketpulse_test'), 'mongodb://127.0.0.1:27017/marketpulse_test');
  assert.throws(() => validateMongoUri(undefined), /MONGODB_URI is missing/);
  assert.throws(() => validateMongoUri('replace-with-atlas-uri'), /placeholder/);
  assert.throws(() => validateMongoUri('https://cluster.example'), /mongodb:\/\/ or mongodb\+srv:\/\//);
});

test('MongoDB connection errors provide safe guidance without echoing the URI or server message', () => {
  const secret = 'mongodb+srv://user:do-not-log@cluster.example/db';
  const cases = [
    [{ name: 'MongoServerError', code: 18, message: secret }, /authentication failed/],
    [{ name: 'MongooseServerSelectionError', message: secret }, /could not be reached/],
    [{ name: 'Error', message: secret }, /connection failed/],
  ];
  for (const [error, expected] of cases) {
    const safeError = sanitizeMongoConnectionError(error);
    assert.match(safeError.message, expected);
    assert.equal(safeError.message.includes(secret), false);
  }
});

test('health endpoint reports a disconnected database as unavailable without contacting MongoDB', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: 'degraded',
    service: 'MarketPulse API',
    database: { status: 'disconnected' },
  });
});
