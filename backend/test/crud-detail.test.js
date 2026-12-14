import test from 'node:test';
import assert from 'node:assert/strict';
import createCrudController from '../src/controllers/createCrudController.js';

const validId = '507f1f77bcf86cd799439011';

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function createController(record, { connected = true } = {}) {
  const calls = { findById: [], populate: [] };
  const Model = {
    modelName: 'Company',
    findById(id) {
      calls.findById.push(id);
      const query = {
        populate(value) { calls.populate.push(value); return this; },
        lean() { return Promise.resolve(record); },
      };
      return query;
    },
  };
  return {
    calls,
    controller: createCrudController({ Model, fields: ['name'], populate: [{ path: 'owner', select: 'name' }], isDatabaseConnected: () => connected }),
  };
}

test('GET-by-ID rejects malformed IDs before querying', async () => {
  const { controller, calls } = createController(null);
  const response = responseRecorder();

  await controller.getById({ params: { id: 'not-an-object-id' } }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error.message, 'Invalid record ID.');
  assert.deepEqual(calls.findById, []);
});

test('GET-by-ID returns 404 for a valid but missing record', async () => {
  const { controller, calls } = createController(null);
  const response = responseRecorder();

  await controller.getById({ params: { id: validId } }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.error.message, 'Record not found.');
  assert.deepEqual(calls.findById, [validId]);
});

test('GET-by-ID returns a record with configured safe related population', async () => {
  const record = { _id: validId, name: 'Northstar', owner: { _id: '507f191e810c19729de860ea', name: 'Alex' } };
  const { controller, calls } = createController(record);
  const response = responseRecorder();

  await controller.getById({ params: { id: validId } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, record);
  assert.deepEqual(calls.populate, [[{ path: 'owner', select: 'name' }]]);
});

test('GET-by-ID reports database unavailability without querying', async () => {
  const { controller, calls } = createController(null, { connected: false });
  const response = responseRecorder();

  await controller.getById({ params: { id: validId } }, response);

  assert.equal(response.statusCode, 503);
  assert.deepEqual(calls.findById, []);
});
