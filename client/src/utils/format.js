// GeoJSON stores [lng, lat]; these helpers hide that from the UI.
export const latOf = (stop) => stop.location.coordinates[1];
export const lngOf = (stop) => stop.location.coordinates[0];

// Link to check a pin on OpenStreetMap.
export const osmLink = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;

export const rupees = (n) => `₹${n}`;

export const formatDateTime = (value) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

// <input type="datetime-local"> wants "YYYY-MM-DDTHH:mm" in LOCAL time,
// but toISOString() gives UTC. Shift by the timezone offset to get local.
export function toLocalInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// "1 h 20 min" or "35 min"
export function formatDuration(minutes) {
  if (minutes == null) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

// A ride's route in words: "Tiger Circle → Mangaluru Airport"
export const routeWords = (ride) => `${ride.origin.label} → ${ride.destination.label}`;

// "★ 4.5 (12)", or "New" for someone with no ratings yet.
export const ratingText = (person) =>
  person?.ratingCount ? `★ ${person.ratingAvg.toFixed(1)} (${person.ratingCount})` : 'New';

// A stored place { label, location: { coordinates: [lng, lat] } } -> { lat, lng, label }
export const placeToPoint = (place) => ({
  lat: place.location.coordinates[1],
  lng: place.location.coordinates[0],
  label: place.label,
});

export const seatsText = (n) => `${n} seat${n === 1 ? '' : 's'}`;
