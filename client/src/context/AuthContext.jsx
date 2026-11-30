import { createContext, useContext, useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api/client.js';

const AuthContext = createContext(null);

// Holds "who is logged in" for the whole app.
// The login cookie is httpOnly, so JavaScript can't read it. Instead, on page
// load we ask the server (GET /api/auth/me) and it tells us who the cookie belongs to.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until /me has answered

  useEffect(() => {
    apiGet('/api/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null)) // 401 just means "not logged in"
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const data = await apiPost('/api/auth/login', { email, password });
    setUser(data.user); // the server has set the cookie; we just remember the user
    return data.user;
  }

  async function logout() {
    await apiPost('/api/auth/logout');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Usage in any component: const { user, login, logout } = useAuth();
export const useAuth = () => useContext(AuthContext);
