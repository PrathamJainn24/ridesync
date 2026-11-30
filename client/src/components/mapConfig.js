import L from 'leaflet';

// OpenStreetMap's tiles are free to use, but the licence requires this credit.
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// The server's SERVICE_AREA box as a Leaflet bounds object.
export const areaBounds = ({ minLat, maxLat, minLng, maxLng }) => L.latLngBounds([minLat, minLng], [maxLat, maxLng]);

// Our data is GeoJSON [lng, lat]; Leaflet wants [lat, lng]. Flip a list.
export const toLatLngs = (coords) => coords.map(([lng, lat]) => [lat, lng]);

export const round5 = (n) => Number(Number(n).toFixed(5)); // 5 decimals ≈ 1 metre

// Is { lat, lng } inside the service area box?
export const inArea = (p, { minLat, maxLat, minLng, maxLng }) =>
  p.lat >= minLat && p.lat <= maxLat && p.lng >= minLng && p.lng <= maxLng;
