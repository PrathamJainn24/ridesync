import { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { OSM_TILES, OSM_CREDIT, areaBounds, toLatLngs, round5 } from './mapConfig.js';
import DriverMarker from './DriverMarker.jsx';

// A map that shows a ride: its route line, an optional highlighted part
// (the rider's matched segment), and labelled pins.
// props:
//   mapInfo    { serviceArea, centre } from GET /api/stops
//   line       route as [[lng, lat], ...] (grey)
//   highlight  part of the route as [[lng, lat], ...] (green, drawn on top)
//   markers    [{ lat, lng, label, color }]
//   onPick     optional; called with { lat, lng } when the map is clicked
//   driver     optional { lat, lng }: the live driver marker (animated). It is
//              not used for zooming, so the map doesn't jump on every update.
export default function RideMap({ mapInfo, line, highlight, markers = [], onPick, driver }) {
  const bounds = areaBounds(mapInfo.serviceArea);

  // Everything that should be in view, for zooming the map to fit.
  const points = [...(line ? toLatLngs(line) : []), ...markers.map((m) => [m.lat, m.lng])];

  return (
    <MapContainer
      className={`ride-map ${onPick ? 'pickable' : ''}`}
      center={mapInfo.centre}
      zoom={13}
      minZoom={9}
      maxBounds={bounds}
      maxBoundsViscosity={1} // a hard wall at the edge of the service area
    >
      <TileLayer url={OSM_TILES} attribution={OSM_CREDIT} maxZoom={19} />
      {line && <Polyline positions={toLatLngs(line)} pathOptions={{ color: '#64748b', weight: 5, opacity: 0.8 }} />}
      {highlight && <Polyline positions={toLatLngs(highlight)} pathOptions={{ color: '#16a34a', weight: 7 }} />}
      {/* CircleMarkers are drawn shapes, so they need no image files and can be coloured. */}
      {markers.map((m) => (
        <CircleMarker
          key={`${m.label}-${m.lat}-${m.lng}`}
          center={[m.lat, m.lng]}
          radius={8}
          pathOptions={{ color: '#fff', weight: 2, fillColor: m.color, fillOpacity: 1 }}
        >
          <Tooltip permanent direction="top" offset={[0, -8]}>{m.label}</Tooltip>
        </CircleMarker>
      ))}
      {driver && <DriverMarker position={driver} />}
      {onPick && <ClickToPick bounds={bounds} onPick={onPick} />}
      <FitToPoints points={points} />
    </MapContainer>
  );
}

// react-leaflet components must sit inside <MapContainer> to reach the map,
// which is why these small helpers are separate components.

function ClickToPick({ bounds, onPick }) {
  useMapEvents({
    click: (e) => {
      // The server checks the area too; this just ignores clicks at the edge.
      if (bounds.contains(e.latlng)) onPick({ lat: round5(e.latlng.lat), lng: round5(e.latlng.lng) });
    },
  });
  return null;
}

// Zoom the map to show all points whenever they change.
function FitToPoints({ points }) {
  const map = useMap();
  // A string key, so the effect only runs when the points really change
  // (a new array with the same numbers on every render shouldn't refit).
  const key = points.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(';');
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 15));
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}
