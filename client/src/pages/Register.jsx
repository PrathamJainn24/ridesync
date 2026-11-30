import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiPost, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const EMPTY = { name: '', email: '', password: '', confirmPassword: '', gender: '' };

export default function Register() {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/profile" replace />;

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setError('');

    // Checked here only for convenience; the server never sees confirmPassword.
    if (form.password !== form.confirmPassword) {
      setErrors({ confirmPassword: 'Passwords do not match' });
      return;
    }

    setSubmitting(true);
    try {
      const { confirmPassword, ...body } = form;
      const data = await apiPost('/api/auth/register', body);
      setSuccess(data.message);
      setForm(EMPTY);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  // After registering, there's nothing more to do here until they click the email link.
  if (success) {
    return (
      <section className="card">
        <h1>Check your email</h1>
        <p className="alert ok">{success}</p>
        <p className="muted">The link expires in 24 hours. Then <Link to="/login">log in</Link>.</p>
      </section>
    );
  }

  return (
    <section className="card">
      <h1>Create an account</h1>
      {error && <p className="alert error">{error}</p>}

      <form onSubmit={handleSubmit} noValidate>
        <label>
          Full name
          <input name="name" autoComplete="name" value={form.name} onChange={update} required />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </label>
        <label>
          College email
          <input name="email" type="email" autoComplete="email" value={form.email} onChange={update} required />
          {errors.email && <span className="field-error">{errors.email}</span>}
        </label>
        <label>
          Gender
          {/* Used for women-only rides, and can't be changed later. */}
          <select name="gender" value={form.gender} onChange={update} required>
            <option value="">Select…</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
          {errors.gender && <span className="field-error">{errors.gender}</span>}
        </label>
        <label>
          Password (at least 8 characters)
          <input name="password" type="password" autoComplete="new-password" value={form.password} onChange={update} required />
          {errors.password && <span className="field-error">{errors.password}</span>}
        </label>
        <label>
          Confirm password
          <input name="confirmPassword" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={update} required />
          {errors.confirmPassword && <span className="field-error">{errors.confirmPassword}</span>}
        </label>
        <button type="submit" disabled={submitting}>{submitting ? 'Creating account…' : 'Register'}</button>
      </form>

      <p className="muted">Already registered? <Link to="/login">Log in</Link></p>
    </section>
  );
}
