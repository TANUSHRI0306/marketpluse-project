import Lead from '../models/Lead.js';
import createCrudController from './createCrudController.js';

const leadController = createCrudController({
  Model: Lead,
  fields: ['contact', 'company', 'source', 'status', 'score', 'notes'],
  filters: {
    contact: 'objectId',
    company: 'objectId',
    source: 'enum',
    status: 'enum',
  },
  populate: [
    { path: 'contact', select: 'firstName lastName email jobTitle' },
    { path: 'company', select: 'name domain industry status' },
  ],
});

export default leadController;
