import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiGet } from '../api/client.js';
import { useSocket, useSocketEvent } from '../context/SocketContext.jsx';
import { placeToPoint, routeWords, formatDateTime } from '../utils/format.js';
import { metresBetween, roughEtaMinutes, distanceText } from '../utils/geo.js';
import RideMap from '../components/RideMap.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';

const PAUSED_AFTER_MS = 30000; // no update for 30 s -> "Location paused"

// The rider's live page for one accepted booking: the driver moving along
// the route, the rider's own pickup and drop, distance and a rough ETA.
export default function LiveRide() {
  const { id } = useParams(); // booking id
  const { socket, connectCount } = useSocket();
  const [data, setData] = useState(null); // { booking, ride }
  const [mapInfo, setMapInfo] = useState(null);
  const [status, setStatus] = useState(null); // the ride's status
  const [driver, setDriver] = useState(null); // { lat, lng, receivedAt }
  const [error, setError] = useState('');
  const [, setTick] = useState(0); // re-render every few seconds to notice a pause

  // "receivedAt" is measured on THIS device's clock: the server sends how old
  // a position is (ageMs), so a phone with a wrong clock still works.
  const takeLocation = (l) => setDriver({ lat: l.lat, lng: l.lng, receivedAt: Date.now() - (l.ageMs ?? 0) });

  useEffect(() => {
    Promise.all([apiGet(`/api/bookings/${id}/live`), apiGet('/api/stops')])
      .then(([live, s]) => {
        setData({ booking: live.booking, ride: live.ride });
        setStatus(live.ride.status);
        if (live.last) takeLocation(live.last);
        setMapInfo({ serviceArea: s.serviceArea, centre: s.centre });
      })
      .catch((err) => setError(err.message));
  }, [id]);

  // Join the ride's live room (the server checks we're an accepted rider).
  // Again after every reconnect: rooms are lost when a connection drops, and
  // the reply carries the latest position we may have missed.
  const rideId = data?.ride._id;
  useEffect(() => {
    if (!socket || !rideId) return;
    socket.emit('ride:watch', rideId, (reply) => {
      if (!reply?.ok) return setError(reply?.error ?? 'Could not follow this ride');
      setStatus(reply.status);
      if (reply.last) takeLocation(reply.last);
    });
    return () => socket.emit('ride:unwatch', rideId);
  }, [socket, connectCount, rideId]);

  useSocketEvent('location', (l) => {
    if (l.rideId === rideId) takeLocation(l);
  });

  useSocketEvent('ride:status', (e) => {
    if (e.rideId !== rideId) return;
    setStatus(e.status);
    if (e.status !== 'active') setDriver(null); // tracking is over
  });

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  if (error) {
    return (
      <section className="card">
        <p className="alert error">{error}</p>
        <Link to="/bookings">Back to My bookings</Link>
      </section>
    );
  }
  if (!data || !mapInfo) return <PageSkeleton map />;

  const { booking, ride } = data;
  const pickup = placeToPoint(booking.pickup);
  const drop = placeToPoint(booking.drop);
  // A position older than 30 s isn't shown: better "paused" than a wrong place.
  const fresh = status === 'active' && driver && Date.now() - driver.receivedAt <= PAUSED_AFTER_MS;
  const metres = fresh ? metresBetween(driver, pickup) : null;

  return (
    <section className="live-ride">
      <div className="map-layout">
        <div className="map-column">
          <RideMap
            mapInfo={mapInfo}
            line={ride.path.coordinates}
            markers={[
              { ...pickup, label: 'Your pickup', color: '#16a34a' },
              { ...drop, label: 'Your drop', color: '#dc2626' },
            ]}
            driver={fresh ? driver : null}
          />
        </div>

        <div className="side-column">
          <article className="ride-card">
            <h1 className="ride-card-route">{routeWords(ride)}</h1>
            <p className="muted">
              Driver {ride.driver.name} · departs {formatDateTime(ride.departureTime)}
            </p>
            <p>
              You: {booking.pickup.label} → {booking.drop.label}
            </p>
          </article>

          <div className="live-status" role="status" aria-live="polite">
            {status === 'scheduled' && <p>Your driver hasn't started the ride yet. This page updates by itself when they do.</p>}
            {status === 'active' && fresh && (
              <>
                <p className="live-distance">{distanceText(metres)} from your pickup</p>
                <p className="muted">
                  About {roughEtaMinutes(metres)} min away (a rough estimate from the straight-line distance).
                </p>
              </>
            )}
            {status === 'active' && !fresh && driver && (
              <p className="alert warn">
                Location paused: no update for 30 seconds. The driver's phone may be locked or offline.
              </p>
            )}
            {status === 'active' && !driver && <p>Ride in progress. Waiting for the driver's location…</p>}
            {status === 'completed' && <p>This ride has ended.</p>}
            {(status === 'cancelled' || status === 'removed') && <p>This ride was {status}.</p>}
          </div>

          <p>
            <Link to={`/bookings?chat=${booking._id}`}>Chat with the driver</Link> · <Link to="/bookings">My bookings</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
