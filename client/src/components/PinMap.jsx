import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { OSM_TILES, OSM_CREDIT, round5 } from './mapConfig.js';
// Leaflet's default marker looks for its images at a path that breaks once
// Vite bundles the app, so we import the images and build the icon ourselves.
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

const pinIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41], // the tip of the pin, not its middle, marks the spot
});

// Map for choosing one point. Click to drop or move the pin, or drag it.
// props:
//   pin          { lat, lng } or null
//   onPick       called with { lat, lng } when the user places the pin
//   serviceArea  { minLat, maxLat, minLng, maxLng } from the server; the map
//                can't be panned outside it, and clicks outside are ignored
//   centre       { lat, lng } where the map opens when there is no pin
export default function PinMap({ pin, onPick, serviceArea, centre }) {
  const { minLat, maxLat, minLng, maxLng } = serviceArea;
  const bounds = L.latLngBounds([minLat, minLng], [maxLat, maxLng]);

  // Only accept points inside the service area. The server checks this too;
  // this just avoids a confusing error message after clicking at the edge.
  function pick(latlng) {
    if (bounds.contains(latlng)) onPick({ lat: round5(latlng.lat), lng: round5(latlng.lng) });
  }

  return (
    <MapContainer
      className="pin-map"
      center={pin ?? centre}
      zoom={pin ? 17 : 15}
      minZoom={10}
      maxBounds={bounds}
      maxBoundsViscosity={1} // 1 = a hard wall at the edge of the area
    >
      <TileLayer url={OSM_TILES} attribution={OSM_CREDIT} maxZoom={19} />
      <ClickToPick onClick={pick} />
      <FollowPin pin={pin} />
      {pin && (
        <Marker
          position={pin}
          icon={pinIcon}
          draggable
          eventHandlers={{ dragend: (e) => pick(e.target.getLatLng()) }}
        />
      )}
    </MapContainer>
  );
}

// react-leaflet components must sit inside <MapContainer> to reach the map,
// which is why these two small helpers are separate components.

function ClickToPick({ onClick }) {
  useMapEvents({ click: (e) => onClick(e.latlng) });
  return null;
}

// When the pin changes from outside the map (typed coordinates, place search,
// "use my location"), move the map so the pin is visible.
function FollowPin({ pin }) {
  const map = useMap();
  const lat = pin?.lat;
  const lng = pin?.lng;
  useEffect(() => {
    if (lat === undefined) return;
    if (!map.getBounds().contains([lat, lng])) {
      map.setView([lat, lng], Math.max(map.getZoom(), 16));
    }
  }, [map, lat, lng]);
  return null;
}
