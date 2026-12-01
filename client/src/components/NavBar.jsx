import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useUnreadCounts } from '../hooks/useUnreadCounts.js';
import NotificationBell from './NotificationBell.jsx';

// NavLink adds "active" to the class when its page is open.
const pill = ({ isActive }) => `nav-link nav-wide${isActive ? ' active' : ''}`;

// The logo mark: two stops joined by a route line (drawn here, no image file).
function RouteMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <path d="M6 20 C 6 12, 20 14, 20 6" fill="none" stroke="#0F8F82" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="6" cy="20" r="3.5" fill="#fff" stroke="#18213B" strokeWidth="2.5" />
      <circle cx="20" cy="6" r="3.5" fill="#18213B" />
    </svg>
  );
}

export default function NavBar() {
  const { user } = useAuth();
  return (
    <>
      <header className="navbar">
        <Link to="/" className="brand" aria-label="RideSync, home">
          <RouteMark />
          RideSync
        </Link>
        <nav aria-label="Main">
          {user ? (
            <UserLinks user={user} />
          ) : (
            <>
              <NavLink to="/login" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>Log in</NavLink>
              <NavLink to="/register" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>Register</NavLink>
            </>
          )}
        </nav>
      </header>
      {user && <TabBar />}
    </>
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
      {/* Wide screens: pills. On phones these hide, and the tab bar and the
          "More" menu below take over. */}
      {/* "end": only highlight Feed on exactly "/", not on every page */}
      <NavLink to="/" end className={pill}>Feed</NavLink>
      <NavLink to="/search" className={pill}>Search on map</NavLink>
      <NavLink to="/rides/new" className={pill}>Post a ride</NavLink>
      <NavLink to="/rides/mine" className={pill}>My rides{badge(totals.asDriver)}</NavLink>
      <NavLink to="/bookings" className={pill}>My bookings{badge(totals.asRider)}</NavLink>
      <NavLink to="/places/new" className={pill}>Add a place</NavLink>
      {user.role === 'admin' && <NavLink to="/admin" className={pill}>Admin</NavLink>}

      {/* Shown while the live connection is down; Socket.io keeps retrying. */}
      {socket && !connected && <span className="offline" title="Live updates paused">Reconnecting…</span>}
      <NotificationBell />
      <NavLink to="/profile" className={pill}>{user.name}</NavLink>
      <button type="button" className="link-button nav-wide" onClick={handleLogout}>Log out</button>

      {/* Phones only: the links that don't fit in the tab bar. */}
      <details className="more-menu">
        <summary>More{badge(totals.asRider)}</summary>
        <div className="more-menu-list">
          <Link to="/bookings">My bookings{badge(totals.asRider)}</Link>
          <Link to="/places/new">Add a place</Link>
          {user.role === 'admin' && <Link to="/admin">Admin</Link>}
          <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
        </div>
      </details>
    </>
  );
}

// Phones (< 700px): a fixed bottom tab bar. Icons are simple inline SVGs.
const ICONS = {
  feed: <path d="M4 6h16M4 12h16M4 18h10" />,
  map: (
    <>
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
  post: <path d="M12 5v14M5 12h14" />,
  rides: (
    <>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8 16.5C11 13 13 11 16 7.5" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
};

function TabIcon({ name }) {
  return (
    <span className="tab-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONS[name]}
      </svg>
    </span>
  );
}

function TabBar() {
  const { totals } = useUnreadCounts();
  const tab = (extra = '') => ({ isActive }) => `tab-link ${extra}${isActive ? ' active' : ''}`;
  return (
    <nav className="tabbar" aria-label="Main (mobile)">
      <NavLink to="/" end className={tab()}>
        <TabIcon name="feed" />
        Feed
      </NavLink>
      <NavLink to="/search" className={tab()}>
        <TabIcon name="map" />
        Map
      </NavLink>
      <NavLink to="/rides/new" className={tab('post')}>
        <TabIcon name="post" />
        Post
      </NavLink>
      <NavLink to="/rides/mine" className={tab()}>
        <TabIcon name="rides" />
        <span>
          My rides
          {totals.asDriver > 0 && <span className="count" aria-label={`${totals.asDriver} unread`}>{totals.asDriver}</span>}
        </span>
      </NavLink>
      <NavLink to="/profile" className={tab()}>
        <TabIcon name="profile" />
        Profile
      </NavLink>
    </nav>
  );
}
