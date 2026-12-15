import mongoose from 'mongoose';
import Lead from '../models/Lead.js';
import User from '../models/User.js';
import { auditOrRespond } from '../services/auditLog.js';
import { notifyLeadAssignment } from '../services/notifications.js';

const populate = [
  { path: 'contact', select: 'firstName lastName email jobTitle' },
  { path: 'company', select: 'name domain industry status' },
  { path: 'assignedTo', select: 'name' },
];

export function createLeadAssignmentHandler({
  LeadModel = Lead,
  UserModel = User,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  audit = auditOrRespond,
  notify = notifyLeadAssignment,
} = {}) {
  return async function assignLead(request, response) {
    const { id } = request.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid lead ID.' } });
    }
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'assignedTo')) {
      return response.status(400).json({ success: false, error: { message: 'Provide only assignedTo with a user ID or null to unassign.' } });
    }
    const nextAssigneeId = body.assignedTo;
    if (nextAssigneeId !== null && (typeof nextAssigneeId !== 'string' || !mongoose.isObjectIdOrHexString(nextAssigneeId))) {
      return response.status(400).json({ success: false, error: { message: 'assignedTo must be a valid user ID or null.' } });
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    if (nextAssigneeId !== null) {
      const nextUser = await UserModel.findById(nextAssigneeId).select('_id name email').lean();
      if (!nextUser) return response.status(404).json({ success: false, error: { message: 'Assignee not found.' } });
      // The current User model has no active/disabled state; all existing accounts can be assigned.
    }

    const current = await LeadModel.findById(id).select('assignedTo').lean();
    if (!current) return response.status(404).json({ success: false, error: { message: 'Lead not found.' } });
    const previousAssigneeId = current.assignedTo ? String(current.assignedTo) : null;
    const normalizedNextId = nextAssigneeId ? String(nextAssigneeId) : null;
    if (previousAssigneeId === normalizedNextId) {
      const unchanged = await LeadModel.findById(id).populate(populate).lean();
      return response.json({ success: true, data: unchanged });
    }

    const record = await LeadModel.findOneAndUpdate(
      { _id: id, assignedTo: current.assignedTo || null },
      { $set: { assignedTo: normalizedNextId } },
      { returnDocument: 'after', runValidators: true },
    ).populate(populate).lean();
    if (!record) {
      return response.status(409).json({ success: false, error: { message: 'Lead assignment changed while you were updating it. Refresh and try again.' } });
    }

    if (normalizedNextId) {
      await notify({
        actorId: request.auth.userId,
        recipientId: normalizedNextId,
        leadId: record._id,
        previousAssigneeId,
        newAssigneeId: normalizedNextId,
        updatedAt: record.updatedAt,
      });
    }
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'lead.assigned',
      entityType: 'Lead',
      targetEntityId: record._id,
      metadata: {
        changedFields: ['assignedTo'],
        previousAssigneeId,
        newAssigneeId: normalizedNextId,
      },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: record });
  };
}

export const assignLead = createLeadAssignmentHandler();
