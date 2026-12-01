import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { PageSkeleton } from './Skeleton.jsx';

// Wraps pages that need a logged-in user (and optionally a role, e.g. "admin").
// If nobody is logged in, it sends them to /login and remembers where they were going.
//
// This is only for user experience. The real protection is requireAuth and
// requireRole on the server: even if someone edits this code in the browser,
// the API still refuses their requests.
export default function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageSkeleton />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) return <p className="alert error">You don't have access to this page.</p>;
  return children;
}
