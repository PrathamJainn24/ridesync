import { useEffect, useRef, useState } from 'react';
import { pointAlong, bearing } from '../utils/geo.js';

const TICK_MS = 3000; // the server accepts one update per 2 s

// DEV ONLY: pretends to drive along the ride's stored route, so tracking can
// be tested at a desk. It sends positions with the same function (and so the
// same socket event) as real GPS sharing.
//
// It is only loaded when import.meta.env.DEV is true (see DriverControls.jsx),
// and `vite build` sets that to false, so this file is not in the
// production bundle at all.
//
// props: line ([[lng, lat], ...]), sendPosition(p), onStart() (stops real GPS)
export default function DevSimulator({ line, sendPosition, onStart }) {
  const [running, setRunning] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(40);
  const [progressM, setProgressM] = useState(0);
  const [finished, setFinished] = useState(false);
  const state = useRef({ metres: 0, prev: null, speedKmh: 40 });

  useEffect(() => {
    state.current.speedKmh = speedKmh; // the slider can change mid-drive
  }, [speedKmh]);

  useEffect(() => {
    if (!running) return;
    function tick() {
      const s = state.current;
      const p = pointAlong(line, s.metres);
      const speed = s.speedKmh / 3.6; // km/h -> m/s
      sendPosition({
        lat: Number(p.lat.toFixed(5)),
        lng: Number(p.lng.toFixed(5)),
        heading: s.prev ? Math.round(bearing(s.prev, p)) : null,
        speed: Math.round(speed * 10) / 10,
      });
      setProgressM(s.metres);
      s.prev = p;
      if (p.done) {
        setRunning(false);
        setFinished(true);
        return;
      }
      s.metres += speed * (TICK_MS / 1000); // distance covered until the next tick
    }
    tick(); // one straight away
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [running, line, sendPosition]);

  function startDrive() {
    onStart();
    if (finished) {
      state.current = { ...state.current, metres: 0, prev: null };
      setFinished(false);
    }
    setRunning(true);
  }

  return (
    <fieldset className="dev-simulator">
      <legend>Dev only: simulate driving</legend>
      <label>
        Speed: {speedKmh} km/h
        <input type="range" min="10" max="200" step="10" value={speedKmh} onChange={(e) => setSpeedKmh(Number(e.target.value))} />
      </label>
      <p className="muted small">
        {(progressM / 1000).toFixed(1)} km along the route{finished && ' · reached the end'}
      </p>
      {running ? (
        <button type="button" className="secondary small" onClick={() => setRunning(false)}>Pause simulation</button>
      ) : (
        <button type="button" className="secondary small" onClick={startDrive}>
          {finished ? 'Drive again from the start' : progressM > 0 ? 'Resume simulation' : 'Simulate driving'}
        </button>
      )}
    </fieldset>
  );
}
