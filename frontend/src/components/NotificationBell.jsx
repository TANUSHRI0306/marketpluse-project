import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { getApiError } from '../api/errors.js';
import notificationsApi from '../api/notifications.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function NotificationBell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [unreadCount, setUnreadCount] = useState(null);
  const [error, setError] = useState('');

  const refreshCount = useCallback(async () => {
    try {
      const response = await notificationsApi.unreadCount();
      setUnreadCount(response.data.unreadCount);
      setError('');
    } catch (requestError) {
      setUnreadCount(null);
      setError(getApiError(requestError).message);
    }
  }, [user?.id]);

  useEffect(() => {
    refreshCount();
    const refreshOnFocus = () => refreshCount();
    const refreshOnNotificationChange = () => refreshCount();
    window.addEventListener('focus', refreshOnFocus);
    window.addEventListener('marketpulse:notifications-changed', refreshOnNotificationChange);
    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      window.removeEventListener('marketpulse:notifications-changed', refreshOnNotificationChange);
    };
  }, [refreshCount, pathname]);

  const label = unreadCount == null
    ? 'Notifications'
    : `Notifications, ${unreadCount} unread`;

  return (
    <Link
      to="/notifications"
      className="notification-bell"
      aria-label={error ? `Notifications unavailable: ${error}` : label}
      title={error ? 'Notification count unavailable' : label}
    >
      <Bell size={18} aria-hidden="true" />
      {unreadCount > 0 && <span className="notification-badge" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </Link>
  );
}
