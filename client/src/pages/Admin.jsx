import { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPatch, fieldErrors } from '../api/client.js';
import { STOP_TYPE_LABELS } from '../constants.js';
import { latOf, lngOf, osmLink } from '../utils/format.js';
import StopForm from '../components/StopForm.jsx';
import AddPlaceForm from '../components/AddPlaceForm.jsx';

// Admin dashboard: settings, and cleaning up stops. Students' stops are
// live as soon as they're added; nothing here needs approving.
// Every request here is also checked by requireRole('admin') on the server.
export default function Admin() {
  const [stops, setStops] = useState([]); // all stops, including hidden ones
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [mapInfo, setMapInfo] = useState(null); // service area for the map
  const [query, setQuery] = useState('');
  const [onlyHidden, setOnlyHidden] = useState(false);

  async function load() {
    try {
      const [all, visible] = await Promise.all([apiGet('/api/stops/all'), apiGet('/api/stops')]);
      setStops(all.stops);
      setMapInfo({ serviceArea: visible.serviceArea, centre: visible.centre });
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const areas = [...new Set(stops.map((s) => s.area))];
  const hiddenCount = stops.filter((s) => !s.approved).length;

  // Search by name, alias, area, or who added it.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stops.filter(
      (s) =>
        (!onlyHidden || !s.approved) &&
        (q === '' ||
          [s.name, s.area, ...(s.aliases ?? []), s.createdBy?.name ?? ''].some((t) => t.toLowerCase().includes(q)))
    );
  }, [stops, query, onlyHidden]);

  const toFormValues = (s) => ({
    name: s.name,
    area: s.area,
    type: s.type,
    aliases: (s.aliases ?? []).join(', '),
    lat: latOf(s),
    lng: lngOf(s),
    approved: s.approved,
  });

  // Run an action, then reload so the page matches the database.
  async function run(action, doneMessage) {
    setError('');
    setNotice('');
    try {
      await action();
      await load();
      if (doneMessage) setNotice(doneMessage);
    } catch (err) {
      setError(err.message);
    }
  }

  // Lets errors propagate, so StopForm shows them under the fields.
  async function saveEdit(id, values) {
    await apiPatch(`/api/stops/${id}`, values);
    setEditingId(null);
    await load();
  }

  function added(stop, created) {
    setShowAdd(false);
    setNotice(created ? `Added "${stop.name}".` : `"${stop.name}" already exists, so nothing was added.`);
    load();
  }

  const setVisible = (s, approved) =>
    run(() => apiPatch(`/api/stops/${s._id}`, { approved }), `"${s.name}" is now ${approved ? 'visible' : 'hidden'}.`);

  function remove(s) {
    if (!window.confirm(`Delete "${s.name}" permanently?`)) return;
    run(() => apiDelete(`/api/stops/${s._id}`), `Deleted "${s.name}".`);
  }

  return (
    <section className="card wide">
      <h1>Admin</h1>
      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert ok">{notice}</p>}

      <AppSettings />

      <div className="title-row">
        <h2>Stops ({stops.length}, {hiddenCount} hidden)</h2>
        {!showAdd && (
          <button type="button" className="small" onClick={() => setShowAdd(true)}>Add stop</button>
        )}
      </div>
      <p className="muted small">
        Hide a bad or duplicate stop to remove it from the picker; rides that already use it keep showing it.
        Delete only works for stops no ride has used.
      </p>
      {showAdd && <AddPlaceForm onDone={added} onCancel={() => setShowAdd(false)} areas={areas} mapInfo={mapInfo} submitLabel="Add stop" />}

      <div className="row align-end">
        <label>
          Search
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, alias, area or who added it" />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={onlyHidden} onChange={(e) => setOnlyHidden(e.target.checked)} />
          Only hidden stops
        </label>
      </div>

      <ul className="admin-list">
        {shown.map((stop) =>
          editingId === stop._id ? (
            <li key={stop._id}>
              <StopForm initial={toFormValues(stop)} showApproved areas={areas} mapInfo={mapInfo} onSubmit={(v) => saveEdit(stop._id, v)} onCancel={() => setEditingId(null)} />
            </li>
          ) : (
            <li key={stop._id}>
              <div>
                <strong>{stop.name}</strong> {!stop.approved && <span className="badge cancelled">Hidden</span>}
                <div className="muted small">
                  {stop.area} · {STOP_TYPE_LABELS[stop.type]}
                  {stop.aliases?.length > 0 && <> · Also: {stop.aliases.join(', ')}</>}
                </div>
                <div className="muted small">
                  {stop.createdBy ? <>Added by {stop.createdBy.name} · </> : <>Seeded · </>}
                  <a href={osmLink(latOf(stop), lngOf(stop))} target="_blank" rel="noreferrer">
                    {latOf(stop)}, {lngOf(stop)}
                  </a>
                </div>
              </div>
              <div className="button-row">
                <button type="button" className="secondary small" onClick={() => setEditingId(stop._id)}>Edit</button>
                <button type="button" className="secondary small" onClick={() => setVisible(stop, !stop.approved)}>
                  {stop.approved ? 'Hide' : 'Show'}
                </button>
                <button type="button" className="secondary small" onClick={() => remove(stop)}>Delete</button>
              </div>
            </li>
          )
        )}
      </ul>
    </section>
  );
}

// App-wide settings (the Settings model): fuel prices and the matching radius.
function AppSettings() {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    apiGet('/api/settings')
      .then(({ settings: s }) => setForm({ petrolPrice: s.petrolPrice, dieselPrice: s.dieselPrice, matchRadiusM: s.matchRadiusM }))
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  }, []);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    try {
      await apiPatch('/api/settings', {
        petrolPrice: Number(form.petrolPrice),
        dieselPrice: Number(form.dieselPrice),
        matchRadiusM: Number(form.matchRadiusM),
      });
      setMessage({ type: 'ok', text: 'Settings saved. Rides posted from now on use these prices.' });
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage({ type: 'error', text: err.message });
    }
  }

  const field = (name, label, step) => (
    <label>
      {label}
      <input type="number" step={step} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
      {errors[name] && <span className="field-error">{errors[name]}</span>}
    </label>
  );

  return (
    <>
      <h2>Settings</h2>
      {message.text && <p className={`alert ${message.type}`}>{message.text}</p>}
      {form && (
        <form onSubmit={save} noValidate className="row align-end">
          {field('petrolPrice', 'Petrol (₹/litre)', '0.01')}
          {field('dieselPrice', 'Diesel (₹/litre)', '0.01')}
          {field('matchRadiusM', 'Match radius (m)', '50')}
          <button type="submit">Save settings</button>
        </form>
      )}
      <p className="muted small">
        Match radius: how close a rider's pickup or drop must be to a stop on a ride's route to match it (used by ride
        search).
      </p>
    </>
  );
}
