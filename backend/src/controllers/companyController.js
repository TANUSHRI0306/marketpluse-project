import Contact from '../models/Contact.js';
import Lead from '../models/Lead.js';
import Company from '../models/Company.js';
import createCrudController from './createCrudController.js';

const companyController = createCrudController({
  Model: Company,
  fields: ['name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status'],
  filters: { industry: 'string', status: 'enum' },
  beforeDelete: async (companyId) => {
    const [hasContacts, hasLeads] = await Promise.all([
      Contact.exists({ company: companyId }),
      Lead.exists({ company: companyId }),
    ]);
    return hasContacts || hasLeads
      ? 'Company cannot be deleted while it has associated contacts or leads.'
      : null;
  },
});

export default companyController;
