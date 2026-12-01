import { useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';
import { formatDateTime } from '../utils/format.js';
import StarRating from './StarRating.jsx';

// On your profile: your average, and the ratings and comments people left
// about you. Only you see the comments, and they don't say who wrote them.
export default function RatingsAboutYou() {
  const [data, setData] = useState(null);

  useEffect(() => {
    apiGet('/api/ratings/received')
      .then(setData)
      .catch(() => setData({ summary: { ratingCount: 0 }, ratings: [] }));
  }, []);

  if (!data) return null;
  const { summary, ratings } = data;

  return (
    <section className="ratings-about-you">
      <h2>Ratings about you</h2>
      {summary.ratingCount === 0 ? (
        <p className="muted">No ratings yet. They appear after completed rides.</p>
      ) : (
        <p>
          <StarRating value={Math.round(summary.ratingAvg)} /> <strong>{summary.ratingAvg.toFixed(1)}</strong> from{' '}
          {summary.ratingCount} rating{summary.ratingCount > 1 ? 's' : ''} (shown to others on your rides and requests)
        </p>
      )}
      {ratings.length > 0 && (
        <>
          <p className="muted small">Comments are only visible to you, and don't show who wrote them.</p>
          <ul className="received-ratings">
            {ratings.map((r) => (
              <li key={r._id}>
                <StarRating value={r.score} /> <span className="muted small">as a {r.raterRole === 'driver' ? 'rider' : 'driver'}</span>
                {r.comment && <p className="ride-note">{r.comment}</p>}
                {r.ride && (
                  <p className="muted small">
                    {r.ride.origin.label} → {r.ride.destination.label} · {formatDateTime(r.ride.departureTime)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
