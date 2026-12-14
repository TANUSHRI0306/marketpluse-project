import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { createLeadAssignmentHandler } from '../src/controllers/leadAssignmentController.js';
import { buildFilters } from '../src/controllers/createCrudController.js';
import Lead from '../src/models/Lead.js';
import Notification from '../src/models/Notification.js';
import { createLeadAssignmentNotificationEmitter } from '../src/services/notifications.js';
import authorizeRoles from '../src/middleware/authorizeRoles.js';

const leadId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function assignmentHarness({ currentAssignee = null, existingUser = true } = {}) {
  const auditEvents = [];
  const notificationEvents = [];
  const updates = [];
  const assignedUser = { _id: userId, name: 'Sales User', email: 'sales@example.test' };
  const LeadModel = {
    findById() {
      return {
        select() { return this; },
        populate() { return this; },
        lean: async () => ({ _id: leadId, assignedTo: currentAssignee }),
      };
    },
    findOneAndUpdate(filter, update) {
      updates.push({ filter, update });
      const record = { _id: leadId, assignedTo: update.$set.assignedTo, updatedAt: new Date('2026-01-01T00:00:00Z') };
      return { populate() { return this; }, lean: async () => record };
    },
  };
  const UserModel = {
    findById: () => ({ select() { return this; }, lean: async () => existingUser ? assignedUser : null }),
  };
  const handler = createLeadAssignmentHandler({
    LeadModel,
    UserModel,
    isDatabaseConnected: () => true,
    audit: async (_response, event) => { auditEvents.push(event); return null; },
    notify: async (event) => notificationEvents.push(event),
  });
  return { handler, auditEvents, notificationEvents, updates };
}

test('Lead assignment is optional and legacy lead records remain valid', async () => {
  const lead = new Lead({ status: 'new' });
  await lead.validate();
  assert.equal(lead.assignedTo, null);
});

test('assignment route is authenticated and restricted to administrators', async () => {
  const routes = await readFile(new URL('../src/routes/leads.js', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /app\.use\(['"]\/api\/leads['"],\s*authenticate,\s*leadRoutes\)/);
  assert.match(routes, /router\.patch\(['"]\/:id\/assignment['"],\s*authorizeRoles\('admin'\),\s*assignLead\)/);
  const response = responseRecorder();
  authorizeRoles('admin')({ auth: { role: 'user' } }, response, () => assert.fail('regular user was authorized'));
  assert.equal(response.statusCode, 403);
});

test('assignment rejects invalid IDs and nonexistent users safely', async () => {
  const harness = assignmentHarness({ existingUser: false });
  const invalidIdResponse = responseRecorder();
  await harness.handler({ params: { id: 'bad-id' }, body: { assignedTo: String(userId) }, auth: { userId: adminId } }, invalidIdResponse);
  assert.equal(invalidIdResponse.statusCode, 400);

  const invalidUserIdResponse = responseRecorder();
  await harness.handler({ params: { id: String(leadId) }, body: { assignedTo: 'bad-id' }, auth: { userId: adminId } }, invalidUserIdResponse);
  assert.equal(invalidUserIdResponse.statusCode, 400);

  const missingUserResponse = responseRecorder();
  await harness.handler({ params: { id: String(leadId) }, body: { assignedTo: String(userId) }, auth: { userId: adminId } }, missingUserResponse);
  assert.equal(missingUserResponse.statusCode, 404);
  assert.equal(harness.updates.length, 0);
});

test('assignment and reassignment audit safe previous and new assignee IDs', async () => {
  const first = assignmentHarness();
  const firstResponse = responseRecorder();
  await first.handler({ params: { id: String(leadId) }, body: { assignedTo: String(userId) }, auth: { userId: adminId } }, firstResponse);
  assert.equal(firstResponse.statusCode, 200);
  assert.equal(firstResponse.body.data.assignedTo, String(userId));
  assert.deepEqual(first.auditEvents[0].metadata, {
    changedFields: ['assignedTo'], previousAssigneeId: null, newAssigneeId: String(userId),
  });
  assert.equal(first.notificationEvents[0].recipientId, String(userId));

  const previousId = new mongoose.Types.ObjectId();
  const second = assignmentHarness({ currentAssignee: previousId });
  const secondResponse = responseRecorder();
  await second.handler({ params: { id: String(leadId) }, body: { assignedTo: String(userId) }, auth: { userId: adminId } }, secondResponse);
  assert.equal(second.auditEvents[0].metadata.previousAssigneeId, String(previousId));
  assert.equal(second.auditEvents[0].metadata.newAssigneeId, String(userId));
});

test('an administrator can unassign a lead and records a null new assignee', async () => {
  const previousId = new mongoose.Types.ObjectId();
  const harness = assignmentHarness({ currentAssignee: previousId });
  const response = responseRecorder();
  await harness.handler({ params: { id: String(leadId) }, body: { assignedTo: null }, auth: { userId: adminId } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(harness.updates[0].update.$set.assignedTo, null);
  assert.deepEqual(harness.auditEvents[0].metadata, {
    changedFields: ['assignedTo'], previousAssigneeId: String(previousId), newAssigneeId: null,
  });
  assert.equal(harness.notificationEvents.length, 0);
});

test('ordinary lead CRUD whitelist cannot change assignment; no-op assignment creates no duplicate event', async () => {
  const leadController = await readFile(new URL('../src/controllers/leadController.js', import.meta.url), 'utf8');
  assert.doesNotMatch(leadController, /fields:\s*\[[^\]]*assignedTo/);
  const harness = assignmentHarness({ currentAssignee: userId });
  const response = responseRecorder();
  await harness.handler({ params: { id: String(leadId) }, body: { assignedTo: String(userId) }, auth: { userId: adminId } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(harness.updates.length, 0);
  assert.equal(harness.auditEvents.length, 0);
  assert.equal(harness.notificationEvents.length, 0);
});

test('assigned and unassigned filters are validated and include legacy null references', () => {
  assert.deepEqual(buildFilters({ assignedTo: String(userId) }, { assignedTo: 'objectId' }, Lead), {
    filters: { assignedTo: userId },
  });
  assert.deepEqual(buildFilters({ unassigned: 'true' }, { unassigned: 'unassigned' }, Lead), { filters: { assignedTo: null } });
  assert.deepEqual(buildFilters({ unassigned: 'false' }, { unassigned: 'unassigned' }, Lead), { filters: { assignedTo: { $ne: null } } });
  assert.ok(buildFilters({ assignedTo: 'bad' }, { assignedTo: 'objectId' }, Lead).error);
  assert.ok(buildFilters({ unassigned: 'yes' }, { unassigned: 'unassigned' }, Lead).error);
  assert.ok(buildFilters({ assignedTo: String(userId), unassigned: 'true' }, { assignedTo: 'objectId', unassigned: 'unassigned' }, Lead).error);
});

test('assignment notification is scoped to the new recipient, deduplicated, and uses safe content', async () => {
  const writes = [];
  const emit = createLeadAssignmentNotificationEmitter({
    NotificationModel: { updateOne: async (...args) => writes.push(args) },
    logger: () => assert.fail('notification unexpectedly failed'),
  });
  const event = {
    actorId: adminId,
    recipientId: userId,
    leadId,
    previousAssigneeId: null,
    newAssigneeId: userId,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  await emit(event);
  await emit(event);
  assert.equal(writes.length, 2);
  assert.equal(writes[0][0].recipient, userId);
  assert.equal(writes[0][0].eventKey, writes[1][0].eventKey);
  assert.equal(writes[0][1].$setOnInsert.type, 'lead_assigned');
  assert.equal(writes[0][1].$setOnInsert.entityId, leadId);
  assert.equal(Notification.schema.path('type').enumValues.includes('lead_assigned'), true);
  await emit({ ...event, actorId: adminId, recipientId: adminId, newAssigneeId: adminId });
  assert.equal(writes.length, 2);
});

test('assignment notification failures are swallowed and logged without sensitive details', async () => {
  const logs = [];
  const emit = createLeadAssignmentNotificationEmitter({
    NotificationModel: { updateOne: async () => { throw new Error('private db details'); } },
    logger: (message) => logs.push(message),
  });
  await assert.doesNotReject(emit({
    actorId: adminId,
    recipientId: userId,
    leadId,
    previousAssigneeId: null,
    newAssigneeId: userId,
    updatedAt: new Date(),
  }));
  assert.equal(logs.length, 1);
  assert.equal(logs[0].includes('private db details'), false);
});
