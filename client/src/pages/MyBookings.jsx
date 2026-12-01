import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { BOOKING_STATUS_LABELS, STATUS_LABELS } from '../constants.js';
import { formatDateTime, ratingText, routeWords, seatsText } from '../utils/format.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';
import { useUnreadCounts } from '../hooks/useUnreadCounts.js';
import ChatWindow from '../components/ChatWindow.jsx';
import ChatButton from '../components/ChatButton.jsx';
import RideTicket from '../components/RideTicket.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { CardSkeletons } from '../components/Skeleton.jsx';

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
    <section className="page">
      <div className="title-row">
        <h1>My bookings</h1>
        <Link to="/search" className="button secondary">Search on map</Link>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {bookings === null && !error && <CardSkeletons />}
      {bookings?.length === 0 && (
        <EmptyState
          title="No bookings yet"
          action={
            <div className="button-row">
              <Link to="/" className="button">Browse the feed</Link>
              <Link to="/search" className="button secondary">Search the map</Link>
            </div>
          }
        >
          Find a ride going your way and request a seat. Your requests show up here.
        </EmptyState>
      )}

      <ul className="ride-list">
        {bookings?.map((b) => (
          <li key={b._id} className="ride-item">
            {/* Your own part of the ride: your pickup and drop, and your fare. */}
            <RideTicket
              href={`/rides/${b.ride._id}`}
              from={b.pickup.label}
              to={b.drop.label}
              amount={b.fare}
              amountLabel={`your fare, ${seatsText(b.seats)}`}
              footer={
                <div className="ride-card-foot">
                  <span className="who">
                    {b.ride.driver.name} <span className="muted small">{ratingText(b.ride.driver)}</span>
                  </span>
                  <span className="muted small">Pay the driver directly</span>
                </div>
              }
            >
              <span className={`badge ${b.status}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
              <span>{formatDateTime(b.ride.departureTime)}</span>
              <span>{b.distanceKm} km</span>
              <span className="muted">on {routeWords(b.ride)}</span>
              {b.ride.status !== 'scheduled' && (
                <span className={`badge ${b.ride.status}`}>Ride {STATUS_LABELS[b.ride.status].toLowerCase()}</span>
              )}
            </RideTicket>
            <div className="ride-item-actions">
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
