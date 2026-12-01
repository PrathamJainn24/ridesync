import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet, apiPost, fieldErrors } from '../api/client.js';
import { useTripPoints } from '../hooks/useTripPoints.js';
import { formatDateTime, ratingText, rupees, seatsText, toLocalInputValue } from '../utils/format.js';
import RideMap from '../components/RideMap.jsx';
import TripPointsEditor, { tripMarkers } from '../components/TripPointsEditor.jsx';
import RideTicket from '../components/RideTicket.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';

const HOUR = 60 * 60 * 1000;

// "Search on map": set your own pickup and drop, a time window and seats,
// and see rides whose route passes near both, in the right direction.
export default function SearchRides() {
  const [stops, setStops] = useState([]);
  const [mapInfo, setMapInfo] = useState(null);
  const trip = useTripPoints();
  const { pickup, drop } = trip.points;

  const [from, setFrom] = useState(() => toLocalInputValue(new Date()));
  const [to, setTo] = useState(() => toLocalInputValue(new Date(Date.now() + 24 * HOUR)));
  const [seats, setSeats] = useState(1);

  const [results, setResults] = useState(null); // null = not searched yet
  const [radiusM, setRadiusM] = useState(null);
  const [selected, setSelected] = useState(0); // which result is drawn on the map
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [searching, setSearching] = useState(false);
  // Per-ride request state: { [rideId]: { sending, sent, error } }
  const [requests, setRequests] = useState({});

  useEffect(() => {
    apiGet('/api/stops')
      .then((s) => {
        setStops(s.stops);
        setMapInfo({ serviceArea: s.serviceArea, centre: s.centre });
        trip.locate('pickup', s.serviceArea, { quiet: true }); // default pickup: where you are
      })
      .catch((err) => setError(err.message));
    // [] = run once, when the page opens.
  }, []);

  if (!mapInfo) return error ? <p className="alert error">{error}</p> : <PageSkeleton map />;

  async function search(e) {
    e.preventDefault();
    setSearching(true);
    setError('');
    setErrors({});
    try {
      const params = new URLSearchParams({
        pickup: `${pickup.lat},${pickup.lng}`,
        drop: `${drop.lat},${drop.lng}`,
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
        seats: String(seats),
      });
      const data = await apiGet(`/api/rides/search?${params}`);
      setResults(data.results);
      setRadiusM(data.radiusM);
      setSelected(0);
      setRequests({});
    } catch (err) {
      setError(err.message);
      setErrors(fieldErrors(err));
    } finally {
      setSearching(false);
    }
  }

  // Request straight from the results, with your own pickup and drop.
  // The server checks the match again before saving.
  async function request(ride) {
    const update = (state) => setRequests((r) => ({ ...r, [ride._id]: state }));
    update({ sending: true });
    try {
      await apiPost('/api/bookings', { ride: ride._id, pickup, drop, seats: Number(seats) });
      update({ sent: true });
    } catch (err) {
      update({ error: err.message });
    }
  }

  const shown = results?.[selected];

  return (
    <section className="search-page">
      <h1>Search on map</h1>
      <div className="map-layout">
        <div className="map-column">
          <RideMap
            mapInfo={mapInfo}
            line={shown?.ride.path.coordinates}
            highlight={shown?.trip.segment}
            markers={tripMarkers(trip.points)}
            onPick={(p) => trip.setPoint(trip.active, p)}
          />
          {shown && <p className="muted small">Green: the part of this ride you'd travel.</p>}
        </div>

        <div className="side-column">
          <form onSubmit={search} noValidate className="ride-form">
            <fieldset>
              <legend>Your trip</legend>
              <TripPointsEditor trip={trip} stops={stops} mapInfo={mapInfo} />
            </fieldset>
            <div className="row">
              <label>
                Earliest
                <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                Latest
                <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
                {errors.to && <span className="field-error">{errors.to}</span>}
              </label>
            </div>
            <label className="inline">
              Seats
              <select value={seats} onChange={(e) => setSeats(e.target.value)}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            {error && <p className="alert error" role="alert">{error}</p>}
            <button type="submit" disabled={!trip.ready || searching}>
              {searching ? 'Searching…' : 'Find rides'}
            </button>
          </form>

          {results === null && (
            <EmptyState title="Find a ride on the map">
              Set your pickup and drop (click the map, search, or use a popular place), choose a time window, then
              press Find rides.
            </EmptyState>
          )}
          {results?.length === 0 && (
            <EmptyState
              title="No matching rides"
              action={<Link to="/rides/new" className="button">Offer this ride yourself</Link>}
            >
              No rides pass within {radiusM} m of both points in that window. Try a wider time window.
            </EmptyState>
          )}

          <ul className="result-list">
            {results?.map(({ ride, trip: match }, i) => {
              const req = requests[ride._id] ?? {};
              return (
                <li key={ride._id} className={`ride-item ${i === selected ? 'selected' : ''}`}>
                  {/* The stub shows YOUR fare per seat, for your part of the route. */}
                  <RideTicket
                    href={`/rides/${ride._id}`}
                    from={ride.origin.label}
                    to={ride.destination.label}
                    amount={match.fare.farePerSeat}
                    amountLabel="per seat, your part"
                    footer={
                      <div className="ride-card-foot">
                        <span className="who">
                          {ride.driver.name} <span className="muted small">{ratingText(ride.driver)}</span>
                        </span>
                      </div>
                    }
                  >
                    <span>{formatDateTime(ride.departureTime)}</span>
                    <span className="badge seats">{seatsText(ride.seatsAvailable)} left</span>
                    <span>
                      Your part {match.segmentKm} km, {rupees(match.fare.fare)} in total
                    </span>
                    <span>
                      Pickup {match.pickupDistanceM} m and drop {match.dropDistanceM} m from the route
                    </span>
                    {ride.womenOnly && <span className="badge women">Women only</span>}
                  </RideTicket>
                  <div className="ride-item-actions">
                    <div className="button-row">
                      <button type="button" className="secondary small" onClick={() => setSelected(i)}>
                        Show on map
                      </button>
                      {req.sent ? (
                        <span className="badge yours">Requested</span>
                      ) : (
                        <button type="button" className="small" disabled={req.sending} onClick={() => request(ride)}>
                          {req.sending ? 'Sending…' : 'Request seat'}
                        </button>
                      )}
                    </div>
                    {req.error && <p className="alert error">{req.error}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
