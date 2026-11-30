import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { apiPost, fieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Where ProtectedRoute was trying to send them before redirecting here.
  const from = location.state?.from || '/profile';

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [notVerified, setNotVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={from} replace />;

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    setMessage('');
    setNotVerified(false);
    try {
      await login(form.email, form.password);
      navigate(from, { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage(err.message);
      // The server marks this case so we can offer to resend the email.
      setNotVerified(err.details?.code === 'EMAIL_NOT_VERIFIED');
    } finally {
      setSubmitting(false);
    }
  }

  async function resend() {
    try {
      const data = await apiPost('/api/auth/resend-verification', { email: form.email });
      setMessage(data.message);
      setNotVerified(false);
    } catch (err) {
      setMessage(err.message);
    }
  }

  return (
    <section className="card">
      <h1>Log in</h1>
      {message && <p className="alert error">{message}</p>}
      {notVerified && (
        <button type="button" className="secondary" onClick={resend}>Resend verification email</button>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <label>
          College email
          <input name="email" type="email" autoComplete="email" value={form.email} onChange={update} required />
          {errors.email && <span className="field-error">{errors.email}</span>}
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" value={form.password} onChange={update} required />
          {errors.password && <span className="field-error">{errors.password}</span>}
        </label>
        <button type="submit" disabled={submitting}>{submitting ? 'Logging in…' : 'Log in'}</button>
      </form>

      <p className="muted">No account yet? <Link to="/register">Register</Link></p>
    </section>
  );
}
