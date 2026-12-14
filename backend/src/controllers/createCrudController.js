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

function buildFilters(query, filterFields, Model) {
  const filters = {};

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
    if (type === 'objectId') {
      if (!mongoose.isObjectIdOrHexString(normalizedValue)) {
        return { error: `Invalid ${field} filter.` };
      }
      filters[field] = new mongoose.Types.ObjectId(normalizedValue);
    } else {
      filters[field] = normalizedValue;
    }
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

    const record = await Model.findByIdAndUpdate(request.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate(populate)
      .lean();
    if (!record) {
      return response.status(404).json({ success: false, error: { message: 'Record not found.' } });
    }
    const auditFailure = await audit(response, {
      actorId: request.auth.userId,
      action: `${actionPrefix}.updated`,
      entityType,
      targetEntityId: record._id,
      metadata: { changedFields: Object.keys(updates) },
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
