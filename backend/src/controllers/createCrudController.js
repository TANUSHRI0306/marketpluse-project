import mongoose from 'mongoose';
import { auditOrRespond } from '../services/auditLog.js';

const MAX_LIMIT = 100;

function parsePagination(query) {
  const parsePositiveInteger = (value, fallback, field) => {
    if (value === undefined) return { value: fallback };
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      return { error: `${field} must be a positive whole number.` };
    }

    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1) {
      return { error: `${field} must be a positive whole number.` };
    }
    return { value: number };
  };

  const page = parsePositiveInteger(query.page, 1, 'page');
  const limit = parsePositiveInteger(query.limit, 20, 'limit');
  if (page.error || limit.error) return { error: page.error || limit.error };

  return { page: page.value, limit: Math.min(limit.value, MAX_LIMIT) };
}

function pickFields(body, allowedFields) {
  return Object.fromEntries(
    allowedFields
      .filter((field) => Object.hasOwn(body, field))
      .map((field) => [field, body[field]]),
  );
}

export function buildFilters(query, filterFields, Model) {
  const filters = {};
  if (Object.hasOwn(filterFields, 'assignedTo') && Object.hasOwn(filterFields, 'unassigned')
    && query.assignedTo !== undefined && query.unassigned !== undefined) {
    return { error: 'Use either assignedTo or unassigned, not both.' };
  }

  for (const [field, type] of Object.entries(filterFields)) {
    const value = query[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim()) {
      return { error: `${field} must be a non-empty value.` };
    }

    const normalizedValue = value.trim();
    if (type === 'enum' && !Model.schema.path(field).enumValues.includes(normalizedValue)) {
      return { error: `Invalid ${field} filter.` };
    }
    if (type?.kind === 'scoreRange') {
      const score = Number(normalizedValue);
      if (!/^\d+(?:\.\d+)?$/.test(normalizedValue) || !Number.isFinite(score) || score < 0 || score > 100) {
        return { error: `${field} must be a number between 0 and 100.` };
      }
      filters[type.field] = { ...(filters[type.field] || {}), [type.operator]: score };
      continue;
    }
    if (type === 'objectId') {
      if (!mongoose.isObjectIdOrHexString(normalizedValue)) {
        return { error: `Invalid ${field} filter.` };
      }
      filters[field] = new mongoose.Types.ObjectId(normalizedValue);
    } else if (type === 'unassigned') {
      if (!['true', 'false'].includes(normalizedValue)) return { error: 'unassigned must be true or false.' };
      if (normalizedValue === 'true') filters.assignedTo = null;
      else filters.assignedTo = { $ne: null };
    } else {
      filters[field] = normalizedValue;
    }
  }

  if (filters.score?.$gte !== undefined && filters.score?.$lte !== undefined && filters.score.$gte > filters.score.$lte) {
    return { error: 'minScore must be less than or equal to maxScore.' };
  }

  return { filters };
}

function sendDatabaseUnavailable(response) {
  return response.status(503).json({
    success: false,
    error: { message: 'Database is unavailable. Please try again later.' },
  });
}

export default function createCrudController({
  Model,
  fields,
  filters = {},
  populate = [],
  beforeDelete,
  validateReferences,
  auditStatusTransitions = false,
  afterStatusTransition,
  audit = auditOrRespond,
  isDatabaseConnected = () => mongoose.connection.readyState === 1,
}) {
  const hasDatabase = isDatabaseConnected;
  const entityType = Model.modelName;
  const actionPrefix = entityType[0].toLowerCase() + entityType.slice(1);

  const list = async (request, response) => {
    const pagination = parsePagination(request.query);
    if (pagination.error) {
      return response.status(400).json({ success: false, error: { message: pagination.error } });
    }

    const filterResult = buildFilters(request.query, filters, Model);
    if (filterResult.error) {
      return response.status(400).json({ success: false, error: { message: filterResult.error } });
    }
    if (!hasDatabase()) return sendDatabaseUnavailable(response);

    const { page, limit } = pagination;
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) {
      return response.status(400).json({
        success: false,
        error: { message: 'page is too large.' },
      });
    }
    const [records, total] = await Promise.all([
      Model.find(filterResult.filters)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate(populate)
        .lean(),
      Model.countDocuments(filterResult.filters),
    ]);

    return response.json({
      success: true,
      data: records,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  };

  const getById = async (request, response) => {
    if (!mongoose.isObjectIdOrHexString(request.params.id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid record ID.' } });
    }
    if (!hasDatabase()) return sendDatabaseUnavailable(response);

    const record = await Model.findById(request.params.id).populate(populate).lean();
    if (!record) {
      return response.status(404).json({ success: false, error: { message: 'Record not found.' } });
    }
    return response.json({ success: true, data: record });
  };

  const create = async (request, response) => {
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
      return response.status(400).json({ success: false, error: { message: 'Request body must be a JSON object.' } });
    }

    const record = new Model(pickFields(request.body, fields));
    try {
      await record.validate();
    } catch (error) {
      if (error.name !== 'ValidationError') throw error;
      return response.status(400).json({
        success: false,
        error: { message: 'Request validation failed.', fields: Object.keys(error.errors || {}) },
      });
    }
    if (!hasDatabase()) return sendDatabaseUnavailable(response);
    if (validateReferences) {
      const referenceError = await validateReferences(record.toObject());
      if (referenceError) return response.status(400).json({ success: false, error: { message: referenceError } });
    }

    await record.save();
    if (populate.length) await record.populate(populate);
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: `${actionPrefix}.created`,
      entityType,
      targetEntityId: record._id,
      metadata: { changedFields: Object.keys(record.toObject()) },
    });
    if (auditFailure) return auditFailure;
    return response.status(201).json({ success: true, data: record });
  };

  const update = async (request, response) => {
    if (!mongoose.isObjectIdOrHexString(request.params.id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid record ID.' } });
    }
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
      return response.status(400).json({ success: false, error: { message: 'Request body must be a JSON object.' } });
    }

    const updates = pickFields(request.body, fields);
    if (Object.keys(updates).length === 0) {
      return response.status(400).json({ success: false, error: { message: 'Provide at least one supported field to update.' } });
    }
    if (!hasDatabase()) return sendDatabaseUnavailable(response);
    if (validateReferences) {
      const referenceError = await validateReferences(updates);
      if (referenceError) return response.status(400).json({ success: false, error: { message: referenceError } });
    }

    let previousStatus;
    let updateQuery;
    const tracksStatusTransition = auditStatusTransitions || afterStatusTransition;
    if (tracksStatusTransition && Object.hasOwn(updates, 'status')) {
      const previousRecord = await Model.findById(request.params.id).select('status').lean();
      if (!previousRecord) {
        return response.status(404).json({ success: false, error: { message: 'Record not found.' } });
      }
      previousStatus = previousRecord.status ?? null;
      updateQuery = Model.findOneAndUpdate(
        { _id: request.params.id, status: previousStatus },
        updates,
        { returnDocument: 'after', runValidators: true },
      );
    } else {
      updateQuery = Model.findByIdAndUpdate(request.params.id, updates, { returnDocument: 'after', runValidators: true });
    }

    const record = await updateQuery
      .populate(populate)
      .lean();
    if (!record) {
      if (tracksStatusTransition && Object.hasOwn(updates, 'status')) {
        return response.status(409).json({ success: false, error: { message: `${entityType} status changed while you were updating it. Refresh and try again.` } });
      }
      return response.status(404).json({ success: false, error: { message: 'Record not found.' } });
    }
    const hasStatusTransition = tracksStatusTransition
      && Object.hasOwn(updates, 'status')
      && previousStatus !== record.status;
    if (hasStatusTransition && afterStatusTransition) {
      await afterStatusTransition({
        actorId: request.auth.userId,
        entityType,
        targetEntityId: record._id,
        previousStatus,
        newStatus: record.status,
        updatedAt: record.updatedAt,
      });
    }
    const statusTransition = auditStatusTransitions && hasStatusTransition
      ? { previousStatus, newStatus: record.status }
      : {};
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: `${actionPrefix}.updated`,
      entityType,
      targetEntityId: record._id,
      metadata: { changedFields: Object.keys(updates), ...statusTransition },
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: record });
  };

  const remove = async (request, response) => {
    if (!mongoose.isObjectIdOrHexString(request.params.id)) {
      return response.status(400).json({ success: false, error: { message: 'Invalid record ID.' } });
    }
    if (!hasDatabase()) return sendDatabaseUnavailable(response);

    if (beforeDelete) {
      const conflictMessage = await beforeDelete(request.params.id);
      if (conflictMessage) {
        return response.status(409).json({ success: false, error: { message: conflictMessage } });
      }
    }

    const record = await Model.findByIdAndDelete(request.params.id);
    if (!record) {
      return response.status(404).json({ success: false, error: { message: 'Record not found.' } });
    }
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: `${actionPrefix}.deleted`,
      entityType,
      targetEntityId: record._id,
      metadata: {},
    });
    if (auditFailure) return auditFailure;
    return response.json({ success: true, data: record });
  };

  return { list, getById, create, update, remove };
}
