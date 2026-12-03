import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

/** For signed-in users only. Others go to the login page, which remembers the page they asked for. */
function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate replace state={{ from: location.pathname }} to="/login" />;
  return children;
}

export default ProtectedRoute;
