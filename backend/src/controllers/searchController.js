import mongoose from 'mongoose';
import Campaign from '../models/Campaign.js';
import Company from '../models/Company.js';
import Contact from '../models/Contact.js';
import Lead from '../models/Lead.js';

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;

export function normalizeSearchQuery(value) {
  if (typeof value !== 'string') return { error: 'q must be a single text value.' };
  const normalized = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!normalized) return { error: 'Enter a search term.' };
  if (normalized.length > 100) return { error: 'Search terms must be 100 characters or fewer.' };
  const terms = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  const safeSearch = terms.join(' ');
  if ([...safeSearch].length < 2) return { error: 'Enter at least two letters or numbers.' };
  return { value: safeSearch };
}

function parseLimit(value) {
  if (value === undefined) return { value: DEFAULT_LIMIT };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: 'limit must be a positive whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return { error: 'limit must be a positive whole number.' };
  return { value: Math.min(parsed, MAX_LIMIT) };
}

export function createSearchHandler({
  CompanyModel = Company,
  ContactModel = Contact,
  LeadModel = Lead,
  CampaignModel = Campaign,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
} = {}) {
  return async function search(request, response) {
    const parsedQuery = normalizeSearchQuery(request.query.q);
    if (parsedQuery.error) {
      return response.status(400).json({ success: false, error: { message: parsedQuery.error } });
    }
    const parsedLimit = parseLimit(request.query.limit);
    if (parsedLimit.error) {
      return response.status(400).json({ success: false, error: { message: parsedLimit.error } });
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const filter = { $text: { $search: parsedQuery.value } };
    const sort = { score: { $meta: 'textScore' }, createdAt: -1 };
    const limit = parsedLimit.value;
    const [companies, contacts, leads, campaigns] = await Promise.all([
      CompanyModel.find(filter).select('name industry location status').sort(sort).limit(limit).lean(),
      ContactModel.find(filter).select('firstName lastName email jobTitle company').sort(sort).limit(limit)
        .populate({ path: 'company', select: 'name' }).lean(),
      LeadModel.find(filter).select('status source contact company').sort(sort).limit(limit)
        .populate({ path: 'contact', select: 'firstName lastName' })
        .populate({ path: 'company', select: 'name' }).lean(),
      CampaignModel.find(filter).select('name type status startDate').sort(sort).limit(limit).lean(),
    ]);

    return response.json({
      success: true,
      data: {
        companies: companies.map((record) => ({
          id: String(record._id),
          label: record.name,
          subtitle: [record.industry, record.location].filter(Boolean).join(' · '),
          status: record.status,
        })),
        contacts: contacts.map((record) => ({
          id: String(record._id),
          label: [record.firstName, record.lastName].filter(Boolean).join(' '),
          subtitle: [record.jobTitle, record.company?.name, record.email].filter(Boolean).join(' · '),
        })),
        leads: leads.map((record) => ({
          id: String(record._id),
          label: `Lead · ${record.status || 'new'}`,
          subtitle: [record.company?.name, [record.contact?.firstName, record.contact?.lastName].filter(Boolean).join(' '), record.source].filter(Boolean).join(' · '),
          status: record.status,
        })),
        campaigns: campaigns.map((record) => ({
          id: String(record._id),
          label: record.name,
          subtitle: [record.type, record.status].filter(Boolean).join(' · '),
          status: record.status,
        })),
      },
      pagination: { limit, perEntity: true },
    });
  };
}

export const search = createSearchHandler();
