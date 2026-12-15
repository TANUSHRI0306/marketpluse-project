import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function positiveInteger(value, fallback, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${field} must be a positive whole number.` };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return { error: `${field} must be a positive whole number.` };
  return { value: parsed };
}

function safeNotification(notification) {
  return {
    id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    entityType: notification.entityType,
    entityId: String(notification.entityId),
    isRead: notification.isRead,
    readAt: notification.readAt || null,
    createdAt: notification.createdAt,
  };
}

function unavailable(response) {
  return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
}

export function createNotificationHandlers({
  NotificationModel = Notification,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  now = () => new Date(),
} = {}) {
  async function list(request, response) {
    const pageResult = positiveInteger(request.query.page, 1, 'page');
    const limitResult = positiveInteger(request.query.limit, DEFAULT_LIMIT, 'limit');
    if (pageResult.error || limitResult.error) {
      return response.status(400).json({ success: false, error: { message: pageResult.error || limitResult.error } });
    }
    const page = pageResult.value;
    const limit = Math.min(limitResult.value, MAX_LIMIT);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) return response.status(400).json({ success: false, error: { message: 'page is too large.' } });
    if (!isDatabaseConnected()) return unavailable(response);

    const filter = { recipient: request.auth.userId };
    const [records, total] = await Promise.all([
      NotificationModel.find(filter)
        .select('_id type title message entityType entityId isRead readAt createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      NotificationModel.countDocuments(filter),
    ]);
    return response.json({
      success: true,
      data: records.map(safeNotification),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  async function unreadCount(request, response) {
    if (!isDatabaseConnected()) return unavailable(response);
    const count = await NotificationModel.countDocuments({ recipient: request.auth.userId, isRead: false });
    return response.json({ success: true, data: { unreadCount: count } });
  }

  async function markRead(request, response) {
    if (!mongoose.isObjectIdOrHexString(request.params.id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid notification ID.' } });
    }
    if (!isDatabaseConnected()) return unavailable(response);
    const notification = await NotificationModel.findOneAndUpdate(
      { _id: request.params.id, recipient: request.auth.userId },
      { $set: { isRead: true, readAt: now() } },
      { returnDocument: 'after' },
    ).select('_id type title message entityType entityId isRead readAt createdAt').lean();
    if (!notification) return response.status(404).json({ success: false, error: { message: 'Notification not found.' } });
    return response.json({ success: true, data: safeNotification(notification) });
  }

  async function markAllRead(request, response) {
    if (!isDatabaseConnected()) return unavailable(response);
    const result = await NotificationModel.updateMany(
      { recipient: request.auth.userId, isRead: false },
      { $set: { isRead: true, readAt: now() } },
    );
    return response.json({ success: true, data: { modifiedCount: result.modifiedCount || 0 } });
  }

  async function remove(request, response) {
    if (!mongoose.isObjectIdOrHexString(request.params.id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid notification ID.' } });
    }
    if (!isDatabaseConnected()) return unavailable(response);
    const notification = await NotificationModel.findOneAndDelete({ _id: request.params.id, recipient: request.auth.userId });
    if (!notification) return response.status(404).json({ success: false, error: { message: 'Notification not found.' } });
    return response.json({ success: true, data: { id: String(notification._id) } });
  }

  return { list, unreadCount, markRead, markAllRead, remove };
}

const handlers = createNotificationHandlers();
export const listNotifications = handlers.list;
export const getUnreadCount = handlers.unreadCount;
export const markNotificationRead = handlers.markRead;
export const markAllNotificationsRead = handlers.markAllRead;
export const deleteNotification = handlers.remove;
