import Lead from '../models/Lead.js';
import LeadActivity from '../models/LeadActivity.js';
import Contact from '../models/Contact.js';
import Company from '../models/Company.js';
import createCrudController from './createCrudController.js';
import { notifyStatusTransition } from '../services/notifications.js';

const leadController = createCrudController({
  Model: Lead,
  fields: ['contact', 'company', 'source', 'status', 'score', 'notes'],
  filters: {
    contact: 'objectId',
    company: 'objectId',
    assignedTo: 'objectId',
    unassigned: 'unassigned',
    source: 'enum',
    status: 'enum',
    minScore: { kind: 'scoreRange', field: 'score', operator: '$gte' },
    maxScore: { kind: 'scoreRange', field: 'score', operator: '$lte' },
  },
  auditStatusTransitions: true,
  afterStatusTransition: notifyStatusTransition,
  beforeDelete: async (leadId) => (await LeadActivity.exists({ lead: leadId }))
    ? 'This lead has activities. Delete its activities before deleting the lead.'
    : null,
  validateReferences: async ({ contact, company }) => {
    const [contactExists, companyExists] = await Promise.all([
      contact ? Contact.exists({ _id: contact }) : true,
      company ? Company.exists({ _id: company }) : true,
    ]);
    if (!contactExists) return 'Referenced contact does not exist.';
    if (!companyExists) return 'Referenced company does not exist.';
    return null;
  },
  populate: [
    { path: 'contact', select: 'firstName lastName email jobTitle' },
    { path: 'company', select: 'name domain industry status' },
    { path: 'assignedTo', select: 'name' },
  ],
});

export default leadController;
