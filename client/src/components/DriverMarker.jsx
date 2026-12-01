import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

const ANIMATION_MS = 1500;

// The driver's position on a RideMap, moving smoothly instead of jumping.
//
// We create one Leaflet marker and keep it. When a new position arrives, we
// slide it from where it is to the new spot over 1.5 s: on each animation
// frame (requestAnimationFrame, ~60 times a second) we place it a little
// further along the straight line between the two ("linear interpolation").
// props: position { lat, lng }
export default function DriverMarker({ position }) {
  const map = useMap();
  const markerRef = useRef(null);
  const frameRef = useRef(0);

  // Create the marker once, and remove it when this component goes away.
  useEffect(() => {
    const marker = L.circleMarker([position.lat, position.lng], {
      radius: 11,
      color: '#fff',
      weight: 3,
      fillColor: '#2563eb',
      fillOpacity: 1,
    })
      .bindTooltip('Driver', { permanent: true, direction: 'top', offset: [0, -10] })
      .addTo(map);
    markerRef.current = marker;
    return () => {
      cancelAnimationFrame(frameRef.current);
      marker.remove();
    };
    // Only on mount: later positions are handled by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // Animate to each new position.
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    const from = marker.getLatLng();
    const to = L.latLng(position.lat, position.lng);
    const startTime = performance.now();

    cancelAnimationFrame(frameRef.current); // stop any slide still running
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / ANIMATION_MS); // 0 -> 1
      marker.setLatLng([from.lat + (to.lat - from.lat) * t, from.lng + (to.lng - from.lng) * t]);
      if (t < 1) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);

    // Keep the car on screen.
    if (!map.getBounds().contains(to)) map.panTo(to);
  }, [map, position.lat, position.lng]);

  return null;
}
