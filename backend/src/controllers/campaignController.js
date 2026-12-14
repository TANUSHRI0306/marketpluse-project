import Campaign from '../models/Campaign.js';
import createCrudController from './createCrudController.js';
import { notifyStatusTransition } from '../services/notifications.js';

const campaignController = createCrudController({
  Model: Campaign,
  fields: ['name', 'type', 'status', 'startDate', 'endDate', 'budget'],
  filters: { type: 'enum', status: 'enum' },
  afterStatusTransition: notifyStatusTransition,
});

export default campaignController;
