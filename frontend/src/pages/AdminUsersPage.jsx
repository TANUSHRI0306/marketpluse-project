import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import adminApi from '../api/admin.js';
import { getApiError } from '../api/errors.js';
import { useAuth } from '../auth/AuthContext.jsx';

function getAdminPageError(error) {
  if (error.response?.status === 401) return 'Your session is no longer valid. Sign in again to continue.';
  if (error.response?.status === 403) return 'Administrator access is required to manage users.';
  return getApiError(error).message;
}

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminApi.listUsers({ page, limit: 20 });
      setUsers(result.data);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(getAdminPageError(requestError));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  const updateRole = async (target, nextRole) => {
    if (target.role === nextRole) return;
    const description = nextRole === 'admin' ? 'grant administrator access to' : 'remove administrator access from';
    if (!window.confirm(`Are you sure you want to ${description} ${target.name}?`)) return;
    setSavingId(target.id);
    setError('');
    setNotice('');
    try {
      const result = await adminApi.changeUserRole(target.id, nextRole);
      setUsers((current) => current.map((entry) => entry.id === target.id ? result.data.user : entry));
      setNotice(`${target.name}'s role is now ${nextRole}. Their existing sessions have been invalidated.`);
    } catch (requestError) {
      setError(getAdminPageError(requestError));
    } finally {
      setSavingId('');
    }
  };

  const pageCount = Math.max(1, pagination.totalPages || 0);

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><span className="eyebrow">ADMINISTRATION</span><h1>User management</h1><p>Review accounts and assign user or administrator access.</p></div>
        <div className="result-count"><Users size={15} /> {pagination.total} users</div>
      </section>

      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}

      <section className="panel records-panel">
        <div className="records-toolbar"><div className="records-toolbar-title"><span className="settings-icon"><ShieldCheck size={17} /></span><span><strong>Accounts</strong><small>Role changes take effect on existing sessions immediately.</small></span></div></div>
        <div className="table-scroll">
          <table className="records-table">
            <thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>CREATED</th></tr></thead>
            <tbody>
              {loading && <tr><td className="table-message" colSpan={4}>Loading users…</td></tr>}
              {!loading && !error && users.map((entry) => {
                const isCurrentUser = entry.id === user?.id;
                return (
                  <tr key={entry.id}>
                    <td><strong>{entry.name}</strong>{isCurrentUser && <small className="current-user-label">You</small>}</td>
                    <td>{entry.email}</td>
                    <td><select aria-label={`Role for ${entry.name}`} value={entry.role} disabled={savingId === entry.id || isCurrentUser} onChange={(event) => updateRole(entry, event.target.value)}><option value="user">User</option><option value="admin">Admin</option></select></td>
                    <td>{entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : '—'}</td>
                  </tr>
                );
              })}
              {!loading && !error && users.length === 0 && <tr><td className="table-message" colSpan={4}>No users found.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination-bar"><span>Page {pagination.page || page} of {pageCount}</span><div><button className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button><button className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= pageCount}>Next</button></div></div>
      </section>
    </div>
  );
}
