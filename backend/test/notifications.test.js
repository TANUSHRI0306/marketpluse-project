import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import createCrudController from '../src/controllers/createCrudController.js';
import { createNotificationHandlers } from '../src/controllers/notificationController.js';
import Notification from '../src/models/Notification.js';
import notificationRoutes from '../src/routes/notifications.js';
import { createStatusNotificationEmitter } from '../src/services/notifications.js';

const recipientId = '507f1f77bcf86cd799439011';
const notificationId = '507f191e810c19729de860ea';
const entityId = '507f1f77bcf86cd799439012';
const fixedDate = new Date('2026-12-14T10:00:00.000Z');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function notification(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(notificationId),
    recipient: new mongoose.Types.ObjectId(recipientId),
    type: 'lead_status_changed',
    title: 'Lead status changed',
    message: 'A lead moved from new to qualified.',
    entityType: 'Lead',
    entityId: new mongoose.Types.ObjectId(entityId),
    isRead: false,
    readAt: null,
    createdAt: fixedDate,
    eventKey: 'private-dedupe-value',
    ...overrides,
  };
}

test('Notification model has recipient/read indexes, per-recipient dedupe, and 90-day retention', () => {
  const indexes = Notification.schema.indexes();
  assert.ok(indexes.some(([keys]) => keys.recipient === 1 && keys.createdAt === -1));
  assert.ok(indexes.some(([keys]) => keys.recipient === 1 && keys.isRead === 1 && keys.createdAt === -1));
  assert.ok(indexes.some(([keys, options]) => keys.recipient === 1 && keys.eventKey === 1 && options.unique));
  assert.ok(indexes.some(([keys, options]) => keys.createdAt === 1 && options.expireAfterSeconds === 90 * 24 * 60 * 60));
});

test('notifications router authenticates all notification endpoints', async () => {
  const authLayer = notificationRoutes.stack[0];
  assert.ok(authLayer);
  const response = responseRecorder();
  let nextCalled = false;
  await authLayer.handle({ get: () => undefined }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('notification list is recipient-scoped, paginated, sorted, and returns safe fields only', async () => {
  const row = notification({ recipient: { _id: new mongoose.Types.ObjectId(recipientId), email: 'private@example.com' } });
  const calls = {};
  const Model = {
    find(filter) {
      calls.filter = filter;
      const query = {
        select(fields) { calls.select = fields; return this; },
        sort(value) { calls.sort = value; return this; },
        skip(value) { calls.skip = value; return this; },
        limit(value) { calls.limit = value; return this; },
        lean: async () => [row],
      };
      return query;
    },
    countDocuments: async (filter) => { calls.countFilter = filter; return 31; },
  };
  const response = responseRecorder();
  const handler = createNotificationHandlers({ NotificationModel: Model, isDatabaseConnected: () => true }).list;
  await handler({ auth: { userId: recipientId }, query: { page: '2', limit: '15' } }, response);

  assert.deepEqual(calls.filter, { recipient: recipientId });
  assert.deepEqual(calls.countFilter, { recipient: recipientId });
  assert.deepEqual(calls.sort, { createdAt: -1 });
  assert.equal(calls.skip, 15);
  assert.equal(calls.limit, 15);
  assert.deepEqual(response.body.pagination, { page: 2, limit: 15, total: 31, totalPages: 3 });
  assert.deepEqual(Object.keys(response.body.data[0]), ['id', 'type', 'title', 'message', 'entityType', 'entityId', 'isRead', 'readAt', 'createdAt']);
  assert.equal(JSON.stringify(response.body).includes('private'), false);
});

test('unread count and mark-all-read operate only on the current recipient', async () => {
  const calls = [];
  const Model = {
    countDocuments: async (filter) => { calls.push(['count', filter]); return 4; },
    updateMany: async (filter, update) => { calls.push(['update', filter, update]); return { modifiedCount: 4 }; },
  };
  const handlers = createNotificationHandlers({ NotificationModel: Model, isDatabaseConnected: () => true, now: () => fixedDate });
  const countResponse = responseRecorder();
  await handlers.unreadCount({ auth: { userId: recipientId } }, countResponse);
  const markResponse = responseRecorder();
  await handlers.markAllRead({ auth: { userId: recipientId } }, markResponse);

  assert.deepEqual(calls[0], ['count', { recipient: recipientId, isRead: false }]);
  assert.deepEqual(calls[1], ['update', { recipient: recipientId, isRead: false }, { $set: { isRead: true, readAt: fixedDate } }]);
  assert.deepEqual(countResponse.body.data, { unreadCount: 4 });
  assert.deepEqual(markResponse.body.data, { modifiedCount: 4 });
});

test('a notification can be marked read and deleted only through recipient-scoped filters', async () => {
  const calls = [];
  const row = notification({ isRead: true, readAt: fixedDate });
  const Model = {
    findOneAndUpdate(filter, update) {
      calls.push(['read', filter, update]);
      return { select() { return this; }, lean: async () => row };
    },
    async findOneAndDelete(filter) { calls.push(['delete', filter]); return { _id: row._id }; },
  };
  const handlers = createNotificationHandlers({ NotificationModel: Model, isDatabaseConnected: () => true, now: () => fixedDate });
  const readResponse = responseRecorder();
  await handlers.markRead({ params: { id: notificationId }, auth: { userId: recipientId } }, readResponse);
  const deleteResponse = responseRecorder();
  await handlers.remove({ params: { id: notificationId }, auth: { userId: recipientId } }, deleteResponse);

  assert.deepEqual(calls[0], ['read', { _id: notificationId, recipient: recipientId }, { $set: { isRead: true, readAt: fixedDate } }]);
  assert.deepEqual(calls[1], ['delete', { _id: notificationId, recipient: recipientId }]);
  assert.equal(readResponse.body.data.isRead, true);
  assert.equal(JSON.stringify(readResponse.body).includes('eventKey'), false);
  assert.deepEqual(deleteResponse.body.data, { id: notificationId });
});

test('mark-read and delete reject invalid IDs and cannot act on another recipient notification', async () => {
  let updates = 0;
  let deletes = 0;
  const Model = {
    findOneAndUpdate() {
      updates += 1;
      return { select() { return this; }, lean: async () => null };
    },
    async findOneAndDelete() { deletes += 1; return null; },
  };
  const handlers = createNotificationHandlers({ NotificationModel: Model, isDatabaseConnected: () => true });
  const invalidRead = responseRecorder();
  await handlers.markRead({ params: { id: 'bad' }, auth: { userId: recipientId } }, invalidRead);
  assert.equal(invalidRead.statusCode, 400);
  assert.equal(updates, 0);
  const privateRead = responseRecorder();
  await handlers.markRead({ params: { id: notificationId }, auth: { userId: recipientId } }, privateRead);
  assert.equal(privateRead.statusCode, 404);
  const privateDelete = responseRecorder();
  await handlers.remove({ params: { id: notificationId }, auth: { userId: recipientId } }, privateDelete);
  assert.equal(privateDelete.statusCode, 404);
  assert.equal(updates, 1);
  assert.equal(deletes, 1);
});

test('pagination and database availability are validated before notification queries', async () => {
  let called = false;
  const handlers = createNotificationHandlers({
    NotificationModel: { find() { called = true; }, countDocuments() { called = true; } },
    isDatabaseConnected: () => false,
  });
  const invalid = responseRecorder();
  await handlers.list({ auth: { userId: recipientId }, query: { page: '0' } }, invalid);
  assert.equal(invalid.statusCode, 400);
  assert.equal(called, false);
  const offline = responseRecorder();
  await handlers.unreadCount({ auth: { userId: recipientId } }, offline);
  assert.equal(offline.statusCode, 503);
  assert.equal(called, false);
});

test('status notifications fan out to other users once per recipient and use safe messages', async () => {
  const actorId = new mongoose.Types.ObjectId();
  const firstRecipient = new mongoose.Types.ObjectId();
  const secondRecipient = new mongoose.Types.ObjectId();
  const bulkCalls = [];
  const UserModel = {
    find(filter) {
      assert.deepEqual(filter, { _id: { $ne: actorId } });
      return { select() { return this; }, lean: async () => [{ _id: firstRecipient }, { _id: secondRecipient }] };
    },
  };
  const emitter = createStatusNotificationEmitter({
    UserModel,
    NotificationModel: { bulkWrite: async (operations, options) => { bulkCalls.push({ operations, options }); } },
  });
  const event = {
    actorId,
    entityType: 'Lead',
    targetEntityId: new mongoose.Types.ObjectId(entityId),
    previousStatus: 'new',
    newStatus: 'qualified',
    updatedAt: fixedDate,
  };
  await emitter(event);
  await emitter(event);

  assert.equal(bulkCalls.length, 2);
  assert.equal(bulkCalls[0].operations.length, 2);
  assert.equal(bulkCalls[0].options.ordered, false);
  assert.ok(bulkCalls[0].operations.every(({ updateOne }) => updateOne.upsert));
  assert.deepEqual(bulkCalls[0].operations.map(({ updateOne }) => updateOne.filter.recipient), [firstRecipient, secondRecipient]);
  assert.ok(bulkCalls[0].operations.every(({ updateOne }) => updateOne.update.$setOnInsert.message === 'A lead moved from new to qualified.'));
  assert.deepEqual(
    bulkCalls[0].operations.map(({ updateOne }) => updateOne.filter.eventKey),
    bulkCalls[1].operations.map(({ updateOne }) => updateOne.filter.eventKey),
  );
  assert.equal(JSON.stringify(bulkCalls).includes(String(actorId)), false);

  await emitter({ ...event, entityType: 'Campaign', previousStatus: 'draft', newStatus: 'active' });
  assert.ok(bulkCalls[2].operations.every(({ updateOne }) => updateOne.update.$setOnInsert.type === 'campaign_status_changed'));
  assert.equal(bulkCalls[2].operations[0].updateOne.update.$setOnInsert.message, 'A campaign moved from draft to active.');
});

test('notification-write failure is logged safely and does not fail the business update', async () => {
  const logMessages = [];
  const emitter = createStatusNotificationEmitter({
    UserModel: { find() { throw new Error('private database connection details'); } },
    NotificationModel: {},
    logger: (message) => logMessages.push(message),
  });
  const record = { _id: new mongoose.Types.ObjectId(), status: 'active', updatedAt: fixedDate };
  const Model = {
    modelName: 'Campaign',
    findById() { return { select() { return this; }, lean: async () => ({ status: 'draft' }) }; },
    findOneAndUpdate() { return { populate() { return this; }, lean: async () => record }; },
  };
  const controller = createCrudController({
    Model,
    fields: ['status'],
    afterStatusTransition: emitter,
    isDatabaseConnected: () => true,
    audit: async () => null,
  });
  const response = responseRecorder();
  await controller.update({
    params: { id: String(record._id) },
    auth: { userId: new mongoose.Types.ObjectId() },
    body: { status: 'active' },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(logMessages, ['MarketPulse notification creation failed. The business update remains saved.']);
  assert.equal(JSON.stringify(logMessages).includes('private database connection details'), false);
});
