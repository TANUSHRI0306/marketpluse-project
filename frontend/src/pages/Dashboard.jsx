import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Megaphone, RefreshCw, Users } from 'lucide-react';
import {
  Bar,
  BarChart as RechartsBarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart as RechartsPieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import apiServices from '../api/services.js';
import { getApiError } from '../api/errors.js';

const chartColors = ['#5267e8', '#12a987', '#f4a340', '#de6f89', '#7a63d2', '#43a3bd'];

function summarize(records, key) {
  const totals = new Map();
  records.forEach((record) => {
    const label = record[key] || 'Not specified';
    totals.set(label, (totals.get(label) || 0) + 1);
  });
  return [...totals.entries()].map(([name, value]) => ({ name, value }));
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
    <section className="panel chart-panel">
      <div className="panel-heading">
        <div><h2>{title}</h2><p>{note}</p></div>
      </div>
      {children}
    </section>
  );
}

function EmptyChart({ message }) {
  return <div className="chart-empty"><Activity size={22} /><span>{message}</span></div>;
}

export default function Dashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [companies, contacts, leads, campaigns, activeCampaigns] = await Promise.all([
        apiServices.companies.list({ page: 1, limit: 100 }),
        apiServices.contacts.list({ page: 1, limit: 1 }),
        apiServices.leads.list({ page: 1, limit: 100 }),
        apiServices.campaigns.list({ page: 1, limit: 100 }),
        apiServices.campaigns.list({ page: 1, limit: 1, status: 'active' }),
      ]);
      setDashboard({ companies, contacts, leads, campaigns, activeCampaigns });
    } catch (requestError) {
      setError(getApiError(requestError).message);
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard, reloadKey]);

  const leadStatuses = dashboard ? summarize(dashboard.leads.data, 'status') : [];
  const companyIndustries = dashboard ? summarize(dashboard.companies.data, 'industry') : [];
  const campaignTypes = dashboard
    ? [...dashboard.campaigns.data.reduce((totals, campaign) => {
      const type = campaign.type || 'Not specified';
      totals.set(type, (totals.get(type) || 0) + (Number(campaign.budget) || 0));
      return totals;
    }, new Map())].map(([name, budget]) => ({ name, budget }))
    : [];

  return (
    <div className="page-stack">
      <section className="welcome-banner">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h1>Good work starts with a clear pulse.</h1>
          <p>Here’s what’s happening across your companies, contacts, leads, and campaigns.</p>
        </div>
        <div className="welcome-mark"><Activity size={30} /></div>
      </section>

      {error && (
        <div className="notice notice-error" role="alert">
          <span>{error}</span>
          <button className="button button-quiet" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={15} /> Retry</button>
        </div>
      )}

      <section className="metric-grid" aria-label="Workspace totals">
        <MetricCard label="Companies" value={loading ? '—' : dashboard?.companies.pagination.total ?? '—'} detail="Accounts in your workspace" icon={Building2} tone="blue" />
        <MetricCard label="Contacts" value={loading ? '—' : dashboard?.contacts.pagination.total ?? '—'} detail="People in your network" icon={Users} tone="teal" />
        <MetricCard label="Leads" value={loading ? '—' : dashboard?.leads.pagination.total ?? '—'} detail="Across all lead statuses" icon={Activity} tone="amber" />
        <MetricCard label="Active campaigns" value={loading ? '—' : dashboard?.activeCampaigns.pagination.total ?? '—'} detail="Currently running" icon={Megaphone} tone="rose" />
      </section>

      <div className="chart-grid">
        <ChartPanel title="Lead pipeline" note="Status across the latest 100 leads">
          {loading ? <div className="chart-empty">Loading lead data…</div> : error ? <EmptyChart message="Lead data is unavailable." /> : leadStatuses.length === 0 ? <EmptyChart message="No leads yet. Add a lead to see your pipeline." /> : (
            <div className="chart-content">
              <div className="donut-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <RechartsPieChart>
                    <Pie data={leadStatuses} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={4} stroke="none">
                      {leadStatuses.map((item, index) => <Cell key={item.name} fill={chartColors[index % chartColors.length]} />)}
                    </Pie>
                    <Tooltip />
                  </RechartsPieChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend">
                {leadStatuses.map((item, index) => (
                  <div className="legend-row" key={item.name}>
                    <span className="legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }} />
                    <span>{item.name.replaceAll('_', ' ')}</span><strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartPanel>

        <ChartPanel title="Company mix" note="Industry across the latest 100 companies">
          {loading ? <div className="chart-empty">Loading company data…</div> : error ? <EmptyChart message="Company data is unavailable." /> : companyIndustries.length === 0 ? <EmptyChart message="No companies yet. Add an account to see your mix." /> : (
            <div className="bar-chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsBarChart data={companyIndustries} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0f6" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 11 }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" name="Companies" fill="#5267e8" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </RechartsBarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartPanel>

        <ChartPanel title="Campaign budget" note="Budget by type across the latest 100 campaigns">
          {loading ? <div className="chart-empty">Loading campaign data…</div> : error ? <EmptyChart message="Campaign data is unavailable." /> : campaignTypes.length === 0 ? <EmptyChart message="No campaigns yet. Add a campaign to see its budget." /> : (
            <div className="bar-chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsBarChart data={campaignTypes} margin={{ top: 8, right: 8, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0f6" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: '#7c8499', fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="budget" name="Budget" fill="#12a987" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </RechartsBarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartPanel>

        <section className="panel quick-links-panel">
          <div className="panel-heading"><div><h2>Keep things moving</h2><p>Go straight to the work you need.</p></div></div>
          <div className="quick-links">
            {[
              ['companies', 'Add a company', 'Build your account list', Building2],
              ['contacts', 'Add a contact', 'Grow your relationships', Users],
              ['leads', 'Review leads', 'Keep your pipeline current', Activity],
              ['campaigns', 'Plan a campaign', 'Manage your next outreach', Megaphone],
            ].map(([path, title, detail, Icon]) => (
              <Link className="quick-link" to={`/${path}`} key={path}>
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
