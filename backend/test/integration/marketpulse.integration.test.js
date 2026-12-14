import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../src/models/User.js';
import Company from '../../src/models/Company.js';
import Contact from '../../src/models/Contact.js';
import Lead from '../../src/models/Lead.js';
import Campaign from '../../src/models/Campaign.js';
import LeadActivity from '../../src/models/LeadActivity.js';
import Notification from '../../src/models/Notification.js';
import AuditLog from '../../src/models/AuditLog.js';

const SAFE_DB_PREFIX = 'marketpulse_it_';
const databaseName = `${SAFE_DB_PREFIX}${randomUUID().replaceAll('-', '')}`;
const temporaryJwtSecret = randomBytes(48).toString('hex');
const previousEnvironment = {
  NODE_ENV: process.env.NODE_ENV,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN,
  CORS_ORIGINS: process.env.CORS_ORIGINS,
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
};

let mongoServer;
let httpServer;
let baseUrl;
let app;
let adminToken;
let staffToken;
let viewerToken;
let adminUser;
let staffUser;
let viewerUser;
let company;
let contact;
let lead;
let campaign;
let followUp;

function assertSafeEphemeralUri(uri) {
  const parsed = new URL(uri);
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname), 'integration MongoDB must be local');
  assert.equal(parsed.username, '', 'integration MongoDB must not use credentials');
  assert.equal(parsed.password, '', 'integration MongoDB must not use credentials');
  assert.equal(parsed.pathname.slice(1), databaseName, 'integration MongoDB must use its unique test database');
  assert.ok(databaseName.startsWith(SAFE_DB_PREFIX));
}

async function callApi(path, { method = 'GET', token, body, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  let requestBody;
  if (body !== undefined && typeof body === 'string') {
    requestHeaders['Content-Type'] ||= 'text/csv';
    requestBody = body;
  } else if (body !== undefined) {
    requestHeaders['Content-Type'] ||= 'application/json';
    requestBody = JSON.stringify(body);
  }
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  const response = await fetch(`${baseUrl}${path}`, { method, headers: requestHeaders, body: requestBody });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();
  return { status: response.status, data, headers: response.headers };
}

async function register(name, email, password, extra = {}) {
  return callApi('/auth/register', { method: 'POST', body: { name, email, password, ...extra } });
}

async function login(email, password) {
  return callApi('/auth/login', { method: 'POST', body: { email, password } });
}

function id(value) {
  return String(value?._id || value?.id || value);
}

function stagesIn(queryPlan, stages = []) {
  if (!queryPlan || typeof queryPlan !== 'object') return stages;
  if (typeof queryPlan.stage === 'string') stages.push(queryPlan.stage);
  for (const value of Object.values(queryPlan)) stagesIn(value, stages);
  return stages;
}

before(async () => {
  if (mongoose.connection.readyState !== 0) throw new Error('Integration test refused to reuse an existing Mongoose connection.');
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = temporaryJwtSecret;
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CORS_ORIGINS = 'https://frontend.example.test';
  process.env.EMAIL_PROVIDER = 'disabled';

  mongoServer = await MongoMemoryServer.create({ instance: { dbName: databaseName } });
  const testUri = mongoServer.getUri(databaseName);
  assertSafeEphemeralUri(testUri);
  await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000, autoIndex: true });

  await Promise.all([
    User.init(), Company.init(), Contact.init(), Lead.init(), Campaign.init(),
    LeadActivity.init(), Notification.init(), AuditLog.init(),
  ]);

  app = (await import('../../app.js')).default;
  httpServer = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    httpServer.once('listening', resolve);
    httpServer.once('error', reject);
  });
  const address = httpServer.address();
  baseUrl = `http://127.0.0.1:${address.port}/api`;
}, { timeout: 300_000 });

after(async () => {
  let cleanupError;
  try {
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
  } catch (error) {
    cleanupError ||= error;
  }
  try {
    if (mongoose.connection.readyState === 1) {
      const currentDbName = mongoose.connection.db.databaseName;
      if (currentDbName === databaseName && currentDbName.startsWith(SAFE_DB_PREFIX)) {
        await mongoose.connection.dropDatabase();
      }
    }
  } catch (error) {
    cleanupError ||= error;
  }
  try {
    await mongoose.disconnect();
  } catch (error) {
    cleanupError ||= error;
  }
  try {
    if (mongoServer) await mongoServer.stop();
  } catch (error) {
    cleanupError ||= error;
  }
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (cleanupError) throw new Error('Integration test cleanup did not complete successfully.', { cause: cleanupError });
});

test('MarketPulse API integration against an isolated ephemeral MongoDB', async (t) => {
  await t.test('authentication, safe profiles, invalid tokens, and authorization versions', async () => {
    const registration = await register('Workspace Admin', 'integration-admin@example.test', 'integration-password-1', { role: 'admin' });
    assert.equal(registration.status, 201);
    assert.equal(registration.data.data.user.role, 'user', 'public registration must ignore role promotion');
    adminUser = registration.data.data.user;
    const oldToken = registration.data.data.token;

    assert.equal((await callApi('/companies')).status, 401);
    assert.equal((await callApi('/companies', { token: 'invalid.token.value' })).status, 401);
    const expiredToken = jwt.sign(
      { sub: adminUser.id, ver: 0 },
      temporaryJwtSecret,
      { algorithm: 'HS256', expiresIn: '-1s', issuer: 'marketpulse-api', audience: 'marketpulse-client' },
    );
    assert.equal((await callApi('/companies', { token: expiredToken })).status, 401);
    assert.equal((await login('integration-admin@example.test', 'incorrect-password-1')).status, 401);

    await User.findByIdAndUpdate(adminUser.id, { $set: { role: 'admin' }, $inc: { authVersion: 1 } });
    assert.equal((await callApi('/auth/me', { token: oldToken })).status, 401);
    const adminLogin = await login('INTEGRATION-ADMIN@example.test', 'integration-password-1');
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.data.data.token;
    adminUser = adminLogin.data.data.user;
    const profile = await callApi('/auth/me', { token: adminToken });
    assert.equal(profile.status, 200);
    assert.equal(profile.data.data.user.email, 'integration-admin@example.test');
    assert.equal('password' in profile.data.data.user, false);
    assert.equal('authVersion' in profile.data.data.user, false);

    const staffRegistration = await register('Sales Staff', 'integration-staff@example.test', 'integration-password-2');
    const viewerRegistration = await register('Workspace Viewer', 'integration-viewer@example.test', 'integration-password-3');
    assert.equal(staffRegistration.status, 201);
    assert.equal(viewerRegistration.status, 201);
    staffUser = staffRegistration.data.data.user;
    viewerUser = viewerRegistration.data.data.user;
    staffToken = staffRegistration.data.data.token;
    viewerToken = viewerRegistration.data.data.token;

    assert.equal((await callApi('/admin/users', { token: staffToken })).status, 403);
    const users = await callApi('/admin/users?page=1&limit=2', { token: adminToken });
    assert.equal(users.status, 200);
    assert.equal(users.data.pagination.total, 3);
    assert.equal('password' in users.data.data[0], false);

    const promotion = await callApi(`/admin/users/${viewerUser.id}/role`, {
      method: 'PATCH', token: adminToken, body: { role: 'admin' },
    });
    assert.equal(promotion.status, 200);
    assert.equal((await callApi('/admin/users', { token: viewerToken })).status, 401, 'role changes must invalidate prior JWTs');
    const adminCount = await User.countDocuments({ role: 'admin' });
    assert.equal(adminCount, 2);
    const demotion = await callApi(`/admin/users/${viewerUser.id}/role`, {
      method: 'PATCH', token: adminToken, body: { role: 'user' },
    });
    assert.equal(demotion.status, 200);
    assert.equal((await callApi(`/admin/users/${adminUser.id}/role`, {
      method: 'PATCH', token: adminToken, body: { role: 'user' },
    })).status, 409, 'the current administrator must not demote themselves');

    const passwordChange = await callApi('/auth/change-password', {
      method: 'POST', token: staffToken,
      body: { currentPassword: 'integration-password-2', newPassword: 'integration-password-4' },
    });
    assert.equal(passwordChange.status, 200);
    assert.equal((await callApi('/auth/me', { token: staffToken })).status, 401, 'password changes must invalidate the old token');
    staffToken = passwordChange.data.data.token;
    assert.equal((await login('integration-staff@example.test', 'integration-password-2')).status, 401);
    assert.equal((await login('integration-staff@example.test', 'integration-password-4')).status, 200);
    const updatedProfile = await callApi('/auth/me', { method: 'PATCH', token: staffToken, body: { name: 'Sales Staff Updated' } });
    assert.equal(updatedProfile.status, 200);
    assert.equal(updatedProfile.data.data.user.name, 'Sales Staff Updated');
  });

  await t.test('Company, Contact, Lead, and Campaign CRUD, relations, filters, and safeguards', async () => {
    const missingReferenceId = new mongoose.Types.ObjectId().toString();
    assert.equal((await callApi('/companies', { token: adminToken, method: 'POST', body: { industry: 'Technology' } })).status, 400);
    const companyResponse = await callApi('/companies', {
      token: adminToken, method: 'POST',
      body: { name: 'Northstar Analytics', domain: 'northstar.example', industry: 'Technology', description: '=1+1', status: 'prospect' },
    });
    assert.equal(companyResponse.status, 201);
    company = companyResponse.data.data;
    assert.equal('password' in company, false);
    const companyUpdate = await callApi(`/companies/${id(company)}`, {
      method: 'PUT', token: adminToken, body: { location: 'Remote' },
    });
    assert.equal(companyUpdate.status, 200);
    assert.equal(companyUpdate.data.data.location, 'Remote');
    const companyList = await callApi('/companies?page=1&limit=1&industry=Technology', { token: adminToken });
    assert.equal(companyList.status, 200);
    assert.equal(companyList.data.pagination.total, 1);
    assert.equal((await callApi('/companies?status=invalid', { token: adminToken })).status, 400);
    assert.equal((await callApi(`/companies/${id(company)}`, { token: adminToken })).data.data.name, company.name);

    const invalidContact = await callApi('/contacts', {
      token: adminToken, method: 'POST',
      body: { firstName: 'Morgan', lastName: 'Lee', email: 'morgan@example.test', company: 'not-an-object-id' },
    });
    assert.equal(invalidContact.status, 400);
    const contactResponse = await callApi('/contacts', {
      token: adminToken, method: 'POST',
      body: { firstName: 'Morgan', lastName: 'Lee', email: 'morgan@example.test', jobTitle: 'Northstar buyer', company: id(company) },
    });
    assert.equal(contactResponse.status, 201);
    contact = contactResponse.data.data;
    const missingCompanyContact = await callApi('/contacts', {
      token: adminToken, method: 'POST',
      body: { firstName: 'Orphan', lastName: 'Contact', email: 'orphan@example.test', company: missingReferenceId },
    });
    assert.equal(missingCompanyContact.status, 400);
    assert.equal(await Contact.countDocuments({ email: 'orphan@example.test' }), 0);
    const missingCompanyUpdate = await callApi(`/contacts/${id(contact)}`, {
      method: 'PUT', token: adminToken, body: { company: missingReferenceId },
    });
    assert.equal(missingCompanyUpdate.status, 400);
    assert.equal(String((await Contact.findById(id(contact)).lean()).company), id(company));
    assert.equal(contact.company.name, company.name, 'contact response should safely populate the company');
    assert.equal('password' in contact.company, false);
    const contactDetail = await callApi(`/contacts/${id(contact)}`, { token: adminToken });
    assert.equal(contactDetail.data.data.company.domain, 'northstar.example');
    const contactList = await callApi(`/contacts?company=${id(company)}`, { token: adminToken });
    assert.equal(contactList.data.pagination.total, 1);
    const contactPlan = await Contact.find({ company: company._id }).sort({ createdAt: -1 }).limit(100).explain('executionStats');
    const contactPlanStages = stagesIn(contactPlan.queryPlanner.winningPlan);
    assert.ok(contactPlanStages.includes('IXSCAN'));
    assert.equal(contactPlanStages.includes('SORT'), false, 'company-filtered contacts should use index order for pagination');
    assert.equal((await callApi(`/contacts/${id(contact)}`, { method: 'PUT', token: adminToken, body: { phone: '555-0100' } })).status, 200);

    const leadResponse = await callApi('/leads', {
      token: adminToken, method: 'POST',
      body: { contact: id(contact), company: id(company), source: 'website', status: 'new', score: 40, notes: 'Northstar evaluation' },
    });
    assert.equal(leadResponse.status, 201);
    lead = leadResponse.data.data;
    const missingContactLead = await callApi('/leads', {
      token: adminToken, method: 'POST',
      body: { contact: missingReferenceId, company: id(company), source: 'website' },
    });
    assert.equal(missingContactLead.status, 400);
    const missingCompanyLead = await callApi('/leads', {
      token: adminToken, method: 'POST',
      body: { contact: id(contact), company: missingReferenceId, source: 'website' },
    });
    assert.equal(missingCompanyLead.status, 400);
    assert.equal(await Lead.countDocuments({}), 1);
    assert.equal(lead.contact.email, contact.email);
    assert.equal(lead.company.name, company.name);
    assert.equal(lead.assignedTo, null);
    const leadPlan = await Lead.find({ company: company._id }).sort({ createdAt: -1 }).limit(100).explain('executionStats');
    const leadPlanStages = stagesIn(leadPlan.queryPlanner.winningPlan);
    assert.ok(leadPlanStages.includes('IXSCAN'));
    assert.equal(leadPlanStages.includes('SORT'), false, 'company-filtered leads should use index order for pagination');
    assert.equal((await callApi('/leads?source=unknown', { token: adminToken })).status, 400);
    assert.equal((await callApi('/leads?minScore=70&maxScore=30', { token: adminToken })).status, 400);
    assert.equal((await callApi(`/contacts/${id(contact)}`, { method: 'DELETE', token: adminToken })).status, 409);
    assert.ok(await Contact.exists({ _id: id(contact) }));
    const unassigned = await callApi('/leads?unassigned=true&status=new', { token: adminToken });
    assert.equal(unassigned.data.pagination.total, 1);
    assert.equal((await callApi(`/leads/${id(lead)}`, { token: staffToken })).status, 200, 'CRM records use shared workspace visibility');

    const campaignResponse = await callApi('/campaigns', {
      token: adminToken, method: 'POST',
      body: { name: 'Northstar welcome program', type: 'email', status: 'draft', budget: 1000 },
    });
    assert.equal(campaignResponse.status, 201);
    campaign = campaignResponse.data.data;
    assert.equal((await callApi('/campaigns?status=invalid', { token: adminToken })).status, 400);
    assert.equal((await callApi(`/campaigns/${id(campaign)}`, { method: 'PUT', token: adminToken, body: { status: 'active' } })).status, 200);
    assert.equal((await callApi(`/companies/${id(company)}`, { method: 'DELETE', token: adminToken })).status, 409);
  });

  await t.test('lead assignment, pipeline transitions, activities, follow-ups, notifications, and audit', async () => {
    const deniedAssignment = await callApi(`/leads/${id(lead)}/assignment`, {
      method: 'PATCH', token: staffToken, body: { assignedTo: staffUser.id },
    });
    assert.equal(deniedAssignment.status, 403);
    const assignment = await callApi(`/leads/${id(lead)}/assignment`, {
      method: 'PATCH', token: adminToken, body: { assignedTo: staffUser.id },
    });
    assert.equal(assignment.status, 200);
    assert.equal(assignment.data.data.assignedTo.name, 'Sales Staff Updated');
    assert.equal((await callApi(`/leads?assignedTo=${staffUser.id}`, { token: adminToken })).data.pagination.total, 1);

    for (const status of ['contacted', 'qualified', 'converted']) {
      const updated = await callApi(`/leads/${id(lead)}`, { method: 'PUT', token: staffToken, body: { status } });
      assert.equal(updated.status, 200);
      assert.equal(updated.data.data.status, status);
    }
    assert.equal((await callApi('/leads?status=converted', { token: adminToken })).data.pagination.total, 1);

    const dueDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const activityResponse = await callApi(`/leads/${id(lead)}/activities`, {
      method: 'POST', token: staffToken,
      body: { type: 'follow-up', description: 'Call about the Northstar proposal', dueDate },
    });
    assert.equal(activityResponse.status, 201);
    followUp = activityResponse.data.data;
    assert.equal(followUp.actor.name, 'Sales Staff Updated');
    assert.equal('email' in followUp.actor, false);
    const activityList = await callApi(`/leads/${id(lead)}/activities?page=1&limit=10`, { token: adminToken });
    assert.equal(activityList.data.pagination.total, 1);
    const invalidCompletedFilter = await callApi('/follow-ups?scope=upcoming&completed=true', { token: staffToken });
    assert.equal(invalidCompletedFilter.status, 400, 'completed=true requires scope=all according to API rules');
    const followUps = await callApi('/follow-ups?scope=upcoming', { token: staffToken });
    assert.equal(followUps.data.pagination.total, 1);
    assert.equal((await callApi(`/leads/${id(lead)}`, { method: 'DELETE', token: adminToken })).status, 409);
    const completed = await callApi(`/leads/${id(lead)}/activities/${id(followUp)}/completion`, {
      method: 'PATCH', token: staffToken, body: { isCompleted: true },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.data.data.isCompleted, true);
    assert.equal((await callApi(`/leads/${id(lead)}/activities/${id(followUp)}`, { method: 'DELETE', token: staffToken })).status, 200);

    const staffNotifications = await callApi('/notifications?page=1&limit=100', { token: staffToken });
    assert.equal(staffNotifications.status, 200);
    assert.ok(staffNotifications.data.data.some((notification) => notification.type === 'lead_assigned'));
    const assignmentNotification = staffNotifications.data.data.find((notification) => notification.type === 'lead_assigned');
    const unreadBefore = (await callApi('/notifications/unread-count', { token: staffToken })).data.data.unreadCount;
    assert.equal((await callApi(`/notifications/${assignmentNotification.id}/read`, { method: 'PATCH', token: adminToken })).status, 404);
    const markedRead = await callApi(`/notifications/${assignmentNotification.id}/read`, { method: 'PATCH', token: staffToken });
    assert.equal(markedRead.data.data.isRead, true);
    const unread = await callApi('/notifications/unread-count', { token: staffToken });
    assert.equal(unread.data.data.unreadCount, unreadBefore - 1);
    assert.equal((await callApi('/notifications/read-all', { method: 'PATCH', token: staffToken })).status, 200);
    assert.equal((await callApi('/notifications/unread-count', { token: staffToken })).data.data.unreadCount, 0);

    const adminNotificationsBefore = await callApi('/notifications', { token: adminToken });
    assert.equal(adminNotificationsBefore.status, 200);
    assert.equal(adminNotificationsBefore.data.data.some((notification) => notification.id === assignmentNotification.id), false);

    const auditLogs = await callApi('/admin/audit-logs?page=1&limit=100&entityType=Lead', { token: adminToken });
    assert.equal(auditLogs.status, 200);
    assert.ok(auditLogs.data.data.some((entry) => entry.action === 'lead.assigned'));
    assert.ok(auditLogs.data.data.some((entry) => entry.metadata?.previousStatus === 'new' && entry.metadata?.newStatus === 'contacted'));
    assert.equal(JSON.stringify(auditLogs.data).includes('Call about the Northstar proposal'), false);
    assert.equal((await callApi('/admin/audit-logs', { token: staffToken })).status, 403);
  });

  await t.test('analytics and global search query real seeded MongoDB records', async () => {
    const leadCreatedDay = new Date(lead.createdAt).toISOString().slice(0, 10);
    const analytics = await callApi(`/analytics?from=${leadCreatedDay}&to=${leadCreatedDay}`, { token: adminToken });
    assert.equal(analytics.status, 200);
    assert.ok(analytics.data.data.totals.companies >= 1);
    assert.ok(analytics.data.data.totals.contacts >= 1);
    assert.ok(analytics.data.data.totals.leads >= 1);
    assert.ok(analytics.data.data.totals.campaigns >= 1);
    assert.equal(analytics.data.data.leadAnalytics.conversion.numerator, 1);
    assert.equal(analytics.data.data.leadAnalytics.conversion.denominator, 1);
    assert.equal((await callApi('/analytics?from=2026-02-30', { token: adminToken })).status, 400);

    const search = await callApi('/search?q=Northstar&limit=5', { token: adminToken });
    assert.equal(search.status, 200);
    assert.ok(search.data.data.companies.some((entry) => entry.id === id(company)));
    assert.ok(search.data.data.contacts.some((entry) => entry.id === id(contact)));
    assert.ok(search.data.data.leads.some((entry) => entry.id === id(lead)));
    assert.ok(search.data.data.campaigns.some((entry) => entry.id === id(campaign)));
    assert.equal((await callApi('/search?q=x', { token: adminToken })).status, 400);
    const emptySearch = await callApi('/search?q=NoSuchMarketPulseRecord', { token: adminToken });
    assert.equal(emptySearch.status, 200);
    assert.equal(emptySearch.data.data.companies.length, 0);
  });

  await t.test('CSV import/export use real test database records and remain authenticated', async () => {
    assert.equal((await callApi('/data-transfer/companies/export')).status, 401);
    const exported = await callApi('/data-transfer/companies/export?status=prospect', { token: adminToken });
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-type'), /text\/csv/);
    assert.match(exported.data, /Northstar Analytics/);
    assert.match(exported.data, /"'=1\+1"/, 'formula-like text must be neutralized in the exported CSV');
    assert.doesNotMatch(exported.data, /authVersion|resetPassword|password|assignedTo|__v/);

    const csv = [
      'name,domain,industry',
      'Northstar Duplicate,northstar.example,Healthcare',
      'Imported Prospect,imported.example,Technology',
      ',missing-name.example,Technology',
    ].join('\n');
    const preview = await callApi('/data-transfer/companies/preview', { method: 'POST', token: adminToken, body: csv });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.data.ready, 1);
    assert.equal(preview.data.data.duplicates, 1);
    assert.equal(preview.data.data.invalid, 1);
    assert.equal(JSON.stringify(preview.data).includes('Imported Prospect'), false);
    const noConfirmation = await callApi('/data-transfer/companies/import', {
      method: 'POST', token: adminToken, body: csv,
      headers: { 'X-Preview-Hash': preview.data.data.previewHash },
    });
    assert.equal(noConfirmation.status, 400);
    const changedCsv = `${csv}\nAnother row,another.example,Technology`;
    const changedConfirmation = await callApi('/data-transfer/companies/import', {
      method: 'POST', token: adminToken, body: changedCsv,
      headers: { 'X-Import-Confirmed': 'true', 'X-Preview-Hash': preview.data.data.previewHash },
    });
    assert.equal(changedConfirmation.status, 409);
    const imported = await callApi('/data-transfer/companies/import', {
      method: 'POST', token: adminToken, body: csv,
      headers: { 'X-Import-Confirmed': 'true', 'X-Preview-Hash': preview.data.data.previewHash },
    });
    assert.equal(imported.status, 200);
    assert.deepEqual(
      { imported: imported.data.data.imported, skipped: imported.data.data.skipped, failed: imported.data.data.failed },
      { imported: 1, skipped: 1, failed: 1 },
    );
    const unchanged = await Company.findById(company._id).lean();
    assert.equal(unchanged.name, 'Northstar Analytics', 'duplicate rows must not overwrite existing records');
    assert.equal(await Company.countDocuments({ domain: 'imported.example' }), 1);
    const secondCompanyPage = await callApi('/companies?page=2&limit=1', { token: adminToken });
    assert.equal(secondCompanyPage.data.pagination.total, 2);
    assert.equal(secondCompanyPage.data.data.length, 1);

    const contactExport = await callApi(`/data-transfer/contacts/export?company=${id(company)}`, { token: adminToken });
    const leadExport = await callApi('/data-transfer/leads/export?status=converted', { token: adminToken });
    const campaignExport = await callApi('/data-transfer/campaigns/export?status=active', { token: adminToken });
    assert.match(contactExport.data, /morgan@example\.test/);
    assert.match(leadExport.data, /morgan@example\.test/);
    assert.match(campaignExport.data, /Northstar welcome program/);
    for (const exportedEntity of [contactExport, leadExport, campaignExport]) {
      assert.doesNotMatch(exportedEntity.data, /authVersion|resetPassword|password|assignedTo|__v/);
    }

    const invalidRelationshipCsv = 'firstName,lastName,email,companyDomain\nA,B,a@example.test,missing.example';
    const invalidRelationship = await callApi('/data-transfer/contacts/preview', {
      method: 'POST', token: adminToken, body: invalidRelationshipCsv,
    });
    assert.equal(invalidRelationship.status, 200);
    assert.equal(invalidRelationship.data.data.invalid, 1);
    const validRelationshipCsv = 'firstName,lastName,email,companyDomain\nImported,Contact,imported@example.test,northstar.example';
    const validRelationshipPreview = await callApi('/data-transfer/contacts/preview', {
      method: 'POST', token: adminToken, body: validRelationshipCsv,
    });
    assert.equal(validRelationshipPreview.data.data.ready, 1);
    const validRelationshipImport = await callApi('/data-transfer/contacts/import', {
      method: 'POST', token: adminToken, body: validRelationshipCsv,
      headers: { 'X-Import-Confirmed': 'true', 'X-Preview-Hash': validRelationshipPreview.data.data.previewHash },
    });
    assert.equal(validRelationshipImport.data.data.imported, 1);
    assert.equal(await Contact.countDocuments({ email: 'imported@example.test', company: company._id }), 1);
    const oversized = 'name\n' + 'x'.repeat(1_048_577);
    assert.equal((await callApi('/data-transfer/companies/preview', { method: 'POST', token: adminToken, body: oversized })).status, 413);
    const tooManyRows = `name\n${Array.from({ length: 501 }, (_, index) => `Row ${index}`).join('\n')}`;
    assert.equal((await callApi('/data-transfer/companies/preview', { method: 'POST', token: adminToken, body: tooManyRows })).status, 400);
  });

  await t.test('deletion and health routes reflect integrated database state', async () => {
    assert.equal((await callApi('/health')).status, 200);
    const allowedOrigin = await callApi('/health', { headers: { Origin: 'https://frontend.example.test' } });
    assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'https://frontend.example.test');
    const blockedOrigin = await callApi('/health', { headers: { Origin: 'https://untrusted.example.test' } });
    assert.equal(blockedOrigin.headers.get('access-control-allow-origin'), null);
    assert.equal((await callApi(`/leads/${id(lead)}`, { method: 'DELETE', token: adminToken })).status, 200);
    assert.equal((await callApi(`/contacts/${id(contact)}`, { method: 'DELETE', token: adminToken })).status, 200);
    const importedContact = await Contact.findOne({ email: 'imported@example.test' }).select('_id').lean();
    assert.ok(importedContact, 'the relationship import should have created its contact');
    assert.equal((await callApi(`/contacts/${id(importedContact)}`, { method: 'DELETE', token: adminToken })).status, 200);
    assert.equal((await callApi(`/companies/${id(company)}`, { method: 'DELETE', token: adminToken })).status, 200);
    assert.equal((await callApi(`/campaigns/${id(campaign)}`, { method: 'DELETE', token: adminToken })).status, 200);
    assert.equal((await callApi(`/companies/${id(company)}`, { token: adminToken })).status, 404);
  });
});
