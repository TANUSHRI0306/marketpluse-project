export const resourceConfigs = {
  companies: {
    label: 'Companies',
    singular: 'Company',
    description: 'Keep company details and account status in one place.',
    fields: [
      { name: 'name', label: 'Company name', required: true, placeholder: 'Northstar Systems' },
      { name: 'website', label: 'Website', type: 'url', placeholder: 'https://example.com' },
      { name: 'domain', label: 'Domain', placeholder: 'example.com' },
      { name: 'industry', label: 'Industry', placeholder: 'Technology' },
      { name: 'companySize', label: 'Company size', placeholder: '51-200 employees' },
      { name: 'location', label: 'Location', placeholder: 'Austin, TX' },
      { name: 'description', label: 'Description', type: 'textarea', wide: true },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'prospect',
        options: ['prospect', 'customer', 'partner', 'inactive'],
      },
    ],
    filters: [
      { name: 'industry', label: 'Industry', type: 'text', placeholder: 'Any industry' },
      { name: 'status', label: 'Status', type: 'select', options: ['prospect', 'customer', 'partner', 'inactive'] },
    ],
    columns: [
      { label: 'Company', render: (record) => record.name },
      { label: 'Industry', render: (record) => record.industry || '—' },
      { label: 'Domain', render: (record) => record.domain || '—' },
      { label: 'Status', render: (record) => record.status, badge: true },
    ],
  },
  contacts: {
    label: 'Contacts',
    singular: 'Contact',
    description: 'Manage people and the companies they work with.',
    fields: [
      { name: 'firstName', label: 'First name', required: true },
      { name: 'lastName', label: 'Last name', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'jobTitle', label: 'Job title' },
      { name: 'phone', label: 'Phone', type: 'tel' },
      { name: 'company', label: 'Company', type: 'select', optionResource: 'companies', emptyLabel: 'No company' },
    ],
    filters: [{ name: 'company', label: 'Company', type: 'select', optionResource: 'companies' }],
    optionResources: ['companies'],
    columns: [
      { label: 'Contact', render: (record) => `${record.firstName} ${record.lastName}`.trim() },
      { label: 'Email', render: (record) => record.email },
      { label: 'Job title', render: (record) => record.jobTitle || '—' },
      { label: 'Company', render: (record) => record.company?.name || '—' },
    ],
  },
  leads: {
    label: 'Leads',
    singular: 'Lead',
    description: 'Track lead status, source, and qualification score.',
    fields: [
      { name: 'contact', label: 'Contact', type: 'select', optionResource: 'contacts', emptyLabel: 'No contact' },
      { name: 'company', label: 'Company', type: 'select', optionResource: 'companies', emptyLabel: 'No company' },
      {
        name: 'source',
        label: 'Source',
        type: 'select',
        options: ['website', 'referral', 'social_media', 'email_campaign', 'event', 'advertisement', 'partner', 'outbound', 'other'],
        emptyLabel: 'Choose a source',
      },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        defaultValue: 'new',
        options: ['new', 'contacted', 'qualified', 'converted', 'lost'],
      },
      { name: 'score', label: 'Score', type: 'number', min: 0, max: 100 },
      { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
    ],
    filters: [
      { name: 'assignment', label: 'Assignment', type: 'assignment' },
      { name: 'status', label: 'Status', type: 'select', options: ['new', 'contacted', 'qualified', 'converted', 'lost'] },
      { name: 'source', label: 'Source', type: 'select', options: ['website', 'referral', 'social_media', 'email_campaign', 'event', 'advertisement', 'partner', 'outbound', 'other'] },
      { name: 'company', label: 'Company', type: 'select', optionResource: 'companies' },
    ],
    optionResources: ['companies', 'contacts'],
    columns: [
      { label: 'Contact', render: (record) => record.contact ? `${record.contact.firstName} ${record.contact.lastName}` : '—' },
      { label: 'Company', render: (record) => record.company?.name || '—' },
      { label: 'Assigned to', render: (record) => record.assignedTo?.name || 'Unassigned' },
      { label: 'Source', render: (record) => record.source || '—' },
      { label: 'Score', render: (record) => record.score ?? '—' },
      { label: 'Status', render: (record) => record.status, badge: true },
    ],
  },
  campaigns: {
    label: 'Campaigns',
    singular: 'Campaign',
    description: 'Plan and monitor your marketing campaigns.',
    fields: [
      { name: 'name', label: 'Campaign name', required: true },
      { name: 'type', label: 'Type', type: 'select', options: ['email', 'social_media', 'content_marketing', 'paid_search', 'display_ads', 'event', 'webinar', 'referral', 'other'], emptyLabel: 'Choose a type' },
      { name: 'status', label: 'Status', type: 'select', defaultValue: 'draft', options: ['draft', 'active', 'paused', 'completed'] },
      { name: 'startDate', label: 'Start date', type: 'date' },
      { name: 'endDate', label: 'End date', type: 'date' },
      { name: 'budget', label: 'Budget', type: 'number', min: 0, step: '0.01' },
    ],
    filters: [
      { name: 'status', label: 'Status', type: 'select', options: ['draft', 'active', 'paused', 'completed'] },
      { name: 'type', label: 'Type', type: 'select', options: ['email', 'social_media', 'content_marketing', 'paid_search', 'display_ads', 'event', 'webinar', 'referral', 'other'] },
    ],
    columns: [
      { label: 'Campaign', render: (record) => record.name },
      { label: 'Type', render: (record) => record.type || '—' },
      { label: 'Start date', render: (record) => record.startDate ? new Date(record.startDate).toLocaleDateString() : '—' },
      { label: 'Budget', render: (record) => record.budget == null ? '—' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(record.budget) },
      { label: 'Status', render: (record) => record.status, badge: true },
    ],
  },
};

export function resolveResource(routeResource, paramResource, pathname = '') {
  const candidate = routeResource || paramResource || pathname.split('/').filter(Boolean)[0] || '';
  return Object.hasOwn(resourceConfigs, candidate) ? candidate : null;
}
