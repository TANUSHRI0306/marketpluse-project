import Contact from '../models/Contact.js';
import Lead from '../models/Lead.js';
import Company from '../models/Company.js';
import createCrudController from './createCrudController.js';

const contactController = createCrudController({
  Model: Contact,
  fields: ['firstName', 'lastName', 'email', 'jobTitle', 'phone', 'company'],
  filters: { company: 'objectId' },
  populate: [{ path: 'company', select: 'name domain industry status' }],
  validateReferences: async ({ company }) => {
    if (!company) return null;
    const exists = await Company.exists({ _id: company });
    return exists ? null : 'Referenced company does not exist.';
  },
  beforeDelete: async (contactId) => (await Lead.exists({ contact: contactId }))
    ? 'Contact cannot be deleted while it is associated with leads.'
    : null,
});

export default contactController;
