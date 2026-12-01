import { lazy, Suspense, useState } from 'react';
import { apiPatch } from '../api/client.js';

// The simulator is only loaded in development. In a production build,
// import.meta.env.DEV is the constant false, so this becomes `null` and the
// bundler drops the import() entirely: DevSimulator.jsx is not shipped.
const DevSimulator = import.meta.env.DEV ? lazy(() => import('./DevSimulator.jsx')) : null;

const WAKE_LOCK_TEXT = {
  on: 'The screen will stay on while you share.',
  unsupported: "This browser can't keep the screen on: keep it awake yourself, or sharing will stop.",
  failed: "Couldn't keep the screen on: keep it awake yourself, or sharing will stop.",
};

// The ride owner's controls: Start ride, location sharing, End ride.
// props: ride, onRideChange(updatedRide), sharing (from useLocationSharing)
export default function DriverControls({ ride, onRideChange, sharing }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function act(path, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return null;
    setBusy(true);
    setError('');
    try {
      const { ride: updated } = await apiPatch(`/api/rides/${ride._id}/${path}`);
      onRideChange(updated);
      return updated;
    } catch (err) {
      setError(err.message); // e.g. "Too early: you can start this ride from ..."
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function startRide() {
    if (await act('start')) sharing.start(); // start sharing straight away
  }

  async function endRide() {
    if (await act('end', 'End this ride? Riders will be told, and live tracking stops.')) sharing.stop();
  }

  if (ride.status === 'scheduled') {
    return (
      <div className="driver-controls">
        <h2>Your ride</h2>
        <p className="muted small">
          You can start the ride from 30 minutes before departure. Starting tells your accepted riders and shares your
          location with them until you end it.
        </p>
        {error && <p className="alert error" role="alert">{error}</p>}
        <button type="button" onClick={startRide} disabled={busy}>Start ride</button>
      </div>
    );
  }

  if (ride.status !== 'active') return null;

  return (
    <div className="driver-controls">
      <h2>Ride in progress</h2>
      {error && <p className="alert error" role="alert">{error}</p>}
      {sharing.error && <p className="alert error" role="alert">{sharing.error}</p>}

      {sharing.sharing ? (
        <>
          <p className="alert ok">
            Sharing your location with your accepted riders
            {sharing.lastSentAt && ` · last sent ${new Date(sharing.lastSentAt).toLocaleTimeString('en-IN')}`}.
          </p>
          {WAKE_LOCK_TEXT[sharing.wakeLock] && <p className="muted small">{WAKE_LOCK_TEXT[sharing.wakeLock]}</p>}
          <button type="button" className="secondary" onClick={sharing.stop}>Stop sharing</button>
        </>
      ) : (
        <button type="button" onClick={sharing.start}>Start sharing location</button>
      )}

      <p className="muted small">
        Keep this page open. Sharing stops if you close the tab, switch away for long, or lock your phone; riders will
        then see "Location paused".
      </p>

      {DevSimulator && (
        <Suspense fallback={null}>
          <DevSimulator line={ride.path.coordinates} sendPosition={sharing.sendPosition} onStart={sharing.stop} />
        </Suspense>
      )}

      <button type="button" className="danger" onClick={endRide} disabled={busy}>End ride</button>
    </div>
  );
}
