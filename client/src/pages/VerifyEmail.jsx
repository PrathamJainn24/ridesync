import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiPost } from '../api/client.js';

// Opened from the link in the verification email: /verify-email?token=...
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState({ status: 'loading', message: '' });

  // In development, React StrictMode runs effects twice. The token works only
  // once, so the second call would fail and show an error even though
  // verification succeeded. This ref makes sure we send it only once.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;

    if (!token) {
      setState({ status: 'error', message: 'This link is missing its token.' });
      return;
    }
    apiPost('/api/auth/verify-email', { token })
      .then((data) => setState({ status: 'ok', message: data.message }))
      .catch((err) => setState({ status: 'error', message: err.message }));
  }, [token]);

  return (
    <section className="card">
      <h1>Email verification</h1>
      {state.status === 'loading' && <p className="muted">Verifying…</p>}
      {state.status === 'ok' && <p className="alert ok">{state.message}</p>}
      {state.status === 'error' && <p className="alert error">{state.message}</p>}
      {state.status !== 'loading' && <p><Link to="/login">Go to log in</Link></p>}
    </section>
  );
}
