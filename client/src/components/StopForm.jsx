import { useState } from 'react';
import { fieldErrors } from '../api/client.js';
import { STOP_TYPE_LABELS } from '../constants.js';
import { osmLink } from '../utils/format.js';
import PinMap from './PinMap.jsx';
import PlaceSearch from './PlaceSearch.jsx';
import { MapSkeleton } from './Skeleton.jsx';

const EMPTY = { name: '', area: '', type: '', aliases: '', lat: '', lng: '', approved: true };

// Shared form for adding and editing a stop.
// props:
//   initial       starting values (when editing); aliases as "a, b"
//   onSubmit      async (values) => void; throw to show the server's errors
//   submitLabel   button text
//   showApproved  show the "visible" checkbox (admin editing; unticked = hidden)
//   areas         existing area names, offered as suggestions
//   mapInfo       { serviceArea, centre } from GET /api/stops; the map shows once it's known
//   onCancel      optional; shows a Cancel button
export default function StopForm({ initial, onSubmit, submitLabel = 'Save', showApproved = false, areas = [], mapInfo, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function update(e) {
    const { name, value, type, checked } = e.target;
    // Convenience: Google Maps and OSM copy coordinates as "13.3524, 74.7873".
    // If that is pasted into the latitude box, split it into both fields.
    if (name === 'lat' && value.includes(',')) {
      const [lat, lng] = value.split(',').map((v) => v.trim());
      setForm({ ...form, lat, lng });
      return;
    }
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  }

  // Every way of choosing a location (map click, drag, place search, "my
  // location") ends here and fills the same two text fields.
  function setPin({ lat, lng }) {
    setForm((f) => ({ ...f, lat: String(lat), lng: String(lng) }));
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMessage('Your browser cannot share its location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setPin({ lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5) }),
      () => setMessage('Could not get your location. Allow location access, or click the map.')
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    const values = {
      name: form.name,
      area: form.area,
      type: form.type,
      // "NIH, New Intl Hostel" -> ["NIH", "New Intl Hostel"]
      aliases: form.aliases.split(',').map((a) => a.trim()).filter(Boolean),
      // parseFloat('') is NaN, which JSON sends as null, so the server
      // replies "must be a number" instead of silently using 0.
      lat: parseFloat(form.lat),
      lng: parseFloat(form.lng),
    };
    if (showApproved) values.approved = form.approved;
    try {
      await onSubmit(values);
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const lat = parseFloat(form.lat);
  const lng = parseFloat(form.lng);
  const hasPin = Number.isFinite(lat) && Number.isFinite(lng);

  return (
    <form onSubmit={handleSubmit} noValidate className="stop-form">
      <label>
        Name
        <input name="name" value={form.name} onChange={update} placeholder="e.g. MIT Food Court" />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <div className="row">
        <label>
          Area
          <input name="area" value={form.area} onChange={update} list="stop-areas" placeholder="e.g. Manipal" />
          <datalist id="stop-areas">
            {areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          {errors.area && <span className="field-error">{errors.area}</span>}
        </label>
        <label>
          Type
          <select name="type" value={form.type} onChange={update}>
            <option value="">Select…</option>
            {Object.entries(STOP_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {errors.type && <span className="field-error">{errors.type}</span>}
        </label>
      </div>
      <label>
        Also known as <span className="muted small">(optional, separate with commas)</span>
        <input name="aliases" value={form.aliases} onChange={update} placeholder="e.g. NIH, New Intl Hostel" />
        {errors.aliases && <span className="field-error">{errors.aliases}</span>}
      </label>

      <fieldset className="location">
        <legend>Location</legend>
        <PlaceSearch onChoose={(place) => {
          setPin(place);
          if (!form.name.trim()) setForm((f) => ({ ...f, name: place.name }));
        }} />
        {mapInfo ? (
          <>
            <PinMap pin={hasPin ? { lat, lng } : null} onPick={setPin} serviceArea={mapInfo.serviceArea} centre={mapInfo.centre} />
            <p className="muted small">Click the map to drop the pin, or drag the pin to adjust it.</p>
          </>
        ) : (
          <MapSkeleton />
        )}
        <div className="row">
          <label>
            Latitude
            <input name="lat" value={form.lat} onChange={update} inputMode="decimal" placeholder="13.35241" />
            {errors.lat && <span className="field-error">{errors.lat}</span>}
          </label>
          <label>
            Longitude
            <input name="lng" value={form.lng} onChange={update} inputMode="decimal" placeholder="74.78725" />
            {errors.lng && <span className="field-error">{errors.lng}</span>}
          </label>
        </div>
        <p className="muted small">
          Or paste "lat, lng" into Latitude, or{' '}
          <button type="button" className="link-button small" onClick={useMyLocation}>use my current location</button>.
          {hasPin && (
            <>
              {' '}
              <a href={osmLink(lat, lng)} target="_blank" rel="noreferrer">Open this pin on OpenStreetMap</a>.
            </>
          )}
        </p>
      </fieldset>

      {showApproved && (
        <label className="checkbox">
          <input type="checkbox" name="approved" checked={form.approved} onChange={update} />
          Visible in the stop picker (untick to hide it)
        </label>
      )}
      {/* The server's error goes right above the Save button, where the user
          is looking: at the top of a tall form (or the Drop a pin dialog)
          it would be scrolled out of view. role="alert" makes screen
          readers announce it. */}
      {message && <p className="alert error" role="alert">{message}</p>}
      <div className="button-row">
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
