import mongoose from 'mongoose';
import Lead from '../models/Lead.js';
import { auditOrRespond } from '../services/auditLog.js';

const VALID_PRIORITIES = new Set(['low', 'normal', 'high']);
const populate = [
  { path: 'contact', select: 'firstName lastName email jobTitle' },
  { path: 'company', select: 'name domain industry status' },
  { path: 'assignedTo', select: 'name' },
];

export function createLeadPriorityHandler({
  LeadModel = Lead,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  audit = auditOrRespond,
} = {}) {
  return async function updatePriority(request, response) {
    const { id } = request.params;
    if (!mongoose.isObjectIdOrHexString(id)) return response.status(400).json({ success: false, error: { message: 'Invalid lead ID.' } });
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== 1 || !VALID_PRIORITIES.has(body.priority)) {
      return response.status(400).json({ success: false, error: { message: 'priority must be low, normal, or high.' } });
    }
    if (!isDatabaseConnected()) return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });

    const current = await LeadModel.findById(id).select('priority').lean();
    if (!current) return response.status(404).json({ success: false, error: { message: 'Lead not found.' } });
    const previousPriority = current.priority || 'normal';
    if (previousPriority === body.priority) {
      const unchanged = await LeadModel.findById(id).populate(populate).lean();
      return response.json({ success: true, data: unchanged });
    }
    const filter = { _id: id };
    if (current.priority === undefined || current.priority === null) {
      // Match old documents without a stored priority; their effective default is normal.
      filter.$or = [{ priority: { $exists: false } }, { priority: null }];
    } else {
      filter.priority = current.priority;
    }
    const lead = await LeadModel.findOneAndUpdate(filter, { $set: { priority: body.priority } }, { returnDocument: 'after', runValidators: true })
      .populate(populate)
      .lean();
    if (!lead) return response.status(409).json({ success: false, error: { message: 'Lead priority changed while you were updating it. Refresh and try again.' } });
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'lead.priority_changed',
      entityType: 'Lead',
      targetEntityId: lead._id,
      metadata: { changedFields: ['priority'], previousPriority, newPriority: lead.priority },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: lead });
  };
}

export const updateLeadPriority = createLeadPriorityHandler();
