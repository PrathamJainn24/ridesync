import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { STATUS_LABELS, BOOKING_STATUS_LABELS } from '../constants.js';
import { formatDateTime, ratingText, routeWords, rupees, seatsText } from '../utils/format.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';
import { useUnreadCounts } from '../hooks/useUnreadCounts.js';
import ChatWindow from '../components/ChatWindow.jsx';
import ChatButton from '../components/ChatButton.jsx';
import RideTicket from '../components/RideTicket.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { CardSkeletons } from '../components/Skeleton.jsx';

// Rides you've posted, each with the seat requests on it.
export default function MyRides() {
  const [rides, setRides] = useState(null); // null = still loading
  const [bookings, setBookings] = useState([]); // requests on my rides
  const [templates, setTemplates] = useState([]); // my repeating rides (not stopped)
  const [status, setStatus] = useState(''); // '' = all statuses
  const [error, setError] = useState('');
  const { connectCount } = useSocket();
  const { counts, refresh: refreshCounts } = useUnreadCounts();
  // ?chat=<bookingId> opens that chat (notification links use this).
  const [params, setParams] = useSearchParams();
  const chatId = params.get('chat');

  async function load() {
    try {
      const [r, b, t] = await Promise.all([
        apiGet(`/api/rides/mine${status ? `?status=${status}` : ''}`),
        apiGet('/api/bookings/incoming'),
        apiGet('/api/recurring'),
      ]);
      setRides(r.rides);
      setBookings(b.bookings);
      setTemplates(t.templates.filter((x) => x.status !== 'stopped'));
    } catch (err) {
      setError(err.message);
    }
  }

  // Show "Loading…" only when the filter changes.
  useEffect(() => {
    setRides(null);
    setError('');
  }, [status]);

  // Load when the filter changes, and quietly again after every reconnect
  // (to catch up on requests or cancellations missed while offline).
  useEffect(() => {
    load();
    // load uses status, which is a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, connectCount]);

  // A notification means a request came in or something was cancelled.
  useSocketEvent('notification:new', load);

  // Run an action, then reload, so seats and statuses match the server.
  async function act(action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="page">
      <div className="title-row">
        <h1>My rides</h1>
        <Link to="/rides/new" className="button">Post a ride</Link>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}

      {templates.length > 0 && (
        <div className="templates">
          <h2>Repeating rides</h2>
          <ul>
            {templates.map((t) => (
              <li key={t._id}>
                <Link to={`/recurring/${t._id}`}>{routeWords(t)}</Link>{' '}
                <span className="muted small">
                  at {t.timeOfDay} until {t.endDate}
                  {t.status === 'paused' && ' · paused'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <label className="inline">
        Show
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All rides</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>

      {rides === null && !error && <CardSkeletons />}
      {rides?.length === 0 && (
        <EmptyState
          title={status ? `No ${STATUS_LABELS[status].toLowerCase()} rides` : 'You haven’t offered a ride yet'}
          action={<Link to="/rides/new" className="button">Post a ride</Link>}
        >
          {status ? 'Try another filter, or post a new ride.' : 'Post one and it appears on the feed for everyone heading your way.'}
        </EmptyState>
      )}

      <ul className="ride-list">
        {rides?.map((ride) => {
          const requests = bookings.filter((b) => b.ride._id === ride._id);
          return (
            <li key={ride._id} className="ride-item">
              <RideTicket
                href={`/rides/${ride._id}`}
                from={ride.origin.label}
                to={ride.destination.label}
                amount={ride.pricePerSeat}
                note={ride.note}
              >
                <span className={`badge ${ride.status}`}>{STATUS_LABELS[ride.status]}</span>
                <span>{formatDateTime(ride.departureTime)}</span>
                <span className="badge seats">
                  {ride.seatsAvailable}/{ride.seatsTotal} seats free
                </span>
                {ride.pricing?.distanceKm ? <span>{ride.pricing.distanceKm} km</span> : null}
                {ride.womenOnly && <span className="badge women">Women only</span>}
              </RideTicket>

              <div className="ride-item-actions">
                <div className="button-row">
                  {ride.template && (
                    <Link to={`/recurring/${ride.template}`} className="button small secondary">Repeats</Link>
                  )}
                  {ride.status === 'completed' && requests.some((b) => b.status === 'accepted') && (
                    <Link to={`/rides/${ride._id}/rate`} className="button small">Rate riders &amp; cost summary</Link>
                  )}
                </div>

                {requests.length > 0 && (
                  <div className="requests">
                    <h3>Requests</h3>
                    <ul>
                      {requests.map((b) => (
                        <li key={b._id}>
                          <div>
                            <strong>{b.rider.name}</strong> <span className="muted small">{ratingText(b.rider)}</span>
                            <div className="small">
                              {b.pickup.label} → {b.drop.label} · {seatsText(b.seats)} · {b.distanceKm} km ·{' '}
                              {rupees(b.fare)}
                            </div>
                            <span className={`badge ${b.status}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
                          </div>
                          <div className="button-row">
                            <ChatButton unread={counts[b._id]} onClick={() => setParams({ chat: b._id })} />
                            {b.status === 'pending' && (
                              <>
                                <button type="button" className="small" onClick={() => act(() => apiPatch(`/api/bookings/${b._id}/accept`))}>
                                  Accept
                                </button>
                                <button type="button" className="secondary small" onClick={() => act(() => apiPatch(`/api/bookings/${b._id}/decline`))}>
                                  Decline
                                </button>
                              </>
                            )}
                            {b.status === 'accepted' && (
                              <button
                                type="button"
                                className="secondary small"
                                onClick={() => act(() => apiPatch(`/api/bookings/${b._id}/cancel`), `Cancel ${b.rider.name}'s booking? Their seats become free again.`)}
                              >
                                Cancel booking
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {ride.status === 'scheduled' && (
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() => act(() => apiPatch(`/api/rides/${ride._id}/cancel`), 'Cancel this ride? All its bookings will be cancelled too.')}
                  >
                    Cancel ride
                  </button>
                )}
              </div>
            </li>
          );
        })}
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
