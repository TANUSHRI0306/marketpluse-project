import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';
import Campaign from '../models/Campaign.js';
import Company from '../models/Company.js';
import Contact from '../models/Contact.js';
import Lead from '../models/Lead.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const RECENT_ACTIVITY_LIMIT = 8;

function parseDate(value, field) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { error: `${field} must use YYYY-MM-DD format.` };
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: `${field} must be a valid calendar date.` };
  }
  return date;
}

function safeActivity(entry) {
  return {
    id: String(entry._id),
    actor: entry.actor ? { id: String(entry.actor._id), name: entry.actor.name } : null,
    action: entry.action,
    entityType: entry.entityType,
    targetEntityId: entry.targetEntityId ? String(entry.targetEntityId) : null,
    timestamp: entry.timestamp,
  };
}

function leadPipeline(range) {
  return [
    { $match: { createdAt: range } },
    {
      $facet: {
        byStatus: [
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        bySource: [
          { $group: { _id: '$source', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        summary: [{
          $group: {
            _id: null,
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] } },
            qualified: { $sum: { $cond: [{ $eq: ['$status', 'qualified'] }, 1, 0] } },
          },
        }],
      },
    },
  ];
}

function campaignPipeline() {
  return [{
    $facet: {
      byStatus: [
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            budgetTotal: { $sum: { $cond: [{ $isNumber: '$budget' }, '$budget', 0] } },
            budgetedCount: { $sum: { $cond: [{ $isNumber: '$budget' }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ],
      summary: [{
        $group: {
          _id: null,
          count: { $sum: 1 },
          budgetTotal: { $sum: { $cond: [{ $isNumber: '$budget' }, '$budget', 0] } },
          budgetedCount: { $sum: { $cond: [{ $isNumber: '$budget' }, 1, 0] } },
          activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          activeBudget: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'active'] }, { $isNumber: '$budget' }] }, '$budget', 0] } },
        },
      }],
    },
  }];
}

export function createAnalyticsHandler({
  CompanyModel = Company,
  ContactModel = Contact,
  LeadModel = Lead,
  CampaignModel = Campaign,
  AuditLogModel = AuditLog,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  now = () => new Date(),
} = {}) {
  return async function getAnalytics(request, response) {
    const unsupportedParams = Object.keys(request.query).filter((key) => !['from', 'to'].includes(key));
    if (unsupportedParams.length) {
      return response.status(400).json({ success: false, error: { message: 'Only from and to date filters are supported.' } });
    }
    const nowValue = now();
    const today = new Date(Date.UTC(nowValue.getUTCFullYear(), nowValue.getUTCMonth(), nowValue.getUTCDate()));
    const parsedTo = parseDate(request.query.to, 'to');
    if (parsedTo?.error) return response.status(400).json({ success: false, error: { message: parsedTo.error } });
    const end = parsedTo || today;
    const parsedFrom = parseDate(request.query.from, 'from');
    if (parsedFrom?.error) return response.status(400).json({ success: false, error: { message: parsedFrom.error } });
    const start = parsedFrom || new Date(end.getTime() - 29 * DAY_MS);
    if (start > end) {
      return response.status(400).json({ success: false, error: { message: 'from must be on or before to.' } });
    }
    const rangeDays = Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (rangeDays > MAX_RANGE_DAYS) {
      return response.status(400).json({ success: false, error: { message: `Date range cannot exceed ${MAX_RANGE_DAYS} days.` } });
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const dateFilter = { $gte: start, $lt: new Date(end.getTime() + DAY_MS) };
    const [companies, contacts, leads, campaigns, leadResult, campaignResult, activity] = await Promise.all([
      CompanyModel.countDocuments({}),
      ContactModel.countDocuments({}),
      LeadModel.countDocuments({}),
      CampaignModel.countDocuments({}),
      LeadModel.aggregate(leadPipeline(dateFilter)),
      CampaignModel.aggregate(campaignPipeline()),
      AuditLogModel.find({ timestamp: dateFilter })
        .select('_id actor action entityType targetEntityId timestamp')
        .populate({ path: 'actor', select: 'name' })
        .sort({ timestamp: -1 })
        .limit(RECENT_ACTIVITY_LIMIT)
        .lean(),
    ]);

    const leadStats = leadResult[0] || {};
    const leadSummary = leadStats.summary?.[0] || { total: 0, converted: 0, qualified: 0 };
    const campaignStats = campaignResult[0] || {};
    const campaignSummary = campaignStats.summary?.[0] || { count: 0, budgetTotal: 0, budgetedCount: 0, activeCount: 0, activeBudget: 0 };
    const totalRecords = companies + contacts + leads + campaigns;

    return response.json({
      success: true,
      dataState: totalRecords === 0 ? 'empty' : 'available',
      data: {
        range: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), days: rangeDays },
        totals: { companies, contacts, leads, campaigns },
        leadAnalytics: {
          created: leadSummary.total,
          byStatus: (leadStats.byStatus || []).map(({ _id, count }) => ({ name: _id || 'unspecified', count })),
          bySource: (leadStats.bySource || []).map(({ _id, count }) => ({ name: _id || 'unspecified', count })),
          conversion: {
            numerator: leadSummary.converted,
            denominator: leadSummary.total,
            rate: leadSummary.total ? leadSummary.converted / leadSummary.total : null,
            definition: 'Current converted status divided by leads created during this date range. Status-change history is not recorded.',
          },
          qualified: leadSummary.qualified,
        },
        campaigns: {
          byStatus: (campaignStats.byStatus || []).map(({ _id, count, budgetTotal, budgetedCount }) => ({
            name: _id || 'unspecified', count, budgetTotal, budgetedCount,
          })),
          count: campaignSummary.count,
          activeCount: campaignSummary.activeCount,
          budgetTotal: campaignSummary.budgetTotal,
          budgetedCount: campaignSummary.budgetedCount,
          activeBudget: campaignSummary.activeBudget,
          budgetDefinition: 'Sum of entered campaign budgets; campaigns without a budget are excluded from budgetedCount.',
        },
        recentActivity: activity.map(safeActivity),
      },
    });
  };
}

export const getAnalytics = createAnalyticsHandler();
