import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiGet, apiPatch } from '../api/client.js';
import { STATUS_LABELS } from '../constants.js';
import { formatDateTime, routeWords, rupees } from '../utils/format.js';
import { PageSkeleton } from '../components/Skeleton.jsx';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TEMPLATE_STATUS = { active: 'Active', paused: 'Paused', stopped: 'Stopped' };

// One repeating ride (template): its rule, its upcoming rides, and controls.
export default function RecurringRide() {
  const { id } = useParams();
  const [data, setData] = useState(null); // { template, rides }
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () =>
    apiGet(`/api/recurring/${id}`)
      .then(setData)
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function act(path, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setError('');
    setNotice('');
    try {
      const r = await apiPatch(`/api/recurring/${id}/${path}`);
      if (path === 'stop') {
        setNotice(
          `Stopped. ${r.cancelled} upcoming ride(s) cancelled.` +
            (r.kept.length ? ` ${r.kept.length} ride(s) with accepted riders were kept: cancel them from My rides if you can't drive.` : '')
        );
      }
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !data) return <p className="alert error">{error}</p>;
  if (!data) return <PageSkeleton />;
  const { template: t, rides } = data;

  return (
    <section className="card wide">
      <div className="title-row">
        <h1>{routeWords(t)}</h1>
        <span className={`badge ${t.status === 'active' ? 'scheduled' : 'cancelled'}`}>{TEMPLATE_STATUS[t.status]}</span>
      </div>
      <p>
        Repeats {t.daysOfWeek.map((d) => DAY_NAMES[d]).join(', ')} at {t.timeOfDay}, from {t.startDate} until {t.endDate} ·{' '}
        {rupees(t.pricePerSeat)} per seat · {t.seatsTotal} seats{t.womenOnly && ' · Women only'}
      </p>
      <p className="muted small">Rides are posted automatically for the next 7 days, so riders can find and book them.</p>

      {error && <p className="alert error" role="alert">{error}</p>}
      {notice && <p className="alert ok">{notice}</p>}

      <div className="button-row">
        {t.status === 'active' && (
          <button type="button" className="secondary" onClick={() => act('pause')}>Pause</button>
        )}
        {t.status === 'paused' && <button type="button" onClick={() => act('resume')}>Resume</button>}
        {t.status !== 'stopped' && (
          <button
            type="button"
            className="danger"
            onClick={() =>
              act('stop', 'Stop this repeating ride for good? Upcoming rides without accepted riders will be cancelled.')
            }
          >
            Stop
          </button>
        )}
      </div>

      <h2>Upcoming rides</h2>
      {rides.length === 0 && (
        <p className="muted">
          {t.status === 'active'
            ? 'No rides in the next 7 days (none of the chosen days fall in that window yet).'
            : 'No upcoming rides: this repeating ride is ' + TEMPLATE_STATUS[t.status].toLowerCase() + '.'}
        </p>
      )}
      <ul className="ride-list">
        {rides.map((r) => (
          <li key={r._id} className="ride-item">
            <div className="ride-top">
              <Link to={`/rides/${r._id}`}>{formatDateTime(r.departureTime)}</Link>
              <span className={`badge ${r.status}`}>{STATUS_LABELS[r.status]}</span>
            </div>
            <p className="muted small">
              {r.seatsAvailable}/{r.seatsTotal} seats free · {r.acceptedBookings} accepted rider(s)
            </p>
          </li>
        ))}
      </ul>
      <p>
        <Link to="/rides/mine">My rides</Link>
      </p>
    </section>
  );
}
