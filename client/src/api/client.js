// A small wrapper around fetch for calling our API.
// Paths are relative ("/api/..."), so in development they go through the Vite proxy.

// The error thrown when the server replies with an error. It keeps the
// HTTP status and the server's "details" (e.g. which form fields are wrong).
export class RequestError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request(method, path, body) {
  const res = await fetch(path, {
    method,
    credentials: 'include', // send the login cookie
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  // Our server always replies with JSON, but a proxy error (server down) might not.
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new RequestError(data?.message || `Request failed (${res.status})`, res.status, data?.details);
  }
  return data;
}

export const apiGet = (path) => request('GET', path);
export const apiPost = (path, body) => request('POST', path, body);
export const apiPatch = (path, body) => request('PATCH', path, body);
export const apiDelete = (path) => request('DELETE', path);

// Turns the server's validation details into { fieldName: message }, so each
// form can show the error under the right input. Nested paths like
// "emergencyContact.email" are kept as-is.
export function fieldErrors(err) {
  if (!Array.isArray(err?.details)) return {};
  const out = {};
  for (const d of err.details) {
    if (d.path && !out[d.path]) out[d.path] = d.message;
  }
  return out;
}
