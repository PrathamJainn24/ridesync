import { useMemo, useState } from 'react';
import { STOP_TYPE_LABELS } from '../constants.js';

// Lets the user find a stop by typing, filtering by type, and browsing by area.
// props:
//   stops        all approved stops (from GET /api/stops)
//   selectedIds  ids already in the route (shown as "added")
//   onSelect     called with a stop when the user clicks it
export default function StopPicker({ stops, selectedIds = [], onSelect }) {
  const [query, setQuery] = useState('');
  const [types, setTypes] = useState([]); // empty = all types

  function toggleType(type) {
    setTypes((t) => (t.includes(type) ? t.filter((x) => x !== type) : [...t, type]));
  }

  // useMemo: only recompute the filtered groups when the inputs change.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    // A stop matches if the search text is inside its name, its area, or any
    // alias (so "NIH" finds New International Hostel).
    const textMatches = (s) =>
      q === '' ||
      [s.name, s.area, ...(s.aliases ?? [])].some((text) => text.toLowerCase().includes(q));
    const matches = stops.filter((s) => (types.length === 0 || types.includes(s.type)) && textMatches(s));
    // Group into { "Manipal": [...], "Udupi": [...] }
    const byArea = {};
    for (const s of matches) (byArea[s.area] ??= []).push(s);
    return Object.entries(byArea).sort(([a], [b]) => a.localeCompare(b));
  }, [stops, query, types]);

  return (
    <div className="stop-picker">
      <input
        type="search"
        placeholder="Search stops, e.g. Tiger, NIH, MIT Gate"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search stops"
      />

      <div className="chips" role="group" aria-label="Filter by type">
        {Object.entries(STOP_TYPE_LABELS).map(([type, label]) => (
          <button
            key={type}
            type="button"
            className={`chip ${types.includes(type) ? 'selected' : ''}`}
            aria-pressed={types.includes(type)}
            onClick={() => toggleType(type)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="stop-groups">
        {groups.length === 0 && <p className="muted">No places match. Try another name, or click the map to drop a pin.</p>}
        {groups.map(([area, areaStops]) => (
          <div key={area}>
            <h3 className="group-title">{area}</h3>
            <ul className="stop-list">
              {areaStops.map((s) => {
                const added = selectedIds.includes(s._id);
                return (
                  <li key={s._id}>
                    <button type="button" className="stop-option" disabled={added} onClick={() => onSelect(s)}>
                      <span>
                        {s.name}
                        {s.aliases?.length > 0 && <span className="muted small"> ({s.aliases.join(', ')})</span>}
                      </span>
                      <span className="muted small">{added ? 'Added' : STOP_TYPE_LABELS[s.type]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
