import mongoose from 'mongoose';
import Lead from '../models/Lead.js';
import LeadActivity from '../models/LeadActivity.js';
import { auditOrRespond } from '../services/auditLog.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const ACTIVITY_TYPES = new Set(['note', 'call', 'meeting', 'email', 'follow-up']);
const UPDATE_FIELDS = new Set(['description', 'dueDate']);

function unavailable(response) {
  return response.status(503).json({ success: false, error: { message: 'Database is unavailable. Please try again later.' } });
}

function positiveInteger(value, fallback, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${field} must be a positive whole number.` };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return { error: `${field} must be a positive whole number.` };
  return { value: parsed };
}

function validDueDate(value) {
  if (value === null) return { value: null };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2}))?$/.test(value)) {
    return { error: 'dueDate must be a valid ISO date or date-time.' };
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { error: 'dueDate must be a valid ISO date or date-time.' };
  const calendarDate = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value.slice(0, 10)) {
    return { error: 'dueDate must be a valid ISO date or date-time.' };
  }
  return { value: date };
}

function validDescription(value) {
  if (typeof value !== 'string') return { error: 'description must be text.' };
  const description = value.trim();
  if (!description || description.length > 2000) return { error: 'description must contain 1 to 2000 characters.' };
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(description)) {
    return { error: 'description contains unsupported control characters.' };
  }
  return { value: description };
}

function safeActivity(activity) {
  return {
    id: String(activity._id),
    lead: String(activity.lead?._id || activity.lead),
    actor: activity.actor ? { id: String(activity.actor._id), name: activity.actor.name } : null,
    type: activity.type,
    description: activity.description,
    dueDate: activity.dueDate || null,
    isCompleted: activity.isCompleted,
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt,
  };
}

function canManage(activity, request) {
  return request.auth.role === 'admin' || String(activity.actor) === String(request.auth.userId);
}

function badRequest(response, message) {
  return response.status(400).json({ success: false, error: { message } });
}

function notFound(response, message = 'Lead activity not found.') {
  return response.status(404).json({ success: false, error: { message } });
}

export function createLeadActivityHandlers({
  LeadModel = Lead,
  ActivityModel = LeadActivity,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
  audit = auditOrRespond,
  now = () => new Date(),
} = {}) {
  async function getLeadId(request, response) {
    if (!mongoose.isObjectIdOrHexString(request.params.leadId)) {
      badRequest(response, 'Invalid lead ID.');
      return null;
    }
    if (!isDatabaseConnected()) {
      unavailable(response);
      return null;
    }
    const lead = await LeadModel.findById(request.params.leadId).select('_id').lean();
    if (!lead) {
      notFound(response, 'Lead not found.');
      return null;
    }
    return lead._id;
  }

  async function list(request, response) {
    const pageResult = positiveInteger(request.query.page, 1, 'page');
    const limitResult = positiveInteger(request.query.limit, DEFAULT_LIMIT, 'limit');
    if (pageResult.error || limitResult.error) return badRequest(response, pageResult.error || limitResult.error);
    const leadId = await getLeadId(request, response);
    if (!leadId) return;
    const page = pageResult.value;
    const limit = Math.min(limitResult.value, MAX_LIMIT);
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) return badRequest(response, 'page is too large.');
    const filter = { lead: leadId };
    const [activities, total] = await Promise.all([
      ActivityModel.find(filter).populate({ path: 'actor', select: 'name' }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      ActivityModel.countDocuments(filter),
    ]);
    return response.json({
      success: true,
      data: activities.map(safeActivity),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  async function create(request, response) {
    const leadId = await getLeadId(request, response);
    if (!leadId) return;
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((field) => !['type', 'description', 'dueDate'].includes(field))) {
      return badRequest(response, 'Provide only type, description, and dueDate.');
    }
    if (!ACTIVITY_TYPES.has(body.type)) return badRequest(response, 'Invalid activity type.');
    const description = validDescription(body.description);
    if (description.error) return badRequest(response, description.error);
    const dueDate = body.dueDate === undefined ? { value: null } : validDueDate(body.dueDate);
    if (dueDate.error) return badRequest(response, dueDate.error);

    const activity = new ActivityModel({
      lead: leadId,
      actor: request.auth.userId,
      type: body.type,
      description: description.value,
      dueDate: dueDate.value,
      isCompleted: false,
    });
    try {
      await activity.validate();
    } catch (error) {
      if (error.name !== 'ValidationError') throw error;
      return response.status(400).json({ success: false, error: { message: 'Activity validation failed.', fields: Object.keys(error.errors || {}) } });
    }
    await activity.save();
    await activity.populate({ path: 'actor', select: 'name' });
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'lead.activity_created',
      entityType: 'Lead',
      targetEntityId: leadId,
      metadata: { activityId: String(activity._id), activityType: activity.type },
    });
    if (auditFailure) return auditFailure;
    return response.status(201).json({ success: true, data: safeActivity(activity) });
  }

  async function update(request, response) {
    const leadId = await getLeadId(request, response);
    if (!leadId) return;
    if (!mongoose.isObjectIdOrHexString(request.params.activityId)) return badRequest(response, 'Invalid activity ID.');
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return badRequest(response, 'Request body must be a JSON object.');
    const keys = Object.keys(body);
    if (!keys.length || keys.some((key) => !UPDATE_FIELDS.has(key))) return badRequest(response, 'Only description and dueDate can be updated.');

    const activity = await ActivityModel.findOne({ _id: request.params.activityId, lead: leadId });
    if (!activity) return notFound(response);
    if (!canManage(activity, request)) return response.status(403).json({ success: false, error: { message: 'Only the activity author or an administrator can edit this activity.' } });
    const updates = {};
    if (Object.hasOwn(body, 'description')) {
      const description = validDescription(body.description);
      if (description.error) return badRequest(response, description.error);
      updates.description = description.value;
    }
    if (Object.hasOwn(body, 'dueDate')) {
      const dueDate = validDueDate(body.dueDate);
      if (dueDate.error) return badRequest(response, dueDate.error);
      updates.dueDate = dueDate.value;
    }
    Object.assign(activity, updates);
    try {
      await activity.validate();
    } catch (error) {
      if (error.name !== 'ValidationError') throw error;
      return response.status(400).json({ success: false, error: { message: 'Activity validation failed.', fields: Object.keys(error.errors || {}) } });
    }
    await activity.save();
    await activity.populate({ path: 'actor', select: 'name' });
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'lead.activity_updated',
      entityType: 'Lead',
      targetEntityId: leadId,
      metadata: { activityId: String(activity._id), activityType: activity.type, changedFields: keys },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: safeActivity(activity) });
  }

  async function setCompletion(request, response) {
    const leadId = await getLeadId(request, response);
    if (!leadId) return;
    if (!mongoose.isObjectIdOrHexString(request.params.activityId)) return badRequest(response, 'Invalid activity ID.');
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== 1 || typeof body.isCompleted !== 'boolean') {
      return badRequest(response, 'Provide isCompleted as true or false.');
    }
    const activity = await ActivityModel.findOne({ _id: request.params.activityId, lead: leadId });
    if (!activity) return notFound(response);
    if (activity.type !== 'follow-up') return badRequest(response, 'Only follow-ups can be completed.');
    if (!canManage(activity, request)) return response.status(403).json({ success: false, error: { message: 'Only the activity author or an administrator can complete this follow-up.' } });
    if (activity.isCompleted === body.isCompleted) {
      await activity.populate({ path: 'actor', select: 'name' });
      return response.json({ success: true, data: safeActivity(activity) });
    }
    const updated = await ActivityModel.findOneAndUpdate(
      { _id: activity._id, lead: leadId, isCompleted: activity.isCompleted },
      { $set: { isCompleted: body.isCompleted } },
      { returnDocument: 'after', runValidators: true },
    ).populate({ path: 'actor', select: 'name' });
    if (!updated) {
      const latest = await ActivityModel.findOne({ _id: activity._id, lead: leadId });
      if (latest?.type === 'follow-up' && latest.isCompleted === body.isCompleted) {
        await latest.populate({ path: 'actor', select: 'name' });
        return response.json({ success: true, data: safeActivity(latest) });
      }
      return response.status(409).json({ success: false, error: { message: 'Follow-up changed while you were updating it. Refresh and try again.' } });
    }
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: body.isCompleted ? 'lead.follow_up_completed' : 'lead.follow_up_reopened',
      entityType: 'Lead',
      targetEntityId: leadId,
      metadata: { activityId: String(updated._id), activityType: updated.type, changedFields: ['isCompleted'] },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: safeActivity(updated) });
  }

  async function remove(request, response) {
    const leadId = await getLeadId(request, response);
    if (!leadId) return;
    if (!mongoose.isObjectIdOrHexString(request.params.activityId)) return badRequest(response, 'Invalid activity ID.');
    const activity = await ActivityModel.findOne({ _id: request.params.activityId, lead: leadId });
    if (!activity) return notFound(response);
    if (!canManage(activity, request)) return response.status(403).json({ success: false, error: { message: 'Only the activity author or an administrator can delete this activity.' } });
    await ActivityModel.deleteOne({ _id: activity._id, lead: leadId });
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: 'lead.activity_deleted',
      entityType: 'Lead',
      targetEntityId: leadId,
      metadata: { activityId: String(activity._id), activityType: activity.type },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: { id: String(activity._id) } });
  }

  return { list, create, update, setCompletion, remove };
}

const handlers = createLeadActivityHandlers();
export const listLeadActivities = handlers.list;
export const createLeadActivity = handlers.create;
export const updateLeadActivity = handlers.update;
export const setLeadActivityCompletion = handlers.setCompletion;
export const deleteLeadActivity = handlers.remove;
