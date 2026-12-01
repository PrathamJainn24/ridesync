import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { SocketProvider } from './context/SocketContext.jsx';
import NavBar from './components/NavBar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import EmptyState from './components/EmptyState.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import Profile from './pages/Profile.jsx';
import PostRide from './pages/PostRide.jsx';
import MyRides from './pages/MyRides.jsx';
import RideDetail from './pages/RideDetail.jsx';
import SearchRides from './pages/SearchRides.jsx';
import MyBookings from './pages/MyBookings.jsx';
import LiveRide from './pages/LiveRide.jsx';
import RateRide from './pages/RateRide.jsx';
import RecurringRide from './pages/RecurringRide.jsx';
import AddPlace from './pages/AddPlace.jsx';
import Admin from './pages/Admin.jsx';

// Shorthand for pages that need a logged-in user (and optionally a role).
const protect = (page, role) => <ProtectedRoute role={role}>{page}</ProtectedRoute>;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        {/* Inside AuthProvider: the socket connects only while someone is logged in */}
        <SocketProvider>
          <NavBar />
          <main className="container">
            <Routes>
              {/* Home: the ride feed when logged in, a welcome page otherwise */}
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              {/* The link in the verification email points here */}
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/profile" element={protect(<Profile />)} />
              <Route path="/rides/new" element={protect(<PostRide />)} />
              <Route path="/rides/mine" element={protect(<MyRides />)} />
              {/* React Router prefers exact paths like /rides/new over /rides/:id */}
              <Route path="/rides/:id" element={protect(<RideDetail />)} />
              {/* After a completed ride: ratings and the cost summary */}
              <Route path="/rides/:id/rate" element={protect(<RateRide />)} />
              <Route path="/recurring/:id" element={protect(<RecurringRide />)} />
              <Route path="/search" element={protect(<SearchRides />)} />
              <Route path="/bookings" element={protect(<MyBookings />)} />
              {/* The rider's live tracking page for one accepted booking */}
              <Route path="/bookings/:id/live" element={protect(<LiveRide />)} />
              <Route path="/places/new" element={protect(<AddPlace />)} />
              <Route path="/admin" element={protect(<Admin />, 'admin')} />
              <Route
                path="*"
                element={
                  <EmptyState title="Page not found" action={<Link to="/" className="button">Go to the feed</Link>}>
                    The link may be old or mistyped.
                  </EmptyState>
                }
              />
            </Routes>
          </main>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
