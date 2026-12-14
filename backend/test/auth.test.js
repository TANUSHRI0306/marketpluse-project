import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import mongoose from 'mongoose';
import { createAccessToken, verifyAccessToken } from '../src/config/auth.js';
import { createAccountHandlers } from '../src/controllers/accountController.js';
import { createRegistrationUser, login, register } from '../src/controllers/authController.js';
import { createAdminUserHandlers } from '../src/controllers/adminUserController.js';
import { createPasswordResetHandlers, hashResetToken, PASSWORD_RESET_TTL_MS } from '../src/controllers/passwordResetController.js';
import { createAuthenticate } from '../src/middleware/authenticate.js';
import authorizeRoles from '../src/middleware/authorizeRoles.js';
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
  assert.equal(user.role, 'user');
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
    assert.equal(payload.ver, 0);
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

test('public registration cannot promote an account through a supplied role field', () => {
  const user = createRegistrationUser({
    name: 'New Account',
    email: 'new@example.com',
    password: 'long-enough-password',
    role: 'admin',
  });
  assert.equal(user.role, 'user');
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

test('authentication middleware rejects a missing Bearer token', async () => {
  const response = responseRecorder();
  let nextCalled = false;

  await createAuthenticate()({ get: () => undefined }, response, () => { nextCalled = true; });

  assert.equal(response.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('authentication middleware accepts a valid current-version Bearer token', async () => {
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

    const authenticate = createAuthenticate({
      findUser: async () => ({ authVersion: 0 }),
      isDatabaseConnected: () => true,
    });
    await authenticate(request, response, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.deepEqual(request.auth, { userId, role: 'user' });
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});

test('authentication middleware rejects tokens issued before a password reset', async () => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  try {
    const userId = new mongoose.Types.ObjectId().toString();
    const token = createAccessToken(userId, undefined, 0);
    const response = responseRecorder();
    let nextCalled = false;
    const authenticate = createAuthenticate({
      findUser: async () => ({ authVersion: 1 }),
      isDatabaseConnected: () => true,
    });
    await authenticate({ get: () => `Bearer ${token}` }, response, () => { nextCalled = true; });
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalled, false);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test('authorization middleware distinguishes unauthenticated and non-admin requests', () => {
  const authorizeAdmin = authorizeRoles('admin');
  const unauthenticated = responseRecorder();
  authorizeAdmin({}, unauthenticated, () => assert.fail('must reject an unauthenticated request'));
  assert.equal(unauthenticated.statusCode, 401);

  const regularUser = responseRecorder();
  authorizeAdmin({ auth: { userId: 'user-id', role: 'user' } }, regularUser, () => assert.fail('must reject a regular user'));
  assert.equal(regularUser.statusCode, 403);

  let nextCalled = false;
  authorizeAdmin({ auth: { userId: 'admin-id', role: 'admin' } }, responseRecorder(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

function resetTestHarness({ user = null, emailConfigured = true, deliverySucceeds = true, now = Date.now() } = {}) {
  const fixedNow = now;
  let savedEmail;
  const UserModel = {
    findOne(query) {
      return {
        select: async () => {
          if ('email' in query) return user?.email === query.email ? user : null;
          const expiry = query.resetPasswordExpiresAt?.$gt;
          return user?.resetPasswordTokenHash === query.resetPasswordTokenHash
            && user?.resetPasswordExpiresAt > expiry ? user : null;
        },
      };
    },
    async findOneAndUpdate(query, update) {
      if (!user || String(user._id) !== String(query._id)
        || user.resetPasswordTokenHash !== query.resetPasswordTokenHash) return null;
      if (update.$unset) {
        delete user.resetPasswordTokenHash;
        delete user.resetPasswordExpiresAt;
        return user;
      }
      if (!(user.resetPasswordExpiresAt > query.resetPasswordExpiresAt.$gt)) return null;
      Object.assign(user, update.$set);
      user.authVersion = (user.authVersion || 0) + update.$inc.authVersion;
      return user;
    },
  };
  const handlers = createPasswordResetHandlers({
    UserModel,
    emailConfigured: () => emailConfigured,
    deliverEmail: async (email, token) => { savedEmail = { email, token }; return deliverySucceeds; },
    isDatabaseConnected: () => true,
    audit: async () => null,
    now: () => now,
  });
  return { ...handlers, getDelivered: () => savedEmail, fixedNow };
}

test('forgot password returns the same generic response for an unknown email', async () => {
  const handlers = resetTestHarness();
  const response = responseRecorder();
  await handlers.forgotPassword({ body: { email: 'missing@example.com' } }, response);
  assert.equal(response.statusCode, 200);
  assert.match(response.body.message, /If an account exists/);
});

test('forgot password stores only a hash and sends a single-use reset token', async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: 'reset@example.com',
    authVersion: 0,
    async save() {},
  };
  const handlers = resetTestHarness({ user });
  const response = responseRecorder();
  await handlers.forgotPassword({ body: { email: ' RESET@example.com ' } }, response);
  const delivered = handlers.getDelivered();

  assert.equal(response.statusCode, 200);
  assert.ok(delivered.token);
  assert.equal(user.resetPasswordTokenHash, hashResetToken(delivered.token));
  assert.notEqual(user.resetPasswordTokenHash, delivered.token);
  assert.equal(user.resetPasswordExpiresAt.getTime(), handlers.fixedNow + PASSWORD_RESET_TTL_MS);
});

test('failed email delivery removes only the unsent reset token', async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: 'delivery-failure@example.com',
    async save() {},
  };
  const handlers = resetTestHarness({ user, deliverySucceeds: false });
  const response = responseRecorder();
  await handlers.forgotPassword({ body: { email: user.email } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(user.resetPasswordTokenHash, undefined);
  assert.equal(user.resetPasswordExpiresAt, undefined);
});

test('invalid reset tokens and invalid passwords are rejected', async () => {
  const handlers = resetTestHarness();
  const response = responseRecorder();
  await handlers.resetPassword({ body: { token: 'bad', password: 'long-enough-password' } }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error.message, /invalid or has expired/);

  const passwordResponse = responseRecorder();
  await handlers.resetPassword({ body: { token: randomBytes(32).toString('base64url'), password: 'short' } }, passwordResponse);
  assert.equal(passwordResponse.statusCode, 400);
  assert.ok(passwordResponse.body.error.fields.includes('password'));
});

test('expired reset tokens cannot change the password', async () => {
  const token = randomBytes(32).toString('base64url');
  const user = {
    _id: new mongoose.Types.ObjectId(),
    resetPasswordTokenHash: hashResetToken(token),
    resetPasswordExpiresAt: new Date(Date.now() - 1),
  };
  const handlers = resetTestHarness({ user });
  const response = responseRecorder();
  await handlers.resetPassword({ body: { token, password: 'new-password-123' } }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error.message, /invalid or has expired/);
});

test('reset changes the password hash, increments auth version, and rejects token reuse', async () => {
  const token = randomBytes(32).toString('base64url');
  const user = {
    _id: new mongoose.Types.ObjectId(),
    resetPasswordTokenHash: hashResetToken(token),
    resetPasswordExpiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    password: 'old-hash',
    authVersion: 2,
  };
  const handlers = resetTestHarness({ user });
  const response = responseRecorder();
  const newPassword = 'new-password-123';
  await handlers.resetPassword({ body: { token, password: newPassword } }, response);

  assert.equal(response.statusCode, 200);
  assert.notEqual(user.password, 'old-hash');
  assert.equal(await comparePassword(newPassword, user.password), true);
  assert.equal(user.authVersion, 3);
  assert.equal(user.resetPasswordTokenHash, null);

  const reusedResponse = responseRecorder();
  await handlers.resetPassword({ body: { token, password: 'another-password-123' } }, reusedResponse);
  assert.equal(reusedResponse.statusCode, 400);
});

test('email-disabled development mode does not look up users or create reset tokens', async () => {
  let lookups = 0;
  const user = { email: 'dev@example.com', async save() {} };
  const UserModel = { findOne() { lookups += 1; throw new Error('Unexpected user lookup'); } };
  const handlers = createPasswordResetHandlers({
    UserModel,
    emailConfigured: () => false,
    isDatabaseConnected: () => true,
    createToken: () => { throw new Error('Must not create a reset token'); },
  });
  const response = responseRecorder();
  await handlers.forgotPassword({ body: { email: user.email } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(lookups, 0);
});

function accountTestHarness(user, options = {}) {
  const UserModel = {
    findById() {
      return {
        select: async () => user,
        then(resolve, reject) { return Promise.resolve(user).then(resolve, reject); },
      };
    },
    async findOneAndUpdate(filter, update) {
      if (!user || String(user._id) !== String(filter._id) || (user.authVersion || 0) !== filter.authVersion) return null;
      if (update.$set.password) user.password = update.$set.password;
      user.authVersion = (user.authVersion || 0) + update.$inc.authVersion;
      return user;
    },
  };
  return createAccountHandlers({
    UserModel,
    isDatabaseConnected: () => true,
    audit: async () => null,
    ...options,
  });
}

test('GET /me returns only safe profile fields', async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Profile User',
    email: 'profile@example.com',
    createdAt: new Date(),
    updatedAt: new Date(),
    password: 'private-hash',
    resetPasswordTokenHash: 'private-reset-hash',
    authVersion: 4,
  };
  const handlers = accountTestHarness(user);
  const response = responseRecorder();
  await handlers.getMe({ auth: { userId: String(user._id) } }, response);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(Object.keys(response.body.data.user).sort(), ['createdAt', 'email', 'id', 'name', 'role', 'updatedAt']);
  assert.equal(JSON.stringify(response.body).includes('private-hash'), false);
  assert.equal(JSON.stringify(response.body).includes('authVersion'), false);
});

test('profile update trims and saves name while rejecting other fields and invalid names', async () => {
  let saveCount = 0;
  const auditEvents = [];
  const user = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Before',
    email: 'profile@example.com',
    async save() { saveCount += 1; },
  };
  const handlers = accountTestHarness(user, { audit: async (_response, event) => { auditEvents.push(event); return null; } });
  const response = responseRecorder();
  await handlers.updateMe({ auth: { userId: String(user._id) }, body: { name: '  Updated Name  ' } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(user.name, 'Updated Name');
  assert.equal(saveCount, 1);
  assert.equal(auditEvents[0].action, 'account.profile_updated');
  assert.deepEqual(auditEvents[0].metadata.changedFields, ['name']);

  const invalid = responseRecorder();
  await handlers.updateMe({ auth: { userId: String(user._id) }, body: { name: '   ' } }, invalid);
  assert.equal(invalid.statusCode, 400);

  const unsupported = responseRecorder();
  await handlers.updateMe({ auth: { userId: String(user._id) }, body: { name: 'Changed', role: 'admin' } }, unsupported);
  assert.equal(unsupported.statusCode, 400);
  assert.equal(user.name, 'Updated Name');
  assert.equal(user.email, 'profile@example.com');
});

test('password change validates current password and enforces existing password rules', async () => {
  const oldPassword = randomBytes(24).toString('base64url');
  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: 'change@example.com',
    name: 'Change User',
    role: 'user',
    authVersion: 0,
    password: await hashPassword(oldPassword),
  };
  const handlers = accountTestHarness(user);
  const wrongPassword = responseRecorder();
  await handlers.changePassword({ auth: { userId: String(user._id) }, body: { currentPassword: 'incorrect-password', newPassword: 'new-password-123' } }, wrongPassword);
  assert.equal(wrongPassword.statusCode, 400);

  const shortPassword = responseRecorder();
  await handlers.changePassword({ auth: { userId: String(user._id) }, body: { currentPassword: oldPassword, newPassword: 'short' } }, shortPassword);
  assert.equal(shortPassword.statusCode, 400);
  assert.equal(user.authVersion, 0);

  const roleAttempt = responseRecorder();
  await handlers.changePassword({ auth: { userId: String(user._id) }, body: { currentPassword: oldPassword, newPassword: 'new-password-123', role: 'admin' } }, roleAttempt);
  assert.equal(roleAttempt.statusCode, 400);
  assert.equal(user.role, 'user');
});

test('password change hashes the new password, increments auth version, and returns a replacement JWT', async () => {
  const oldPassword = randomBytes(24).toString('base64url');
  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: 'change@example.com',
    name: 'Change User',
    authVersion: 7,
    password: await hashPassword(oldPassword),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  process.env.JWT_EXPIRES_IN = '1h';
  try {
    const handlers = accountTestHarness(user);
    const response = responseRecorder();
    const nextPassword = 'updated-password-123';
    await handlers.changePassword({ auth: { userId: String(user._id) }, body: { currentPassword: oldPassword, newPassword: nextPassword } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(user.authVersion, 8);
    assert.equal(await comparePassword(nextPassword, user.password), true);
    assert.equal(verifyAccessToken(response.body.data.token).ver, 8);
    assert.equal(response.body.data.user.password, undefined);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});

function adminTestHarness(users, { adminCountOverride, audit = async () => null } = {}) {
  const UserModel = {
    find() {
      let skip = 0;
      let limit = 20;
      const query = {
        select() { return this; },
        sort() { return this; },
        skip(value) { skip = value; return this; },
        limit(value) { limit = value; return this; },
        lean() {
          const ordered = [...users].sort((a, b) => b.createdAt - a.createdAt);
          return Promise.resolve(ordered.slice(skip, skip + limit));
        },
      };
      return query;
    },
    async countDocuments(filter = {}) {
      if (filter.role === 'admin' && adminCountOverride !== undefined) return adminCountOverride;
      return filter.role ? users.filter((user) => user.role === filter.role).length : users.length;
    },
    findById(id) {
      return { select: async () => users.find((user) => String(user._id) === String(id)) || null };
    },
    async findOneAndUpdate(filter, update) {
      const target = users.find((user) => String(user._id) === String(filter._id));
      if (!target || target.role !== filter.role || (target.authVersion || 0) !== filter.authVersion) return null;
      target.role = update.$set.role;
      target.authVersion = (target.authVersion || 0) + update.$inc.authVersion;
      return target;
    },
  };
  return createAdminUserHandlers({ UserModel, isDatabaseConnected: () => true, audit });
}

function adminFixture(role, email) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: 'Test User',
    email,
    role,
    authVersion: 0,
    password: 'private-password-hash',
    resetPasswordTokenHash: 'private-reset-hash',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

test('admin user listing is paginated and returns only safe profile fields', async () => {
  const users = [adminFixture('admin', 'admin@example.com'), adminFixture('user', 'user@example.com')];
  const handlers = adminTestHarness(users);
  const response = responseRecorder();
  await handlers.listUsers({ query: { page: '1', limit: '1' } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.pagination.total, 2);
  assert.equal(response.body.pagination.limit, 1);
  assert.equal(response.body.data.length, 1);
  assert.deepEqual(Object.keys(response.body.data[0]).sort(), ['createdAt', 'email', 'id', 'name', 'role', 'updatedAt']);
  assert.equal(JSON.stringify(response.body).includes('private-password-hash'), false);
  assert.equal(JSON.stringify(response.body).includes('private-reset-hash'), false);
});

test('admin role change validates the role, increments auth version, and invalidates old sessions', async () => {
  const admin = adminFixture('admin', 'admin@example.com');
  const user = adminFixture('user', 'member@example.com');
  const auditEvents = [];
  const handlers = adminTestHarness([admin, user], { audit: async (_response, event) => { auditEvents.push(event); return null; } });
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  try {
    const oldToken = createAccessToken(user._id);
    const response = responseRecorder();
    await handlers.changeUserRole({
      params: { id: String(user._id) },
      body: { role: 'admin' },
      auth: { userId: String(admin._id), role: 'admin' },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.user.role, 'admin');
    assert.equal(user.authVersion, 1);
    assert.equal(auditEvents[0].action, 'admin.user_role_changed');
    assert.deepEqual(auditEvents[0].metadata, { previousRole: 'user', newRole: 'admin' });

    const authResponse = responseRecorder();
    await createAuthenticate({
      findUser: async () => user,
      isDatabaseConnected: () => true,
    })({ get: () => `Bearer ${oldToken}` }, authResponse, () => assert.fail('old token must be rejected'));
    assert.equal(authResponse.statusCode, 401);

    const invalidRole = responseRecorder();
    await handlers.changeUserRole({ params: { id: String(user._id) }, body: { role: 'owner' }, auth: { userId: String(admin._id), role: 'admin' } }, invalidRole);
    assert.equal(invalidRole.statusCode, 400);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test('admin cannot remove the last administrator or change their own role', async () => {
  const actor = adminFixture('admin', 'actor@example.com');
  const soleAdmin = adminFixture('admin', 'sole@example.com');
  const handlers = adminTestHarness([actor, soleAdmin], { adminCountOverride: 1 });
  const lastAdmin = responseRecorder();
  await handlers.changeUserRole({ params: { id: String(soleAdmin._id) }, body: { role: 'user' }, auth: { userId: String(actor._id), role: 'admin' } }, lastAdmin);
  assert.equal(lastAdmin.statusCode, 409);
  assert.match(lastAdmin.body.error.message, /last administrator/);

  const selfChange = responseRecorder();
  await handlers.changeUserRole({ params: { id: String(actor._id) }, body: { role: 'user' }, auth: { userId: String(actor._id), role: 'admin' } }, selfChange);
  assert.equal(selfChange.statusCode, 409);
  assert.equal(actor.role, 'admin');
});

test('concurrent reciprocal administrator demotions cannot leave the workspace without an admin', async () => {
  const firstAdmin = adminFixture('admin', 'first-admin@example.com');
  const secondAdmin = adminFixture('admin', 'second-admin@example.com');
  const users = [firstAdmin, secondAdmin];
  let initialCountCalls = 0;
  let releaseInitialCounts;
  const initialCountsReady = new Promise((resolve) => { releaseInitialCounts = resolve; });
  const UserModel = {
    findById(id) {
      return { select: async () => users.find((user) => String(user._id) === String(id)) || null };
    },
    async countDocuments(filter = {}) {
      if (filter.role !== 'admin') return users.length;
      if (initialCountCalls < 2) {
        initialCountCalls += 1;
        if (initialCountCalls === 2) releaseInitialCounts();
        await initialCountsReady;
        return 2;
      }
      return users.filter((user) => user.role === 'admin').length;
    },
    async findOneAndUpdate(filter, update) {
      const target = users.find((user) => String(user._id) === String(filter._id));
      if (!target || target.role !== filter.role || target.authVersion !== filter.authVersion) return null;
      target.role = update.$set.role;
      target.authVersion += update.$inc.authVersion;
      return target;
    },
  };
  const handlers = createAdminUserHandlers({ UserModel, isDatabaseConnected: () => true, audit: async () => null });
  const demote = (target, actor) => {
    const response = responseRecorder();
    return handlers.changeUserRole({
      params: { id: String(target._id) },
      body: { role: 'user' },
      auth: { userId: String(actor._id), role: 'admin' },
    }, response).then(() => response);
  };

  const responses = await Promise.all([
    demote(secondAdmin, firstAdmin),
    demote(firstAdmin, secondAdmin),
  ]);

  assert.ok(users.some((user) => user.role === 'admin'));
  assert.ok(responses.some((response) => response.statusCode === 409));
});
