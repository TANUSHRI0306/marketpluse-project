import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { getApiError } from '../api/errors.js';
import apiServices from '../api/services.js';
import { resolveResource, resourceConfigs } from '../config/resources.js';
import RecordForm from '../components/RecordForm.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const PAGE_SIZE = 10;

function pluralize(label) {
  if (label.endsWith('y')) return `${label.slice(0, -1)}ies`;
  if (label.endsWith('s')) return `${label}es`;
  return `${label}s`;
}

function displayFilterOption(resource, record) {
  if (resource === 'contacts') return `${record.firstName} ${record.lastName}`;
  return record.name || record.domain || 'Company';
}

function FilterControl({ filter, value, options, onChange }) {
  if (filter.type === 'assignment') return <select value={value} onChange={(event) => onChange(event.target.value)} aria-label="Filter leads by assignment">
    <option value="">All leads</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option><option value="assigned">Assigned to anyone</option>
  </select>;
  if (filter.type === 'text') {
    return <input value={value} placeholder={filter.placeholder} onChange={(event) => onChange(event.target.value)} aria-label={`Filter by ${filter.label}`} />;
  }

  const relatedOptions = filter.optionResource ? options[filter.optionResource] || [] : null;
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={`Filter by ${filter.label}`}>
      <option value="">All {pluralize(filter.label.toLowerCase())}</option>
      {relatedOptions
        ? relatedOptions.map((option) => <option value={option._id} key={option._id}>{displayFilterOption(filter.optionResource, option)}</option>)
        : filter.options.map((option) => <option value={option} key={option}>{option.replaceAll('_', ' ')}</option>)}
    </select>
  );
}

export default function EntityPage({ resource: routeResource }) {
  const { user } = useAuth();
  const params = useParams();
  const location = useLocation();
  const resource = resolveResource(routeResource, params.resource, location.pathname);
  const config = resource ? resourceConfigs[resource] : null;
  const service = resource ? apiServices[resource] : null;
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({});
  const [options, setOptions] = useState({});
  const [optionsError, setOptionsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => location.state?.notice || '');
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);

  const activeFilters = useMemo(() => Object.fromEntries(Object.entries(filters).flatMap(([name, value]) => {
    if (!value) return [];
    if (name !== 'assignment') return [[name, value]];
    if (value === 'mine' && user?.id) return [['assignedTo', user.id]];
    if (value === 'unassigned') return [['unassigned', 'true']];
    if (value === 'assigned') return [['unassigned', 'false']];
    return [];
  })), [filters, user?.id]);

  useEffect(() => {
    if (!service) {
      setLoading(false);
      setError('This workspace section could not be found.');
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError('');
    service.list({ page, limit: PAGE_SIZE, ...activeFilters })
      .then((result) => {
        if (!active) return;
        setRecords(result.data);
        setPagination(result.pagination);
      })
      .catch((requestError) => {
        if (!active) return;
        setRecords([]);
        setError(getApiError(requestError).message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [service, page, activeFilters, reloadKey]);

  useEffect(() => {
    let active = true;
    const resources = config?.optionResources || [];
    setOptionsError('');
    if (!resources.length) return () => { active = false; };

    Promise.all(resources.map(async (name) => [name, (await apiServices[name].list({ page: 1, limit: 100 })).data]))
      .then((entries) => { if (active) setOptions(Object.fromEntries(entries)); })
      .catch((requestError) => { if (active) setOptionsError(getApiError(requestError).message); });
    return () => { active = false; };
  }, [config]);

  if (!config || !service) {
    return (
      <div className="page-stack">
        <div className="notice notice-error" role="alert">This workspace section could not be found.</div>
      </div>
    );
  }

  const updateFilter = (name, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (record) => { setEditing(record); setFormOpen(true); };

  const saveRecord = async (payload) => {
    if (editing) await service.update(editing._id, payload);
    else await service.create(payload);
    setFormOpen(false);
    setEditing(null);
    setNotice(`${config.singular} ${editing ? 'updated' : 'created'} successfully.`);
    setReloadKey((key) => key + 1);
  };

  const deleteRecord = async (record) => {
    const label = record.name || [record.firstName, record.lastName].filter(Boolean).join(' ') || config.singular.toLowerCase();
    if (!window.confirm(`Delete ${label}? This action cannot be undone.`)) return;

    setNotice('');
    setError('');
    try {
      await service.remove(record._id);
      setNotice(`${config.singular} deleted successfully.`);
      if (records.length === 1 && page > 1) setPage((current) => current - 1);
      else setReloadKey((key) => key + 1);
    } catch (requestError) {
      setError(getApiError(requestError).message);
    }
  };

  const pageCount = Math.max(1, pagination.totalPages || 0);

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><span className="eyebrow">MARKETPULSE DATA</span><h1>{config.label}</h1><p>{config.description}</p></div>
        <button className="button button-primary" onClick={openCreate}><Plus size={17} /> Add {config.singular}</button>
      </section>

      {notice && <div className="notice notice-success" role="status">{notice}<button className="notice-dismiss" onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={15} /> Retry</button></div>}
      {optionsError && <div className="notice notice-warning" role="status">Related record options could not be loaded: {optionsError}</div>}

      <section className="panel records-panel">
        <div className="records-toolbar">
          <div className="filter-list">
            {config.filters.map((filter) => (
              <label className="filter-control" key={filter.name}>
                <span>{filter.label}</span>
                <FilterControl filter={filter} value={filters[filter.name] || ''} options={options} onChange={(value) => updateFilter(filter.name, value)} />
              </label>
            ))}
          </div>
          <span className="result-count">{loading ? 'Loading records…' : `${pagination.total} ${pagination.total === 1 ? 'record' : 'records'}`}</span>
        </div>

        <div className="table-scroll">
          <table className="records-table">
            <thead><tr>{config.columns.map((column) => <th key={column.label}>{column.label}</th>)}<th className="actions-heading">Actions</th></tr></thead>
            <tbody>
              {loading && <tr><td className="table-message" colSpan={config.columns.length + 1}>Loading {config.label.toLowerCase()}…</td></tr>}
              {!loading && !error && records.map((record) => (
                <tr key={record._id}>
                  {config.columns.map((column) => {
                    const value = column.render(record);
                    return <td key={column.label}>{column.badge && value
                      ? <span className={`status-badge status-${String(value).replaceAll('_', '-')}`}>{String(value).replaceAll('_', ' ')}</span>
                      : column === config.columns[0]
                        ? <Link className="record-title-link" to={`/${resource}/${record._id}`}>{value}</Link>
                        : value}</td>;
                  })}
                  <td className="row-actions">
                    <button className="icon-button" onClick={() => openEdit(record)} aria-label={`Edit ${config.singular}`} title="Edit"><Pencil size={16} /></button>
                    <button className="icon-button icon-button-danger" onClick={() => deleteRecord(record)} aria-label={`Delete ${config.singular}`} title="Delete"><Trash2 size={16} /></button>
                  </td>
                </tr>
              ))}
              {!loading && !error && records.length === 0 && (
                <tr><td className="table-message" colSpan={config.columns.length + 1}>
                  <div className="empty-state"><span className="empty-state-icon"><Plus size={19} /></span><strong>{Object.values(activeFilters).some(Boolean) ? 'No matching records' : `No ${config.label.toLowerCase()} yet`}</strong><p>{Object.values(activeFilters).some(Boolean) ? 'Try changing or clearing the filters.' : `Add your first ${config.singular.toLowerCase()} to get started.`}</p>{!Object.values(activeFilters).some(Boolean) && <button className="button button-secondary" onClick={openCreate}>Add {config.singular}</button>}</div>
                </td></tr>
              )}
              {!loading && error && <tr><td className="table-message" colSpan={config.columns.length + 1}>Records are hidden until the API is available.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="pagination-bar">
          <span>Page {pagination.page || page} of {pageCount}</span>
          <div><button className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button><button className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= pageCount}>Next</button></div>
        </div>
      </section>

      {formOpen && <RecordForm config={config} record={editing} options={options} onClose={() => setFormOpen(false)} onSave={saveRecord} />}
    </div>
  );
}
