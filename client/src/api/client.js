// A small wrapper around fetch for calling our API.
// Paths are relative ("/api/..."), so in development they go through the Vite proxy.
export async function apiGet(path) {
  const res = await fetch(path, {
    credentials: 'include', // send cookies (needed once JWT auth arrives in Phase 1)
  });

  // Our server always replies with JSON, but a proxy error (server down) might not.
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(data?.message || `Request failed with status ${res.status}`);
  }
  return data;
}
