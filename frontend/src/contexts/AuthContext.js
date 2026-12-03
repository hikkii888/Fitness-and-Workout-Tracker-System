import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Spinner } from '../components/ui';
import { applyTheme, readStoredTheme } from '../lib/theme';
import { apiRequest } from '../services/api';

const AuthContext = createContext(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}

/** Who is signed in. The pages render once the session check has an answer. */
export function AuthProvider({ children }) {
  const [auth, setAuth] = useState({ status: 'loading', user: null, error: '' });
  const navigate = useNavigate();

  const checkSession = useCallback(() => apiRequest('/auth/me')
    .then(({ user }) => setAuth(user ? { status: 'signed-in', user, error: '' } : { status: 'signed-out', user: null, error: '' }))
    .catch((error) => setAuth({ status: error.status === 401 ? 'signed-out' : 'error', user: null, error: error.message })), []);

  const signIn = useCallback((user) => setAuth({ status: 'signed-in', user, error: '' }), []);

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Even if the request fails, clear local state.
    }
    setAuth({ status: 'signed-out', user: null, error: '' });
    navigate('/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    applyTheme(readStoredTheme());
    checkSession();
    const onExpired = () => setAuth({ status: 'signed-out', user: null, error: '' });
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [checkSession]);

  const value = useMemo(() => ({ user: auth.user, signIn, signOut }), [auth.user, signIn, signOut]);

  if (auth.status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted" role="status">
        <Spinner className="h-6 w-6" /><span className="sr-only">Loading</span>
      </div>
    );
  }
  if (auth.status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold">Can’t reach the server</h1>
        <p className="text-sm text-muted">{auth.error}</p>
        <button className="btn-primary" onClick={() => { setAuth({ status: 'loading', user: null, error: '' }); checkSession(); }} type="button">Try again</button>
      </div>
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
