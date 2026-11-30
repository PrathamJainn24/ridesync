import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { FEED_TABS } from '../constants.js';
import RideCard from '../components/RideCard.jsx';

// The home page: ride offers as a feed, in tabs, soonest first.
export default function Feed() {
  const { user } = useAuth();
  const [section, setSection] = useState('all');
  const [rides, setRides] = useState(null); // null = loading the first page
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  // The server hides women-only rides from others anyway; this just hides the tab.
  const tabs = FEED_TABS.filter(([key]) => key !== 'women' || user.gender === 'female');

  // First page whenever the tab changes.
  useEffect(() => {
    let ignore = false; // a reply for a tab we've already left is thrown away
    setRides(null);
    setError('');
    apiGet(`/api/rides/feed?section=${section}`)
      .then((data) => {
        if (ignore) return;
        setRides(data.rides);
        setNextCursor(data.nextCursor);
      })
      .catch((err) => !ignore && setError(err.message));
    return () => {
      ignore = true;
    };
  }, [section]);

  // "Load more": the next page starts after the last post we have.
  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await apiGet(`/api/rides/feed?section=${section}&cursor=${encodeURIComponent(nextCursor)}`);
      setRides((list) => [...list, ...data.rides]);
      setNextCursor(data.nextCursor);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="feed">
      <div className="title-row">
        <h1>Rides</h1>
        <div className="button-row">
          <Link to="/search" className="button secondary">Search on map</Link>
          <Link to="/rides/new" className="button">+ Post</Link>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            className={`tab ${section === key ? 'selected' : ''}`}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="alert error">{error}</p>}
      {rides === null && !error && <p className="muted">Loading…</p>}
      {rides?.length === 0 && (
        <p className="muted">
          No rides here yet. <Link to="/rides/new">Post one</Link>, or <Link to="/search">search on the map</Link>.
        </p>
      )}

      <div className="ride-cards">
        {rides?.map((ride) => (
          <RideCard key={ride._id} ride={ride} />
        ))}
      </div>

      {nextCursor && (
        <button type="button" className="secondary load-more" onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </section>
  );
}
