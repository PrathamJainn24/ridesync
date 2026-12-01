import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiGet, apiPost } from '../api/client.js';
import { formatDateTime, ratingText } from '../utils/format.js';
import StarRating from '../components/StarRating.jsx';
import RideSummary from '../components/RideSummary.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';

const COMMENT_MAX = 200;

// After a completed ride: rate the other side, and see the cost summary.
// Riders rate the driver; the driver rates each accepted rider.
export default function RateRide() {
  const { id } = useParams();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    apiGet(`/api/ratings/ride/${id}`)
      .then(setInfo)
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error) return <p className="alert error">{error}</p>;
  if (!info) return <PageSkeleton />;

  const { ride, people, closedReason, deadline } = info;

  return (
    <section className="card wide">
      <h1>
        {ride.origin.label} → {ride.destination.label}
      </h1>
      <p className="muted">{formatDateTime(ride.departureTime)}</p>

      {/* Only when there is someone to rate (or a rating you gave to see):
          a ride with no accepted riders has no ratings section at all. */}
      {people.length > 0 && (
        <>
          <h2>Ratings</h2>
          {closedReason && <p className="alert warn">{closedReason}.</p>}
          {!closedReason && deadline && (
            <p className="muted small">
              You can rate until {formatDateTime(deadline)}. Ratings can't be changed once sent. Scores are public;
              comments are only shown to the person you rate.
            </p>
          )}
          <ul className="rate-list">
            {people.map((p) => (
              <li key={p.user._id}>
                <RatePerson rideId={ride._id} person={p} disabled={Boolean(closedReason)} onRated={load} />
              </li>
            ))}
          </ul>
        </>
      )}

      <RideSummary rideId={ride._id} />

      <p>
        <Link to={`/rides/${ride._id}`}>Ride page</Link>
      </p>
    </section>
  );
}

// One person: either what you gave them, or the form to rate them.
function RatePerson({ rideId, person, disabled, onRated }) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const who = person.role === 'driver' ? 'Driver' : 'Rider';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiPost('/api/ratings', { ride: rideId, rated: person.user._id, score, comment });
      onRated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rate-person">
      <p>
        <strong>{person.user.name}</strong> <span className="muted small">{who} · {ratingText(person.user)}</span>
      </p>
      {person.myRating ? (
        <p>
          You gave <StarRating value={person.myRating.score} />
          {person.myRating.comment && <span className="muted"> “{person.myRating.comment}”</span>}
        </p>
      ) : disabled ? (
        <p className="muted small">Not rated.</p>
      ) : (
        <form onSubmit={submit} noValidate>
          <StarRating value={score} onChange={setScore} />
          <label>
            Comment (optional, only {person.user.name} will see it)
            <input value={comment} maxLength={COMMENT_MAX} onChange={(e) => setComment(e.target.value)} />
          </label>
          {error && <p className="alert error" role="alert">{error}</p>}
          <button type="submit" className="small" disabled={busy || score === 0}>
            {busy ? 'Sending…' : `Rate ${person.user.name}`}
          </button>
        </form>
      )}
    </div>
  );
}
