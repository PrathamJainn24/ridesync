import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { BOOKING_STATUS_LABELS, STATUS_LABELS } from '../constants.js';
import { formatDateTime, ratingText, routeWords, rupees, seatsText } from '../utils/format.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';
import { useUnreadCounts } from '../hooks/useUnreadCounts.js';
import ChatWindow from '../components/ChatWindow.jsx';
import ChatButton from '../components/ChatButton.jsx';

// Seats you've requested on other people's rides.
export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');
  const { connectCount } = useSocket();
  const { counts, refresh: refreshCounts } = useUnreadCounts();
  // ?chat=<bookingId> opens that chat (notification links use this).
  const [params, setParams] = useSearchParams();
  const chatId = params.get('chat');

  const load = () =>
    apiGet('/api/bookings/mine')
      .then((d) => setBookings(d.bookings))
      .catch((err) => setError(err.message));

  // Load on open and after every reconnect (to catch up on missed changes).
  useEffect(() => {
    load();
  }, [connectCount]);

  // A notification means something changed (accepted, declined, cancelled):
  // reload so the statuses on this page are current.
  useSocketEvent('notification:new', load);

  async function cancel(b) {
    const text = b.status === 'accepted' ? 'Cancel this booking? Your seat goes back to the driver.' : 'Withdraw this request?';
    if (!window.confirm(text)) return;
    setError('');
    try {
      await apiPatch(`/api/bookings/${b._id}/cancel`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card wide">
      <div className="title-row">
        <h1>My bookings</h1>
        <Link to="/search" className="button secondary">Search on map</Link>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {bookings === null && !error && <p className="muted">Loading…</p>}
      {bookings?.length === 0 && (
        <p className="muted">
          No bookings yet. Find a ride on the <Link to="/">feed</Link> or <Link to="/search">search on the map</Link>.
        </p>
      )}

      <ul className="ride-list">
        {bookings?.map((b) => (
          <li key={b._id} className="ride-item">
            <div className="ride-top">
              <Link to={`/rides/${b.ride._id}`}><strong>{routeWords(b.ride)}</strong></Link>
              <span className={`badge ${b.status}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
            </div>
            <p className="muted">
              {formatDateTime(b.ride.departureTime)} · driver {b.ride.driver.name} ({ratingText(b.ride.driver)})
              {b.ride.status !== 'scheduled' && ` · ride ${STATUS_LABELS[b.ride.status].toLowerCase()}`}
            </p>
            <p>
              You: {b.pickup.label} → {b.drop.label} · {seatsText(b.seats)} · {b.distanceKm} km ·{' '}
              <strong>{rupees(b.fare)}</strong> <span className="muted small">(pay the driver directly)</span>
            </p>
            <div className="button-row">
              {/* After the ride: rate the driver and see the cost summary. */}
              {b.status === 'accepted' && b.ride.status === 'completed' && (
                <Link to={`/rides/${b.ride._id}/rate`} className="button small">Rate driver &amp; cost summary</Link>
              )}
              {/* Live tracking: for accepted bookings on rides that haven't finished. */}
              {b.status === 'accepted' && ['scheduled', 'active'].includes(b.ride.status) && (
                <Link to={`/bookings/${b._id}/live`} className={`button small ${b.ride.status === 'active' ? '' : 'secondary'}`}>
                  {b.ride.status === 'active' ? 'Track live' : 'Live page'}
                </Link>
              )}
              <ChatButton unread={counts[b._id]} onClick={() => setParams({ chat: b._id })} />
              {(b.status === 'pending' || b.status === 'accepted') && (
                <button type="button" className="secondary small" onClick={() => cancel(b)}>
                  {b.status === 'pending' ? 'Withdraw request' : 'Cancel booking'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {chatId && (
        <ChatWindow
          key={chatId}
          bookingId={chatId}
          onRead={refreshCounts}
          onClose={() => {
            setParams({});
            refreshCounts();
          }}
        />
      )}
    </section>
  );
}
