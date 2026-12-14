import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createAuditLogHandlers } from '../src/controllers/auditLogController.js';
import createCrudController from '../src/controllers/createCrudController.js';
import { AuditLogWriteError, auditOrRespond, createAuditLogger } from '../src/services/auditLog.js';
import authorizeRoles from '../src/middleware/authorizeRoles.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('audit logger records events with allowlisted metadata only', async () => {
  let saved;
  class FakeAuditLog {
    constructor(value) { this.value = value; }
    async save() { saved = this.value; }
  }
  const logger = createAuditLogger({ AuditLogModel: FakeAuditLog });
  const actorId = new mongoose.Types.ObjectId();
  const targetId = new mongoose.Types.ObjectId();
  await logger({
    actorId,
    action: 'company.updated',
    entityType: 'Company',
    targetEntityId: targetId,
    metadata: {
      changedFields: ['name', 'password', 'secret', 'email'],
      token: 'must-not-be-stored',
      rawBody: { password: 'must-not-be-stored' },
    },
    password: 'must-not-be-stored',
  });

  assert.equal(saved.actor, actorId);
  assert.equal(saved.targetEntityId, targetId);
  assert.equal(saved.action, 'company.updated');
  assert.deepEqual(saved.metadata, { changedFields: ['name', 'email'] });
  assert.equal(JSON.stringify(saved).includes('must-not-be-stored'), false);
  assert.ok(saved.timestamp instanceof Date);
});

test('audit logger preserves valid lead status transitions and excludes other values', async () => {
  let saved;
  class FakeAuditLog {
    constructor(value) { this.value = value; }
    async save() { saved = this.value; }
  }
  const logger = createAuditLogger({ AuditLogModel: FakeAuditLog });
  await logger({
    actorId: new mongoose.Types.ObjectId(),
    action: 'lead.updated',
    entityType: 'Lead',
    metadata: {
      previousStatus: 'new',
      newStatus: 'qualified',
      rawBody: { notes: 'private details' },
      token: 'private token',
    },
  });

  assert.deepEqual(saved.metadata, { previousStatus: 'new', newStatus: 'qualified' });
  assert.equal(JSON.stringify(saved).includes('private'), false);
});

test('audit logger stores only valid assignee IDs for assignment events', async () => {
  let saved;
  class FakeAuditLog {
    constructor(value) { this.value = value; }
    async save() { saved = this.value; }
  }
  const logger = createAuditLogger({ AuditLogModel: FakeAuditLog });
  const previousAssigneeId = new mongoose.Types.ObjectId();
  const newAssigneeId = new mongoose.Types.ObjectId();
  await logger({
    actorId: new mongoose.Types.ObjectId(),
    action: 'lead.assigned',
    entityType: 'Lead',
    metadata: {
      changedFields: ['assignedTo', 'password'],
      previousAssigneeId: String(previousAssigneeId),
      newAssigneeId: String(newAssigneeId),
      token: 'must-not-be-stored',
    },
  });
  assert.deepEqual(saved.metadata, {
    changedFields: ['assignedTo'],
    previousAssigneeId: String(previousAssigneeId),
    newAssigneeId: String(newAssigneeId),
  });
});

test('audit logger failure is visible to the caller without exposing the original error', async () => {
  class FailingAuditLog {
    async save() { throw new Error('private database details'); }
  }
  const logger = createAuditLogger({ AuditLogModel: FailingAuditLog });
  await assert.rejects(logger({ actorId: new mongoose.Types.ObjectId(), action: 'auth.login', entityType: 'User' }), AuditLogWriteError);

  const response = responseRecorder();
  await auditOrRespond(response, {}, logger);
  assert.equal(response.statusCode, 503);
  assert.match(response.body.error.message, /may have completed/);
  assert.equal(JSON.stringify(response.body).includes('private database details'), false);
});

test('CRUD controller emits create, update, and delete audit events', async () => {
  const events = [];
  const record = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Example Company',
    async validate() {},
    async save() {},
    async populate() {},
    toObject() { return { _id: this._id, name: this.name }; },
  };
  class FakeCompany {
    constructor(fields) { Object.assign(this, record, fields); }
    static findByIdAndUpdate(_id, fields) {
      Object.assign(record, fields);
      return {
        populate() { return this; },
        lean: async () => ({ _id: record._id, ...fields }),
      };
    }
    static async findByIdAndDelete() { return record; }
  }
  FakeCompany.modelName = 'Company';
  const controller = createCrudController({
    Model: FakeCompany,
    fields: ['name'],
    isDatabaseConnected: () => true,
    audit: async (_response, event) => { events.push(event); return null; },
  });
  const actorId = new mongoose.Types.ObjectId();

  const createResponse = responseRecorder();
  await controller.create({ auth: { userId: actorId }, body: { name: 'Example Company' } }, createResponse);
  const updateResponse = responseRecorder();
  await controller.update({ auth: { userId: actorId }, params: { id: String(record._id) }, body: { name: 'Updated Company' } }, updateResponse);
  const deleteResponse = responseRecorder();
  await controller.remove({ auth: { userId: actorId }, params: { id: String(record._id) } }, deleteResponse);

  assert.deepEqual(events.map(({ action, entityType }) => [action, entityType]), [
    ['company.created', 'Company'],
    ['company.updated', 'Company'],
    ['company.deleted', 'Company'],
  ]);
  assert.ok(events.every((event) => String(event.actorId) === String(actorId)));
});

test('audit listing filters, paginates, and returns safe actor fields', async () => {
  const actor = { _id: new mongoose.Types.ObjectId(), name: 'Audit Admin', email: 'admin@example.com', password: 'hidden' };
  const rows = [
    { _id: new mongoose.Types.ObjectId(), actor, action: 'company.created', entityType: 'Company', targetEntityId: new mongoose.Types.ObjectId(), timestamp: new Date(2), metadata: { changedFields: ['name'], token: 'hidden' }, password: 'hidden' },
    { _id: new mongoose.Types.ObjectId(), actor, action: 'company.created', entityType: 'Company', targetEntityId: new mongoose.Types.ObjectId(), timestamp: new Date(1), metadata: { changedFields: ['status'] } },
    { _id: new mongoose.Types.ObjectId(), actor, action: 'lead.created', entityType: 'Lead', targetEntityId: new mongoose.Types.ObjectId(), timestamp: new Date(3), metadata: {} },
  ];
  let selectedFilters;
  const AuditLogModel = {
    find(filters) {
      selectedFilters = filters;
      let skip = 0;
      let limit = 20;
      const query = {
        select() { return this; },
        populate() { return this; },
        sort() { return this; },
        skip(value) { skip = value; return this; },
        limit(value) { limit = value; return this; },
        lean() {
          const filtered = rows.filter((row) => (!filters.action || row.action === filters.action)
            && (!filters.entityType || row.entityType === filters.entityType));
          return Promise.resolve(filtered.sort((a, b) => b.timestamp - a.timestamp).slice(skip, skip + limit));
        },
      };
      return query;
    },
    async countDocuments(filters) {
      return rows.filter((row) => (!filters.action || row.action === filters.action)
        && (!filters.entityType || row.entityType === filters.entityType)).length;
    },
  };
  const handler = createAuditLogHandlers({ AuditLogModel, isDatabaseConnected: () => true }).listAuditLogs;
  const response = responseRecorder();
  await handler({ query: { page: '2', limit: '1', action: 'company.created', entityType: 'Company' } }, response);

  assert.deepEqual(selectedFilters, { action: 'company.created', entityType: 'Company' });
  assert.equal(response.body.pagination.total, 2);
  assert.equal(response.body.pagination.page, 2);
  assert.equal(response.body.data.length, 1);
  assert.equal(response.body.data[0].actor.name, 'Audit Admin');
  assert.equal(response.body.data[0].actor.email, 'admin@example.com');
  assert.equal('password' in response.body.data[0].actor, false);
  assert.equal(JSON.stringify(response.body).includes('hidden'), false);
});

test('audit log filters reject unsupported actions and non-admin access is forbidden', async () => {
  const handler = createAuditLogHandlers({ isDatabaseConnected: () => true }).listAuditLogs;
  const invalid = responseRecorder();
  await handler({ query: { action: 'user.deleted' } }, invalid);
  assert.equal(invalid.statusCode, 400);

  const response = responseRecorder();
  authorizeRoles('admin')({ auth: { userId: 'regular-user', role: 'user' } }, response, () => assert.fail('must reject non-admin'));
  assert.equal(response.statusCode, 403);
});
