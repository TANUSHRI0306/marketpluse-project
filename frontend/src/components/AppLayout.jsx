import { useCallback, useEffect, useState } from 'react';
import { Activity, AlarmClock, Building2, Columns3, FileSpreadsheet, LayoutDashboard, Megaphone, Settings, ShieldCheck, Users, UserRoundSearch } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import apiClient from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { resourceConfigs } from '../config/resources.js';
import GlobalSearch from './GlobalSearch.jsx';
import NotificationBell from './NotificationBell.jsx';

const navigation = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/companies', label: 'Companies', icon: Building2 },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/leads', label: 'Leads', icon: UserRoundSearch },
  { to: '/pipeline', label: 'Lead pipeline', icon: Columns3 },
  { to: '/follow-ups', label: 'Follow-ups', icon: AlarmClock },
  { to: '/data-transfer', label: 'CSV import / export', icon: FileSpreadsheet },
  { to: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/settings', label: 'Account settings', icon: Settings },
  { to: '/admin/users', label: 'User management', icon: ShieldCheck, adminOnly: true },
  { to: '/admin/activity', label: 'Activity log', icon: Activity, adminOnly: true },
];

export default function AppLayout() {
  const location = useLocation();
  const { user, signOut } = useAuth();
  const [databaseStatus, setDatabaseStatus] = useState('checking');

  const checkHealth = useCallback(async () => {
    try {
      const response = await apiClient.get('/health', { validateStatus: () => true });
      setDatabaseStatus(response.data?.database?.status || (response.status === 200 ? 'connected' : 'unavailable'));
    } catch {
      setDatabaseStatus('offline');
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const timer = window.setInterval(checkHealth, 30000);
    return () => window.clearInterval(timer);
  }, [checkHealth]);

  const currentPath = location.pathname.split('/')[1];
  const currentTitle = currentPath === 'settings'
    ? 'Account settings'
    : currentPath === 'pipeline'
      ? 'Lead pipeline'
      : currentPath === 'follow-ups'
        ? 'Follow-ups'
      : currentPath === 'data-transfer'
        ? 'CSV import / export'
      : currentPath === 'notifications'
        ? 'Notifications'
        : currentPath === 'admin'
          ? location.pathname.includes('/activity') ? 'Activity log' : 'User management'
          : currentPath && resourceConfigs[currentPath]
            ? resourceConfigs[currentPath].label
            : 'Overview';
  const statusText = databaseStatus === 'connected'
    ? 'Database connected'
    : databaseStatus === 'checking'
      ? 'Checking connection'
      : databaseStatus === 'offline'
        ? 'API offline'
        : 'Database unavailable';
  const initials = user?.name?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'MP';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand-lockup">
          <span className="brand-mark"><Activity size={21} strokeWidth={2.6} /></span>
          <span><strong>MarketPulse</strong><small>REVENUE WORKSPACE</small></span>
        </NavLink>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.filter((item) => !item.adminOnly || user?.role === 'admin').map(({ to, label, icon: Icon, end }) => (
            <NavLink to={to} end={end} key={to} className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}>
              <Icon size={18} strokeWidth={1.9} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className={`connection-card connection-${databaseStatus}`}>
            <span className="connection-dot" />
            <div><strong>{statusText}</strong><small>{databaseStatus === 'connected' ? 'Live data is available' : 'Check backend and Atlas setup'}</small></div>
          </div>
          <div className="profile-row"><span className="profile-avatar">{initials}</span><span className="profile-details"><strong>{user?.name}</strong><small>{user?.email}</small></span></div>
        </div>
      </aside>

      <div className="content-shell">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><b>/</b><strong>{currentTitle}</strong></div>
          <div className="topbar-actions"><GlobalSearch /><NotificationBell /><span className="today-label">Sales &amp; marketing intelligence</span><span className="topbar-avatar">{initials}</span><button className="button button-quiet topbar-signout" onClick={signOut}>Sign out</button></div>
        </header>
        <main className="main-content"><Outlet /></main>
        <footer className="app-footer"><span>MarketPulse workspace</span><span>Sales and marketing intelligence</span></footer>
      </div>
    </div>
  );
}
