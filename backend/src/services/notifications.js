import { createHash } from 'node:crypto';
import Notification from '../models/Notification.js';
import User from '../models/User.js';

const VALID_STATUSES = {
  Lead: new Set(['new', 'contacted', 'qualified', 'converted', 'lost']),
  Campaign: new Set(['draft', 'active', 'paused', 'completed']),
};

function eventDetails(entityType, previousStatus, newStatus) {
  if (entityType === 'Lead') {
    return {
      type: 'lead_status_changed',
      title: 'Lead status changed',
      message: `A lead moved from ${previousStatus} to ${newStatus}.`,
    };
  }
  if (entityType === 'Campaign') {
    return {
      type: 'campaign_status_changed',
      title: 'Campaign status changed',
      message: `A campaign moved from ${previousStatus} to ${newStatus}.`,
    };
  }
  return null;
}

export function createStatusNotificationEmitter({
  UserModel = User,
  NotificationModel = Notification,
  logger = (message) => console.warn(message),
} = {}) {
  return async function notifyStatusTransition({ actorId, entityType, targetEntityId, previousStatus, newStatus, updatedAt }) {
    const details = eventDetails(entityType, previousStatus, newStatus);
    if (!details || !VALID_STATUSES[entityType]?.has(previousStatus) || !VALID_STATUSES[entityType]?.has(newStatus) || previousStatus === newStatus) return;

    try {
      const recipients = await UserModel.find({ _id: { $ne: actorId } }).select('_id').lean();
      if (!recipients.length) return;

      const occurredAt = updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt || '');
      const eventKey = createHash('sha256')
        .update([details.type, String(targetEntityId), previousStatus, newStatus, occurredAt].join(':'))
        .digest('hex');
      const operations = recipients.map(({ _id: recipient }) => ({
        updateOne: {
          filter: { recipient, eventKey },
          update: {
            $setOnInsert: {
              recipient,
              eventKey,
              type: details.type,
              title: details.title,
              message: details.message,
              entityType,
              entityId: targetEntityId,
              isRead: false,
              readAt: null,
            },
          },
          upsert: true,
        },
      }));
      await NotificationModel.bulkWrite(operations, { ordered: false });
    } catch {
      // Notifications are best-effort side effects; keep database details out of logs.
      logger('MarketPulse notification creation failed. The business update remains saved.');
    }
  };
}

export function createLeadAssignmentNotificationEmitter({
  NotificationModel = Notification,
  logger = (message) => console.warn(message),
} = {}) {
  return async function notifyLeadAssignment({ actorId, recipientId, leadId, previousAssigneeId, newAssigneeId, updatedAt }) {
    if (!newAssigneeId || String(newAssigneeId) === String(actorId)) return;
    const occurredAt = updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt || '');
    const eventKey = createHash('sha256')
      .update(['lead_assigned', String(leadId), String(previousAssigneeId || ''), String(newAssigneeId), occurredAt].join(':'))
      .digest('hex');
    try {
      await NotificationModel.updateOne(
        { recipient: recipientId, eventKey },
        { $setOnInsert: {
          recipient: recipientId,
          eventKey,
          type: 'lead_assigned',
          title: 'Lead assigned to you',
          message: 'A lead was assigned to you.',
          entityType: 'Lead',
          entityId: leadId,
          isRead: false,
          readAt: null,
        } },
        { upsert: true },
      );
    } catch {
      logger('MarketPulse assignment notification creation failed. The assignment remains saved.');
    }
  };
}

export const notifyStatusTransition = createStatusNotificationEmitter();
export const notifyLeadAssignment = createLeadAssignmentNotificationEmitter();
