import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createSearchHandler, normalizeSearchQuery } from '../src/controllers/searchController.js';
import authenticate from '../src/middleware/authenticate.js';
import searchRoutes from '../src/routes/search.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function searchModel(records, captures) {
  return {
    find(filter) {
      captures.push({ filter, limit: null });
      const capture = captures.at(-1);
      const query = {
        select() { return this; },
        sort() { return this; },
        limit(value) { capture.limit = value; return this; },
        populate() { return this; },
        lean() { return Promise.resolve(records.slice(0, capture.limit)); },
      };
      return query;
    },
  };
}

test('search query validation normalizes text and removes query operators', () => {
  assert.deepEqual(normalizeSearchQuery('  Ａcme   * $where  '), { value: 'Acme where' });
  assert.match(normalizeSearchQuery('Acme').value, /^[\p{L}\p{N} ]+$/u);
  assert.ok(normalizeSearchQuery('').error);
  assert.ok(normalizeSearchQuery(['Acme']).error);
  assert.ok(normalizeSearchQuery('***').error);
  assert.ok(normalizeSearchQuery('a'.repeat(101)).error);
});

test('global search is authenticated before its handler runs', async () => {
  const route = searchRoutes.stack.find((layer) => layer.route?.path === '/');
  assert.ok(route);
  assert.equal(route.route.stack[0].handle, authenticate);
  const response = responseRecorder();
  let searchCalled = false;
  await route.route.stack[0].handle({ get: () => undefined }, response, () => { searchCalled = true; });
  assert.equal(response.statusCode, 401);
  assert.equal(searchCalled, false);
});

test('search returns concise results across all entity types with a per-entity limit', async () => {
  const captures = [];
  const ids = Array.from({ length: 4 }, () => new mongoose.Types.ObjectId());
  const handler = createSearchHandler({
    CompanyModel: searchModel([{ _id: ids[0], name: 'Acme Systems', industry: 'Technology', location: 'Toronto', status: 'prospect' }], captures),
    ContactModel: searchModel([{ _id: ids[1], firstName: 'Ari', lastName: 'Chen', email: 'ari@example.com', jobTitle: 'Director', company: { name: 'Acme Systems' } }], captures),
    LeadModel: searchModel([{ _id: ids[2], status: 'qualified', source: 'website', notes: 'sensitive internal note must not be returned', company: { name: 'Acme Systems' }, contact: { firstName: 'Ari', lastName: 'Chen' } }], captures),
    CampaignModel: searchModel([{ _id: ids[3], name: 'Acme Launch', type: 'email', status: 'active', startDate: new Date() }], captures),
    isDatabaseConnected: () => true,
  });
  const response = responseRecorder();
  await handler({ query: { q: '  Acme  Systems ', limit: '1' } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(Object.keys(response.body.data), ['companies', 'contacts', 'leads', 'campaigns']);
  assert.deepEqual(captures.map((item) => item.limit), [1, 1, 1, 1]);
  assert.ok(captures.every(({ filter }) => filter.$text.$search === 'Acme Systems'));
  assert.equal(response.body.data.companies[0].id, String(ids[0]));
  assert.equal(response.body.data.contacts[0].subtitle, 'Director · Acme Systems · ari@example.com');
  assert.equal(response.body.data.leads[0].label, 'Lead · qualified');
  assert.equal(response.body.data.campaigns[0].label, 'Acme Launch');
  assert.equal(JSON.stringify(response.body).includes('sensitive internal note'), false);
  assert.equal(JSON.stringify(response.body).includes('_id'), false);
});

test('invalid searches are rejected and requested limits are capped', async () => {
  const captures = [];
  const handler = createSearchHandler({
    CompanyModel: searchModel([], captures),
    ContactModel: searchModel([], captures),
    LeadModel: searchModel([], captures),
    CampaignModel: searchModel([], captures),
    isDatabaseConnected: () => true,
  });
  const empty = responseRecorder();
  await handler({ query: { q: '   ' } }, empty);
  assert.equal(empty.statusCode, 400);
  assert.equal(captures.length, 0);

  const invalidLimit = responseRecorder();
  await handler({ query: { q: 'Acme', limit: '1.5' } }, invalidLimit);
  assert.equal(invalidLimit.statusCode, 400);
  assert.equal(captures.length, 0);

  const capped = responseRecorder();
  await handler({ query: { q: 'Acme', limit: '5000' } }, capped);
  assert.equal(capped.statusCode, 200);
  assert.deepEqual(captures.map((item) => item.limit), [10, 10, 10, 10]);
  assert.equal(capped.body.pagination.limit, 10);
});
