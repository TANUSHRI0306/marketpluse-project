import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import createCrudController, { buildFilters } from '../src/controllers/createCrudController.js';
import Lead from '../src/models/Lead.js';

const STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost'];
const validId = '507f1f77bcf86cd799439011';
const leadFilters = {
  status: 'enum',
  source: 'enum',
  minScore: { kind: 'scoreRange', field: 'score', operator: '$gte' },
  maxScore: { kind: 'scoreRange', field: 'score', operator: '$lte' },
};

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Lead keeps its existing status enum and rejects unknown statuses', async () => {
  assert.deepEqual(Lead.schema.path('status').enumValues, STATUSES);
  const lead = new Lead({ status: 'negotiating' });
  await assert.rejects(lead.validate(), (error) => Boolean(error.errors.status));
});

test('lead list and update routes remain mounted behind authentication', async () => {
  const serverSource = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(serverSource, /app\.use\(['"]\/api\/leads['"],\s*authenticate,\s*leadRoutes\)/);
});

test('lead list filters validate source and bounded score ranges', () => {
  const Model = { schema: Lead.schema };
  assert.deepEqual(buildFilters({
    status: 'qualified', source: 'referral', minScore: '20', maxScore: '85.5',
  }, leadFilters, Model), {
    filters: { status: 'qualified', source: 'referral', score: { $gte: 20, $lte: 85.5 } },
  });
  for (const query of [
    { status: 'negotiating' },
    { minScore: '-1' },
    { maxScore: '101' },
    { minScore: 'NaN' },
    { minScore: '80', maxScore: '20' },
  ]) assert.ok(buildFilters(query, leadFilters, Model).error, JSON.stringify(query));
});

test('lead status updates use compare-and-set and audit only the safe old and new statuses', async () => {
  const events = [];
  const id = new mongoose.Types.ObjectId(validId);
  const actorId = new mongoose.Types.ObjectId();
  const calls = {};
  const Model = {
    modelName: 'Lead',
    findById(requestedId) {
      calls.findById = requestedId;
      return { select() { return this; }, lean: async () => ({ _id: id, status: 'new' }) };
    },
    findOneAndUpdate(filter, updates, options) {
      calls.update = { filter, updates, options };
      return {
        populate() { return this; },
        lean: async () => ({ _id: id, status: updates.status, notes: updates.notes }),
      };
    },
  };
  const controller = createCrudController({
    Model,
    fields: ['status', 'notes'],
    auditStatusTransitions: true,
    isDatabaseConnected: () => true,
    audit: async (_response, event) => { events.push(event); return null; },
  });
  const response = responseRecorder();
  await controller.update({
    params: { id: String(id) },
    auth: { userId: actorId },
    body: { status: 'qualified', notes: 'not copied into transition metadata' },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(calls.update.filter, { _id: String(id), status: 'new' });
  assert.deepEqual(calls.update.updates, { status: 'qualified', notes: 'not copied into transition metadata' });
  assert.equal(calls.update.options.runValidators, true);
  assert.deepEqual(events[0].metadata, {
    changedFields: ['status', 'notes'], previousStatus: 'new', newStatus: 'qualified',
  });
  assert.equal(JSON.stringify(events[0].metadata).includes('not copied'), false);
});

test('stale concurrent lead status updates return a conflict and are not audited as successful', async () => {
  let auditCalled = false;
  const Model = {
    modelName: 'Lead',
    findById() { return { select() { return this; }, lean: async () => ({ status: 'new' }) }; },
    findOneAndUpdate() { return { populate() { return this; }, lean: async () => null }; },
  };
  const controller = createCrudController({
    Model,
    fields: ['status'],
    auditStatusTransitions: true,
    isDatabaseConnected: () => true,
    audit: async () => { auditCalled = true; return null; },
  });
  const response = responseRecorder();
  await controller.update({ params: { id: validId }, body: { status: 'contacted' }, auth: { userId: new mongoose.Types.ObjectId() } }, response);

  assert.equal(response.statusCode, 409);
  assert.equal(auditCalled, false);
});
