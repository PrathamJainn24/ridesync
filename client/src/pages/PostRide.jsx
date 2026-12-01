import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiGet, apiPost, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTripPoints } from '../hooks/useTripPoints.js';
import { NOTE_MAX_LENGTH } from '../constants.js';
import { rupees, toLocalInputValue, formatDuration } from '../utils/format.js';
import RideMap from '../components/RideMap.jsx';
import TripPointsEditor, { tripMarkers } from '../components/TripPointsEditor.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Dates for <input type="date">, which wants "YYYY-MM-DD" in local time.
const dateInputValue = (d) => toLocalInputValue(d).slice(0, 10);
const addDaysLocal = (d, n) => new Date(d.getTime() + n * 24 * 60 * 60 * 1000);

// The map composer: "+ Post".
export default function PostRide() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Loaded from the server
  const [stops, setStops] = useState([]);
  const [mapInfo, setMapInfo] = useState(null);
  const [vehicles, setVehicles] = useState(null);
  const [loadError, setLoadError] = useState('');

  const trip = useTripPoints();
  const { pickup, drop } = trip.points;

  // Ride details
  const [departure, setDeparture] = useState('');
  const [vehicleType, setVehicleType] = useState('hatchback');
  const [fuelType, setFuelType] = useState('petrol');
  const [mileage, setMileage] = useState(''); // '' = the vehicle's default
  const [seats, setSeats] = useState(3);
  const [price, setPrice] = useState('');
  const [priceEdited, setPriceEdited] = useState(false); // stop auto-filling once the driver types a price
  const [womenOnly, setWomenOnly] = useState(false);
  const [note, setNote] = useState('');

  // Repeat: days of the week (0 = Sunday) and an end date (at most 8 weeks).
  const [repeat, setRepeat] = useState(false);
  const [repeatDays, setRepeatDays] = useState([1, 2, 3, 4, 5]); // weekdays
  const [repeatUntil, setRepeatUntil] = useState(() => dateInputValue(addDaysLocal(new Date(), 28)));

  // From the server as the inputs change
  const [route, setRoute] = useState(null); // { coordinates, distanceKm, durationMin, source }
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([apiGet('/api/stops'), apiGet('/api/settings')])
      .then(([s, settings]) => {
        setStops(s.stops);
        setMapInfo({ serviceArea: s.serviceArea, centre: s.centre });
        setVehicles(settings.vehicles);
        // Default pickup: where you are now (quietly skipped if not allowed).
        trip.locate('pickup', s.serviceArea, { quiet: true });
      })
      .catch((err) => setLoadError(err.message));
    // [] = run once, when the page opens.
  }, []);

  // The road route, redrawn whenever a pin moves. 300 ms debounce, and
  // "ignore" drops replies for pins that have moved since.
  const pinKey = pickup && drop ? `${pickup.lat},${pickup.lng};${drop.lat},${drop.lng}` : '';
  useEffect(() => {
    setRoute(null);
    if (!pinKey) return;
    let ignore = false;
    const timer = setTimeout(() => {
      const [from, to] = pinKey.split(';');
      apiGet(`/api/geocode/route?from=${from}&to=${to}`)
        .then((d) => !ignore && setRoute(d.route))
        .catch(() => {}); // the quote below reports problems
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [pinKey]);

  // The fare quote, whenever anything that affects it changes.
  useEffect(() => {
    setQuote(null);
    setQuoteError('');
    if (!pinKey) return;
    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const { quote: q } = await apiPost('/api/rides/quote', {
          origin: { ...pickup, label: pickup.label },
          destination: { ...drop, label: drop.label },
          vehicleType,
          fuelType,
          seatsTotal: Number(seats),
          mileageKmpl: mileage === '' ? undefined : Number(mileage),
        });
        if (ignore) return;
        setQuote(q);
        setErrors({});
        if (!priceEdited) setPrice(String(q.suggestedPrice));
      } catch (err) {
        if (ignore) return;
        setQuoteError(err.message);
        setErrors(fieldErrors(err));
      }
    }, 500);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
    // pickup/drop labels don't change the fare, so pinKey stands in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey, vehicleType, fuelType, mileage, seats, priceEdited]);

  if (loadError) return <p className="alert error">{loadError}</p>;
  if (!vehicles || !mapInfo) return <PageSkeleton map />;

  const vehicle = vehicles[vehicleType];

  function changeVehicle(type) {
    setVehicleType(type);
    setMileage(''); // the old mileage was for a different vehicle
    setSeats((s) => Math.min(Number(s), vehicles[type].maxSeats));
    if (type === 'bike') setFuelType('petrol');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setSubmitError('');
    if (!departure) {
      setErrors({ departureTime: 'Choose a departure time' });
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        origin: pickup,
        destination: drop,
        // datetime-local gives local time with no timezone. new Date() reads
        // it as local time, and toISOString() sends it to the server in UTC.
        departureTime: new Date(departure).toISOString(),
        vehicleType,
        fuelType,
        mileageKmpl: mileage === '' ? undefined : Number(mileage),
        seatsTotal: Number(seats),
        pricePerSeat: Number(price),
        womenOnly,
        note,
      };
      if (repeat) {
        // A repeating ride: the server makes a template and posts the rides
        // for the next 7 days. The departure gives the first day and the time.
        const { template } = await apiPost('/api/recurring', { ...body, repeat: { days: repeatDays, until: repeatUntil } });
        navigate(`/recurring/${template._id}`);
      } else {
        const { ride } = await apiPost('/api/rides', body);
        navigate(`/rides/${ride._id}`, { state: { posted: true } });
      }
    } catch (err) {
      setErrors(fieldErrors(err));
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="composer">
      <h1>Offer a ride</h1>
      <div className="map-layout">
        <div className="map-column">
          <RideMap
            mapInfo={mapInfo}
            line={route?.coordinates}
            markers={tripMarkers(trip.points)}
            onPick={(p) => trip.setPoint(trip.active, p)}
          />
          {route && (
            <p className="muted small">
              {route.distanceKm} km by road · about {formatDuration(route.durationMin)}
              {route.source === 'estimate' && ' (estimate: the route service is unavailable)'}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate className="ride-form side-column">
          {submitError && <p className="alert error" role="alert">{submitError}</p>}

          <fieldset>
            <legend>Where</legend>
            <TripPointsEditor trip={trip} stops={stops} mapInfo={mapInfo} />
            {(errors.origin || errors.destination) && (
              <span className="field-error">{errors.origin || errors.destination}</span>
            )}
          </fieldset>

          <fieldset>
            <legend>When and how</legend>
            <label>
              Departure time
              <input
                type="datetime-local"
                value={departure}
                min={toLocalInputValue(new Date())}
                onChange={(e) => setDeparture(e.target.value)}
              />
              {errors.departureTime && <span className="field-error">{errors.departureTime}</span>}
            </label>
            <div className="row">
              <label>
                Vehicle
                <select value={vehicleType} onChange={(e) => changeVehicle(e.target.value)}>
                  {Object.entries(vehicles).map(([type, v]) => (
                    <option key={type} value={type}>{v.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Fuel
                <select value={fuelType} onChange={(e) => setFuelType(e.target.value)} disabled={vehicleType === 'bike'}>
                  <option value="petrol">Petrol</option>
                  <option value="diesel">Diesel</option>
                </select>
                {errors.fuelType && <span className="field-error">{errors.fuelType}</span>}
              </label>
            </div>
            <div className="row">
              <label>
                Mileage (km/litre)
                <input
                  type="number"
                  min="5"
                  max="100"
                  step="0.5"
                  placeholder={`${vehicle.defaultMileage} (default)`}
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                />
                {errors.mileageKmpl && <span className="field-error">{errors.mileageKmpl}</span>}
              </label>
              <label>
                Seats offered (max {vehicle.maxSeats})
                <input type="number" min="1" max={vehicle.maxSeats} value={seats} onChange={(e) => setSeats(e.target.value)} />
                {errors.seatsTotal && <span className="field-error">{errors.seatsTotal}</span>}
              </label>
            </div>
            {/* Shown only to female users, for convenience. The server
                rejects women-only rides from anyone else regardless. */}
            {user.gender === 'female' && (
              <label className="checkbox">
                <input type="checkbox" checked={womenOnly} onChange={(e) => setWomenOnly(e.target.checked)} />
                Women-only ride (only female users can see and book it)
              </label>
            )}
          </fieldset>

          <fieldset>
            <legend>Price per seat</legend>
            {!pinKey && <p className="muted">Set the pickup and drop to see a suggested price.</p>}
            {quoteError && <p className="alert error">{quoteError}</p>}
            {quote && (
              <div className="quote">
                <p>
                  Suggested <strong>{rupees(quote.suggestedPrice)}</strong> per seat · maximum {rupees(quote.maxPrice)}
                </p>
                <p className="muted small">
                  {quote.distanceKm} km × ({rupees(quote.fuelPricePerLitre)}/L ÷ {quote.mileageKmpl} km/L) ={' '}
                  {rupees(quote.fuelCost)} fuel, split {quote.seatsTotal + 1} ways (you + {quote.seatsTotal} seat
                  {quote.seatsTotal > 1 ? 's' : ''}). Riders going part of the way pay less.
                </p>
              </div>
            )}
            <label>
              Your price for the whole route (₹)
              <input
                type="number"
                min="0"
                max={quote?.maxPrice}
                step="1"
                value={price}
                onChange={(e) => {
                  setPrice(e.target.value);
                  setPriceEdited(true);
                }}
              />
              {errors.pricePerSeat && <span className="field-error">{errors.pricePerSeat}</span>}
            </label>
            {priceEdited && quote && (
              <button
                type="button"
                className="link-button small align-start"
                onClick={() => {
                  setPriceEdited(false);
                  setPrice(String(quote.suggestedPrice));
                }}
              >
                Use suggested price
              </button>
            )}
          </fieldset>

          <fieldset>
            <legend>Note (optional)</legend>
            <label>
              <textarea
                rows="3"
                maxLength={NOTE_MAX_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Leaving from the main gate, space for one small bag each."
              />
              <span className="muted small">{note.trim().length}/{NOTE_MAX_LENGTH}</span>
              {errors.note && <span className="field-error">{errors.note}</span>}
            </label>
          </fieldset>

          <fieldset>
            <legend>Repeat</legend>
            <label className="checkbox">
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
              Repeat this ride every week (e.g. a daily commute)
            </label>
            {repeat && (
              <>
                <div className="chips" role="group" aria-label="Days of the week">
                  {DAY_NAMES.map((name, day) => (
                    <button
                      key={name}
                      type="button"
                      className={`chip ${repeatDays.includes(day) ? 'selected' : ''}`}
                      aria-pressed={repeatDays.includes(day)}
                      onClick={() =>
                        setRepeatDays((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort()))
                      }
                    >
                      {name}
                    </button>
                  ))}
                </div>
                {errors['repeat.days'] && <span className="field-error">{errors['repeat.days']}</span>}
                <label>
                  Until (at most 8 weeks ahead)
                  <input
                    type="date"
                    value={repeatUntil}
                    min={dateInputValue(new Date())}
                    max={dateInputValue(addDaysLocal(new Date(), 56))}
                    onChange={(e) => setRepeatUntil(e.target.value)}
                  />
                  {errors['repeat.until'] && <span className="field-error">{errors['repeat.until']}</span>}
                </label>
                <p className="muted small">
                  The first ride is at the departure time above; the same time is used every chosen day. Rides are
                  posted automatically for the next 7 days. You can have up to 3 repeating rides.
                </p>
              </>
            )}
          </fieldset>

          <button type="submit" disabled={submitting || !quote || !trip.ready || (repeat && repeatDays.length === 0)}>
            {submitting ? 'Posting…' : repeat ? 'Post repeating ride' : 'Post ride'}
          </button>
        </form>
      </div>
    </section>
  );
}
