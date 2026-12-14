import { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import leadActivitiesApi from '../api/leadActivities.js';
import { getApiError } from '../api/errors.js';

const PAGE_SIZE = 10;
const ACTIVITY_TYPES = [
  ['note', 'Note'], ['call', 'Call'], ['meeting', 'Meeting'], ['email', 'Email'], ['follow-up', 'Follow-up'],
];

function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function dueLabel(activity) {
  if (!activity.dueDate) return 'No due date';
  const date = new Date(activity.dueDate);
  const overdue = !activity.isCompleted && date < new Date();
  return `${overdue ? 'Overdue · ' : ''}${date.toLocaleString()}`;
}

export default function LeadActivityTimeline({ leadId, user }) {
  const [activities, setActivities] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ type: 'note', description: '', dueDate: '' });

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await leadActivitiesApi.list(leadId, { page, limit: PAGE_SIZE });
      setActivities(result.data);
      setPagination(result.pagination);
    } catch (requestError) {
      setActivities([]);
      setError(getApiError(requestError).message);
    } finally {
      setLoading(false);
    }
  }, [leadId, page]);

  useEffect(() => { loadActivities(); }, [loadActivities]);

  const resetForm = () => {
    setEditing(null);
    setForm({ type: 'note', description: '', dueDate: '' });
  };

  const startEdit = (activity) => {
    setEditing(activity);
    setForm({ type: activity.type, description: activity.description, dueDate: localDateTime(activity.dueDate) });
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    const description = form.description.trim();
    if (!description || description.length > 2000) {
      setError('Enter an activity description of 1 to 2000 characters.');
      return;
    }
    const payload = {
      description,
      dueDate: form.type === 'follow-up' && form.dueDate ? new Date(form.dueDate).toISOString() : null,
    };
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editing) {
        await leadActivitiesApi.update(leadId, editing.id, payload);
        setNotice('Activity updated.');
        resetForm();
        await loadActivities();
      } else {
        await leadActivitiesApi.create(leadId, { ...payload, type: form.type });
        setNotice('Activity recorded.');
        resetForm();
        if (page !== 1) setPage(1);
        else await loadActivities();
      }
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setSaving(false);
    }
  };

  const canManage = (activity) => user?.role === 'admin' || activity.actor?.id === user?.id;

  const setCompletion = async (activity) => {
    setWorkingId(activity.id);
    setError('');
    try {
      await leadActivitiesApi.setCompletion(leadId, activity.id, !activity.isCompleted);
      setNotice(activity.isCompleted ? 'Follow-up reopened.' : 'Follow-up completed.');
      await loadActivities();
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorkingId('');
    }
  };

  const remove = async (activity) => {
    if (!window.confirm('Delete this activity? This action cannot be undone.')) return;
    setWorkingId(activity.id);
    setError('');
    try {
      await leadActivitiesApi.remove(leadId, activity.id);
      if (activities.length === 1 && page > 1) setPage((current) => current - 1);
      else await loadActivities();
      setNotice('Activity deleted.');
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorkingId('');
    }
  };

  return (
    <section className="panel lead-activity-panel" aria-labelledby="lead-activity-heading">
      <div className="lead-activity-heading"><div><h2 id="lead-activity-heading">Activity timeline</h2><p>Notes and sales touchpoints · {pagination.total} total</p></div></div>
      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button type="button" className="button button-quiet" onClick={loadActivities}><RefreshCw size={14} /> Retry</button></div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}

      <form className="activity-form" onSubmit={submit}>
        <h3>{editing ? `Edit ${editing.type}` : 'Record an activity'}</h3>
        {!editing && <label>Activity type<select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value, dueDate: event.target.value === 'follow-up' ? current.dueDate : '' }))} disabled={saving}>
          {ACTIVITY_TYPES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>}
        <label>Description<textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength={2000} rows={3} required disabled={saving} placeholder="Summarize the customer interaction…" /></label>
        {form.type === 'follow-up' && <label>Due date and time <span className="activity-optional">(optional)</span><input type="datetime-local" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} disabled={saving} /></label>}
        <div className="activity-form-actions">
          <button type="submit" className="button button-primary" disabled={saving}>{editing ? <><Check size={15} /> Save changes</> : <><Plus size={15} /> Record activity</>}</button>
          {editing && <button type="button" className="button button-secondary" onClick={resetForm} disabled={saving}><X size={15} /> Cancel</button>}
        </div>
      </form>

      {loading ? <div className="activity-empty" role="status">Loading activity…</div> : activities.length === 0 ? <div className="activity-empty">No activities yet. Record the first customer touchpoint above.</div> : <ol className="activity-timeline">
        {activities.map((activity) => (
          <li className={`activity-item${activity.isCompleted ? ' activity-item-completed' : ''}`} key={activity.id}>
            <span className="activity-timeline-marker" aria-hidden="true" />
            <article className="activity-card">
              <div className="activity-card-heading"><span className={`activity-type activity-type-${activity.type.replaceAll('-', '')}`}>{activity.type}</span><time dateTime={activity.createdAt}>{new Date(activity.createdAt).toLocaleString()}</time></div>
              <p className="activity-description">{activity.description}</p>
              {activity.type === 'follow-up' && <p className={`activity-due${!activity.isCompleted && activity.dueDate && new Date(activity.dueDate) < new Date() ? ' activity-due-overdue' : ''}`}>
                {activity.isCompleted ? 'Completed' : dueLabel(activity)}{activity.actor?.name ? ` · by ${activity.actor.name}` : ''}
              </p>}
              {activity.type !== 'follow-up' && activity.actor?.name && <p className="activity-actor">By {activity.actor.name}</p>}
              {canManage(activity) && <div className="activity-actions">
                {activity.type === 'follow-up' && <button type="button" className="button button-secondary button-small" onClick={() => setCompletion(activity)} disabled={Boolean(workingId)} aria-label={activity.isCompleted ? 'Reopen follow-up' : 'Mark follow-up complete'}>
                  {activity.isCompleted ? 'Reopen' : workingId === activity.id ? 'Saving…' : 'Mark complete'}
                </button>}
                <button type="button" className="icon-button" onClick={() => startEdit(activity)} aria-label="Edit activity"><Pencil size={14} /></button>
                <button type="button" className="icon-button icon-button-danger" onClick={() => remove(activity)} disabled={Boolean(workingId)} aria-label="Delete activity"><Trash2 size={14} /></button>
              </div>}
            </article>
          </li>
        ))}
      </ol>}
      <div className="pagination-bar"><span>Page {pagination.page || page} of {Math.max(1, pagination.totalPages || 0)}</span><div>
        <button type="button" className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button>
        <button type="button" className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= (pagination.totalPages || 1)}>Next</button>
      </div></div>
    </section>
  );
}
