import { useCallback, useEffect, useState } from 'react';
import { Activity, Filter } from 'lucide-react';
import adminApi from '../api/admin.js';
import { getApiError } from '../api/errors.js';

const ACTIONS = [
  'auth.login',
  'account.profile_updated',
  'account.password_changed',
  'account.password_reset',
  'admin.user_role_changed',
  'company.created', 'company.updated', 'company.deleted',
  'contact.created', 'contact.updated', 'contact.deleted',
  'lead.created', 'lead.updated', 'lead.deleted',
  'lead.assigned',
  'lead.priority_changed',
  'lead.activity_created', 'lead.activity_updated', 'lead.activity_deleted',
  'lead.follow_up_completed', 'lead.follow_up_reopened',
  'campaign.created', 'campaign.updated', 'campaign.deleted',
];
const ENTITY_TYPES = ['Auth', 'User', 'Company', 'Contact', 'Lead', 'Campaign'];

function getActivityError(error) {
  if (error.response?.status === 401) return 'Your session is no longer valid. Sign in again to continue.';
  if (error.response?.status === 403) return 'Administrator access is required to view activity logs.';
  return getApiError(error).message;
}

function readableAction(action) {
  return action.replaceAll('.', ' · ').replaceAll('_', ' ');
}

function describeMetadata(metadata = {}) {
  const details = [];
  if (metadata.changedFields?.length) details.push(`Changed: ${metadata.changedFields.join(', ')}`);
  if (metadata.previousStatus && metadata.newStatus) details.push(`Lead status: ${metadata.previousStatus} to ${metadata.newStatus}`);
  if (Object.hasOwn(metadata, 'previousAssigneeId') || Object.hasOwn(metadata, 'newAssigneeId')) {
    const previous = metadata.previousAssigneeId ? metadata.previousAssigneeId.slice(-6) : 'unassigned';
    const next = metadata.newAssigneeId ? metadata.newAssigneeId.slice(-6) : 'unassigned';
    details.push(`Assignee: ${previous} to ${next}`);
  }
  if (metadata.previousRole && metadata.newRole) details.push(`Role: ${metadata.previousRole} → ${metadata.newRole}`);
  if (metadata.method) details.push(`Method: ${metadata.method}`);
  if (metadata.previousPriority && metadata.newPriority) details.push(`Priority: ${metadata.previousPriority} to ${metadata.newPriority}`);
  if (metadata.activityType) details.push(`Activity: ${metadata.activityType}`);
  return details.join(' · ') || '—';
}

export default function AdminActivityPage() {
  const [entries, setEntries] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ action: '', entityType: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminApi.listAuditLogs({ page, limit: 20, ...filters });
      setEntries(result.data);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(getActivityError(requestError));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  const updateFilter = (name, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [name]: value }));
  };
  const pageCount = Math.max(1, pagination.totalPages || 0);

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><span className="eyebrow">ADMINISTRATION</span><h1>Activity log</h1><p>Review account security and CRM record changes.</p></div>
        <div className="result-count"><Activity size={15} /> {pagination.total} events</div>
      </section>

      {error && <div className="notice notice-error" role="alert">{error}</div>}

      <section className="panel records-panel">
        <div className="records-toolbar activity-toolbar">
          <div className="records-toolbar-title"><span className="settings-icon"><Filter size={16} /></span><span><strong>Filter activity</strong><small>Only allowlisted event details are stored.</small></span></div>
          <div className="filter-list">
            <label className="filter-control"><span>Action</span><select value={filters.action} onChange={(event) => updateFilter('action', event.target.value)}><option value="">All actions</option>{ACTIONS.map((action) => <option key={action} value={action}>{readableAction(action)}</option>)}</select></label>
            <label className="filter-control"><span>Entity</span><select value={filters.entityType} onChange={(event) => updateFilter('entityType', event.target.value)}><option value="">All entities</option>{ENTITY_TYPES.map((entity) => <option key={entity} value={entity}>{entity}</option>)}</select></label>
          </div>
        </div>
        <div className="table-scroll">
          <table className="records-table audit-table">
            <thead><tr><th>ACTOR</th><th>ACTION</th><th>ENTITY</th><th>DETAILS</th><th>TIME</th></tr></thead>
            <tbody>
              {loading && <tr><td className="table-message" colSpan={5}>Loading activity…</td></tr>}
              {!loading && !error && entries.map((entry) => (
                <tr key={entry.id}>
                  <td><strong>{entry.actor?.name || 'Unavailable account'}</strong>{entry.actor?.email && <small className="audit-actor-email">{entry.actor.email}</small>}</td>
                  <td><span className="audit-action">{readableAction(entry.action)}</span></td>
                  <td>{entry.entityType}{entry.targetEntityId && <small className="audit-target-id">{entry.targetEntityId.slice(-8)}</small>}</td>
                  <td className="audit-details">{describeMetadata(entry.metadata)}</td>
                  <td>{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}</td>
                </tr>
              ))}
              {!loading && !error && entries.length === 0 && <tr><td className="table-message" colSpan={5}>No matching activity found.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar"><span>Page {pagination.page || page} of {pageCount}</span><div><button className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button><button className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= pageCount}>Next</button></div></div>
      </section>
    </div>
  );
}
