import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function NavBar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <header className="navbar">
      <Link to="/" className="brand">RideSync</Link>
      <nav>
        {user ? (
          <>
            {/* "end": only highlight Feed on exactly "/", not on every page */}
            <NavLink to="/" end>Feed</NavLink>
            <NavLink to="/search">Search on map</NavLink>
            <NavLink to="/rides/new">+ Post</NavLink>
            <NavLink to="/rides/mine">My rides</NavLink>
            <NavLink to="/bookings">My bookings</NavLink>
            <NavLink to="/places/new">Add a place</NavLink>
            {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
            <NavLink to="/profile">{user.name}</NavLink>
            <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
          </>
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
