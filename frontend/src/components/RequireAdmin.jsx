import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

export default function RequireAdmin({ children }) {
  const { user } = useAuth();
  if (user?.role === 'admin') return children;

  return (
    <section className="panel access-denied" role="alert">
      <span className="eyebrow">403 · ACCESS DENIED</span>
      <h1>Administrator access required</h1>
      <p>Your account does not have permission to manage users.</p>
      <Link className="button button-secondary" to="/">Return to overview</Link>
    </section>
  );
}
