import { useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';

export default function Home() {
  // status is one of: 'loading' | 'ok' | 'error'
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet('/api/health')
      .then((data) => setStatus(data.ok ? 'ok' : 'error'))
      .catch((err) => {
        setError(err.message);
        setStatus('error');
      });
  }, []);

  return (
    <main className="container">
      <h1>RideSync</h1>
      <p>Campus carpooling for students.</p>

      {status === 'loading' && <p className="status">API: checking…</p>}
      {status === 'ok' && <p className="status ok">API: OK</p>}
      {status === 'error' && (
        <p className="status error">API: DOWN{error && ` (${error})`}</p>
      )}
    </main>
  );
}
