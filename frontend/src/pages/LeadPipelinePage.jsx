import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, UserRoundSearch } from 'lucide-react';
import leadsApi from '../api/leads.js';
import { getApiError } from '../api/errors.js';
import { useAuth } from '../auth/AuthContext.jsx';

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'converted', label: 'Converted' },
  { value: 'lost', label: 'Lost' },
];
const PAGE_SIZE = 20;
const INITIAL_COLUMNS = Object.fromEntries(STATUSES.map(({ value }) => [value, []]));
const INITIAL_PAGINATION = Object.fromEntries(STATUSES.map(({ value }) => [value, { page: 1, total: 0, totalPages: 0 }]));

function leadLabel(lead) {
  const contact = [lead.contact?.firstName, lead.contact?.lastName].filter(Boolean).join(' ');
  return contact || lead.company?.name || `Lead ${String(lead._id).slice(-6)}`;
}

function display(value) {
  return String(value || '').replaceAll('_', ' ');
}

function PipelineCard({ lead, updating, onStatusChange, onDragStart }) {
  const contactTitle = leadLabel(lead);
  return (
    <article
      className={`pipeline-card${updating ? ' pipeline-card-updating' : ''}`}
      draggable={!updating}
      onDragStart={(event) => onDragStart(event, lead)}
      aria-label={`Lead: ${contactTitle}`}
    >
      <div className="pipeline-card-heading">
        <Link to={`/leads/${lead._id}`} className="pipeline-card-title">{contactTitle}<ArrowRight size={13} aria-hidden="true" /></Link>
        <span className="pipeline-score" aria-label={lead.score == null ? 'No lead score' : `Lead score ${lead.score} out of 100`}>{lead.score == null ? 'No score' : `Score ${lead.score}`}</span>
        <span className={`lead-priority-badge lead-priority-${lead.priority || 'normal'}`}>Priority {lead.priority || 'normal'}</span>
      </div>
      <div className="pipeline-card-related">
        {lead.company ? <Link to={`/companies/${lead.company._id}`}>{lead.company.name}</Link> : <span>No company linked</span>}
        {lead.contact?.email && <span>{lead.contact.email}</span>}
      </div>
      {lead.source && <span className="pipeline-source">Source: {display(lead.source)}</span>}
      <span className="pipeline-assignee">Assigned to: {lead.assignedTo?.name || 'Unassigned'}</span>
      {lead.notes && <p className="pipeline-notes">{lead.notes}</p>}
      <label className="pipeline-status-control">
        <span>Move lead to</span>
        <select
          value={lead.status}
          disabled={updating}
          aria-label={`Move ${contactTitle} to another status`}
          onChange={(event) => onStatusChange(lead, event.target.value)}
        >
          {STATUSES.map((status) => <option value={status.value} key={status.value}>{status.label}</option>)}
        </select>
      </label>
    </article>
  );
}

export default function LeadPipelinePage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ source: '', minScore: '', maxScore: '', assignment: '' });
  const apiFilters = useMemo(() => {
    const result = { source: filters.source, minScore: filters.minScore, maxScore: filters.maxScore };
    if (filters.assignment === 'mine' && user?.id) result.assignedTo = user.id;
    if (filters.assignment === 'unassigned') result.unassigned = 'true';
    if (filters.assignment === 'assigned') result.unassigned = 'false';
    return result;
  }, [filters, user?.id]);
  const [columns, setColumns] = useState(INITIAL_COLUMNS);
  const [pagination, setPagination] = useState(INITIAL_PAGINATION);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState('');
  const [updatingId, setUpdatingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const responses = await Promise.all(STATUSES.map(async ({ value }) => [
        value,
        await leadsApi.list({ page: 1, limit: PAGE_SIZE, status: value, ...apiFilters }),
      ]));
      setColumns(Object.fromEntries(responses.map(([status, response]) => [status, response.data])));
      setPagination(Object.fromEntries(responses.map(([status, response]) => [status, response.pagination])));
    } catch (requestError) {
      setColumns(INITIAL_COLUMNS);
      setPagination(INITIAL_PAGINATION);
      setError(getApiError(requestError).message);
    } finally {
      setLoading(false);
    }
  }, [apiFilters]);

  useEffect(() => { loadBoard(); }, [loadBoard, reloadKey]);

  const updateFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }));

  const loadMore = async (status) => {
    const nextPage = pagination[status].page + 1;
    setLoadingMore(status);
    setError('');
    try {
      const response = await leadsApi.list({ page: nextPage, limit: PAGE_SIZE, status, ...apiFilters });
      setColumns((current) => ({
        ...current,
        [status]: [...current[status], ...response.data.filter((record) => !current[status].some((existing) => existing._id === record._id))],
      }));
      setPagination((current) => ({ ...current, [status]: response.pagination }));
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setLoadingMore('');
    }
  };

  const changeStatus = async (lead, nextStatus) => {
    if (!nextStatus || nextStatus === lead.status || updatingId || loadingMore) return;
    const previousColumns = columns;
    const previousPagination = pagination;
    setUpdatingId(lead._id);
    setError('');
    setNotice('');
    setColumns((current) => ({
      ...current,
      [lead.status]: current[lead.status].filter((item) => item._id !== lead._id),
      [nextStatus]: [...current[nextStatus], { ...lead, status: nextStatus }],
    }));
    setPagination((current) => {
      const previousTotal = Math.max(0, current[lead.status].total - 1);
      const nextTotal = current[nextStatus].total + 1;
      return {
        ...current,
        [lead.status]: { ...current[lead.status], total: previousTotal, totalPages: Math.ceil(previousTotal / PAGE_SIZE) },
        [nextStatus]: { ...current[nextStatus], total: nextTotal, totalPages: Math.ceil(nextTotal / PAGE_SIZE) },
      };
    });

    try {
      const response = await leadsApi.update(lead._id, { status: nextStatus });
      setColumns((current) => ({
        ...current,
        [nextStatus]: current[nextStatus].map((item) => item._id === lead._id ? response.data : item),
      }));
      setNotice(`Lead moved to ${display(nextStatus)}.`);
    } catch (requestError) {
      const apiError = getApiError(requestError);
      if (!requestError.response || requestError.response.status >= 500) {
        // Server or network failures can happen after the database update; reload before showing a rollback.
        setNotice(apiError.message.startsWith('Activity could not be recorded')
          ? 'The update may have completed, but its activity could not be recorded. Refreshing the pipeline.'
          : 'The update could not be confirmed. Refreshing the pipeline.');
        await loadBoard();
      } else {
        setColumns(previousColumns);
        setPagination(previousPagination);
        setError(apiError.message);
      }
    } finally {
      setUpdatingId('');
    }
  };

  const handleDragStart = (event, lead) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', lead._id);
  };

  const handleDrop = (event, status) => {
    event.preventDefault();
    const leadId = event.dataTransfer.getData('text/plain');
    const lead = STATUSES.flatMap(({ value }) => columns[value]).find((item) => item._id === leadId);
    if (lead) changeStatus(lead, status);
  };

  const totalLeads = STATUSES.reduce((total, { value }) => total + pagination[value].total, 0);
  const invalidScoreRange = filters.minScore !== '' && filters.maxScore !== '' && Number(filters.minScore) > Number(filters.maxScore);

  return (
    <div className="page-stack lead-pipeline-page">
      <section className="page-heading-row">
        <div><span className="eyebrow">SALES WORKSPACE</span><h1>Lead pipeline</h1><p>Drag a card between columns or use its status menu. All valid status values remain selectable.</p></div>
        <Link className="button button-secondary" to="/leads">Open lead list <ArrowRight size={14} /></Link>
      </section>

      <section className="panel pipeline-toolbar" aria-label="Lead pipeline filters">
        <div className="pipeline-filters">
          <label>Assignment<select disabled={Boolean(updatingId || loadingMore)} value={filters.assignment} onChange={(event) => updateFilter('assignment', event.target.value)}>
            <option value="">All leads</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option><option value="assigned">Assigned to anyone</option>
          </select></label>
          <label>Source<select disabled={Boolean(updatingId || loadingMore)} value={filters.source} onChange={(event) => updateFilter('source', event.target.value)}>
            <option value="">All sources</option>
            {['website', 'referral', 'social_media', 'email_campaign', 'event', 'advertisement', 'partner', 'outbound', 'other'].map((source) => <option value={source} key={source}>{display(source)}</option>)}
          </select></label>
          <label>Minimum score<input disabled={Boolean(updatingId || loadingMore)} type="number" min="0" max="100" value={filters.minScore} onChange={(event) => updateFilter('minScore', event.target.value)} placeholder="0" /></label>
          <label>Maximum score<input disabled={Boolean(updatingId || loadingMore)} type="number" min="0" max="100" value={filters.maxScore} onChange={(event) => updateFilter('maxScore', event.target.value)} placeholder="100" /></label>
        </div>
        <span className="pipeline-total">{loading ? 'Loading leads…' : `${totalLeads} matching ${totalLeads === 1 ? 'lead' : 'leads'}`}</span>
      </section>

      {invalidScoreRange && <div className="notice notice-error" role="alert">Minimum score must be less than or equal to maximum score.</div>}
      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={15} /> Retry</button></div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}

      <div className="pipeline-board" aria-label="Lead pipeline board">
        {STATUSES.map(({ value, label }) => (
          <section
            className="pipeline-column"
            key={value}
            aria-labelledby={`pipeline-${value}-heading`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => handleDrop(event, value)}
          >
            <div className={`pipeline-column-heading pipeline-heading-${value}`}>
              <h2 id={`pipeline-${value}-heading`}>{label}</h2><span>{pagination[value].total}</span>
            </div>
            <div className="pipeline-card-list">
              {loading && <div className="pipeline-empty" role="status">Loading {label.toLowerCase()} leads…</div>}
              {!loading && error && <div className="pipeline-empty">Leads unavailable.</div>}
              {!loading && !error && columns[value].map((lead) => <PipelineCard key={lead._id} lead={lead} updating={Boolean(updatingId || loadingMore)} onStatusChange={changeStatus} onDragStart={handleDragStart} />)}
              {!loading && !error && columns[value].length === 0 && <div className="pipeline-empty"><UserRoundSearch size={18} /><span>No {label.toLowerCase()} leads.</span></div>}
            </div>
            {!loading && !error && pagination[value].page < pagination[value].totalPages && <button className="pipeline-load-more" disabled={Boolean(loadingMore || updatingId)} onClick={() => loadMore(value)}>{loadingMore === value ? 'Loading…' : 'Load more leads'}</button>}
          </section>
        ))}
      </div>
    </div>
  );
}
