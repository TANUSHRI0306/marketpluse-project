import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Megaphone, RefreshCw, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import analyticsApi from '../api/analytics.js';
import { getApiError } from '../api/errors.js';

function localDate(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function initialRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { from: localDate(start), to: localDate(end) };
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function displayLabel(value) {
  return String(value || 'unspecified').replaceAll('_', ' ');
}

function MetricCard({ label, value, detail, icon: Icon, tone }) {
  return (
    <article className="metric-card">
      <div className={`metric-icon ${tone}`}><Icon size={19} /></div>
      <p className="metric-label">{label}</p>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

function ChartPanel({ title, note, children }) {
  return (
    <section className="panel chart-panel analytics-chart-panel">
      <div className="panel-heading"><div><h2>{title}</h2><p>{note}</p></div></div>
      {children}
    </section>
  );
}

function EmptyChart({ message }) {
  return <div className="chart-empty"><Activity size={22} /><span>{message}</span></div>;
}

function DistributionChart({ data, label, color, emptyMessage }) {
  if (!data.length) return <EmptyChart message={emptyMessage} />;
  return (
    <div className="analytics-bar-wrap" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 5, right: 18, left: 20, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#edf0f6" />
          <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 10 }} />
          <YAxis type="category" dataKey="name" width={105} tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 10 }} tickFormatter={displayLabel} />
          <Tooltip formatter={(value) => [formatNumber(value), 'Leads']} labelFormatter={displayLabel} />
          <Bar dataKey="count" name="Leads" fill={color} radius={[0, 5, 5, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function CampaignSummary({ campaigns }) {
  if (campaigns.count === 0) return <EmptyChart message="No campaigns have been created yet." />;
  return (
    <div className="campaign-summary">
      <div className="campaign-summary-metrics">
        <div><span>Active</span><strong>{formatNumber(campaigns.activeCount)}</strong></div>
        <div><span>Budget entered</span><strong>{formatNumber(campaigns.budgetTotal)}</strong></div>
        <div><span>Active budget</span><strong>{formatNumber(campaigns.activeBudget)}</strong></div>
      </div>
      <p className="analytics-explainer">Budget totals include {formatNumber(campaigns.budgetedCount)} of {formatNumber(campaigns.count)} campaigns with a budget entered. No currency is stored.</p>
      <div className="campaign-status-list" aria-label="Campaign counts by status">
        {campaigns.byStatus.map((item) => <div className="campaign-status-row" key={item.name}>
          <span className={`status-badge status-${item.name}`}>{displayLabel(item.name)}</span>
          <strong>{formatNumber(item.count)}</strong>
          <small>{formatNumber(item.budgetTotal)} budget</small>
        </div>)}
      </div>
      <Link className="analytics-inline-link" to="/campaigns">View campaigns</Link>
    </div>
  );
}

function RecentActivity({ activity }) {
  if (!activity.length) return <EmptyChart message="No audit activity exists in this date range." />;
  return (
    <ol className="analytics-activity-list">
      {activity.map((entry) => <li key={entry.id}>
        <span className="analytics-activity-dot" aria-hidden="true" />
        <div><strong>{displayLabel(entry.action)}</strong><span>{entry.actor?.name || 'Former or unavailable user'} · {entry.entityType}{entry.targetEntityId ? ` · ${entry.targetEntityId.slice(-6)}` : ''}</span></div>
        <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
      </li>)}
    </ol>
  );
}

export default function Dashboard() {
  const [range, setRange] = useState(initialRange);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await analyticsApi.get(range);
      setDashboard(response.data);
    } catch (requestError) {
      setDashboard(null);
      setError(getApiError(requestError).message);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { loadDashboard(); }, [loadDashboard, reloadKey]);

  const updateRange = (field, value) => setRange((current) => ({ ...current, [field]: value }));
  const leads = dashboard?.leadAnalytics;
  const campaigns = dashboard?.campaigns;
  const conversionRate = leads?.conversion.rate;

  return (
    <div className="page-stack analytics-dashboard">
      <section className="welcome-banner">
        <div><span className="eyebrow">YOUR WORKSPACE</span><h1>Sales intelligence at a glance.</h1><p>Workspace totals, lead outcomes, campaign plans, and recent recorded activity.</p></div>
        <div className="welcome-mark"><Activity size={30} /></div>
      </section>

      <section className="panel analytics-toolbar" aria-label="Analytics date range">
        <div><strong>Lead and activity date range</strong><span>Dates are interpreted as UTC calendar days. Lead cohort and audit activity use this period; workspace totals and campaign summaries show current records.</span></div>
        <div className="analytics-date-controls">
          <label>From<input type="date" value={range.from} max={range.to} onChange={(event) => updateRange('from', event.target.value)} /></label>
          <label>To<input type="date" value={range.to} min={range.from} max={localDate(new Date())} onChange={(event) => updateRange('to', event.target.value)} /></label>
        </div>
      </section>

      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={15} /> Retry</button></div>}
      {!loading && !error && dashboard?.dataState === 'empty' && <div className="notice notice-warning" role="status">No CRM records are available yet. Counts below are confirmed empty results from the connected database.</div>}

      <section className="metric-grid" aria-label="Current workspace totals">
        <MetricCard label="Companies" value={loading || error ? '—' : formatNumber(dashboard.totals.companies)} detail="Current records" icon={Building2} tone="blue" />
        <MetricCard label="Contacts" value={loading || error ? '—' : formatNumber(dashboard.totals.contacts)} detail="Current records" icon={Users} tone="teal" />
        <MetricCard label="Leads" value={loading || error ? '—' : formatNumber(dashboard.totals.leads)} detail="All current statuses" icon={Activity} tone="amber" />
        <MetricCard label="Campaigns" value={loading || error ? '—' : formatNumber(dashboard.totals.campaigns)} detail="Current records" icon={Megaphone} tone="rose" />
      </section>

      <div className="analytics-grid">
        <ChartPanel title="Lead status" note={loading ? 'Loading the selected lead cohort…' : error ? 'Lead cohort is unavailable.' : `Current status for ${formatNumber(leads.created)} leads created from ${dashboard.range.from} to ${dashboard.range.to}`}>
          {loading ? <div className="chart-empty" role="status">Loading lead analytics…</div> : error ? <EmptyChart message="Lead analytics are unavailable." /> : <DistributionChart data={leads.byStatus} label="Lead counts by current status" color="#5267e8" emptyMessage="No leads were created in this date range." />}
        </ChartPanel>

        <ChartPanel title="Lead source" note="Lead counts by recorded source for the selected creation period">
          {loading ? <div className="chart-empty" role="status">Loading lead analytics…</div> : error ? <EmptyChart message="Lead analytics are unavailable." /> : <DistributionChart data={leads.bySource} label="Lead counts by source" color="#12a987" emptyMessage="No lead sources to show for this date range." />}
        </ChartPanel>

        <ChartPanel title="Lead conversion" note="A current-status cohort metric, not a historical stage-transition rate">
          {loading ? <div className="chart-empty" role="status">Loading conversion metric…</div> : error ? <EmptyChart message="Conversion data is unavailable." /> : (
            <div className="conversion-summary">
              <strong>{conversionRate == null ? '—' : `${(conversionRate * 100).toFixed(1)}%`}</strong>
              <p>{formatNumber(leads.conversion.numerator)} converted out of {formatNumber(leads.conversion.denominator)} leads created in the selected period.</p>
              <span>{leads.conversion.denominator === 0 ? 'No leads in the selected period; rate is not available.' : 'Conversion = leads currently marked converted ÷ all leads created in period.'}</span>
            </div>
          )}
        </ChartPanel>

        <ChartPanel title="Campaign summary" note="Current status and entered budget values across all campaigns">
          {loading ? <div className="chart-empty" role="status">Loading campaign summaries…</div> : error ? <EmptyChart message="Campaign summaries are unavailable." /> : <CampaignSummary campaigns={campaigns} />}
        </ChartPanel>

        <ChartPanel title="Recent activity" note={`Latest recorded audit events from ${dashboard?.range.from || range.from} to ${dashboard?.range.to || range.to}`}>
          {loading ? <div className="chart-empty" role="status">Loading activity…</div> : error ? <EmptyChart message="Recent activity is unavailable." /> : <RecentActivity activity={dashboard.recentActivity} />}
        </ChartPanel>

        <section className="panel quick-links-panel">
          <div className="panel-heading"><div><h2>Keep things moving</h2><p>Go straight to the work you need.</p></div></div>
          <div className="quick-links">
            {[
              ['/companies', 'Companies', 'Manage accounts', Building2],
              ['/contacts', 'Contacts', 'Manage relationships', Users],
              ['/leads', 'Lead list', 'Create and edit leads', Activity],
              ['/pipeline', 'Lead pipeline', 'Move leads through stages', Activity],
              ['/campaigns', 'Campaigns', 'Manage outreach plans', Megaphone],
            ].map(([path, title, detail, Icon]) => (
              <Link className="quick-link" to={path} key={path}>
                <span className="quick-link-icon"><Icon size={17} /></span>
                <span><strong>{title}</strong><small>{detail}</small></span>
                <ArrowRight size={16} className="quick-arrow" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
