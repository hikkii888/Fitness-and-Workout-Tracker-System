import { useEffect, useState } from 'react';
import { apiRequest, sendJson } from '../src/services/api.js';
import { ErrorAlert, Field, Spinner } from '../src/components/ui.js';
import { applyTheme, readStoredTheme } from '../src/lib/theme.js';
import Icon from '../src/components/Icon.js';
import AdminPortal from './AdminPortal.jsx';

// In dev the member app runs on its own Vite port; when built, both are served by Express.
// GitHub Codespaces puts the port in the host name instead: <name>-5174.app.github.dev.
const CODESPACES_HOST = window.location.hostname.endsWith('.app.github.dev');
const APP_URL = !import.meta.env.DEV ? '/'
  : CODESPACES_HOST ? `https://${window.location.hostname.replace(/-5174\./, '-5173.')}/`
  : `${window.location.protocol}//${window.location.hostname}:5173/`;

function Brand() {
  return (
    <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-fg"><Icon className="h-[18px] w-[18px]" name="bolt" /></span>
      form<span className="-ml-2 text-brand">.</span>
      <span className="chip-accent ml-1">Admin</span>
    </div>
  );
}

function AdminApp() {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    applyTheme(readStoredTheme());
    let active = true;
    apiRequest('/auth/me')
      .then(({ user: sessionUser }) => {
        if (!active) return;
        setUser(sessionUser);
        if (sessionUser && !sessionUser.isAdmin) setError('This account is not configured for admin access.');
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setStatus('ready'); });
    return () => { active = false; };
  }, []);

  const signIn = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await sendJson('/auth/login', 'POST', { email, password });
      setUser(result.user);
      if (!result.user.isAdmin) setError('This account is not configured for admin access.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    setError('');
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      setUser(null);
      setPassword('');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand />
          {user?.isAdmin && (
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted sm:inline">{user.name}</span>
              <a className="btn-ghost btn-sm" href={APP_URL}><Icon name="arrow-left" />Back to app</a>
              <button className="btn-secondary btn-sm text-danger" onClick={signOut} type="button"><Icon name="logout" />Sign out</button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {status === 'checking' ? (
          <p className="flex items-center gap-2 text-sm text-muted" role="status"><Spinner />Checking admin access…</p>
        ) : user?.isAdmin ? (
          <>
            <ErrorAlert className="mb-4" message={error} />
            <AdminPortal currentUser={user} />
          </>
        ) : user ? (
          <section aria-labelledby="admin-access-title" className="card card-pad mx-auto max-w-lg text-center">
            <p className="eyebrow">Admin access required</p>
            <h1 className="mt-2 text-xl font-bold" id="admin-access-title">This account can’t open the admin portal.</h1>
            <p className="mt-2 text-sm text-muted">Sign in with an account listed in the server’s <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">ADMIN_EMAILS</code> setting, or ask an admin to make you one.</p>
            <ErrorAlert className="mt-4 text-left" message={error} />
            <button className="btn-primary mt-5" onClick={() => { setUser(null); setError(''); }} type="button">Use another account</button>
          </section>
        ) : (
          <section aria-labelledby="admin-signin-title" className="card card-pad mx-auto max-w-sm animate-fade-up">
            <p className="eyebrow">Administrator portal</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight" id="admin-signin-title">Sign in to manage Form.</h1>
            <p className="mt-1 text-sm text-muted">Use an existing administrator account to continue.</p>
            <form className="mt-6 space-y-4" onSubmit={signIn}>
              <Field label="Email address">
                <input autoComplete="email" className="input" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
              </Field>
              <Field label="Password">
                <input autoComplete="current-password" className="input" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
              </Field>
              <ErrorAlert message={error} />
              <button className="btn-primary w-full" disabled={submitting} type="submit">{submitting && <Spinner />}{submitting ? 'Signing in…' : 'Sign in'}</button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}

export default AdminApp;
