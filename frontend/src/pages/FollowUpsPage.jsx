import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import followUpsApi from '../api/followUps.js';
import leadActivitiesApi from '../api/leadActivities.js';
import { getApiError } from '../api/errors.js';
import { useAuth } from '../auth/AuthContext.jsx';

const PAGE_SIZE = 20;

function leadTitle(item) {
  const contactName = [item.lead?.contact?.firstName, item.lead?.contact?.lastName].filter(Boolean).join(' ');
  return contactName || item.lead?.company?.name || `Lead ${item.lead?.id?.slice(-6) || ''}`;
}

export default function FollowUpsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ scope: 'upcoming', completed: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await followUpsApi.list({
        page,
        limit: PAGE_SIZE,
        scope: filters.completed === 'true' ? 'all' : filters.scope,
        ...(filters.completed ? { completed: filters.completed } : {}),
        ...(filters.from ? { from: filters.from } : {}),
        ...(filters.to ? { to: filters.to } : {}),
      });
      setItems(result.data);
      setPagination(result.pagination);
    } catch (requestError) {
      setItems([]);
      setError(getApiError(requestError).message);
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  const updateFilter = (name, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const complete = async (item) => {
    setWorkingId(item.id);
    setError('');
    try {
      await leadActivitiesApi.setCompletion(item.lead.id, item.id, !item.isCompleted);
      await load();
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorkingId('');
    }
  };

  const canManage = (item) => user?.role === 'admin' || item.actor?.id === user?.id;
  const invalidRange = filters.from && filters.to && filters.from > filters.to;

  return (
    <div className="page-stack follow-ups-page">
      <section className="page-heading-row">
        <div><span className="eyebrow">SALES WORKSPACE</span><h1>Follow-ups</h1><p>Review upcoming and overdue follow-ups recorded on shared leads.</p></div>
        <div className="result-count"><AlarmClock size={16} /> {loading ? 'Loading…' : `${pagination.total} follow-ups`}</div>
      </section>

      <section className="panel follow-up-toolbar" aria-label="Follow-up filters">
        <label>Due status<select value={filters.scope} onChange={(event) => updateFilter('scope', event.target.value)} disabled={filters.completed === 'true'}>
          <option value="upcoming">Upcoming</option><option value="overdue">Overdue</option><option value="all">All dates</option>
        </select></label>
        <label>Completion<select value={filters.completed} onChange={(event) => updateFilter('completed', event.target.value)}>
          <option value="">Open or completed</option><option value="false">Open</option><option value="true">Completed</option>
        </select></label>
        <label>Due from<input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} /></label>
        <label>Due through<input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} /></label>
      </section>

      {invalidRange && <div className="notice notice-error" role="alert">The start date must be on or before the end date.</div>}
      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={load}><RefreshCw size={14} /> Retry</button></div>}

      <section className="panel follow-up-list" aria-label="Follow-up results">
        {loading && <div className="follow-up-empty" role="status">Loading follow-ups…</div>}
        {!loading && !error && items.length === 0 && <div className="follow-up-empty"><AlarmClock size={23} /><strong>No follow-ups found</strong><span>Record a follow-up on a lead to see it here.</span></div>}
        {!loading && !error && items.map((item) => {
          const overdue = !item.isCompleted && new Date(item.dueDate) < new Date();
          return <article className={`follow-up-row${overdue ? ' follow-up-row-overdue' : ''}${item.isCompleted ? ' follow-up-row-completed' : ''}`} key={item.id}>
            <div className="follow-up-date"><time dateTime={item.dueDate}>{new Date(item.dueDate).toLocaleString()}</time><span>{item.isCompleted ? 'Completed' : overdue ? 'Overdue' : 'Upcoming'}</span></div>
            <div className="follow-up-copy">{item.lead?.id ? <Link to={`/leads/${item.lead.id}`}><strong>{leadTitle(item)}</strong></Link> : <strong>Lead no longer available</strong>}<p>{item.description}</p><small>{item.lead?.company?.name || 'No company linked'} · {item.actor?.name || 'Workspace member'}</small></div>
            <div className="follow-up-actions">{item.lead?.id && <Link className="button button-secondary button-small" to={`/leads/${item.lead.id}`}>Open lead</Link>}{item.lead?.id && canManage(item) && <button className="button button-secondary button-small" onClick={() => complete(item)} disabled={Boolean(workingId)}>{workingId === item.id ? 'Saving…' : item.isCompleted ? 'Reopen' : 'Complete'}</button>}</div>
          </article>;
        })}
        <div className="pagination-bar"><span>Page {pagination.page || page} of {Math.max(1, pagination.totalPages || 0)}</span><div>
          <button className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button>
          <button className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= (pagination.totalPages || 1)}>Next</button>
        </div></div>
      </section>
    </div>
  );
}
