import { useState } from 'react';
import { apiGet } from '../api/client.js';
import { round5, inArea } from '../components/mapConfig.js';

export const LOOKING_UP = 'Finding the name…';

// Pickup and drop pins, shared by the composer, search and ride pages.
//   points  { pickup, drop }, each { lat, lng, label } or null
//   active  'pickup' or 'drop': which one the next map click sets
//
// When a point is set without a label (a map click, "my location"), we ask
// the server for one (GET /api/geocode/reverse). The answer can arrive after
// the user has already moved the pin again, so it is only applied if the pin
// is still where it was when we asked.
export function useTripPoints(initial = {}) {
  const [points, setPoints] = useState({ pickup: initial.pickup ?? null, drop: initial.drop ?? null });
  const [active, setActive] = useState(initial.pickup ? 'drop' : 'pickup');
  const [message, setMessage] = useState('');

  function setPoint(kind, { lat, lng, label }) {
    const point = { lat: round5(lat), lng: round5(lng), label: label || LOOKING_UP };
    setPoints((p) => ({ ...p, [kind]: point }));
    setMessage('');
    if (kind === 'pickup') setActive('drop'); // after the pickup, the next click sets the drop

    if (!label) {
      const applyLabel = (newLabel) =>
        setPoints((p) => {
          const still = p[kind] && p[kind].lat === point.lat && p[kind].lng === point.lng;
          return still ? { ...p, [kind]: { ...p[kind], label: newLabel } } : p;
        });
      apiGet(`/api/geocode/reverse?lat=${point.lat}&lng=${point.lng}`)
        .then((d) => applyLabel(d.label))
        .catch(() => applyLabel('Dropped pin'));
    }
  }

  // Put a pin at the device's current location (if it's inside the area).
  // quiet: don't show a message if it fails (used for the automatic default).
  function locate(kind, serviceArea, { quiet = false } = {}) {
    if (!navigator.geolocation) {
      if (!quiet) setMessage('Your browser cannot share its location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (inArea(here, serviceArea)) setPoint(kind, here);
        else if (!quiet) setMessage("You're outside the RideSync area, so set this point on the map.");
      },
      () => {
        if (!quiet) setMessage('Could not get your location. Allow location access, or click the map.');
      }
    );
  }

  function swap() {
    setPoints((p) => ({ pickup: p.drop, drop: p.pickup }));
  }

  const ready = Boolean(points.pickup && points.drop && points.pickup.label !== LOOKING_UP && points.drop.label !== LOOKING_UP);

  return { points, active, setActive, setPoint, locate, swap, message, ready };
}
