import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

/** For signed-out users only. After sign-in, go back to the page that asked for it. */
function PublicOnlyRoute({ children }) {
  const { user } = useAuth();
  const from = useLocation().state?.from;
  if (user) return <Navigate replace to={from && !/^\/(login|signup)\b/.test(from) ? from : '/'} />;
  return children;
}

export default PublicOnlyRoute;
