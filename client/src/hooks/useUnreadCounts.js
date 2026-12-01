import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';

// Unread chat messages per booking: { <bookingId>: n }, for the badges on
// My bookings and My rides. Re-fetched after a reconnect, and whenever the
// server says one of my chats got a new message ('chat:unread').
// Also returns totals: asRider (navbar "My bookings"), asDriver ("My rides").
export function useUnreadCounts() {
  const { connectCount } = useSocket();
  const [counts, setCounts] = useState({});
  const [totals, setTotals] = useState({ asRider: 0, asDriver: 0 });

  const refresh = useCallback(() => {
    apiGet('/api/bookings/unread')
      .then((d) => {
        setCounts(d.counts);
        setTotals({ asRider: d.asRider, asDriver: d.asDriver });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, connectCount]);

  useSocketEvent('chat:unread', refresh);
  // Reading a chat (in this tab or another) changes the totals too.
  useSocketEvent('messages:read', refresh);

  return { counts, totals, refresh };
}
