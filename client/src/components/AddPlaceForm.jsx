import { useState } from 'react';
import { apiPost } from '../api/client.js';
import StopForm from './StopForm.jsx';

// Creating a new stop, with the duplicate check. Used by the Add a place
// page, the ride form's "Drop a pin" dialog, and the Admin page.
//
// The server answers 409 with code NEARBY_STOP when the pin is within 75 m
// of an existing stop. We then ask "Did you mean X?":
//   - "Use X"            -> onDone(existingStop, false)
//   - "Create new anyway" -> send again with ignoreNearby: true -> onDone(newStop, true)
//
// props: onDone(stop, created), onCancel, areas, mapInfo, initialName, submitLabel
export default function AddPlaceForm({ onDone, onCancel, areas, mapInfo, initialName = '', submitLabel = 'Add place' }) {
  // When set: { values, stops } = what the user typed, and the stops nearby.
  const [nearby, setNearby] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Called by StopForm. Throwing an error makes StopForm show it.
  async function submit(values) {
    setError('');
    try {
      const { stop } = await apiPost('/api/stops', values);
      onDone(stop, true);
    } catch (err) {
      if (err.status === 409 && err.details?.code === 'NEARBY_STOP') {
        setNearby({ values, stops: err.details.stops });
        return; // not an error: we show the question instead
      }
      // Anything else (name taken, daily limit, validation): rethrow, and
      // StopForm shows the message by the Save button and under the fields.
      throw err;
    }
  }

  async function createAnyway() {
    setBusy(true);
    setError('');
    try {
      const { stop } = await apiPost('/api/stops', { ...nearby.values, ignoreNearby: true });
      onDone(stop, true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Errors from "create anyway" (e.g. "A place called X already exists").
          Shown outside the prompt, so they stay visible after "Back to the form". */}
      {error && <p className="alert error" role="alert">{error}</p>}

      {/* Hide the form (but keep it mounted, so nothing typed is lost) while asking. */}
      <div hidden={nearby !== null}>
        <StopForm
          initial={{ name: initialName }}
          onSubmit={submit}
          submitLabel={submitLabel}
          areas={areas}
          mapInfo={mapInfo}
          onCancel={onCancel}
        />
      </div>

      {nearby && (
        <div className="nearby-prompt">
          <h3>Did you mean {nearby.stops.length > 1 ? 'one of these' : 'this'}?</h3>
          <p className="muted small">Your pin is very close to an existing stop. Using it keeps the list tidy.</p>
          <ul className="admin-list">
            {nearby.stops.map((s) => (
              <li key={s._id}>
                <div>
                  <strong>{s.name}</strong> · {s.area}
                  <div className="muted small">{s.distanceM} m from your pin</div>
                </div>
                <button type="button" className="small" onClick={() => onDone(s, false)}>
                  Use this stop
                </button>
              </li>
            ))}
          </ul>
          <div className="button-row">
            <button type="button" className="secondary" onClick={createAnyway} disabled={busy}>
              {busy ? 'Saving…' : `No, create "${nearby.values.name}" anyway`}
            </button>
            <button type="button" className="link-button" onClick={() => setNearby(null)}>
              Back to the form
            </button>
          </div>
        </div>
      )}
    </>
  );
}
