import { useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';
import { getApiError } from '../api/errors.js';
import dataTransferApi from '../api/dataTransfer.js';

const MAX_FILE_SIZE = 1_000_000;
const CSV_FORMATS = {
  companies: ['name', 'website', 'domain', 'industry', 'companySize', 'location', 'description', 'status'],
  contacts: ['firstName', 'lastName', 'email', 'jobTitle', 'phone', 'companyDomain', 'companyName'],
  leads: ['contactEmail', 'companyDomain', 'companyName', 'source', 'status', 'priority', 'score', 'notes'],
  campaigns: ['name', 'type', 'status', 'startDate', 'endDate', 'budget'],
};
const LABELS = { companies: 'Companies', contacts: 'Contacts', leads: 'Leads', campaigns: 'Campaigns' };
const FILTERS = {
  companies: [
    { name: 'industry', label: 'Industry', type: 'text' },
    { name: 'status', label: 'Status', options: ['prospect', 'customer', 'partner', 'inactive'] },
  ],
  contacts: [],
  leads: [
    { name: 'status', label: 'Status', options: ['new', 'contacted', 'qualified', 'converted', 'lost'] },
    { name: 'source', label: 'Source', options: ['website', 'referral', 'social_media', 'email_campaign', 'event', 'advertisement', 'partner', 'outbound', 'other'] },
    { name: 'unassigned', label: 'Assignment', options: ['true', 'false'], optionLabels: ['Unassigned', 'Assigned'] },
    { name: 'minScore', label: 'Minimum score', type: 'number' },
    { name: 'maxScore', label: 'Maximum score', type: 'number' },
  ],
  campaigns: [
    { name: 'status', label: 'Status', options: ['draft', 'active', 'paused', 'completed'] },
    { name: 'type', label: 'Type', options: ['email', 'social_media', 'content_marketing', 'paid_search', 'display_ads', 'event', 'webinar', 'referral', 'other'] },
  ],
};

function downloadText(filename, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function errorMessage(error) {
  if (error.response?.status === 401) return 'Your session expired. Sign in again to continue.';
  if (error.response?.status === 403) return 'You are not allowed to import or export these records.';
  return getApiError(error).message;
}

function ResultSummary({ report, committed = false }) {
  if (!report) return null;
  const imported = report.imported ?? 0;
  const skipped = report.skipped ?? report.duplicates ?? 0;
  const failed = report.failed ?? report.invalid ?? 0;
  return <div className="csv-summary" role={committed ? 'status' : 'note'}>
    {committed ? <><strong>Import result</strong><span>{imported} imported | {skipped} skipped | {failed} failed</span></> : <><strong>Preview summary</strong><span>{report.ready} ready | {report.duplicates} duplicates | {report.invalid} invalid</span></>}
  </div>;
}

export default function DataTransferPage() {
  const [entity, setEntity] = useState('companies');
  const [filters, setFilters] = useState({});
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const changeEntity = (value) => {
    setEntity(value);
    setFilters({});
    setCsv('');
    setFileName('');
    setReport(null);
    setImportResult(null);
    setConfirmed(false);
    setError('');
    setNotice('');
  };

  const chooseFile = async (event) => {
    const file = event.target.files?.[0];
    setReport(null);
    setImportResult(null);
    setConfirmed(false);
    setError('');
    setNotice('');
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      setCsv('');
      setFileName('');
      setError('CSV files must be 1 MB or smaller.');
      event.target.value = '';
      return;
    }
    try {
      setCsv(await file.text());
      setFileName(file.name);
    } catch {
      setCsv('');
      setFileName('');
      setError('This file could not be read. Choose a UTF-8 CSV file and try again.');
    }
  };

  const preview = async () => {
    setPreviewing(true);
    setError('');
    setNotice('');
    setReport(null);
    setImportResult(null);
    setConfirmed(false);
    try {
      const response = await dataTransferApi.preview(entity, csv);
      setReport(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setPreviewing(false);
    }
  };

  const runImport = async () => {
    if (!confirmed || !report?.previewHash) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const response = await dataTransferApi.import(entity, csv, report.previewHash);
      setImportResult(response.data);
      setNotice('CSV import finished.');
      setConfirmed(false);
    } catch (requestError) {
      const partial = requestError.response?.data?.data;
      if (partial) setImportResult(partial);
      setError(errorMessage(requestError));
      setConfirmed(false);
    } finally {
      setImporting(false);
    }
  };

  const exportRecords = async () => {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const response = await dataTransferApi.export(entity, filters);
      const disposition = response.headers['content-disposition'] || '';
      const match = disposition.match(/filename="([a-z0-9-]+\.csv)"/i);
      downloadText(match?.[1] || `marketpulse-${entity}.csv`, response.data);
      setNotice(`${LABELS[entity]} CSV downloaded.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setExporting(false);
    }
  };

  const downloadTemplate = () => downloadText(`marketpulse-${entity}-template.csv`, `${CSV_FORMATS[entity].join(',')}\r\n`);
  const hasReadyRows = (report?.ready || 0) > 0;

  return (
    <div className="page-stack data-transfer-page">
      <section className="page-heading-row">
        <div><span className="eyebrow">CRM DATA TOOLS</span><h1>CSV import &amp; export</h1><p>Preview rows before importing. Existing records are never overwritten.</p></div>
      </section>

      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={() => report ? preview() : undefined} disabled={!csv}><RefreshCw size={14} /> Recheck file</button></div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}

      <section className="panel csv-controls-panel">
        <label className="csv-entity-control">Entity<select value={entity} onChange={(event) => changeEntity(event.target.value)} disabled={previewing || importing}>
          {Object.entries(LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <p>CSV files may contain up to 500 data rows and must be under 1 MB.</p>
      </section>

      <div className="csv-workflow-grid">
        <section className="panel csv-workflow-panel">
          <div className="csv-section-heading"><span className="csv-section-icon"><Download size={17} /></span><div><h2>Export records</h2><p>Download safe CSV fields for {LABELS[entity].toLowerCase()}.</p></div></div>
          {FILTERS[entity].length > 0 && <div className="csv-filter-grid">{FILTERS[entity].map((filter) => <label key={filter.name}>{filter.label}
            {filter.type === 'text' || filter.type === 'number'
              ? <input type={filter.type} value={filters[filter.name] || ''} onChange={(event) => setFilters((current) => ({ ...current, [filter.name]: event.target.value }))} />
              : <select value={filters[filter.name] || ''} onChange={(event) => setFilters((current) => ({ ...current, [filter.name]: event.target.value }))}><option value="">All</option>{filter.options.map((option, index) => <option key={option} value={option}>{filter.optionLabels?.[index] || option.replaceAll('_', ' ')}</option>)}</select>}
          </label>)}</div>}
          <button className="button button-primary" onClick={exportRecords} disabled={exporting}><Download size={15} /> {exporting ? 'Preparing CSV...' : 'Download CSV'}</button>
        </section>

        <section className="panel csv-workflow-panel">
          <div className="csv-section-heading"><span className="csv-section-icon"><Upload size={17} /></span><div><h2>Import records</h2><p>Use the {LABELS[entity].toLowerCase()} template and review every row before import.</p></div></div>
          <button type="button" className="button button-secondary button-small" onClick={downloadTemplate}><FileSpreadsheet size={14} /> Download {LABELS[entity].slice(0, -1)} template</button>
          <label className="csv-file-control">Choose CSV file<input type="file" accept=".csv,text/csv" onChange={chooseFile} disabled={previewing || importing} /><small>{fileName || 'No file selected'}</small></label>
          <button className="button button-primary" onClick={preview} disabled={!csv || previewing || importing}><RefreshCw size={15} /> {previewing ? 'Checking rows...' : 'Preview import'}</button>
          {report && <>
            <ResultSummary report={report} />
            <div className="csv-row-results" role="region" aria-label="CSV row validation results" tabIndex="0">
              <table className="csv-results-table"><thead><tr><th>Row</th><th>Result</th><th>Details</th></tr></thead><tbody>
                {report.rows.map((row) => <tr key={row.row}><td>{row.row}</td><td>{row.status === 'ready' ? 'Ready' : row.status === 'duplicate' ? 'Skipped duplicate' : 'Invalid'}</td><td>{row.errors.map((item) => item.message).join(' ') || 'Will be inserted as a new record.'}</td></tr>)}
                {report.rows.length === 0 && <tr><td colSpan="3">No data rows found.</td></tr>}
              </tbody></table>
            </div>
            {hasReadyRows && <>
              <label className="csv-confirm-control"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={importing} /> I reviewed the preview and confirm importing the ready rows.</label>
              <button className="button button-primary" onClick={runImport} disabled={!confirmed || importing}><Upload size={15} /> {importing ? 'Importing...' : `Import ${report.ready} ready rows`}</button>
            </>}
          </>}
          {importResult && <><ResultSummary report={importResult} committed /><div className="csv-import-result" role="status">{importResult.rows.filter((row) => row.status === 'imported').length} rows were saved; duplicates were skipped and invalid rows were left unchanged.</div></>}
        </section>
      </div>

      <section className="panel csv-format-note"><h2>Reference columns</h2><p>Contacts and leads use company domain/name and contact email columns instead of database IDs. Lead imports never assign an owner; imported leads remain unassigned. CSV export protects spreadsheet formula-like values.</p></section>
    </div>
  );
}
