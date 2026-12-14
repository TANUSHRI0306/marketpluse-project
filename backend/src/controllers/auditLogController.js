import mongoose from 'mongoose';
import AuditLog, { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../models/AuditLog.js';

const MAX_LIMIT = 100;

function parsePositiveInteger(value, fallback, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${field} must be a positive whole number.` };
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) return { error: `${field} must be a positive whole number.` };
  return { value: number };
}

function safeAuditEntry(entry) {
  const actor = entry.actor;
  return {
    id: String(entry._id),
    actor: actor ? { id: String(actor._id), name: actor.name, email: actor.email } : null,
    action: entry.action,
    entityType: entry.entityType,
    targetEntityId: entry.targetEntityId ? String(entry.targetEntityId) : null,
    timestamp: entry.timestamp,
    metadata: {
      ...(entry.metadata?.changedFields?.length ? { changedFields: entry.metadata.changedFields } : {}),
      ...(entry.metadata?.previousRole ? { previousRole: entry.metadata.previousRole } : {}),
      ...(entry.metadata?.newRole ? { newRole: entry.metadata.newRole } : {}),
      ...(entry.metadata?.method ? { method: entry.metadata.method } : {}),
      ...(entry.metadata?.previousStatus ? { previousStatus: entry.metadata.previousStatus } : {}),
      ...(entry.metadata?.newStatus ? { newStatus: entry.metadata.newStatus } : {}),
      ...(Object.hasOwn(entry.metadata || {}, 'previousAssigneeId') ? { previousAssigneeId: entry.metadata.previousAssigneeId } : {}),
      ...(Object.hasOwn(entry.metadata || {}, 'newAssigneeId') ? { newAssigneeId: entry.metadata.newAssigneeId } : {}),
      ...(entry.metadata?.previousPriority ? { previousPriority: entry.metadata.previousPriority } : {}),
      ...(entry.metadata?.newPriority ? { newPriority: entry.metadata.newPriority } : {}),
      ...(entry.metadata?.activityType ? { activityType: entry.metadata.activityType } : {}),
      ...(entry.metadata?.activityId ? { activityId: entry.metadata.activityId } : {}),
    },
  };
}

export function createAuditLogHandlers({
  AuditLogModel = AuditLog,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
} = {}) {
  async function listAuditLogs(request, response) {
    const parsedPage = parsePositiveInteger(request.query.page, 1, 'page');
    const parsedLimit = parsePositiveInteger(request.query.limit, 20, 'limit');
    if (parsedPage.error || parsedLimit.error) {
      return response.status(400).json({ success: false, error: { message: parsedPage.error || parsedLimit.error } });
    }
    const page = parsedPage.value;
    const limit = Math.min(parsedLimit.value, MAX_LIMIT);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) {
      return response.status(400).json({ success: false, error: { message: 'page is too large.' } });
    }

    const filters = {};
    if (request.query.action !== undefined) {
      if (typeof request.query.action !== 'string' || !AUDIT_ACTIONS.includes(request.query.action)) {
        return response.status(400).json({ success: false, error: { message: 'Invalid action filter.' } });
      }
      filters.action = request.query.action;
    }
    if (request.query.entityType !== undefined) {
      if (typeof request.query.entityType !== 'string' || !AUDIT_ENTITY_TYPES.includes(request.query.entityType)) {
        return response.status(400).json({ success: false, error: { message: 'Invalid entityType filter.' } });
      }
      filters.entityType = request.query.entityType;
    }
    if (!isDatabaseConnected()) {
      return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
    }

    const [entries, total] = await Promise.all([
      AuditLogModel.find(filters)
        .select('_id actor action entityType targetEntityId timestamp metadata')
        .populate({ path: 'actor', select: 'name email' })
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      AuditLogModel.countDocuments(filters),
    ]);
    return response.json({
      success: true,
      data: entries.map(safeAuditEntry),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  return { listAuditLogs };
}

const handlers = createAuditLogHandlers();
export const listAuditLogs = handlers.listAuditLogs;
