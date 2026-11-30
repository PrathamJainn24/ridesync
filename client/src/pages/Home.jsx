import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Home() {
  const { user } = useAuth();
  // status is one of: 'loading' | 'ok' | 'error'
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    apiGet('/api/health')
      .then((data) => setStatus(data.ok ? 'ok' : 'error'))
      .catch(() => setStatus('error'));
  }, []);

  return (
    <>
      <h1>RideSync</h1>
      <p>Campus carpooling for students.</p>

      {user ? (
        <p>Welcome back, {user.name}. <Link to="/profile">Go to your profile</Link>.</p>
      ) : (
        <p>
          <Link to="/register">Create an account</Link> with your college email, or <Link to="/login">log in</Link>.
        </p>
      )}

      {status === 'loading' && <p className="status">API: checking…</p>}
      {status === 'ok' && <p className="status ok">API: OK</p>}
      {status === 'error' && <p className="status error">API: DOWN</p>}
    </>
  );
}
