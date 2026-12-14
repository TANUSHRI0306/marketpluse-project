import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import mongoose from 'mongoose';
import { createAccessToken, verifyAccessToken } from '../src/config/auth.js';
import { login, register } from '../src/controllers/authController.js';
import authenticate from '../src/middleware/authenticate.js';
import User from '../src/models/User.js';
import { comparePassword, hashPassword, hashPasswordBeforeSave } from '../src/utils/passwords.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('User normalizes email and never serializes the password field', async () => {
  const password = randomBytes(24).toString('base64url');
  const user = new User({
    name: 'MarketPulse User',
    email: '  PERSON@EXAMPLE.COM ',
    password,
  });

  await user.validate();
  assert.equal(user.email, 'person@example.com');
  assert.equal(user.toJSON().password, undefined);
  assert.equal(mongoose.connection.readyState, 0);
});

test('User rejects invalid email and too-short passwords', async () => {
  const user = new User({ name: 'Test User', email: 'not-an-email', password: 'short' });

  await assert.rejects(user.validate(), (error) => {
    assert.equal(error.name, 'ValidationError');
    assert.ok(error.errors.email);
    assert.ok(error.errors.password);
    return true;
  });
});

test('password hashes verify without exposing the original password', async () => {
  const password = randomBytes(24).toString('base64url');
  const otherPassword = randomBytes(24).toString('base64url');
  const hash = await hashPassword(password);

  assert.notEqual(hash, password);
  assert.equal(await comparePassword(password, hash), true);
  assert.equal(await comparePassword(otherPassword, hash), false);
});

test('User pre-save hook hashes a modified password without a database', async () => {
  const password = randomBytes(24).toString('base64url');
  const user = new User({ name: 'Hook Test', email: 'hook@example.com', password });

  await hashPasswordBeforeSave.call(user);

  assert.notEqual(user.password, password);
  assert.equal(await comparePassword(password, user.password), true);
  assert.equal(mongoose.connection.readyState, 0);
});

test('JWT tokens are signed and verified with configured claims', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  process.env.JWT_EXPIRES_IN = '1h';

  try {
    const userId = new mongoose.Types.ObjectId().toString();
    const token = createAccessToken(userId);
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, userId);
    assert.throws(() => verifyAccessToken(`${token}invalid`));
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});

test('registration validates input before requiring a database connection', async () => {
  const response = responseRecorder();
  await register({ body: { email: 'bad-email', password: 'short' } }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.success, false);
  assert.ok(response.body.error.fields.includes('name'));
  assert.ok(response.body.error.fields.includes('email'));
});

test('valid registration reports unavailable database without writing a user', async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  process.env.JWT_EXPIRES_IN = '1h';

  try {
    const response = responseRecorder();
    const password = randomBytes(24).toString('base64url');
    await register({ body: { name: 'Test User', email: 'test@example.com', password } }, response);
    assert.equal(response.statusCode, 503);
    assert.equal(mongoose.connection.readyState, 0);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});

test('login rejects malformed credentials before a database lookup', async () => {
  const response = responseRecorder();
  await login({ body: { email: 'not-an-email', password: 'password' } }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.success, false);
});

test('authentication middleware rejects a missing Bearer token', () => {
  const response = responseRecorder();
  let nextCalled = false;

  authenticate({ get: () => undefined }, response, () => { nextCalled = true; });

  assert.equal(response.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('authentication middleware accepts a valid Bearer token', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  process.env.JWT_EXPIRES_IN = '1h';

  try {
    const userId = new mongoose.Types.ObjectId().toString();
    const token = createAccessToken(userId);
    const request = { get: () => `Bearer ${token}` };
    const response = responseRecorder();
    let nextCalled = false;

    authenticate(request, response, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.deepEqual(request.auth, { userId });
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});
