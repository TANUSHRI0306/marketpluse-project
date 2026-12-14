import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { createLeadActivityHandlers } from '../src/controllers/leadActivityController.js';
import { createFollowUpHandlers } from '../src/controllers/followUpController.js';
import { createLeadPriorityHandler } from '../src/controllers/leadPriorityController.js';
import Lead from '../src/models/Lead.js';
import LeadActivity from '../src/models/LeadActivity.js';

const leadId = new mongoose.Types.ObjectId();
const activityId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();
const otherUserId = new mongoose.Types.ObjectId();

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function leadModel() {
  return { findById: () => ({ select() { return this; }, lean: async () => ({ _id: leadId }) }) };
}

test('LeadActivity validates activity fields and Follow-up is the only completable type', async () => {
  const activity = new LeadActivity({ lead: leadId, actor: userId, type: 'follow-up', description: 'Call the prospect', dueDate: new Date() });
  await activity.validate();
  await assert.rejects(new LeadActivity({ lead: leadId, actor: userId, type: 'invalid', description: 'x' }).validate());
  await assert.rejects(new LeadActivity({ lead: leadId, actor: userId, type: 'note', description: 'x', isCompleted: true }).validate());
  await assert.rejects(new LeadActivity({ lead: leadId, actor: userId, type: 'meeting', description: 'x', dueDate: new Date() }).validate());
  assert.ok(LeadActivity.schema.indexes().some(([index]) => index.type === 1 && index.isCompleted === 1 && index.dueDate === 1));
});

test('activities are listed newest-first with pagination and safe actor display fields', async () => {
  const calls = {};
  const ActivityModel = {
    find(filter) {
      calls.filter = filter;
      return {
        populate(value) { calls.populate = value; return this; },
        sort(value) { calls.sort = value; return this; },
        skip(value) { calls.skip = value; return this; },
        limit(value) { calls.limit = value; return this; },
        lean: async () => [{
          _id: activityId, lead: leadId, actor: { _id: userId, name: 'Rep', email: 'not-returned@example.test' },
          type: 'note', description: 'Spoke with the prospect', dueDate: null, isCompleted: false,
          createdAt: new Date(), updatedAt: new Date(), password: 'never-return',
        }],
      };
    },
    countDocuments: async () => 21,
  };
  const handlers = createLeadActivityHandlers({ LeadModel: leadModel(), ActivityModel, isDatabaseConnected: () => true });
  const response = responseRecorder();
  await handlers.list({ params: { leadId: String(leadId) }, query: { page: '2', limit: '10' } }, response);
  assert.deepEqual(calls.filter, { lead: leadId });
  assert.deepEqual(calls.sort, { createdAt: -1, _id: -1 });
  assert.equal(calls.skip, 10);
  assert.equal(calls.limit, 10);
  assert.deepEqual(response.body.pagination, { page: 2, limit: 10, total: 21, totalPages: 3 });
  assert.deepEqual(response.body.data[0].actor, { id: String(userId), name: 'Rep' });
  assert.equal('password' in response.body.data[0], false);
  assert.equal(response.body.data[0].actor.email, undefined);
});

test('activity creation uses the authenticated actor and rejects actor or lead spoofing', async () => {
  const saved = [];
  class FakeActivity {
    constructor(value) { Object.assign(this, value); this._id = activityId; this.createdAt = new Date(); this.updatedAt = this.createdAt; }
    async validate() {}
    async save() { saved.push(this); }
    async populate() { this.actor = { _id: userId, name: 'Rep' }; return this; }
  }
  const auditEvents = [];
  const handlers = createLeadActivityHandlers({
    LeadModel: leadModel(), ActivityModel: FakeActivity, isDatabaseConnected: () => true,
    audit: async (_response, event) => { auditEvents.push(event); return null; },
  });
  const forbiddenFields = responseRecorder();
  await handlers.create({ params: { leadId: String(leadId) }, auth: { userId }, body: { type: 'note', description: 'Note', actor: String(otherUserId), lead: String(otherUserId) } }, forbiddenFields);
  assert.equal(forbiddenFields.statusCode, 400);
  assert.equal(saved.length, 0);

  const response = responseRecorder();
  await handlers.create({ params: { leadId: String(leadId) }, auth: { userId }, body: { type: 'follow-up', description: 'Call back', dueDate: '2026-12-15T10:30:00Z' } }, response);
  assert.equal(response.statusCode, 201);
  assert.equal(String(saved[0].actor._id), String(userId));
  assert.equal(saved[0].isCompleted, false);
  assert.equal(auditEvents[0].action, 'lead.activity_created');
  assert.equal('description' in auditEvents[0].metadata, false);
});

test('activity input validates IDs, descriptions, types, dates, and pagination', async () => {
  const handlers = createLeadActivityHandlers({ LeadModel: leadModel(), ActivityModel: {}, isDatabaseConnected: () => true });
  for (const [params, body, expected] of [
    [{ leadId: 'bad' }, { type: 'note', description: 'x' }, 400],
    [{ leadId: String(leadId) }, { type: 'other', description: 'x' }, 400],
    [{ leadId: String(leadId) }, { type: 'note', description: '   ' }, 400],
    [{ leadId: String(leadId) }, { type: 'note', description: 'x'.repeat(2001) }, 400],
    [{ leadId: String(leadId) }, { type: 'follow-up', description: 'x', dueDate: '2026-02-30' }, 400],
  ]) {
    const response = responseRecorder();
    await handlers.create({ params, body, auth: { userId } }, response);
    assert.equal(response.statusCode, expected);
  }
  const pagination = responseRecorder();
  await handlers.list({ params: { leadId: String(leadId) }, query: { page: '0' } }, pagination);
  assert.equal(pagination.statusCode, 400);
});

test('activity edits and deletes require the author or an administrator', async () => {
  const current = {
    _id: activityId, lead: leadId, actor: otherUserId, type: 'note', description: 'Original', dueDate: null, isCompleted: false,
    async validate() {}, async save() {}, async populate() { this.actor = { _id: otherUserId, name: 'Other' }; return this; },
  };
  const calls = [];
  const ActivityModel = {
    findOne: async () => current,
    deleteOne: async (filter) => calls.push(filter),
  };
  const auditEvents = [];
  const handlers = createLeadActivityHandlers({
    LeadModel: leadModel(), ActivityModel, isDatabaseConnected: () => true,
    audit: async (_response, event) => { auditEvents.push(event); return null; },
  });
  const userResponse = responseRecorder();
  await handlers.update({ params: { leadId: String(leadId), activityId: String(activityId) }, body: { description: 'Changed' }, auth: { userId, role: 'user' } }, userResponse);
  assert.equal(userResponse.statusCode, 403);
  const adminResponse = responseRecorder();
  await handlers.update({ params: { leadId: String(leadId), activityId: String(activityId) }, body: { description: 'Changed' }, auth: { userId, role: 'admin' } }, adminResponse);
  assert.equal(adminResponse.statusCode, 200);
  assert.equal(current.description, 'Changed');
  assert.equal(auditEvents[0].action, 'lead.activity_updated');
  assert.deepEqual(auditEvents[0].metadata.changedFields, ['description']);
  const deleteResponse = responseRecorder();
  await handlers.remove({ params: { leadId: String(leadId), activityId: String(activityId) }, auth: { userId, role: 'user' } }, deleteResponse);
  assert.equal(deleteResponse.statusCode, 403);
  assert.equal(calls.length, 0);
  current.actor = userId;
  const ownerDeleteResponse = responseRecorder();
  await handlers.remove({ params: { leadId: String(leadId), activityId: String(activityId) }, auth: { userId, role: 'user' } }, ownerDeleteResponse);
  assert.equal(ownerDeleteResponse.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(auditEvents.at(-1).action, 'lead.activity_deleted');
});

test('only follow-ups can be completed and repeated completion does not create another audit event', async () => {
  const current = {
    _id: activityId, lead: leadId, actor: userId, type: 'follow-up', isCompleted: false,
    populate: async () => current,
  };
  let updateCount = 0;
  const ActivityModel = {
    findOne: async () => current,
    findOneAndUpdate(_filter, update) {
      updateCount += 1;
      current.isCompleted = update.$set.isCompleted;
      return { populate: async () => current };
    },
  };
  const auditEvents = [];
  const handlers = createLeadActivityHandlers({
    LeadModel: leadModel(), ActivityModel, isDatabaseConnected: () => true,
    audit: async (_response, event) => { auditEvents.push(event); return null; },
  });
  const request = { params: { leadId: String(leadId), activityId: String(activityId) }, body: { isCompleted: true }, auth: { userId, role: 'user' } };
  const first = responseRecorder();
  await handlers.setCompletion(request, first);
  const retry = responseRecorder();
  await handlers.setCompletion(request, retry);
  assert.equal(first.statusCode, 200);
  assert.equal(retry.statusCode, 200);
  assert.equal(updateCount, 1);
  assert.equal(auditEvents.length, 1);
  assert.equal(auditEvents[0].action, 'lead.follow_up_completed');
});

test('priority defaults for old leads and priority changes are validated and audited', async () => {
  const legacyLead = new Lead({ status: 'new' });
  await legacyLead.validate();
  assert.equal(legacyLead.priority, 'normal');
  await assert.rejects(new Lead({ priority: 'urgent' }).validate());
  let updateFilter;
  let auditEvent;
  const lead = { _id: leadId, priority: 'high' };
  const LeadModel = {
    findById: () => ({ select() { return this; }, lean: async () => ({ _id: leadId }) }),
    findOneAndUpdate(filter, update) {
      updateFilter = filter;
      lead.priority = update.$set.priority;
      return { populate() { return this; }, lean: async () => lead };
    },
  };
  const handler = createLeadPriorityHandler({
    LeadModel, isDatabaseConnected: () => true,
    audit: async (_response, event) => { auditEvent = event; return null; },
  });
  const invalid = responseRecorder();
  await handler({ params: { id: String(leadId) }, body: { priority: 'urgent' } }, invalid);
  assert.equal(invalid.statusCode, 400);
  const response = responseRecorder();
  await handler({ params: { id: String(leadId) }, body: { priority: 'high' }, auth: { userId } }, response);
  assert.deepEqual(updateFilter.$or, [{ priority: { $exists: false } }, { priority: null }]);
  assert.equal(auditEvent.action, 'lead.priority_changed');
  assert.deepEqual(auditEvent.metadata, { changedFields: ['priority'], previousPriority: 'normal', newPriority: 'high' });
});

test('follow-up filters handle upcoming, overdue, completion, dates, and invalid ranges', async () => {
  const filters = [];
  const ActivityModel = {
    find(filter) {
      filters.push(filter);
      return {
        populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; },
        lean: async () => [],
      };
    },
    countDocuments: async () => 0,
  };
  const handler = createFollowUpHandlers({ ActivityModel, isDatabaseConnected: () => true, now: () => new Date('2026-06-15T12:00:00Z') });
  for (const [query, expectedStatus, expectedDue] of [
    [{ scope: 'upcoming' }, false, { $exists: true, $ne: null, $gte: new Date('2026-06-15T12:00:00Z') }],
    [{ scope: 'overdue' }, false, { $exists: true, $ne: null, $lt: new Date('2026-06-15T12:00:00Z') }],
    [{ scope: 'all', completed: 'true', from: '2026-06-01', to: '2026-06-30' }, true, { $exists: true, $ne: null, $gte: new Date('2026-06-01T00:00:00.000Z'), $lt: new Date('2026-07-01T00:00:00.000Z') }],
  ]) {
    const response = responseRecorder();
    await handler({ query, auth: { userId } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(filters.at(-1).isCompleted, expectedStatus);
    assert.deepEqual(filters.at(-1).dueDate, expectedDue);
  }
  const invalid = responseRecorder();
  await handler({ query: { scope: 'upcoming', completed: 'true' }, auth: { userId } }, invalid);
  assert.equal(invalid.statusCode, 400);
  const reversed = responseRecorder();
  await handler({ query: { from: '2026-07-01', to: '2026-06-01' }, auth: { userId } }, reversed);
  assert.equal(reversed.statusCode, 400);
});

test('activity and follow-up endpoints are mounted behind authentication', async () => {
  const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const leads = await readFile(new URL('../src/routes/leads.js', import.meta.url), 'utf8');
  assert.match(server, /app\.use\(['"]\/api\/leads['"],\s*authenticate,\s*leadRoutes\)/);
  assert.match(server, /app\.use\(['"]\/api\/follow-ups['"],\s*authenticate,\s*followUpRoutes\)/);
  assert.match(leads, /router\.patch\(['"]\/:id\/priority['"],\s*updateLeadPriority\)/);
  assert.match(leads, /leadActivityRoutes/);
});
