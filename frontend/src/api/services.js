import campaignsApi from './campaigns.js';
import companiesApi from './companies.js';
import contactsApi from './contacts.js';
import leadsApi from './leads.js';

const apiServices = {
  campaigns: campaignsApi,
  companies: companiesApi,
  contacts: contactsApi,
  leads: leadsApi,
};

export default apiServices;
