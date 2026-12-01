// Shared constants used by models, validators and services.

// residence = apartments and hostels; shop = stores students use as meeting points.
export const STOP_TYPES = ['college', 'campus_area', 'hangout', 'food', 'transport_hub', 'landmark', 'residence', 'shop'];

// ---------- Instant stops (any student can add one) ----------
// A new pin closer than this to an existing stop gets a "Did you mean X?" prompt.
export const NEARBY_STOP_RADIUS_M = 75;
// Each student can add at most this many stops in any 24 hours (admins are exempt).
export const MAX_NEW_STOPS_PER_DAY = 10;

// ---------- Matching (used from Phase 3) ----------
// A rider's pickup or drop matches a ride if it is within this distance of a
// stop on the ride's route. This is only the default: the live value is
// Settings.matchRadiusM, which an admin can change.
export const DEFAULT_MATCH_RADIUS_M = 500;

// Where the map opens and which way place search leans (Tiger Circle, Manipal).
export const MANIPAL_CENTRE = { lat: 13.35241, lng: 74.78725 };

// Stops must lie inside this box (roughly Mangaluru to Brahmavar, coast to
// Karkala). This catches typos, and especially swapped lat/lng values, which
// would otherwise put a pin somewhere in the ocean or another country.
export const SERVICE_AREA = { minLat: 12.7, maxLat: 13.6, minLng: 74.6, maxLng: 75.1 };

// defaultMileage is in km per litre; the driver can override it.
// maxSeats is how many passengers the vehicle can take (not counting the driver).
export const VEHICLES = {
  bike: { label: 'Bike', defaultMileage: 45, maxSeats: 1 },
  hatchback: { label: 'Hatchback', defaultMileage: 18, maxSeats: 4 },
  sedan: { label: 'Sedan', defaultMileage: 15, maxSeats: 4 },
  suv: { label: 'SUV', defaultMileage: 12, maxSeats: 6 },
};
export const VEHICLE_TYPES = Object.keys(VEHICLES);
export const FUEL_TYPES = ['petrol', 'diesel'];

// A driver may charge at most 120% of the suggested fare.
export const PRICE_CAP_MULTIPLIER = 1.2;

// 'removed' = taken down by an admin.
export const RIDE_STATUSES = ['scheduled', 'active', 'completed', 'cancelled', 'removed'];

// ---------- Ride posts ----------
export const MAX_RIDES_PER_DAY = 10; // posts per user in any 24 hours
export const NOTE_MAX_LENGTH = 280; // like a tweet
export const MAX_DAYS_AHEAD = 30;

// A ride's destination takes the area and type of the nearest saved stop,
// if one is within this distance; otherwise it is "Other".
export const CLASSIFY_MAX_DISTANCE_M = 3000;

// Feed tabs. Each one is a filter on fields stored when the ride is posted.
// "today" and "tomorrow" are calendar days in India time (see feed.service.js).
export const FEED_SECTIONS = {
  all: { label: 'All upcoming' },
  today: { label: 'Today' },
  tomorrow: { label: 'Tomorrow' },
  stations: { label: 'Airport and stations', destinationTypes: ['transport_hub'] },
  udupi: { label: 'To Udupi', destinationAreas: ['Udupi'] },
  manipal: { label: 'Around Manipal', destinationAreas: ['Manipal'] },
  women: { label: 'Women-only', womenOnly: true },
};
export const FEED_PAGE_SIZE = 10;

// ---------- Ride lifecycle and live tracking ----------
// "Start ride" works from 30 minutes before departure until 6 hours after.
export const START_EARLY_MS = 30 * 60 * 1000;
export const START_LATE_MS = 6 * 60 * 60 * 1000;
// Drivers send a position about every 5 s; the server accepts at most one
// update per user every 2 s (rate limit).
export const LOCATION_MIN_GAP_MS = 2000;
// A last-known position older than this is treated as gone.
export const LOCATION_MAX_AGE_MS = 10 * 60 * 1000;
// "Your driver is nearby" when the driver is this close to a rider's pickup.
export const NEARBY_DRIVER_M = 400;

// ---------- Repeating rides (templates) ----------
export const MAX_REPEAT_WEEKS = 8; // a template's end date: at most 8 weeks ahead
export const MAX_ACTIVE_TEMPLATES = 3; // active or paused templates per user
export const GENERATE_DAYS_AHEAD = 7; // the job keeps rides posted for the next 7 days

// ---------- Bookings ----------
// Bookings that are 'pending' or 'accepted' are "active": a user may have
// at most one active booking per ride.
export const BOOKING_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'];
