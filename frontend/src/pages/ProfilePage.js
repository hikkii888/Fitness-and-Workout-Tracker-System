import { useState } from 'react';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import Icon from '../component/Icon';
import { LineChart } from '../components/charts';
import { Avatar, ErrorAlert, Field, Modal, PageHeader, Segmented, Spinner } from '../components/ui';
import { formatDate, formatWeight, kgToUnit, localDateKey, roundWeight, unitToKg } from '../lib/format';
import { normalizeFitnessProfile } from '../workoutPlan';
import { downloadFile, workoutsToCsv } from '../lib/exportCsv';
import { MEASUREMENTS, formatMeasurement, fromDisplay, lengthUnit } from '../lib/measurements';

function Section({ title, description, children }) {
  return (
    <section className="card grid gap-6 p-5 sm:p-6 lg:grid-cols-[240px_1fr]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function useSaver() {
  const { setUser, notify } = useApp();
  const [saving, setSaving] = useState('');
  const [error, setError] = useState({});
  const save = async (key, body, message = 'Settings saved.') => {
    setSaving(key);
    setError((current) => ({ ...current, [key]: '' }));
    try {
      const { user } = await sendJson('/auth/profile', 'PATCH', body);
      setUser(user);
      notify(message);
      return true;
    } catch (requestError) {
      setError((current) => ({ ...current, [key]: requestError.message }));
      return false;
    } finally {
      setSaving('');
    }
  };
  return { saving, error, save };
}

function BodyWeightSection() {
  const { bodyWeights, setBodyWeights, units, notify } = useApp();
  const [date, setDate] = useState(() => localDateKey());
  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    const kg = unitToKg(weight.replace(',', '.'), units);
    if (!kg || kg < 20 || kg > 400) return setError(`Enter a weight between ${units === 'lb' ? '44 and 880 lb' : '20 and 400 kg'}.`);
    if (!date || date > localDateKey()) return setError('Choose today or an earlier date.');
    setBusy(true);
    setError('');
    try {
      const saved = await sendJson(`/body-weights/${date}`, 'PUT', { weightKg: kg });
      setBodyWeights((current) => [...current.filter((entry) => entry.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date)));
      setWeight('');
      notify('Weight logged.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (entry) => {
    try {
      await apiRequest(`/body-weights/${entry.date}`, { method: 'DELETE' });
      setBodyWeights((current) => current.filter((item) => item.date !== entry.date));
      notify('Entry removed.');
    } catch (requestError) {
      notify(requestError.message, 'error');
    }
  };
  return (
    <Section description="Log your weight regularly (same time of day is best) to see the trend." title="Body weight">
      <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={submit}>
        <Field className="sm:w-44" label="Date"><input className="input" max={localDateKey()} onChange={(event) => setDate(event.target.value)} type="date" value={date} /></Field>
        <Field className="sm:w-40" label={`Weight (${units})`}><input className="input" inputMode="decimal" onChange={(event) => setWeight(event.target.value)} placeholder={units === 'lb' ? '165' : '75.0'} value={weight} /></Field>
        <button className="btn-primary" disabled={busy || !weight} type="submit">{busy ? <Spinner /> : <Icon name="plus" />}Log weight</button>
      </form>
      <ErrorAlert className="mt-3" message={error} />
      {bodyWeights.length > 1 && (
        <div className="mt-5">
          <LineChart ariaLabel="Body weight trend" formatValue={(value) => `${roundWeight(value)} ${units}`} height={160} points={bodyWeights.map((entry) => ({ label: formatDate(entry.date, { month: 'short', day: 'numeric' }), title: formatDate(entry.date), value: kgToUnit(entry.weightKg, units) }))} />
        </div>
      )}
      {bodyWeights.length > 0 && (
        <ul className="mt-4 max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {[...bodyWeights].reverse().map((entry) => (
            <li className="flex items-center justify-between px-3 py-2 text-sm" key={entry.date}>
              <span className="text-muted">{formatDate(entry.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className="flex items-center gap-2"><strong className="tabular-nums">{formatWeight(entry.weightKg, units)}</strong>
                <button aria-label={`Delete weight for ${entry.date}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => remove(entry)} type="button"><Icon name="trash" /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function MeasurementsSection() {
  const { bodyMeasurements, setBodyMeasurements, units, notify } = useApp();
  const [date, setDate] = useState(() => localDateKey());
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unit = lengthUnit(units);

  const submit = async (event) => {
    event.preventDefault();
    const body = {};
    for (const { key, label } of MEASUREMENTS) {
      const value = fromDisplay(key, values[key], units);
      if (Number.isNaN(value)) return setError(`${label} must be a number.`);
      body[key] = value;
    }
    if (Object.values(body).every((value) => value === null)) return setError('Enter at least one measurement.');
    if (!date || date > localDateKey()) return setError('Choose today or an earlier date.');
    setBusy(true);
    setError('');
    try {
      const saved = await sendJson(`/body-measurements/${date}`, 'PUT', body);
      setBodyMeasurements((current) => [...current.filter((entry) => entry.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date)));
      setValues({});
      notify('Measurements saved.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const remove = async (entry) => {
    try {
      await apiRequest(`/body-measurements/${entry.date}`, { method: 'DELETE' });
      setBodyMeasurements((current) => current.filter((item) => item.date !== entry.date));
      notify('Entry removed.');
    } catch (requestError) {
      notify(requestError.message, 'error');
    }
  };

  return (
    <Section description={`Track how your body changes beyond the scale. Lengths in ${unit === 'in' ? 'inches' : 'centimetres'}; fill in only what you measure. Saving the same date again updates it.`} title="Body measurements">
      <form className="space-y-4" onSubmit={submit}>
        <Field className="sm:w-44" label="Date"><input className="input" max={localDateKey()} onChange={(event) => setDate(event.target.value)} type="date" value={date} /></Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {MEASUREMENTS.map(({ key, label, percent }) => (
            <Field key={key} label={`${label} (${percent ? '%' : unit})`}>
              <input className="input" inputMode="decimal" onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} placeholder="—" value={values[key] ?? ''} />
            </Field>
          ))}
        </div>
        <ErrorAlert message={error} />
        <button className="btn-primary" disabled={busy} type="submit">{busy ? <Spinner /> : <Icon name="plus" />}Save measurements</button>
      </form>
      {bodyMeasurements.length > 0 && (
        <div className="relative mt-5 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-3 py-2">Date</th>
                {MEASUREMENTS.map(({ key, label }) => <th className="px-2 py-2" key={key}>{label}</th>)}
                <th className="px-2 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {[...bodyMeasurements].reverse().map((entry) => (
                <tr className="border-b border-line/60 last:border-0" key={entry.date}>
                  <td className="whitespace-nowrap px-3 py-2 text-muted">{formatDate(entry.date, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                  {MEASUREMENTS.map(({ key }) => <td className="whitespace-nowrap px-2 py-2 tabular-nums" key={key}>{formatMeasurement(key, entry[key], units)}</td>)}
                  <td className="px-2 py-1 text-right"><button aria-label={`Delete measurements for ${entry.date}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => remove(entry)} type="button"><Icon name="trash" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function DataExportSection() {
  const { workouts, units, notify } = useApp();
  const [busy, setBusy] = useState('');
  const today = localDateKey();
  const exportJson = async () => {
    setBusy('json');
    try {
      const data = await apiRequest('/export');
      downloadFile(`form-export-${today}.json`, JSON.stringify(data, null, 2), 'application/json');
      notify('Your data was downloaded.');
    } catch (requestError) {
      notify(requestError.message, 'error');
    } finally {
      setBusy('');
    }
  };
  const exportCsv = () => {
    downloadFile(`form-workouts-${today}.csv`, workoutsToCsv(workouts, units), 'text/csv;charset=utf-8');
    notify('Workout sets downloaded as CSV.');
  };
  return (
    <Section description="Download a copy of everything saved to your account. Files stay on your computer." title="Your data">
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" disabled={busy === 'json'} onClick={exportJson} type="button">{busy === 'json' ? <Spinner /> : <Icon name="note" />}Download all data (JSON)</button>
        <button className="btn-secondary" disabled={!workouts.length} onClick={exportCsv} type="button"><Icon name="layers" />Download workout sets (CSV)</button>
      </div>
      <p className="mt-3 text-xs text-muted">
        JSON includes your profile, goal, plan, workouts, body weights, routines, custom exercises, and favorites.
        The CSV has one row per set and opens in Excel or Google Sheets{workouts.length ? '' : ' (log a workout first)'}.
      </p>
    </Section>
  );
}

const GENDER_OPTIONS = ['Woman', 'Man', 'Non-binary', 'Self-describe', 'Prefer not to say'];
const ADDRESS_FIELDS = [
  ['phone', 'Phone number', 'tel', 30, 'tel'],
  ['addressLine1', 'Street address', 'address-line1', 160],
  ['addressLine2', 'Apartment, suite, etc.', 'address-line2', 160],
  ['city', 'City', 'address-level2', 100],
  ['region', 'State / province / region', 'address-level1', 100],
  ['postalCode', 'Postal code', 'postal-code', 24],
  ['country', 'Country', 'country-name', 100],
];

/** Personal details, photo, and contact/address (originally the team's profile page). */
function PersonalInfoSection() {
  const { user, setUser, notify } = useApp();
  const initialFields = () => ({
    name: user.name,
    email: user.email,
    age: user.age ?? '',
    gender: user.gender || '',
    phone: user.phone || '',
    addressLine1: user.addressLine1 || '',
    addressLine2: user.addressLine2 || '',
    city: user.city || '',
    region: user.region || '',
    postalCode: user.postalCode || '',
    country: user.country || '',
  });
  const [fields, setFields] = useState(initialFields);
  const [avatarDataUrl, setAvatarDataUrl] = useState(user.avatarDataUrl || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const change = (event) => setFields((current) => ({ ...current, [event.target.name]: event.target.value }));

  const chooseAvatar = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setError('Choose a PNG, JPEG, or WebP image.');
    if (file.size > 512 * 1024) return setError('Your photo must be smaller than 512 KB.');
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? setAvatarDataUrl(reader.result) : setError('Could not read the selected photo.'));
    reader.onerror = () => setError('Could not read the selected photo.');
    reader.readAsDataURL(file);
    return undefined;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (fields.name.trim().length < 2) return setError('Name must be at least 2 characters.');
    if (fields.age !== '' && (!Number.isInteger(Number(fields.age)) || Number(fields.age) < 13 || Number(fields.age) > 120)) {
      return setError('Age must be between 13 and 120, or left blank.');
    }
    setSaving(true);
    setError('');
    try {
      const { user: saved } = await sendJson('/auth/profile', 'PATCH', {
        ...fields,
        name: fields.name.trim(),
        email: fields.email.trim(),
        age: fields.age === '' ? null : Number(fields.age),
        gender: fields.gender || null,
        avatarDataUrl: avatarDataUrl || null,
      });
      setUser(saved);
      notify('Profile saved.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Section description="Your name and photo appear across the app. Contact and address details are optional." title="Personal information">
      <form className="space-y-5" onSubmit={submit}>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar className="h-16 w-16 text-xl" name={fields.name || user.name} src={avatarDataUrl} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-secondary btn-sm cursor-pointer">
              <Icon name="edit" />Change photo
              <input accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={chooseAvatar} type="file" />
            </label>
            {avatarDataUrl && <button className="btn-ghost btn-sm" onClick={() => setAvatarDataUrl('')} type="button">Remove photo</button>}
            <span className="w-full text-xs text-muted">PNG, JPEG, or WebP · up to 512 KB</span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><input autoComplete="name" className="input" maxLength={100} name="name" onChange={change} required value={fields.name} /></Field>
          <Field label="Email"><input autoComplete="email" className="input" name="email" onChange={change} required type="email" value={fields.email} /></Field>
          <Field label="Age"><input className="input" inputMode="numeric" max={120} min={13} name="age" onChange={change} placeholder="Optional" type="number" value={fields.age} /></Field>
          <Field label="Gender">
            <select className="input" name="gender" onChange={change} value={fields.gender}>
              <option value="">Not specified</option>
              {GENDER_OPTIONS.map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
        </div>
        <div>
          <p className="mb-3 text-sm font-semibold">Contact and address</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {ADDRESS_FIELDS.map(([name, label, autoComplete, maxLength, type]) => (
              <Field key={name} label={label}>
                <input autoComplete={autoComplete} className="input" maxLength={maxLength} name={name} onChange={change} placeholder="Optional" type={type || 'text'} value={fields[name]} />
              </Field>
            ))}
          </div>
        </div>
        <ErrorAlert message={error} />
        <button className="btn-primary" disabled={saving} type="submit">{saving && <Spinner />}Save profile</button>
      </form>
    </Section>
  );
}

function ProfileScreen() {
  const { user, units, fitnessProfile, navigate, signOut, notify } = useApp();
  const { saving, error, save } = useSaver();
  const [fitness, setFitness] = useState({
    heightCm: user.heightCm ?? '',
    targetWeight: user.targetWeightKg ? String(roundWeight(kgToUnit(user.targetWeightKg, units))) : '',
    weeklyMinutesGoal: String(user.weeklyMinutesGoal),
  });
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [passwordState, setPasswordState] = useState({ busy: false, error: '' });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteState, setDeleteState] = useState({ busy: false, error: '' });
  const profile = normalizeFitnessProfile(fitnessProfile);

  const saveFitness = async (event) => {
    event.preventDefault();
    const minutes = Number(fitness.weeklyMinutesGoal);
    const height = fitness.heightCm === '' ? null : Number(fitness.heightCm);
    const target = fitness.targetWeight === '' ? null : unitToKg(fitness.targetWeight.replace(',', '.'), units);
    await save('fitness', {
      weeklyMinutesGoal: Number.isFinite(minutes) ? Math.round(minutes) : minutes,
      heightCm: height,
      targetWeightKg: target === null ? null : Math.round(target * 10) / 10,
    }, 'Fitness info saved.');
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (password.newPassword.length < 8) return setPasswordState({ busy: false, error: 'New password must be at least 8 characters.' });
    if (password.newPassword !== password.confirm) return setPasswordState({ busy: false, error: 'New passwords don’t match.' });
    setPasswordState({ busy: true, error: '' });
    try {
      await sendJson('/auth/password', 'PATCH', { currentPassword: password.currentPassword, newPassword: password.newPassword });
      setPassword({ currentPassword: '', newPassword: '', confirm: '' });
      setPasswordState({ busy: false, error: '' });
      notify('Password changed. Other devices were signed out.');
    } catch (requestError) {
      setPasswordState({ busy: false, error: requestError.message });
    }
  };

  const deleteAccount = async () => {
    setDeleteState({ busy: true, error: '' });
    try {
      await sendJson('/auth/account', 'DELETE', { password: deletePassword });
      try { window.localStorage.removeItem(`form.activeWorkout.${user.id}`); } catch { /* ignore */ }
      window.location.assign('/login');
    } catch (requestError) {
      setDeleteState({ busy: false, error: requestError.message });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader description="Manage your account, fitness details, and app preferences." eyebrow="Profile" title="Profile & settings" />

      <section className="card flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <Avatar className="h-16 w-16 text-xl" name={user.name} src={user.avatarDataUrl} />
        <div className="flex-1">
          <h2 className="text-xl font-bold">{user.name}</h2>
          <p className="text-sm text-muted">{user.email} · Member since {formatDate(user.createdAt?.replace(' ', 'T') + 'Z', { month: 'long', year: 'numeric' })}</p>
        </div>
        {profile && <button className="btn-secondary" onClick={() => navigate('/goals')} type="button"><Icon name="target" />{profile.goal === 'Improve Endurance' ? 'Improve Fitness' : profile.goal} · {profile.days.replace(' per week', '/wk')}</button>}
      </section>

      <PersonalInfoSection />

      <Section description="Used for goals and progress. Goal, training days, and experience live in your plan settings." title="Fitness info">
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={saveFitness}>
          <Field hint="50–260 cm" label="Height (cm)"><input className="input" inputMode="decimal" onChange={(event) => setFitness({ ...fitness, heightCm: event.target.value })} placeholder="175" value={fitness.heightCm} /></Field>
          <Field label={`Target weight (${units})`}><input className="input" inputMode="decimal" onChange={(event) => setFitness({ ...fitness, targetWeight: event.target.value })} placeholder="Optional" value={fitness.targetWeight} /></Field>
          <Field hint="WHO suggests 150+ min a week" label="Weekly active minutes goal"><input className="input" inputMode="numeric" onChange={(event) => setFitness({ ...fitness, weeklyMinutesGoal: event.target.value })} value={fitness.weeklyMinutesGoal} /></Field>
          <div className="sm:col-span-3">
            <ErrorAlert className="mb-3" message={error.fitness} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={saving === 'fitness'} type="submit">{saving === 'fitness' && <Spinner />}Save fitness info</button>
              <button className="btn-secondary" onClick={() => navigate('/goals')} type="button">Change goal & training days</button>
            </div>
          </div>
        </form>
      </Section>

      <BodyWeightSection />

      <MeasurementsSection />

      <Section description="Choose how weights are shown and the look of the app." title="Preferences">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-semibold">Weight units</p><p className="text-xs text-muted">Stored safely in kg; shown in your choice.</p></div>
            <Segmented label="Weight units" onChange={(value) => save('units', { units: value }, `Units set to ${value}.`)} options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} value={user.units} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-semibold">Theme</p><p className="text-xs text-muted">System follows your device setting.</p></div>
            <Segmented label="Theme" onChange={(value) => save('theme', { theme: value }, 'Theme updated.')} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={user.theme} />
          </div>
          <ErrorAlert message={error.units || error.theme} />
        </div>
      </Section>

      <Section description="Changing your password signs out your other sessions." title="Security">
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={changePassword}>
          <Field label="Current password"><input autoComplete="current-password" className="input" onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} required type="password" value={password.currentPassword} /></Field>
          <Field label="New password"><input autoComplete="new-password" className="input" minLength={8} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} required type="password" value={password.newPassword} /></Field>
          <Field label="Confirm new password"><input autoComplete="new-password" className="input" onChange={(event) => setPassword({ ...password, confirm: event.target.value })} required type="password" value={password.confirm} /></Field>
          <div className="sm:col-span-3">
            <ErrorAlert className="mb-3" message={passwordState.error} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={passwordState.busy || !password.currentPassword || !password.newPassword} type="submit">{passwordState.busy && <Spinner />}Change password</button>
              <button className="btn-secondary" onClick={signOut} type="button"><Icon name="logout" />Sign out</button>
            </div>
          </div>
        </form>
      </Section>

      <DataExportSection />

      <section className="rounded-2xl border border-danger/30 bg-danger/5 p-5 sm:p-6">
        <h2 className="font-semibold text-danger">Delete account</h2>
        <p className="mt-1 text-sm text-muted">Permanently removes your account, workouts, plan, body weights, and custom exercises. This can’t be undone.</p>
        <button className="btn-danger mt-4" onClick={() => { setDeleteOpen(true); setDeletePassword(''); setDeleteState({ busy: false, error: '' }); }} type="button">Delete my account</button>
      </section>

      <Modal
        footer={<><button className="btn-secondary" disabled={deleteState.busy} onClick={() => setDeleteOpen(false)} type="button">Cancel</button><button className="btn-danger" disabled={deleteState.busy || !deletePassword} onClick={deleteAccount} type="button">{deleteState.busy && <Spinner />}Delete forever</button></>}
        onClose={deleteState.busy ? undefined : () => setDeleteOpen(false)}
        open={deleteOpen}
        size="sm"
        title="Delete your account?"
      >
        <p className="mb-4 text-sm text-muted">All of your data will be permanently deleted. Enter your password to confirm.</p>
        <Field label="Password"><input autoComplete="current-password" className="input" onChange={(event) => setDeletePassword(event.target.value)} type="password" value={deletePassword} /></Field>
        <ErrorAlert className="mt-3" message={deleteState.error} />
      </Modal>
    </div>
  );
}

export default ProfileScreen;
