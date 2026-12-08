import { useState } from 'react';
import { sendJson } from '../services/api';
import Icon from '../components/Icon';
import { ErrorAlert, Field, Spinner } from '../components/ui';

function AuthScreen({ mode: routeMode = 'login', onAuthenticated, onModeChange }) {
  const mode = routeMode === 'signup' ? 'register' : 'signin';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  const update = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setErrors((current) => ({ ...current, [key]: '' }));
  };

  const validate = () => {
    const next = {};
    if (isRegister && form.name.trim().length < 2) next.name = 'Please enter your name (at least 2 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (isRegister && form.password.length < 8) next.password = 'Use at least 8 characters.';
    if (!isRegister && !form.password) next.password = 'Enter your password.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !validate()) return;
    setBusy(true);
    setError('');
    try {
      const body = isRegister ? form : { email: form.email, password: form.password };
      const result = await sendJson(isRegister ? '/auth/register' : '/auth/login', 'POST', body);
      onAuthenticated(result.user);
    } catch (requestError) {
      setError(requestError.message);
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#0f2a24] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#c4ee4a]/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5 text-xl font-bold">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#c4ee4a] text-[#0f2a24]"><Icon className="h-5 w-5" name="bolt" /></span>
          form.
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">Train with a plan.<br />Watch the numbers move.</h1>
          <p className="mt-4 text-base text-white/70">Personalized weekly plans, a focused workout logger with rest timers, and progress charts built from your own sets.</p>
          <ul className="mt-8 space-y-3 text-sm text-white/80">
            {['Plans for strength, fitness, weight loss, or staying active', 'Log sets, reps, and weight in seconds', 'Personal records, streaks, and weekly trends'].map((item) => (
              <li className="flex items-center gap-3" key={item}>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#c4ee4a]/20 text-[#c4ee4a]"><Icon className="h-3.5 w-3.5" name="check" /></span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">Your data stays on this computer’s local server.</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 flex items-center gap-2.5 text-xl font-bold lg:hidden">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-fg"><Icon className="h-5 w-5" name="bolt" /></span>
            form.
          </div>
          <h2 className="text-2xl font-bold tracking-tight">{isRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mt-1 text-sm text-muted">
            {isRegister ? 'It takes less than a minute.' : 'Sign in to continue your training.'}
          </p>

          <form className="mt-8 space-y-4" noValidate onSubmit={submit}>
            {isRegister && (
              <Field error={errors.name} label="Name">
                <input autoComplete="name" className="input" maxLength={100} onChange={update('name')} placeholder="Alex Morgan" value={form.name} />
              </Field>
            )}
            <Field error={errors.email} label="Email">
              <input autoComplete="email" className="input" inputMode="email" maxLength={254} onChange={update('email')} placeholder="you@example.com" type="email" value={form.email} />
            </Field>
            <Field error={errors.password} hint={isRegister ? 'At least 8 characters.' : undefined} label="Password">
              <div className="relative">
                <input
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  className="input pr-16"
                  maxLength={128}
                  onChange={update('password')}
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                />
                <button className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-2 text-xs font-semibold text-muted hover:text-ink" onClick={() => setShowPassword((value) => !value)} type="button">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </Field>
            <ErrorAlert message={error} />
            <button className="btn-primary w-full" disabled={busy} type="submit">
              {busy && <Spinner />}
              {isRegister ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isRegister ? 'Already have an account?' : 'New here?'}{' '}
            <button
              className="font-semibold text-brand hover:underline"
              onClick={() => { onModeChange(isRegister ? 'login' : 'signup'); setError(''); setErrors({}); }}
              type="button"
            >
              {isRegister ? 'Sign in' : 'Create an account'}
            </button>
          </p>
          {isRegister && (
            <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
              Upgrading from the earlier version? The first account created on this computer keeps your existing workouts, goal, and plan.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export default AuthScreen;
