import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';

// "5 min ago", "2 h ago", "3 d ago"
function timeAgo(date) {
  const mins = Math.round((Date.now() - new Date(date).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / (24 * 60))} d ago`;
}

// The bell in the navbar: unread count, and a dropdown of recent notifications.
export default function NotificationBell() {
  const navigate = useNavigate();
  const { connectCount } = useSocket();
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  // Load from the server on page load and after every reconnect, so
  // anything that arrived while we were offline shows up.
  useEffect(() => {
    apiGet('/api/notifications')
      .then((d) => {
        setItems(d.notifications);
        setUnreadCount(d.unreadCount);
      })
      .catch(() => {});
  }, [connectCount]);

  // Live: put the new one at the top (replacing it if it's an updated chat
  // notification), and take the server's unread count.
  useSocketEvent('notification:new', ({ notification, unreadCount: count }) => {
    setItems((list) => [notification, ...list.filter((n) => n._id !== notification._id)].slice(0, 20));
    setUnreadCount(count);
  });

  // Close the dropdown when clicking anywhere outside it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function openItem(n) {
    setOpen(false);
    if (!n.read) {
      setItems((list) => list.map((x) => (x._id === n._id ? { ...x, read: true } : x)));
      apiPatch(`/api/notifications/${n._id}/read`)
        .then((d) => setUnreadCount(d.unreadCount))
        .catch(() => {});
    }
    navigate(n.link);
  }

  async function markAllRead() {
    await apiPatch('/api/notifications/read-all').catch(() => {});
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }

  return (
    <div className="bell" ref={boxRef}>
      <button
        type="button"
        className="bell-button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"
          />
        </svg>
        {unreadCount > 0 && <span className="count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {open && (
        <div className="bell-menu" role="menu">
          <div className="bell-menu-head">
            <strong>Notifications</strong>
            <button type="button" className="link-button small" onClick={markAllRead} disabled={unreadCount === 0}>
              Mark all as read
            </button>
          </div>
          {items.length === 0 && (
            <p className="muted small">No notifications yet. Requests, replies and ride updates will show up here.</p>
          )}
          <ul>
            {items.map((n) => (
              <li key={n._id}>
                <button type="button" role="menuitem" className={`bell-item ${n.read ? '' : 'unread'}`} onClick={() => openItem(n)}>
                  {/* Plain text: notifications can contain chat text written by users. */}
                  <span>{n.text}</span>
                  <span className="muted small">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
