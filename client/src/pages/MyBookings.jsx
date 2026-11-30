import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { BOOKING_STATUS_LABELS, STATUS_LABELS } from '../constants.js';
import { formatDateTime, ratingText, routeWords, rupees, seatsText } from '../utils/format.js';

// Seats you've requested on other people's rides.
export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    apiGet('/api/bookings/mine')
      .then((d) => setBookings(d.bookings))
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
  }, []);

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
            {(b.status === 'pending' || b.status === 'accepted') && (
              <button type="button" className="secondary small" onClick={() => cancel(b)}>
                {b.status === 'pending' ? 'Withdraw request' : 'Cancel booking'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
