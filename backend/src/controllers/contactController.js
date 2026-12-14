import Contact from '../models/Contact.js';
import createCrudController from './createCrudController.js';

const contactController = createCrudController({
  Model: Contact,
  fields: ['firstName', 'lastName', 'email', 'jobTitle', 'phone', 'company'],
  filters: { company: 'objectId' },
  populate: [{ path: 'company', select: 'name domain industry status' }],
});

export default contactController;
