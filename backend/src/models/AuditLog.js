import mongoose from 'mongoose';

export const AUDIT_ACTIONS = [
  'auth.login',
  'account.profile_updated',
  'account.password_changed',
  'account.password_reset',
  'admin.user_role_changed',
  'company.created',
  'company.updated',
  'company.deleted',
  'contact.created',
  'contact.updated',
  'contact.deleted',
  'lead.created',
  'lead.updated',
  'lead.assigned',
  'lead.deleted',
  'campaign.created',
  'campaign.updated',
  'campaign.deleted',
];

export const AUDIT_ENTITY_TYPES = ['Auth', 'User', 'Company', 'Contact', 'Lead', 'Campaign'];

const SAFE_CHANGED_FIELDS = [
  'name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status',
  'firstName', 'lastName', 'email', 'jobTitle', 'phone', 'company', 'contact', 'source',
  'score', 'notes', 'type', 'startDate', 'endDate', 'budget',
  'assignedTo',
];
const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost'];

const metadataSchema = new mongoose.Schema({
  changedFields: [{ type: String, enum: SAFE_CHANGED_FIELDS }],
  previousRole: { type: String, enum: ['user', 'admin'] },
  newRole: { type: String, enum: ['user', 'admin'] },
  method: { type: String, enum: ['password'] },
  previousStatus: { type: String, enum: LEAD_STATUSES },
  newStatus: { type: String, enum: LEAD_STATUSES },
  previousAssigneeId: { type: String, maxlength: 24 },
  newAssigneeId: { type: String, maxlength: 24 },
}, { _id: false, strict: 'throw' });

const auditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, required: true, enum: AUDIT_ACTIONS },
  entityType: { type: String, required: true, enum: AUDIT_ENTITY_TYPES },
  targetEntityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  timestamp: { type: Date, required: true, default: Date.now },
  metadata: { type: metadataSchema, default: () => ({}) },
}, { versionKey: false });

auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ entityType: 1, timestamp: -1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

export default AuditLog;
