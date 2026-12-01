import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiDelete, apiGet, apiPost } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTripPoints } from '../hooks/useTripPoints.js';
import { STATUS_LABELS } from '../constants.js';
import { formatDateTime, formatDuration, placeToPoint, ratingText, routeWords, rupees, seatsText } from '../utils/format.js';
import RideMap from '../components/RideMap.jsx';
import TripPointsEditor, { tripMarkers } from '../components/TripPointsEditor.jsx';
import DriverControls from '../components/DriverControls.jsx';
import RideSummary from '../components/RideSummary.jsx';
import { useLocationSharing } from '../hooks/useLocationSharing.js';
import { PageSkeleton } from '../components/Skeleton.jsx';

// One ride post: details, its route on a map, and requesting a seat.
export default function RideDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [ride, setRide] = useState(null);
  const [stops, setStops] = useState([]);
  const [mapInfo, setMapInfo] = useState(null);
  const [error, setError] = useState('');
  // The owner's location sharing. Hooks must run on every render, so it's
  // created here for everyone, but it only does anything once started.
  const sharing = useLocationSharing(id);

  useEffect(() => {
    Promise.all([apiGet(`/api/rides/${id}`), apiGet('/api/stops')])
      .then(([r, s]) => {
        setRide(r.ride);
        setStops(s.stops);
        setMapInfo({ serviceArea: s.serviceArea, centre: s.centre });
      })
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) return <p className="alert error">{error}</p>;
  if (!ride || !mapInfo) return <PageSkeleton map />;

  const mine = ride.driver._id === user._id;
  const open = ride.status === 'scheduled' && new Date(ride.departureTime) > new Date() && ride.seatsAvailable > 0;

  async function removePost() {
    if (!window.confirm('Remove this post? Its bookings will be cancelled.')) return;
    try {
      await apiDelete(`/api/rides/${ride._id}`);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="ride-detail">
      {location.state?.posted && <p className="alert ok">Ride posted. It's on the feed now.</p>}
      <div className="map-layout">
        <div className="map-column">
          {/* The request panel draws its own map (with the rider's pins);
              everyone else sees just the route. */}
          {mine || !open ? (
            <RideMap
              mapInfo={mapInfo}
              line={ride.path.coordinates}
              markers={rideMarkers(ride)}
              // The owner sees their own shared position while the ride is active.
              driver={mine && ride.status === 'active' ? sharing.position : null}
            />
          ) : (
            <RequestSeat ride={ride} stops={stops} mapInfo={mapInfo} />
          )}
        </div>

        <div className="side-column">
          <article className="ride-card">
            <header className="ride-card-head">
              <strong>{ride.driver.name}</strong>
              <span className="muted small">{ratingText(ride.driver)}</span>
              {ride.womenOnly && <span className="badge women">Women only</span>}
              {mine && <span className="badge yours">Yours</span>}
            </header>
            <h1 className="ride-card-route">{routeWords(ride)}</h1>
            <p className="muted">
              {formatDateTime(ride.departureTime)} · {ride.pricing.distanceKm} km · about {formatDuration(ride.pricing.durationMin)}
            </p>
            <p>
              {rupees(ride.pricePerSeat)} per seat for the whole route · {seatsText(ride.seatsAvailable)} left of{' '}
              {ride.seatsTotal} · {ride.vehicleType}
            </p>
            {/* Plain text: React shows it as text, never as HTML. */}
            {ride.note && <p className="ride-note">{ride.note}</p>}
            {ride.status !== 'scheduled' && <p className={`badge ${ride.status}`}>{STATUS_LABELS[ride.status]}</p>}
          </article>

          {mine && <DriverControls ride={ride} onRideChange={setRide} sharing={sharing} />}
          {mine && (
            <p>
              Requests for this ride are on <Link to="/rides/mine">My rides</Link>.
            </p>
          )}
          {!mine && !open && ride.status !== 'completed' && <p className="muted">This ride isn't taking requests.</p>}
          {/* Completed: the cost summary (the server only shows it to the
              driver and accepted riders) and a link to the ratings. */}
          {ride.status === 'completed' && (
            <>
              <RideSummary rideId={ride._id} />
              <RatingsLink rideId={ride._id} />
            </>
          )}
          {user.role === 'admin' && ride.status !== 'removed' && (
            <button type="button" className="secondary small" onClick={removePost}>
              Remove post (admin)
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// "Ratings for this ride", only when there is someone to rate or a rating
// to see. The rating form's data says who that is: nobody when the ride had
// no accepted riders, and a 404 for people who weren't on the ride.
function RatingsLink({ rideId }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    apiGet(`/api/ratings/ride/${rideId}`)
      .then((d) => setShow(d.people.length > 0))
      .catch(() => setShow(false));
  }, [rideId]);
  return show ? <Link to={`/rides/${rideId}/rate`}>Ratings for this ride</Link> : null;
}

const rideMarkers = (ride) => [
  { ...placeToPoint(ride.origin), label: 'Start', color: '#334155' },
  { ...placeToPoint(ride.destination), label: 'End', color: '#334155' },
];

// The map and form for requesting seats. Pickup and drop start as the ride's
// own start and end; the rider can move them anywhere near the route.
function RequestSeat({ ride, stops, mapInfo }) {
  const trip = useTripPoints({ pickup: placeToPoint(ride.origin), drop: placeToPoint(ride.destination) });
  const { pickup, drop } = trip.points;
  const [editing, setEditing] = useState(false);
  const [seats, setSeats] = useState(1);
  const [check, setCheck] = useState(null); // the server's answer: matched? fare? segment?
  const [checkError, setCheckError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');

  // Ask the server whether this pickup/drop fits the route, and the fare.
  // (The server checks again when the request is sent; this is a preview.)
  const key = pickup && drop ? `${pickup.lat},${pickup.lng};${drop.lat},${drop.lng};${seats}` : '';
  useEffect(() => {
    setCheck(null);
    setCheckError('');
    if (!key) return;
    let ignore = false;
    const timer = setTimeout(() => {
      apiPost(`/api/rides/${ride._id}/match`, { pickup, drop, seats: Number(seats) })
        .then((d) => !ignore && setCheck(d.trip))
        .catch((err) => !ignore && setCheckError(err.message));
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
    // pickup/drop are summed up by key (labels don't affect the answer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function send() {
    setSending(true);
    setSendError('');
    try {
      await apiPost('/api/bookings', { ride: ride._id, pickup, drop, seats: Number(seats) });
      setSent(true);
    } catch (err) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <RideMap
        mapInfo={mapInfo}
        line={ride.path.coordinates}
        highlight={check?.matched ? check.segment : null}
        markers={tripMarkers(trip.points)}
        onPick={editing ? (p) => trip.setPoint(trip.active, p) : undefined}
      />
      <div className="request-panel">
        <h2>Request a seat</h2>
        {sent ? (
          <p className="alert ok">
            Request sent. The driver will accept or decline it; follow it on <Link to="/bookings">My bookings</Link>.
          </p>
        ) : (
          <>
            {!editing ? (
              <p>
                From <strong>{pickup.label}</strong> to <strong>{drop.label}</strong>.{' '}
                <button type="button" className="link-button" onClick={() => setEditing(true)}>
                  Change pickup or drop
                </button>
              </p>
            ) : (
              <TripPointsEditor trip={trip} stops={stops} mapInfo={mapInfo} />
            )}

            <label className="inline">
              Seats
              <select value={seats} onChange={(e) => setSeats(e.target.value)}>
                {Array.from({ length: ride.seatsAvailable }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>

            {checkError && <p className="alert error">{checkError}</p>}
            {check && !check.matched && (
              <p className="alert error">
                {check.message}. Pickup and drop must each be within {check.radiusM} m of the route.
              </p>
            )}
            {check?.matched && (
              <div className="quote">
                <p>
                  Your fare: <strong>{rupees(check.fare.fare)}</strong>
                  {Number(seats) > 1 && ` (${rupees(check.fare.farePerSeat)} × ${seats})`} for {check.segmentKm} km
                </p>
                <p className="muted small">
                  A fixed quote based on your part of the route (green on the map). You pay the driver directly; nothing
                  is paid in the app.
                </p>
              </div>
            )}
            {sendError && <p className="alert error" role="alert">{sendError}</p>}
            <button type="button" onClick={send} disabled={!check?.matched || !trip.ready || sending}>
              {sending ? 'Sending…' : 'Request seat'}
            </button>
          </>
        )}
      </div>
    </>
  );
}
