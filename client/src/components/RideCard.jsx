import { useAuth } from '../context/AuthContext.jsx';
import { formatDateTime, ratingText, seatsText } from '../utils/format.js';
import RideTicket from './RideTicket.jsx';

// One post in the feed. The whole card is a link to the ride's page, where
// the seat request happens (the same place the old "Request seat" button went).
export default function RideCard({ ride }) {
  const { user } = useAuth();
  const mine = ride.driver._id === user._id;

  return (
    <RideTicket
      href={`/rides/${ride._id}`}
      from={ride.origin.label}
      to={ride.destination.label}
      amount={ride.pricePerSeat}
      note={ride.note}
      footer={
        <div className="ride-card-foot">
          <span className="who">
            {ride.driver.name} <span className="muted small">{ratingText(ride.driver)}</span>
          </span>
          {mine ? <span className="badge yours">Yours</span> : <span className="ride-card-cta">Request seat →</span>}
        </div>
      }
    >
      <span>{formatDateTime(ride.departureTime)}</span>
      <span className="badge seats">{seatsText(ride.seatsAvailable)} left</span>
      {ride.pricing?.distanceKm ? <span>{ride.pricing.distanceKm} km</span> : null}
      {ride.womenOnly && <span className="badge women">Women only</span>}
    </RideTicket>
  );
}
