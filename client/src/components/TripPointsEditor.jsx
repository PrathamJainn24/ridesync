import PlaceSearch from './PlaceSearch.jsx';
import StopPicker from './StopPicker.jsx';

const NAMES = { pickup: 'Pickup', drop: 'Drop' };

// Controls for setting the pickup and drop. The map itself is drawn by the
// page; its clicks go to trip.setPoint(trip.active, ...).
// props:
//   trip     the object from useTripPoints()
//   stops    saved stops, offered as "popular places"
//   mapInfo  { serviceArea } for "use my location"
export default function TripPointsEditor({ trip, stops, mapInfo }) {
  const { points, active, setActive, setPoint, locate, swap, message } = trip;

  return (
    <div className="trip-points">
      {['pickup', 'drop'].map((kind) => (
        <div key={kind} className={`trip-point ${active === kind ? 'active' : ''}`}>
          <button
            type="button"
            className="point-select"
            onClick={() => setActive(kind)}
            aria-pressed={active === kind}
            title={`Set the ${NAMES[kind].toLowerCase()} by clicking the map`}
          >
            <span className={`dot ${kind}`} aria-hidden="true" />
            <span>
              <span className="muted small">{NAMES[kind]}</span>
              <br />
              {points[kind]?.label ?? <span className="muted">Not set</span>}
            </span>
          </button>
          <button type="button" className="link-button small" onClick={() => locate(kind, mapInfo.serviceArea)}>
            My location
          </button>
        </div>
      ))}
      <div className="button-row">
        <button type="button" className="link-button small" onClick={swap} disabled={!points.pickup && !points.drop}>
          ⇅ Swap
        </button>
        <span className="muted small">Click the map to set the {NAMES[active].toLowerCase()}.</span>
      </div>
      {message && <p className="alert error">{message}</p>}

      {/* Search and popular places set whichever point is active. */}
      <PlaceSearch onChoose={(place) => setPoint(active, { lat: place.lat, lng: place.lng, label: place.name })} />
      {stops.length > 0 && (
        <details className="popular-places">
          <summary>Popular places</summary>
          <StopPicker
            stops={stops}
            onSelect={(stop) =>
              setPoint(active, { lat: stop.location.coordinates[1], lng: stop.location.coordinates[0], label: stop.name })
            }
          />
        </details>
      )}
    </div>
  );
}

// Markers for RideMap from a trip's points.
export const tripMarkers = (points) =>
  [
    points.pickup && { ...points.pickup, label: 'Pickup', color: '#16a34a' },
    points.drop && { ...points.drop, label: 'Drop', color: '#dc2626' },
  ].filter(Boolean);
