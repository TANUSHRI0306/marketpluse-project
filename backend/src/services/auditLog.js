import AuditLog from '../models/AuditLog.js';

const SAFE_CHANGED_FIELDS = new Set([
  'name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status',
  'firstName', 'lastName', 'email', 'jobTitle', 'phone', 'company', 'contact', 'source',
  'score', 'notes', 'type', 'startDate', 'endDate', 'budget',
  'assignedTo',
  'priority', 'dueDate', 'description', 'isCompleted',
]);
const LEAD_STATUSES = new Set(['new', 'contacted', 'qualified', 'converted', 'lost']);
const LEAD_PRIORITIES = new Set(['low', 'normal', 'high']);
const ACTIVITY_TYPES = new Set(['note', 'call', 'meeting', 'email', 'follow-up']);

export class AuditLogWriteError extends Error {
  constructor() {
    super('Activity could not be recorded.');
    this.name = 'AuditLogWriteError';
  }
}

function safeMetadata(metadata = {}) {
  const result = {};
  if (Array.isArray(metadata.changedFields)) {
    result.changedFields = [...new Set(metadata.changedFields.filter(
      (field) => typeof field === 'string' && SAFE_CHANGED_FIELDS.has(field),
    ))];
  }
  if (['user', 'admin'].includes(metadata.previousRole)) result.previousRole = metadata.previousRole;
  if (['user', 'admin'].includes(metadata.newRole)) result.newRole = metadata.newRole;
  if (metadata.method === 'password') result.method = metadata.method;
  if (LEAD_STATUSES.has(metadata.previousStatus)) result.previousStatus = metadata.previousStatus;
  if (LEAD_STATUSES.has(metadata.newStatus)) result.newStatus = metadata.newStatus;
  for (const field of ['previousAssigneeId', 'newAssigneeId']) {
    if (Object.hasOwn(metadata, field) && (metadata[field] === null || (typeof metadata[field] === 'string' && /^[a-f\d]{24}$/i.test(metadata[field])))) {
      result[field] = metadata[field];
    }
  }
  if (LEAD_PRIORITIES.has(metadata.previousPriority)) result.previousPriority = metadata.previousPriority;
  if (LEAD_PRIORITIES.has(metadata.newPriority)) result.newPriority = metadata.newPriority;
  if (ACTIVITY_TYPES.has(metadata.activityType)) result.activityType = metadata.activityType;
  if (typeof metadata.activityId === 'string' && /^[a-f\d]{24}$/i.test(metadata.activityId)) result.activityId = metadata.activityId;
  return result;
}

export function createAuditLogger({ AuditLogModel = AuditLog } = {}) {
  return async function recordAuditEvent({ actorId, action, entityType, targetEntityId = null, metadata = {} }) {
    try {
      await new AuditLogModel({
        actor: actorId,
        action,
        entityType,
        targetEntityId,
        timestamp: new Date(),
        metadata: safeMetadata(metadata),
      }).save();
    } catch {
      throw new AuditLogWriteError();
    }
  };
}

export const recordAuditEvent = createAuditLogger();

export async function auditOrRespond(response, event, logger = recordAuditEvent) {
  try {
    await logger(event);
    return null;
  } catch {
    return response.status(503).json({
      success: false,
      error: {
        message: 'Activity could not be recorded. The operation may have completed; refresh or sign in again before retrying.',
      },
    });
  }
}
