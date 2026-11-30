import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { formatDateTime, rupees, routeWords, ratingText, seatsText } from '../utils/format.js';

// One post in the feed, like a tweet. The whole card links to the ride's page.
export default function RideCard({ ride }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const mine = ride.driver._id === user._id;

  return (
    <article className="ride-card">
      <header className="ride-card-head">
        <strong>{ride.driver.name}</strong>
        <span className="muted small">{ratingText(ride.driver)}</span>
        {ride.womenOnly && <span className="badge women">Women only</span>}
      </header>

      <Link to={`/rides/${ride._id}`} className="ride-card-route">
        {routeWords(ride)}
      </Link>

      <p className="muted small">
        {formatDateTime(ride.departureTime)} · {seatsText(ride.seatsAvailable)} left · {rupees(ride.pricePerSeat)} per seat
        {ride.pricing?.distanceKm ? ` · ${ride.pricing.distanceKm} km` : ''}
      </p>

      {/* The note is user-written text. React puts {ride.note} on the page as
          plain text (any < or > is shown, never run as HTML), so it is safe. */}
      {ride.note && <p className="ride-note">{ride.note}</p>}

      <footer className="ride-card-foot">
        {mine ? (
          <span className="badge yours">Yours</span>
        ) : (
          <button type="button" className="small" onClick={() => navigate(`/rides/${ride._id}`)}>
            Request seat
          </button>
        )}
      </footer>
    </article>
  );
}
