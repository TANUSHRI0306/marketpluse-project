import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import Company from '../src/models/Company.js';
import Contact from '../src/models/Contact.js';
import Lead from '../src/models/Lead.js';
import Campaign from '../src/models/Campaign.js';
import { createDataTransferHandlers } from '../src/controllers/dataTransferController.js';
import { CsvInputError, csvCell, csvRow, parseCsv, validateHeaders, MAX_CSV_ROWS } from '../src/services/csv.js';

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

function noMatches() {
  return { select() { return this; }, limit() { return this; }, lean: async () => [] };
}

test('CSV parser handles escaped quotes and multiline fields and rejects malformed quoting', () => {
  assert.deepEqual(parseCsv('name,description\r\nAcme,"Sales, \"\"growth\"\"\nteam"'), [
    ['name', 'description'], ['Acme', 'Sales, "growth"\nteam'],
  ]);
  assert.throws(() => parseCsv('name\n"not closed'), CsvInputError);
  assert.throws(() => parseCsv('name\nvalue"bad'), CsvInputError);
});

test('CSV headers are checked for duplicates, unknowns, and required fields', () => {
  assert.equal(validateHeaders(['name', 'NAME'], ['name'], ['name']).error, 'CSV contains duplicate headers.');
  assert.ok(validateHeaders(['name', 'role'], ['name'], ['name']).error);
  assert.ok(validateHeaders(['industry'], ['name', 'industry'], ['name']).error);
  assert.deepEqual(validateHeaders(['\uFEFFname'], ['name'], ['name']).headers, ['name']);
});

test('CSV size, row and column limits are enforced', () => {
  assert.throws(() => parseCsv(`name\n${'x'.repeat(1_000_001)}`), /1 MB/);
  assert.throws(() => parseCsv(`c\n${Array(MAX_CSV_ROWS + 1).fill('x').join('\n')}`), /500 data rows/);
  assert.throws(() => parseCsv(`${Array(25).fill('x').join(',')}\n${Array(25).fill('x').join(',')}`), /24 columns/);
});

test('export cells quote values and neutralize formula-like spreadsheet values', () => {
  assert.equal(csvCell('=1+1'), "'=1+1".replace(/^/, '"').concat('"'));
  assert.equal(csvCell('\t=HYPERLINK("bad")'), '"\'\t=HYPERLINK(""bad"")"');
  assert.equal(csvRow(['hello,world', '-2']), '"hello,world","\'-2"\r\n');
});

test('preview reports invalid rows, skips duplicates, and never echoes CSV values', async () => {
  const originalFind = Company.find;
  Company.find = () => noMatches();
  try {
    const handlers = createDataTransferHandlers({ isDatabaseConnected: () => true });
    const req = { params: { entity: 'companies' }, body: 'name,industry\nAcme,Tech\nAcme,Tech\n,Tech' };
    const res = responseMock();
    await handlers.preview(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.ready, 1);
    assert.equal(res.body.data.duplicates, 1);
    assert.equal(res.body.data.invalid, 1);
    assert.equal(JSON.stringify(res.body).includes('Acme'), false);
    assert.equal(res.body.data.rows[2].status, 'invalid');
  } finally {
    Company.find = originalFind;
  }
});

test('preview validates company/contact relationships and rejects client-supplied internal fields', async () => {
  const originals = [Company, Contact].map((Model) => Model.find);
  Company.find = () => noMatches();
  Contact.find = () => noMatches();
  try {
    const handlers = createDataTransferHandlers({ isDatabaseConnected: () => true });
    const req = { params: { entity: 'contacts' }, body: 'firstName,lastName,email,companyName,role\nA,B,a@example.com,Missing,admin' };
    const res = responseMock();
    await handlers.preview(req, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.message, 'CSV contains an unsupported header for this entity.');
    const relationshipResponse = responseMock();
    await handlers.preview({
      params: { entity: 'contacts' },
      body: 'firstName,lastName,email,companyName\nA,B,a@example.com,Missing',
    }, relationshipResponse);
    assert.equal(relationshipResponse.statusCode, 200);
    assert.equal(relationshipResponse.body.data.invalid, 1);
    assert.equal(JSON.stringify(relationshipResponse.body).includes('Missing'), false);
  } finally {
    Company.find = originals[0];
    Contact.find = originals[1];
  }
});

test('import requires explicit confirmation and a matching preview hash before writing', async () => {
  const handlers = createDataTransferHandlers({ isDatabaseConnected: () => true });
  const req = { params: { entity: 'companies' }, body: 'name\nAcme', get: () => undefined };
  const res = responseMock();
  await handlers.importRows(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error.message, /confirmation/);
});

test('confirmed import writes only ready rows and audits safe changed-field metadata', async () => {
  const originalFind = Company.find;
  const originalSave = Company.prototype.save;
  let saved = 0;
  const auditEvents = [];
  Company.find = () => noMatches();
  Company.prototype.save = async function saveForTest() { saved += 1; return this; };
  try {
    const handlers = createDataTransferHandlers({
      isDatabaseConnected: () => true,
      audit: async (event) => auditEvents.push(event),
    });
    const csv = 'name\nAcme';
    const previewResponse = responseMock();
    await handlers.preview({ params: { entity: 'companies' }, body: csv }, previewResponse);
    const previewHash = createHash('sha256').update(csv, 'utf8').digest('hex');
    assert.equal(previewResponse.body.data.ready, 1);
    const headers = { 'x-import-confirmed': 'true', 'x-preview-hash': previewHash };
    const importResponse = responseMock();
    await handlers.importRows({
      params: { entity: 'companies' }, body: csv, auth: { userId: '507f1f77bcf86cd799439011' },
      get: (name) => headers[name.toLowerCase()],
    }, importResponse);
    assert.equal(importResponse.statusCode, 200);
    assert.equal(importResponse.body.data.imported, 1);
    assert.equal(saved, 1);
    assert.equal(auditEvents[0].action, 'company.created');
    assert.deepEqual(auditEvents[0].metadata.changedFields, ['name', 'status']);
    assert.equal(JSON.stringify(auditEvents).includes('Acme'), false);
  } finally {
    Company.find = originalFind;
    Company.prototype.save = originalSave;
  }
});

test('export streams only the configured safe fields', async () => {
  const originalFind = Company.find;
  let selected = '';
  Company.find = () => ({
    select(fields) { selected = fields; return this; },
    sort() { return this; },
    populate() { return this; },
    lean() { return this; },
    async *cursor() { yield { name: '=formula', status: 'prospect' }; },
  });
  try {
    const handlers = createDataTransferHandlers({ isDatabaseConnected: () => true });
    const chunks = [];
    const res = {
      headersSent: false,
      status() { return this; },
      set(headers) { this.headers = headers; return this; },
      write(chunk) { chunks.push(chunk); this.headersSent = true; return true; },
      end() { this.ended = true; },
      json(value) { this.body = value; return this; },
    };
    await handlers.exportCsv({ params: { entity: 'companies' }, query: {} }, res);
    assert.equal(res.ended, true);
    assert.equal(selected.includes('password'), false);
    assert.equal(selected.includes('assignedTo'), false);
    assert.match(chunks.join(''), /"' =formula|"'=formula/);
    assert.match(chunks[0], /"name","website","domain"/);
  } finally {
    Company.find = originalFind;
  }
});

test('data-transfer routes are mounted behind the existing authentication middleware', async () => {
  const serverSource = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const routeSource = await readFile(new URL('../src/routes/dataTransfer.js', import.meta.url), 'utf8');
  assert.match(serverSource, /app\.use\(['"]\/api\/data-transfer['"],\s*authenticate,\s*dataTransferRoutes\)/);
  assert.match(routeSource, /router\.get\('\/:entity\/export'/);
  assert.match(routeSource, /router\.post\('\/:entity\/preview'/);
  assert.match(routeSource, /router\.post\('\/:entity\/import'/);
});
