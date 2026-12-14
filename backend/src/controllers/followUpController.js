import mongoose from 'mongoose';
import LeadActivity from '../models/LeadActivity.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function positiveInteger(value, fallback, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${field} must be a positive whole number.` };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return { error: `${field} must be a positive whole number.` };
  return { value: parsed };
}

function parseCalendarDate(value, field, endOfDay = false) {
  if (value === undefined) return { value: undefined };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: `${field} must use YYYY-MM-DD format.` };
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return { error: `${field} must be a valid calendar date.` };
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return { value: date };
}

function safeFollowUp(activity) {
  const lead = activity.lead;
  return {
    id: String(activity._id),
    lead: lead ? {
      id: String(lead._id),
      status: lead.status,
      priority: lead.priority || 'normal',
      assignedTo: lead.assignedTo ? { id: String(lead.assignedTo._id), name: lead.assignedTo.name } : null,
      contact: lead.contact ? {
        id: String(lead.contact._id),
        firstName: lead.contact.firstName,
        lastName: lead.contact.lastName,
      } : null,
      company: lead.company ? { id: String(lead.company._id), name: lead.company.name } : null,
    } : null,
    actor: activity.actor ? { id: String(activity.actor._id), name: activity.actor.name } : null,
    description: activity.description,
    dueDate: activity.dueDate,
    isCompleted: activity.isCompleted,
    createdAt: activity.createdAt,
  };
}

export function createFollowUpHandlers({
  ActivityModel = LeadActivity,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  now = () => new Date(),
} = {}) {
  return async function listFollowUps(request, response) {
    const pageResult = positiveInteger(request.query.page, 1, 'page');
    const limitResult = positiveInteger(request.query.limit, DEFAULT_LIMIT, 'limit');
    if (pageResult.error || limitResult.error) return response.status(400).json({ success: false, error: { message: pageResult.error || limitResult.error } });
    const scope = request.query.scope === undefined ? 'upcoming' : request.query.scope;
    if (!['upcoming', 'overdue', 'all'].includes(scope)) return response.status(400).json({ success: false, error: { message: 'scope must be upcoming, overdue, or all.' } });
    let completed;
    if (request.query.completed !== undefined) {
      if (!['true', 'false'].includes(request.query.completed)) return response.status(400).json({ success: false, error: { message: 'completed must be true or false.' } });
      completed = request.query.completed === 'true';
      if (completed && scope !== 'all') return response.status(400).json({ success: false, error: { message: 'Use scope=all when filtering completed follow-ups.' } });
    }
    const from = parseCalendarDate(request.query.from, 'from');
    const to = parseCalendarDate(request.query.to, 'to', true);
    if (from.error || to.error) return response.status(400).json({ success: false, error: { message: from.error || to.error } });
    if (from.value && to.value && from.value >= to.value) return response.status(400).json({ success: false, error: { message: 'from must be on or before to.' } });
    if (!isDatabaseConnected()) return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });

    const filter = { type: 'follow-up' };
    let lowerBound = from.value;
    let upperBound = to.value;
    const currentTime = now();
    if (scope !== 'all') {
      filter.isCompleted = false;
      if (scope === 'upcoming') lowerBound = !lowerBound || currentTime > lowerBound ? currentTime : lowerBound;
      else upperBound = !upperBound || currentTime < upperBound ? currentTime : upperBound;
    } else if (completed !== undefined) {
      filter.isCompleted = completed;
    }
    const dueDate = { $exists: true, $ne: null };
    if (lowerBound) dueDate.$gte = lowerBound;
    if (upperBound) dueDate.$lt = upperBound;
    if (Object.keys(dueDate).length) filter.dueDate = dueDate;

    const page = pageResult.value;
    const limit = Math.min(limitResult.value, MAX_LIMIT);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) return response.status(400).json({ success: false, error: { message: 'page is too large.' } });
    const leadPopulate = {
      path: 'lead',
      select: 'status priority assignedTo contact company',
      populate: [
        { path: 'assignedTo', select: 'name' },
        { path: 'contact', select: 'firstName lastName' },
        { path: 'company', select: 'name' },
      ],
    };
    const [activities, total] = await Promise.all([
      ActivityModel.find(filter)
        .populate(leadPopulate)
        .populate({ path: 'actor', select: 'name' })
        .sort({ dueDate: 1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ActivityModel.countDocuments(filter),
    ]);
    return response.json({
      success: true,
      data: activities.map(safeFollowUp),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  };
}

export const listFollowUps = createFollowUpHandlers();
