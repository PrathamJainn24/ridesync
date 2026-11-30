import { useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';
import AddPlaceForm from '../components/AddPlaceForm.jsx';

// "Add a place": any student can add a stop, and it is usable straight away.
export default function AddPlace() {
  const [areas, setAreas] = useState([]);
  const [mapInfo, setMapInfo] = useState(null); // service area for the map
  const [message, setMessage] = useState('');
  const [formKey, setFormKey] = useState(0); // changing a component's key resets its state

  useEffect(() => {
    apiGet('/api/stops')
      .then((d) => {
        setAreas([...new Set(d.stops.map((s) => s.area))]);
        setMapInfo({ serviceArea: d.serviceArea, centre: d.centre });
      })
      .catch(() => {}); // the text fields still work without these
  }, []);

  function done(stop, created) {
    setMessage(
      created
        ? `Added "${stop.name}". Anyone can pick it in the ride form now.`
        : `"${stop.name}" is already a stop, so nothing new was added.`
    );
    setFormKey((k) => k + 1); // clear the form for the next place
  }

  return (
    <section className="card">
      <h1>Add a place</h1>
      <p className="muted">Missing a pickup point? Add it here and anyone can use it straight away.</p>
      {message && <p className="alert ok">{message}</p>}
      <AddPlaceForm key={formKey} onDone={done} areas={areas} mapInfo={mapInfo} />
    </section>
  );
}
