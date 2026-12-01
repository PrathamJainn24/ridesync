import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Feed from './Feed.jsx';
import { CardSkeletons } from '../components/Skeleton.jsx';

// Logged in: the ride feed. Logged out: a short welcome.
export default function Home() {
  const { user, loading } = useAuth();
  if (loading) return <CardSkeletons />;
  if (user) return <Feed />;

  return (
    <section className="card">
      <h1>RideSync</h1>
      <p>Campus carpooling for students: offer a ride or find a seat, split fuel costs, no phone numbers shared.</p>
      <p>
        <Link to="/register">Create an account</Link> with your college email, or <Link to="/login">log in</Link>.
      </p>
    </section>
  );
}
