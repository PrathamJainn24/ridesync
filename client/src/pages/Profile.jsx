import { useState } from 'react';
import { apiPatch, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Profile() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({
    name: user.name,
    contactName: user.emergencyContact?.name || '',
    contactEmail: user.emergencyContact?.email || '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState({ type: '', text: '' });
  const [saving, setSaving] = useState(false);

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage({ type: '', text: '' });

    const body = { name: form.name };
    // Only send the emergency contact if they filled something in.
    if (form.contactName || form.contactEmail) {
      body.emergencyContact = { name: form.contactName, email: form.contactEmail };
    }

    try {
      const data = await apiPatch('/api/users/me', body);
      setUser(data.user); // so the navbar shows the new name straight away
      setMessage({ type: 'ok', text: 'Profile saved.' });
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h1>Your profile</h1>
      <dl className="details">
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Gender</dt>
        <dd className="capitalize">{user.gender}</dd>
        <dt>Rating</dt>
        <dd>{user.ratingCount > 0 ? `${user.ratingAvg.toFixed(1)} (${user.ratingCount})` : 'No ratings yet'}</dd>
      </dl>

      {message.text && <p className={`alert ${message.type}`}>{message.text}</p>}

      <form onSubmit={handleSubmit} noValidate>
        <label>
          Name
          <input name="name" value={form.name} onChange={update} required />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </label>

        <h2>Emergency contact</h2>
        <p className="muted">Emailed if you press SOS during a ride. Never shown to other users.</p>
        <label>
          Contact name
          <input name="contactName" value={form.contactName} onChange={update} />
          {errors['emergencyContact.name'] && <span className="field-error">{errors['emergencyContact.name']}</span>}
        </label>
        <label>
          Contact email
          <input name="contactEmail" type="email" value={form.contactEmail} onChange={update} />
          {errors['emergencyContact.email'] && <span className="field-error">{errors['emergencyContact.email']}</span>}
        </label>

        <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </form>
    </section>
  );
}
