import { useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';
import { rupees, seatsText } from '../utils/format.js';

// "shared by 1 person (the driver)", "shared by 2 people (the driver and
// 1 seat)", "shared by 3 people (the driver and 2 seats)".
export function sharedByText(people, seatsTaken) {
  const who = seatsTaken > 0 ? `the driver and ${seatsText(seatsTaken)}` : 'the driver';
  return `shared by ${people} ${people === 1 ? 'person' : 'people'} (${who})`;
}

// Cost summary of a completed ride: where the money went. Shown to the
// driver and accepted riders only (the server returns 404 to anyone else,
// and 409 before the ride is completed; then this shows nothing).
export default function RideSummary({ rideId }) {
  const [s, setS] = useState(null);

  useEffect(() => {
    apiGet(`/api/rides/${rideId}/summary`)
      .then((d) => setS(d.summary))
      .catch(() => setS(null));
  }, [rideId]);

  if (!s) return null;

  return (
    <section className="ride-summary">
      <h2>Cost summary</h2>
      <p>
        {s.distanceKm} km × {rupees(s.fuelPricePerLitre)}/L ÷ {s.mileageKmpl} km/L ={' '}
        <strong>{rupees(s.fuelCost)} of fuel</strong>, {sharedByText(s.peopleSharing, s.seatsTaken)}.
      </p>
      <p className="muted small">Fuel price as it was when the ride was posted.</p>

      {/* No accepted riders: one line instead of an empty table. */}
      {s.fares.length === 0 ? (
        <p>No riders on this ride.</p>
      ) : (
        <table className="fares">
          <thead>
            <tr>
              <th scope="col">Rider</th>
              <th scope="col">Seats</th>
              <th scope="col">Distance</th>
              <th scope="col">Fare</th>
            </tr>
          </thead>
          <tbody>
            {s.fares.map((f, i) => (
              <tr key={i} className={f.mine ? 'mine' : ''}>
                <td>{f.name}</td>
                <td>{f.seats}</td>
                <td>{f.distanceKm} km</td>
                <td>{rupees(f.fare)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan="3">Total fares</th>
              <td>{rupees(s.totalFares)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {/* Only the driver gets driverShare: the plain cost-sharing line. */}
      {s.driverShare !== undefined && (
        <p className="summary-line">
          {s.driverShare >= 0
            ? `Riders' fares came to ${rupees(s.totalFares)} towards ${rupees(s.fuelCost)} of fuel, so you covered ${rupees(s.driverShare)} yourself.`
            : `Riders' fares came to ${rupees(s.totalFares)}, ${rupees(-s.driverShare)} more than the ${rupees(s.fuelCost)} fuel cost (fares are capped at 120% of an equal share).`}{' '}
          RideSync is for sharing costs, not making a profit.
        </p>
      )}
      <p className="muted small">Fares are fixed quotes, paid directly between you. Nothing is paid in the app.</p>
    </section>
  );
}
