import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getApiError } from '../api/errors.js';
import notificationsApi from '../api/notifications.js';

const PAGE_SIZE = 20;

function entityPath(notification) {
  const resource = notification.entityType === 'Lead' ? 'leads' : notification.entityType === 'Campaign' ? 'campaigns' : null;
  return resource && notification.entityId ? `/${resource}/${notification.entityId}` : null;
}

function emitNotificationsChanged() {
  window.dispatchEvent(new Event('marketpulse:notifications-changed'));
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [unreadCount, setUnreadCount] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [listResponse, countResponse] = await Promise.all([
        notificationsApi.list({ page, limit: PAGE_SIZE }),
        notificationsApi.unreadCount(),
      ]);
      setNotifications(listResponse.data);
      setPagination(listResponse.pagination);
      setUnreadCount(countResponse.data.unreadCount);
    } catch (requestError) {
      setError(getApiError(requestError).message);
      setNotifications([]);
      setUnreadCount(null);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { loadNotifications(); }, [loadNotifications]);

  const markRead = async (notification) => {
    if (notification.isRead || working) return;
    setWorking(notification.id);
    setError('');
    try {
      const response = await notificationsApi.markRead(notification.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? response.data : item));
      setUnreadCount((current) => Math.max(0, current - 1));
      emitNotificationsChanged();
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorking('');
    }
  };

  const markAllRead = async () => {
    setWorking('all');
    setError('');
    try {
      await notificationsApi.markAllRead();
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => item.isRead ? item : ({ ...item, isRead: true, readAt })));
      setUnreadCount(0);
      emitNotificationsChanged();
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorking('');
    }
  };

  const removeNotification = async (notification) => {
    if (working) return;
    if (!window.confirm(`Delete “${notification.title}”? This action cannot be undone.`)) return;
    setWorking(notification.id);
    setError('');
    try {
      await notificationsApi.remove(notification.id);
      setNotifications((current) => current.filter((item) => item.id !== notification.id));
      setPagination((current) => ({ ...current, total: Math.max(0, current.total - 1) }));
      if (!notification.isRead) setUnreadCount((current) => Math.max(0, current - 1));
      emitNotificationsChanged();
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setWorking('');
    }
  };

  const totalPages = Math.max(1, pagination.totalPages || 0);

  return (
    <div className="page-stack notifications-page">
      <section className="page-heading-row">
        <div><span className="eyebrow">WORKSPACE UPDATES</span><h1>Notifications</h1><p>Your personal feed of lead assignments and lead or campaign status changes.</p></div>
        <div className="notification-heading-actions"><span className="notification-unread-count">{unreadCount ?? '—'} unread</span><button className="button button-secondary" onClick={markAllRead} disabled={loading || working === 'all' || unreadCount == null || unreadCount === 0}><CheckCheck size={15} /> Mark all read</button></div>
      </section>

      {error && <div className="notice notice-error" role="alert"><span>{error}</span><button className="button button-quiet" onClick={loadNotifications}><RefreshCw size={15} /> Retry</button></div>}

      <section className="panel notification-panel" aria-label="Your notifications">
        {loading && <div className="notification-state" role="status">Loading notifications…</div>}
        {!loading && !error && notifications.length === 0 && <div className="notification-state"><Bell size={24} /><strong>No notifications yet</strong><span>Lead assignments and lead or campaign status changes will appear here.</span></div>}
        {!loading && notifications.length > 0 && <div className="notification-list">
          {notifications.map((notification) => {
            const to = entityPath(notification);
            const content = <>
              <span className="notification-indicator" aria-hidden="true">{!notification.isRead && <i />}</span>
              <span className="notification-copy"><strong>{notification.title}</strong><span>{notification.message}</span><time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time></span>
            </>;
            return <article className={`notification-item${notification.isRead ? ' notification-read' : ' notification-unread'}`} aria-label={`${notification.isRead ? 'Read' : 'Unread'} notification: ${notification.title}`} key={notification.id}>
              {to ? <Link className="notification-content" to={to} onClick={() => markRead(notification)}>{content}</Link> : <div className="notification-content">{content}</div>}
              <div className="notification-item-actions">
                {!notification.isRead && <button className="button button-quiet button-small" onClick={() => markRead(notification)} disabled={Boolean(working)} aria-label={`Mark ${notification.title} as read`}>Mark read</button>}
                {to && <Link className="notification-open-link" to={to}>Open</Link>}
                <button className="notification-delete" onClick={() => removeNotification(notification)} disabled={Boolean(working)} aria-label={`Delete ${notification.title}`} title="Delete notification"><Trash2 size={15} /></button>
              </div>
            </article>;
          })}
        </div>}
        <div className="pagination-bar"><span>{error ? 'Notification total unavailable' : `${pagination.total} notifications · Page ${pagination.page || page} of ${totalPages}`}</span><div><button className="button button-secondary button-small" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button><button className="button button-secondary button-small" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= totalPages}>Next</button></div></div>
      </section>
    </div>
  );
}
