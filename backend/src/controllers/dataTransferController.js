import { createHash } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import Campaign from '../models/Campaign.js';
import Company from '../models/Company.js';
import Contact from '../models/Contact.js';
import Lead from '../models/Lead.js';
import { buildFilters } from './createCrudController.js';
import { recordAuditEvent } from '../services/auditLog.js';
import { CsvInputError, csvRow, parseCsv, validateHeaders } from '../services/csv.js';

const FILTERS = {
  companies: { industry: 'text', status: 'enum' },
  contacts: { company: 'objectId' },
  leads: {
    contact: 'objectId', company: 'objectId', assignedTo: 'objectId', unassigned: 'unassigned',
    source: 'enum', status: 'enum',
    minScore: { kind: 'scoreRange', field: 'score', operator: '$gte' },
    maxScore: { kind: 'scoreRange', field: 'score', operator: '$lte' },
  },
  campaigns: { status: 'enum', type: 'enum' },
};

const POPULATE = {
  companies: [],
  contacts: [{ path: 'company', select: 'domain name' }],
  leads: [
    { path: 'contact', select: 'email' },
    { path: 'company', select: 'domain name' },
  ],
  campaigns: [],
};

const CSV_SCHEMAS = {
  companies: {
    Model: Company,
    headers: ['name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status'],
    requiredHeaders: ['name'],
    exportFields: ['name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status'],
    exportRow: (record) => [record.name, record.website, record.domain, record.industry, record.companySize, record.location, record.description, record.status],
  },
  contacts: {
    Model: Contact,
    headers: ['firstName', 'lastName', 'email', 'jobTitle', 'phone', 'companyDomain', 'companyName'],
    requiredHeaders: ['firstName', 'lastName', 'email'],
    exportFields: ['firstName', 'lastName', 'email', 'jobTitle', 'phone', 'companyDomain', 'companyName'],
    exportRow: (record) => [record.firstName, record.lastName, record.email, record.jobTitle, record.phone, record.company?.domain, record.company?.name],
  },
  leads: {
    Model: Lead,
    headers: ['contactEmail', 'companyDomain', 'companyName', 'source', 'status', 'priority', 'score', 'notes'],
    requiredHeaders: [],
    exportFields: ['contactEmail', 'companyDomain', 'companyName', 'source', 'status', 'priority', 'score', 'notes'],
    exportRow: (record) => [record.contact?.email, record.company?.domain, record.company?.name, record.source, record.status, record.priority || 'normal', record.score, record.notes],
  },
  campaigns: {
    Model: Campaign,
    headers: ['name', 'type', 'status', 'startDate', 'endDate', 'budget'],
    requiredHeaders: ['name'],
    exportFields: ['name', 'type', 'status', 'startDate', 'endDate', 'budget'],
    exportRow: (record) => [record.name, record.type, record.status, record.startDate?.toISOString(), record.endDate?.toISOString(), record.budget],
  },
};

const ENTITY_NAMES = { companies: 'Company', contacts: 'Contact', leads: 'Lead', campaigns: 'Campaign' };
const ACTION_PREFIX = { companies: 'company', contacts: 'contact', leads: 'lead', campaigns: 'campaign' };
const ENUMS = {
  companies: { status: new Set(Company.schema.path('status').enumValues) },
  contacts: {},
  leads: {
    source: new Set(Lead.schema.path('source').enumValues),
    status: new Set(Lead.schema.path('status').enumValues),
    priority: new Set(Lead.schema.path('priority').enumValues),
  },
  campaigns: {
    type: new Set(Campaign.schema.path('type').enumValues),
    status: new Set(Campaign.schema.path('status').enumValues),
  },
};

function csvHash(csv) {
  return createHash('sha256').update(csv, 'utf8').digest('hex');
}

function safeFieldErrors(error) {
  if (error.name === 'ValidationError') {
    return Object.keys(error.errors || {}).map((field) => ({ field, message: 'Value is missing or invalid.' }));
  }
  return [{ field: 'row', message: 'Row values do not match the supported format.' }];
}

function fieldError(field, message) {
  return { field, message };
}

function optionalText(row, field) {
  const value = row[field]?.trim() || '';
  return value || undefined;
}

function parseNumber(row, field, { min = -Infinity, max = Infinity } = {}) {
  const value = optionalText(row, field);
  if (value === undefined) return { value: undefined };
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) return { error: fieldError(field, 'Enter a valid number.') };
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return { error: fieldError(field, 'Number is outside the supported range.') };
  return { value: number };
}

function parseDate(row, field) {
  const value = optionalText(row, field);
  if (value === undefined) return { value: undefined };
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2}))?$/.test(value)) {
    return { error: fieldError(field, 'Use an ISO date or timezone-qualified date-time.') };
  }
  const date = new Date(value);
  const calendarDate = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value.slice(0, 10)) {
    return { error: fieldError(field, 'Enter a valid date.') };
  }
  return { value: date };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findMatching(Model, filter) {
  return Model.find(filter).select('_id').limit(2).lean();
}

async function resolveCompany(row, Models) {
  const domain = optionalText(row, 'companyDomain')?.toLowerCase();
  const name = optionalText(row, 'companyName');
  if (!domain && !name) return { value: undefined };
  const filter = domain
    ? { domain }
    : { name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' } };
  const matches = await findMatching(Models.Company, filter);
  if (!matches.length) return { error: fieldError(domain ? 'companyDomain' : 'companyName', 'No matching company was found.') };
  if (matches.length > 1) return { error: fieldError(domain ? 'companyDomain' : 'companyName', 'This company reference is ambiguous; use its unique domain.') };
  return { value: matches[0]._id };
}

async function resolveContact(row, Models) {
  const email = optionalText(row, 'contactEmail')?.toLowerCase();
  if (!email) return { value: undefined };
  const matches = await findMatching(Models.Contact, { email });
  if (!matches.length) return { error: fieldError('contactEmail', 'No matching contact was found.') };
  if (matches.length > 1) return { error: fieldError('contactEmail', 'This contact reference is ambiguous.') };
  return { value: matches[0]._id };
}

async function makeCandidate(entity, row, Models) {
  const errors = [];
  const candidate = {};

  if (entity === 'companies') {
    for (const field of CSV_SCHEMAS.companies.headers) {
      const value = optionalText(row, field);
      if (value !== undefined) candidate[field] = value;
    }
  } else if (entity === 'contacts') {
    for (const field of ['firstName', 'lastName', 'email', 'jobTitle', 'phone']) {
      const value = optionalText(row, field);
      if (value !== undefined) candidate[field] = field === 'email' ? value.toLowerCase() : value;
    }
    const company = await resolveCompany(row, Models);
    if (company.error) errors.push(company.error);
    else if (company.value) candidate.company = company.value;
  } else if (entity === 'leads') {
    const contact = await resolveContact(row, Models);
    const company = await resolveCompany(row, Models);
    if (contact.error) errors.push(contact.error);
    else if (contact.value) candidate.contact = contact.value;
    if (company.error) errors.push(company.error);
    else if (company.value) candidate.company = company.value;
    for (const field of ['source', 'status', 'priority', 'notes']) {
      const value = optionalText(row, field);
      if (value !== undefined) candidate[field] = value;
    }
    const score = parseNumber(row, 'score', { min: 0, max: 100 });
    if (score.error) errors.push(score.error);
    else if (score.value !== undefined) candidate.score = score.value;
  } else if (entity === 'campaigns') {
    const name = optionalText(row, 'name');
    if (name !== undefined) candidate.name = name;
    for (const field of ['type', 'status']) {
      const value = optionalText(row, field);
      if (value !== undefined) candidate[field] = value;
    }
    for (const field of ['startDate', 'endDate']) {
      const parsed = parseDate(row, field);
      if (parsed.error) errors.push(parsed.error);
      else if (parsed.value !== undefined) candidate[field] = parsed.value;
    }
    const budget = parseNumber(row, 'budget', { min: 0 });
    if (budget.error) errors.push(budget.error);
    else if (budget.value !== undefined) candidate.budget = budget.value;
  }

  for (const [field, validValues] of Object.entries(ENUMS[entity])) {
    if (candidate[field] !== undefined && !validValues.has(candidate[field])) {
      errors.push(fieldError(field, 'Value must match a supported option.'));
    }
  }
  if (errors.length) return { errors };

  const Model = Models[ENTITY_NAMES[entity]];
  const document = new Model(candidate);
  try {
    await document.validate();
  } catch (error) {
    return { errors: safeFieldErrors(error) };
  }
  const normalized = document.toObject();
  for (const field of ['_id', '__v', 'createdAt', 'updatedAt']) delete normalized[field];
  return { candidate: normalized };
}

async function duplicateFilter(entity, candidate, Models) {
  if (entity === 'companies') {
    return candidate.domain
      ? { domain: candidate.domain.toLowerCase() }
      : { name: { $regex: `^${escapeRegex(candidate.name)}$`, $options: 'i' } };
  }
  if (entity === 'contacts') return { email: candidate.email.toLowerCase() };
  if (entity === 'leads') return {
    contact: candidate.contact || { $in: [null] },
    company: candidate.company || { $in: [null] },
    source: candidate.source || { $in: [null] },
  };
  return {
    name: { $regex: `^${escapeRegex(candidate.name)}$`, $options: 'i' },
    type: candidate.type || { $in: [null] },
    startDate: candidate.startDate || { $in: [null] },
  };
}

async function inspectRows(entity, rows, Models) {
  const usedKeys = new Set();
  const results = [];
  for (let index = 0; index < rows.length; index += 1) {
    const { rowNumber, row } = rows[index];
    if (rows[index].initialError) {
      results.push({ row: rowNumber, status: 'invalid', errors: [rows[index].initialError] });
      continue;
    }
    const prepared = await makeCandidate(entity, row, Models);
    if (prepared.errors) {
      results.push({ row: rowNumber, status: 'invalid', errors: prepared.errors });
      continue;
    }
    const filter = await duplicateFilter(entity, prepared.candidate, Models);
    const duplicateMatches = await findMatching(Models[ENTITY_NAMES[entity]], filter);
    const key = JSON.stringify(filter, (_name, value) => value?._bsontype === 'ObjectId' ? String(value) : value);
    if (duplicateMatches.length || usedKeys.has(key)) {
      usedKeys.add(key);
      results.push({ row: rowNumber, status: 'duplicate', errors: [{ field: 'duplicate', message: 'Matches an existing record or an earlier CSV row.' }] });
      continue;
    }
    usedKeys.add(key);
    results.push({ row: rowNumber, status: 'ready', candidate: prepared.candidate });
  }
  return results;
}

function parseUpload(entity, csv) {
  const schema = CSV_SCHEMAS[entity];
  const matrix = parseCsv(csv);
  const headerResult = validateHeaders(matrix[0], schema.headers, schema.requiredHeaders);
  if (headerResult.error) throw new CsvInputError(headerResult.error);
  const rows = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    if (cells.length !== headerResult.headers.length) {
      rows.push({ rowNumber: index + 1, row: {}, initialError: fieldError('row', 'The number of cells does not match the header row.') });
      continue;
    }
    rows.push({
      rowNumber: index + 1,
      row: Object.fromEntries(headerResult.headers.map((header, column) => [header, cells[column]])),
    });
  }
  return { rows, headers: headerResult.headers };
}

function summarize(results) {
  return {
    totalRows: results.length,
    ready: results.filter((row) => row.status === 'ready').length,
    duplicates: results.filter((row) => row.status === 'duplicate').length,
    invalid: results.filter((row) => row.status === 'invalid').length,
  };
}

function safeResultRows(results) {
  return results.map(({ row, status, errors = [], auditRecorded }) => ({ row, status, errors, ...(auditRecorded === undefined ? {} : { auditRecorded }) }));
}

function isDatabaseConnectedDefault() {
  return mongoose.connection.readyState === 1;
}

export function createDataTransferHandlers({
  Models = { Company, Contact, Lead, Campaign },
  isDatabaseConnected = isDatabaseConnectedDefault,
  audit = recordAuditEvent,
} = {}) {
  async function preview(request, response) {
    const { entity } = request.params;
    if (!CSV_SCHEMAS[entity]) return response.status(404).json({ success: false, error: { message: 'Unsupported CSV entity.' } });
    let parsed;
    try {
      parsed = parseUpload(entity, request.body);
    } catch (error) {
      if (error instanceof CsvInputError) return response.status(400).json({ success: false, error: { message: error.message } });
      throw error;
    }
    if (!isDatabaseConnected()) return response.status(503).json({ success: false, error: { message: 'Database is unavailable. CSV references and duplicates cannot be checked.' } });
    try {
      const results = await inspectRows(entity, parsed.rows, Models);
      const counts = summarize(results);
      return response.json({
        success: true,
        data: {
          entity,
          ...counts,
          rows: safeResultRows(results),
          previewHash: csvHash(request.body),
        },
      });
    } catch {
      return response.status(503).json({ success: false, error: { message: 'CSV validation could not complete because the database is unavailable. Try again.' } });
    }
  }

  async function importRows(request, response) {
    const { entity } = request.params;
    if (!CSV_SCHEMAS[entity]) return response.status(404).json({ success: false, error: { message: 'Unsupported CSV entity.' } });
    if (request.get('x-import-confirmed') !== 'true') return response.status(400).json({ success: false, error: { message: 'Explicit import confirmation is required.' } });
    const submittedHash = request.get('x-preview-hash');
    if (typeof submittedHash !== 'string' || !/^[a-f\d]{64}$/i.test(submittedHash) || submittedHash !== csvHash(request.body)) {
      return response.status(409).json({ success: false, error: { message: 'The CSV file changed after preview. Preview it again before importing.' } });
    }
    let parsed;
    try {
      parsed = parseUpload(entity, request.body);
    } catch (error) {
      if (error instanceof CsvInputError) return response.status(400).json({ success: false, error: { message: error.message } });
      throw error;
    }
    if (!isDatabaseConnected()) return response.status(503).json({ success: false, error: { message: 'Database is unavailable. No CSV rows were imported.' } });

    let inspectedRows;
    try {
      inspectedRows = await inspectRows(entity, parsed.rows, Models);
    } catch {
      return response.status(503).json({ success: false, error: { message: 'Database validation could not complete. No CSV rows were imported.' } });
    }
    const results = [];
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    for (let index = 0; index < parsed.rows.length; index += 1) {
      const item = parsed.rows[index];
      const inspected = inspectedRows[index];
      if (inspected.status === 'invalid') {
        failed += 1;
        results.push({ ...inspected, status: 'failed' });
        continue;
      }
      if (inspected.status === 'duplicate') {
        skipped += 1;
        results.push(inspected);
        continue;
      }
      let prepared;
      let filter;
      try {
        prepared = { candidate: inspected.candidate };
        filter = await duplicateFilter(entity, prepared.candidate, Models);
      } catch {
        return response.status(503).json({
          success: false,
          error: { message: 'Database validation stopped during import. Refresh records before retrying.' },
          data: { totalRows: parsed.rows.length, imported, skipped, failed, rows: safeResultRows(results) },
        });
      }

      const Model = Models[ENTITY_NAMES[entity]];
      try {
        // Check once more immediately before insert; CSV import never updates an existing document.
        if ((await findMatching(Model, filter)).length) {
          skipped += 1;
          results.push({ row: item.rowNumber, status: 'duplicate', errors: [{ field: 'duplicate', message: 'A matching record already exists.' }] });
          continue;
        }
        const document = new Model(prepared.candidate);
        await document.save();
        imported += 1;
        const resultRow = { row: item.rowNumber, status: 'imported' };
        results.push(resultRow);
        try {
          await audit({
            actorId: request.auth.userId,
            action: `${ACTION_PREFIX[entity]}.created`,
            entityType: ENTITY_NAMES[entity],
            targetEntityId: document._id,
            metadata: { changedFields: Object.keys(prepared.candidate) },
          });
        } catch {
          resultRow.auditRecorded = false;
          return response.status(503).json({
            success: false,
            error: { message: 'Import stopped because an audit entry could not be recorded. The latest row may already be saved.' },
            data: { totalRows: parsed.rows.length, imported, skipped, failed, rows: safeResultRows(results) },
          });
        }
        resultRow.auditRecorded = true;
      } catch (error) {
        if (error.code === 11000) {
          skipped += 1;
          results.push({ row: item.rowNumber, status: 'duplicate', errors: [{ field: 'duplicate', message: 'A matching record already exists.' }] });
          continue;
        }
        if (error.name === 'ValidationError') {
          failed += 1;
          results.push({ row: item.rowNumber, status: 'failed', errors: safeFieldErrors(error) });
          continue;
        }
        return response.status(503).json({
          success: false,
          error: { message: 'Import stopped because the database could not save another row. Review the partial result before retrying.' },
          data: { totalRows: parsed.rows.length, imported, skipped, failed, rows: safeResultRows(results) },
        });
      }
    }

    const data = { totalRows: parsed.rows.length, imported, skipped, failed, rows: safeResultRows(results) };
    return response.status(200).json({ success: true, data });
  }

  async function exportCsv(request, response) {
    const { entity } = request.params;
    const schema = CSV_SCHEMAS[entity];
    if (!schema) return response.status(404).json({ success: false, error: { message: 'Unsupported CSV entity.' } });
    const filterResult = buildFilters(request.query, FILTERS[entity], schema.Model);
    if (filterResult.error) return response.status(400).json({ success: false, error: { message: filterResult.error } });
    if (!isDatabaseConnected()) return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });

    response.status(200);
    response.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="marketpulse-${entity}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const write = async (chunk) => {
      if (!response.write(chunk)) await once(response, 'drain');
    };
    try {
      await write(`\uFEFF${csvRow(schema.headers)}`);
      let query = schema.Model.find(filterResult.filters).select(schema.exportFields.join(' ')).sort({ _id: 1 });
      if (POPULATE[entity].length) query = query.populate(POPULATE[entity]);
      const cursor = query.lean().cursor();
      for await (const record of cursor) await write(csvRow(schema.exportRow(record)));
      response.end();
    } catch {
      if (response.headersSent) response.destroy();
      else response.status(503).json({ success: false, error: { message: 'CSV export could not complete. Please try again.' } });
    }
  }

  return { preview, importRows, exportCsv };
}

const handlers = createDataTransferHandlers();
export const previewCsvImport = handlers.preview;
export const importCsvRows = handlers.importRows;
export const exportCsv = handlers.exportCsv;
