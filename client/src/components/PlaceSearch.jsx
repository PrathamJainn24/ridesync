import { useState } from 'react';
import { apiGet } from '../api/client.js';

// Search for a place by name through our server (which calls Nominatim).
// It only searches when you press Enter or click Search, never on every
// keystroke: Nominatim allows 1 request per second for the whole app.
export default function PlaceSearch({ onChoose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null); // null = haven't searched yet
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);

  async function search() {
    if (query.trim().length < 3) {
      setError('Type at least 3 characters.');
      return;
    }
    setSearching(true);
    setError('');
    try {
      const data = await apiGet(`/api/geocode/search?q=${encodeURIComponent(query.trim())}`);
      setResults(data.results);
    } catch (err) {
      setError(err.message);
      setResults(null);
    } finally {
      setSearching(false);
    }
  }

  // This box sits inside the stop form, where Enter would normally submit
  // the whole form. Here Enter means "search" instead.
  function onKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      search();
    }
  }

  return (
    <div className="place-search">
      <div className="search-row">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search a place, e.g. Manipal Lake"
          aria-label="Search for a place"
        />
        <button type="button" className="secondary" onClick={search} disabled={searching}>
          {searching ? 'Searching…' : 'Search'}
        </button>
      </div>
      {error && <span className="field-error">{error}</span>}
      {results?.length === 0 && <p className="muted small">No places found. Try another name, or click the map.</p>}
      {results?.length > 0 && (
        <ul className="place-results">
          {results.map((r) => (
            <li key={r.osm}>
              <button
                type="button"
                className="stop-option"
                onClick={() => {
                  onChoose(r);
                  setResults(null);
                }}
              >
                <span>{r.name}</span>
                <span className="muted small">{r.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
