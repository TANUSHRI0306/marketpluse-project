import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getApiError } from '../api/errors.js';
import apiServices from '../api/services.js';
import { resolveResource, resourceConfigs } from '../config/resources.js';
import RecordForm from '../components/RecordForm.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import adminApi from '../api/admin.js';
import leadsApi from '../api/leads.js';
import LeadActivityTimeline from '../components/LeadActivityTimeline.jsx';

function recordTitle(resource, record) {
  if (resource === 'contacts') return `${record.firstName} ${record.lastName}`.trim();
  if (resource === 'leads') return `Lead · ${record.status || 'new'}`;
  return record.name || 'Record details';
}

function relatedLabel(resource, record) {
  if (resource === 'contacts') return `${record.firstName || ''} ${record.lastName || ''}`.trim() || 'Contact';
  if (resource === 'leads') return `Lead · ${record.status || 'new'}`;
  return record.name || 'Company';
}

function DetailValue({ field, value }) {
  if (value == null || value === '') return <span className="detail-empty">Not provided</span>;

  if (field.optionResource) {
    const relatedId = typeof value === 'object' ? value._id : value;
    const label = typeof value === 'object' ? relatedLabel(field.optionResource, value) : String(value);
    return <Link to={`/${field.optionResource}/${relatedId}`} className="detail-related-link">{label}</Link>;
  }
  if (field.type === 'url') return <a href={value} target="_blank" rel="noreferrer" className="detail-related-link">{value}</a>;
  if (field.type === 'date') return new Date(value).toLocaleDateString();
  if (field.name === 'budget' || field.name === 'score') return new Intl.NumberFormat().format(value);
  if (field.name === 'status') return <span className={`status-badge status-${String(value).replaceAll('_', '-')}`}>{String(value).replaceAll('_', ' ')}</span>;
  if (field.type === 'select') return String(value).replaceAll('_', ' ');
  return value;
}

function RelatedRecords({ title, resource, records, emptyMessage }) {
  return (
    <section className="panel related-records-panel">
      <div className="panel-heading"><div><h2>{title}</h2><p>{records.length} related {records.length === 1 ? 'record' : 'records'}</p></div></div>
      {records.length ? <div className="related-record-list">
        {records.map((record) => <Link className="related-record-row" to={`/${resource}/${record._id}`} key={record._id}>
          <span><strong>{relatedLabel(resource, record)}</strong><small>{resource === 'contacts' ? [record.jobTitle, record.email].filter(Boolean).join(' · ') : [record.company?.name, record.source].filter(Boolean).join(' · ')}</small></span>
          {record.status && <span className={`status-badge status-${String(record.status).replaceAll('_', '-')}`}>{String(record.status).replaceAll('_', ' ')}</span>}
        </Link>)}
      </div> : <p className="related-empty">{emptyMessage}</p>}
    </section>
  );
}

export default function RecordDetailPage({ resource: routeResource }) {
  const { user } = useAuth();
  const params = useParams();
  const location = useLocation();
  const resource = resolveResource(routeResource, params.resource, location.pathname);
  const id = params.id;
  const config = resource ? resourceConfigs[resource] : null;
  const service = resource ? apiServices[resource] : null;
  const navigate = useNavigate();
  const [record, setRecord] = useState(null);
  const [relatedContacts, setRelatedContacts] = useState([]);
  const [relatedLeads, setRelatedLeads] = useState([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(0);
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [options, setOptions] = useState({});
  const [deleting, setDeleting] = useState(false);
  const [assignees, setAssignees] = useState([]);
  const [assignmentValue, setAssignmentValue] = useState('');
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [prioritySaving, setPrioritySaving] = useState(false);
  const [priorityError, setPriorityError] = useState('');

  const loadRecord = useCallback(async () => {
    if (!service || !resource) {
      setLoading(false);
      setError('This record section could not be found.');
      return;
    }
    setLoading(true);
    setError('');
    setErrorStatus(0);
    setRelatedError('');
    setRecord(null);
    try {
      const result = await service.get(id);
      setRecord(result.data);
      if (resource === 'leads') setAssignmentValue(result.data.assignedTo?._id || '');
      if (resource === 'companies') {
        setRelatedLoading(true);
        const [contactsResult, leadsResult] = await Promise.allSettled([
          apiServices.contacts.list({ page: 1, limit: 100, company: id }),
          apiServices.leads.list({ page: 1, limit: 100, company: id }),
        ]);
        if (contactsResult.status === 'fulfilled') setRelatedContacts(contactsResult.value.data);
        else setRelatedError(getApiError(contactsResult.reason).message);
        if (leadsResult.status === 'fulfilled') setRelatedLeads(leadsResult.value.data);
        else setRelatedError((current) => [current, getApiError(leadsResult.reason).message].filter(Boolean).join(' '));
        setRelatedLoading(false);
      } else {
        setRelatedContacts([]);
        setRelatedLeads([]);
      }
    } catch (requestError) {
      setError(getApiError(requestError).message);
      setErrorStatus(requestError.response?.status || 0);
    } finally {
      setRelatedLoading(false);
      setLoading(false);
    }
  }, [id, resource, service]);

  useEffect(() => { loadRecord(); }, [loadRecord]);

  useEffect(() => {
    if (resource !== 'leads' || user?.role !== 'admin') return;
    let active = true;
    setAssignmentLoading(true);
    adminApi.listUsers({ page: 1, limit: 100 })
      .then((result) => { if (active) setAssignees(result.data); })
      .catch((requestError) => { if (active) setAssignmentError(getApiError(requestError).message); })
      .finally(() => { if (active) setAssignmentLoading(false); });
    return () => { active = false; };
  }, [resource, user?.role]);

  const openEdit = async () => {
    setFormError('');
    setFormLoading(true);
    try {
      const resources = config.optionResources || [];
      const entries = await Promise.all(resources.map(async (name) => [name, (await apiServices[name].list({ page: 1, limit: 100 })).data]));
      setOptions(Object.fromEntries(entries));
      setFormOpen(true);
    } catch (requestError) {
      setFormError(`Edit options could not be loaded: ${getApiError(requestError).message}`);
    } finally {
      setFormLoading(false);
    }
  };

  const saveRecord = async (payload) => {
    const result = await service.update(id, payload);
    setRecord(result.data);
    setFormOpen(false);
    setNotice(`${config.singular} updated successfully.`);
  };

  const saveAssignment = async (event) => {
    event.preventDefault();
    setAssignmentSaving(true);
    setAssignmentError('');
    try {
      const result = await leadsApi.assign(id, assignmentValue || null);
      setRecord(result.data);
      setAssignmentValue(result.data.assignedTo?._id || '');
      setNotice('Lead assignment updated.');
    } catch (requestError) {
      setAssignmentError(requestError.response?.status === 403
        ? 'Only administrators can change lead assignments.'
        : getApiError(requestError).message);
    } finally {
      setAssignmentSaving(false);
    }
  };

  const updatePriority = async (priority) => {
    setPrioritySaving(true);
    setPriorityError('');
    try {
      const result = await leadsApi.setPriority(id, priority);
      setRecord(result.data);
      setNotice('Lead priority updated.');
    } catch (requestError) {
      setPriorityError(getApiError(requestError).message);
    } finally {
      setPrioritySaving(false);
    }
  };

  const deleteRecord = async () => {
    if (!window.confirm(`Delete this ${config.singular.toLowerCase()}? This action cannot be undone.`)) return;
    setDeleting(true);
    setError('');
    try {
      await service.remove(id);
      navigate(`/${resource}`, { replace: true, state: { notice: `${config.singular} deleted successfully.` } });
    } catch (requestError) {
      setError(getApiError(requestError).message);
      setErrorStatus(requestError.response?.status || 0);
    } finally {
      setDeleting(false);
    }
  };

  if (!config || !service) {
    return (
      <div className="page-stack">
        <Link className="detail-back-link" to="/"><ArrowLeft size={15} /> Back to dashboard</Link>
        <section className="panel detail-state detail-error" role="alert">
          <h1>Record section not found</h1>
          <p>This record address is not valid.</p>
        </section>
      </div>
    );
  }
  if (loading) return <div className="panel detail-state" role="status">Loading {config.singular.toLowerCase()}…</div>;
  if (!record) return (
    <div className="page-stack">
      <Link className="detail-back-link" to={`/${resource}`}><ArrowLeft size={15} /> Back to {config.label}</Link>
      <section className="panel detail-state detail-error" role="alert">
        <h1>{errorStatus === 404 ? `${config.singular} not found` : errorStatus === 400 ? 'Invalid record address' : 'Record unavailable'}</h1>
        <p>{error || 'This record could not be loaded.'}</p>
        {errorStatus !== 404 && errorStatus !== 400 && <button className="button button-secondary" onClick={loadRecord}><RefreshCw size={14} /> Try again</button>}
      </section>
    </div>
  );

  const title = recordTitle(resource, record);

  return (
    <div className="page-stack record-detail-page">
      <div className="detail-breadcrumbs"><Link to={`/${resource}`}>{config.label}</Link><span>/</span><strong>{title}</strong></div>
      <section className="page-heading-row detail-page-heading">
        <div><span className="eyebrow">{config.singular.toUpperCase()} DETAILS</span><h1>{title}</h1><p>Record ID: {record._id}</p></div>
        <div className="detail-actions">
          <button className="button button-secondary" onClick={openEdit} disabled={formLoading}><Pencil size={15} /> {formLoading ? 'Loading…' : 'Edit'}</button>
          <button className="button button-danger" onClick={deleteRecord} disabled={deleting}><Trash2 size={15} /> {deleting ? 'Deleting…' : 'Delete'}</button>
        </div>
      </section>

      {notice && <div className="notice notice-success" role="status">{notice}</div>}
      {formError && <div className="notice notice-error" role="alert">{formError}</div>}
      {error && <div className="notice notice-error" role="alert">{error}</div>}

      <section className="panel record-detail-panel">
        <div className="detail-field-grid">
          {config.fields.map((field) => <div className={`detail-field${['description', 'notes'].includes(field.name) ? ' detail-field-wide' : ''}`} key={field.name}>
            <span>{field.label}</span>
            <strong><DetailValue field={field} value={record[field.name]} /></strong>
          </div>)}
          <div className="detail-field"><span>Created</span><strong>{record.createdAt ? new Date(record.createdAt).toLocaleString() : '—'}</strong></div>
          <div className="detail-field"><span>Last updated</span><strong>{record.updatedAt ? new Date(record.updatedAt).toLocaleString() : '—'}</strong></div>
          {resource === 'leads' && <div className="detail-field"><label htmlFor="lead-priority">Priority</label><select id="lead-priority" className="lead-priority-select" value={record.priority || 'normal'} onChange={(event) => updatePriority(event.target.value)} disabled={prioritySaving}>
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
          </select>{prioritySaving && <small role="status">Saving priority…</small>}{priorityError && <small className="activity-inline-error" role="alert">{priorityError}</small>}</div>}
        </div>
      </section>

      {resource === 'leads' && <LeadActivityTimeline leadId={id} user={user} />}

      {resource === 'leads' && <section className="panel lead-assignment-panel" aria-labelledby="lead-assignment-heading">
        <div><h2 id="lead-assignment-heading">Lead owner</h2><p>All signed-in workspace members can view leads. Only administrators can assign them.</p></div>
        {user?.role === 'admin' ? <form className="lead-assignment-form" onSubmit={saveAssignment}>
          <label htmlFor="lead-assignee">Assigned to</label>
          <select id="lead-assignee" value={assignmentValue} onChange={(event) => setAssignmentValue(event.target.value)} disabled={assignmentLoading || assignmentSaving}>
            <option value="">Unassigned</option>{assignees.map((assignee) => <option value={assignee.id} key={assignee.id}>{assignee.name}</option>)}
          </select>
          <button className="button button-primary" disabled={assignmentLoading || assignmentSaving || assignmentValue === (record.assignedTo?._id || '')}>{assignmentLoading ? 'Loading users…' : assignmentSaving ? 'Saving…' : 'Save assignment'}</button>
          {assignmentError && <span className="notice notice-error" role="alert">{assignmentError}</span>}
        </form> : <p className="lead-assignment-current">{record.assignedTo?.name || 'Unassigned'}</p>}
      </section>}

      {resource === 'companies' && <>
        {relatedError && <div className="notice notice-warning" role="status">Some related records could not be loaded: {relatedError}</div>}
        {relatedLoading ? <div className="panel detail-state" role="status">Loading related records…</div> : <div className="related-records-grid">
          <RelatedRecords title="Contacts" resource="contacts" records={relatedContacts} emptyMessage="No contacts are linked to this company yet." />
          <RelatedRecords title="Leads" resource="leads" records={relatedLeads} emptyMessage="No leads are linked to this company yet." />
        </div>}
      </>}

      {formOpen && <RecordForm config={config} record={record} options={options} onClose={() => setFormOpen(false)} onSave={saveRecord} />}
    </div>
  );
}
