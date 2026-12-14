import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createAnalyticsHandler } from '../src/controllers/analyticsController.js';
import authenticate from '../src/middleware/authenticate.js';
import errorHandler from '../src/middleware/errorHandler.js';
import analyticsRoutes from '../src/routes/analytics.js';

const fixedNow = new Date('2026-12-14T10:30:00.000Z');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function createMocks({ leadResult, campaignResult, activity = [], fail, counts = { Company: 4, Contact: 7, Lead: 3, Campaign: 2 } } = {}) {
  const calls = { count: [], leadPipeline: null, campaignPipeline: null, activityFilter: null };
  const countModel = (name) => ({
    countDocuments(filter) {
      calls.count.push([name, filter]);
      if (fail) return Promise.reject(fail);
      return Promise.resolve(counts[name] ?? 0);
    },
  });
  const LeadModel = {
    ...countModel('Lead'),
    aggregate(pipeline) {
      calls.leadPipeline = pipeline;
      if (fail) return Promise.reject(fail);
      return Promise.resolve(leadResult || [{ byStatus: [], bySource: [], summary: [] }]);
    },
  };
  const CampaignModel = {
    ...countModel('Campaign'),
    aggregate(pipeline) {
      calls.campaignPipeline = pipeline;
      if (fail) return Promise.reject(fail);
      return Promise.resolve(campaignResult || [{ byStatus: [], summary: [] }]);
    },
  };
  const AuditLogModel = {
    find(filter) {
      calls.activityFilter = filter;
      const query = {
        select() { return this; },
        populate() { return this; },
        sort() { return this; },
        limit(value) { calls.activityLimit = value; return this; },
        lean() { return Promise.resolve(activity); },
      };
      return query;
    },
  };
  const handler = createAnalyticsHandler({
    CompanyModel: countModel('Company'),
    ContactModel: countModel('Contact'),
    LeadModel,
    CampaignModel,
    AuditLogModel,
    isDatabaseConnected: () => true,
    now: () => fixedNow,
  });
  return { handler, calls };
}

test('analytics route requires authentication before running its handler', async () => {
  const route = analyticsRoutes.stack.find((layer) => layer.route?.path === '/');
  assert.ok(route);
  assert.equal(route.route.stack[0].handle, authenticate);
  const response = responseRecorder();
  let nextCalled = false;
  await route.route.stack[0].handle({ get: () => undefined }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('analytics aggregates full totals, a date-bounded lead cohort, campaigns, and safe activity', async () => {
  const userId = new mongoose.Types.ObjectId();
  const auditId = new mongoose.Types.ObjectId();
  const { handler, calls } = createMocks({
    leadResult: [{
      byStatus: [{ _id: 'converted', count: 1 }, { _id: 'new', count: 2 }],
      bySource: [{ _id: 'website', count: 2 }, { _id: null, count: 1 }],
      summary: [{ total: 3, converted: 1, qualified: 1 }],
    }],
    campaignResult: [{
      byStatus: [{ _id: 'active', count: 1, budgetTotal: 300, budgetedCount: 1 }],
      summary: [{ count: 2, budgetTotal: 300, budgetedCount: 1, activeCount: 1, activeBudget: 300 }],
    }],
    activity: [{
      _id: auditId, actor: { _id: userId, name: 'Report User', email: 'private@example.com', password: 'never-return' },
      action: 'company.created', entityType: 'Company', targetEntityId: userId,
      timestamp: fixedNow, metadata: { rawBody: 'never-return' }, token: 'never-return',
    }],
  });
  const response = responseRecorder();
  await handler({ query: { from: '2026-12-01', to: '2026-12-14' } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data.range, { from: '2026-12-01', to: '2026-12-14', days: 14 });
  assert.deepEqual(response.body.data.totals, { companies: 4, contacts: 7, leads: 3, campaigns: 2 });
  assert.deepEqual(calls.count.map(([modelName]) => modelName).sort(), ['Company', 'Contact', 'Lead']);
  assert.equal(response.body.data.leadAnalytics.created, 3);
  assert.equal(response.body.data.leadAnalytics.conversion.numerator, 1);
  assert.equal(response.body.data.leadAnalytics.conversion.denominator, 3);
  assert.equal(response.body.data.leadAnalytics.conversion.rate, 1 / 3);
  assert.equal(response.body.data.leadAnalytics.bySource[1].name, 'unspecified');
  assert.equal(response.body.data.campaigns.activeBudget, 300);
  assert.deepEqual(response.body.data.recentActivity[0].actor, { id: String(userId), name: 'Report User' });
  assert.equal(JSON.stringify(response.body).includes('private@example.com'), false);
  assert.equal(JSON.stringify(response.body).includes('never-return'), false);
  assert.deepEqual(calls.leadPipeline[0].$match.createdAt, {
    $gte: new Date('2026-12-01T00:00:00.000Z'), $lt: new Date('2026-12-15T00:00:00.000Z'),
  });
  assert.equal(calls.activityFilter.timestamp.$gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(calls.activityLimit, 8);
});

test('empty database results are explicit and conversion rate is unavailable without a denominator', async () => {
  const { handler } = createMocks({ counts: { Company: 0, Contact: 0, Lead: 0, Campaign: 0 } });
  const response = responseRecorder();
  await handler({ query: {} }, response);

  assert.equal(response.body.dataState, 'empty');
  assert.equal(response.body.data.leadAnalytics.created, 0);
  assert.equal(response.body.data.leadAnalytics.conversion.rate, null);
  assert.equal(response.body.data.leadAnalytics.conversion.denominator, 0);
  assert.deepEqual(response.body.data.leadAnalytics.byStatus, []);
});

test('analytics validates dates, ordering, supported filters, and maximum range before querying', async () => {
  const { handler, calls } = createMocks();
  for (const query of [
    { from: '2026-02-30' },
    { from: ['2026-12-01'] },
    { after: '2026-12-01' },
    { from: '2026-12-10', to: '2026-12-09' },
    { from: '2025-12-13', to: '2026-12-14' },
  ]) {
    const response = responseRecorder();
    await handler({ query }, response);
    assert.equal(response.statusCode, 400, JSON.stringify(query));
  }
  assert.equal(calls.count.length, 0);
});

test('database outage returns 503 and aggregation errors are converted to a safe generic response', async () => {
  const offlineHandler = createAnalyticsHandler({ isDatabaseConnected: () => false, now: () => fixedNow });
  const offline = responseRecorder();
  await offlineHandler({ query: {} }, offline);
  assert.equal(offline.statusCode, 503);

  const { handler } = createMocks({ fail: new Error('private connection credentials') });
  const request = { query: {} };
  const response = responseRecorder();
  await assert.rejects(handler(request, response), /private connection credentials/);
  errorHandler(new Error('private connection credentials'), request, response, () => {});
  assert.equal(response.statusCode, 500);
  assert.equal(response.body.error.message, 'An unexpected server error occurred.');
  assert.equal(JSON.stringify(response.body).includes('credentials'), false);
});
