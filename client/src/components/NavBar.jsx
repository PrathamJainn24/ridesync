import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useUnreadCounts } from '../hooks/useUnreadCounts.js';
import NotificationBell from './NotificationBell.jsx';

export default function NavBar() {
  const { user } = useAuth();
  return (
    <header className="navbar">
      <Link to="/" className="brand">RideSync</Link>
      <nav>
        {user ? (
          <UserLinks user={user} />
        ) : (
          <>
            <NavLink to="/login">Log in</NavLink>
            <NavLink to="/register">Register</NavLink>
          </>
        )}
      </nav>
    </header>
  );
}

// A separate component so its hooks (unread counts, socket) only run while
// someone is logged in.
function UserLinks({ user }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { totals } = useUnreadCounts();
  const { socket, connected } = useSocket();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const badge = (n) => (n > 0 ? <span className="count" aria-label={`${n} unread`}>{n}</span> : null);

  return (
    <>
      {/* "end": only highlight Feed on exactly "/", not on every page */}
      <NavLink to="/" end>Feed</NavLink>
      <NavLink to="/search">Search on map</NavLink>
      <NavLink to="/rides/new">+ Post</NavLink>
      <NavLink to="/rides/mine">My rides{badge(totals.asDriver)}</NavLink>
      <NavLink to="/bookings">My bookings{badge(totals.asRider)}</NavLink>
      <NavLink to="/places/new">Add a place</NavLink>
      {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
      <NotificationBell />
      <NavLink to="/profile">{user.name}</NavLink>
      <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
      {/* Shown while the live connection is down; Socket.io keeps retrying. */}
      {socket && !connected && <span className="offline" title="Live updates paused">Reconnecting…</span>}
    </>
  );
}
