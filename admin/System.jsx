import { useState } from 'react';
import { apiRequest, sendJson } from '../src/api.js';
import { BarChart } from '../src/components/charts.js';
import { ConfirmDialog, ErrorAlert, Field, SectionTitle, Spinner } from '../src/components/ui.js';
import Icon from '../src/component/Icon.js';
import { formatDateTime, useAdminData } from './adminData.js';
import { Loadable, MongoHint, Pill } from './shared.jsx';

function MongoStatusCard() {
  const state = useAdminData('/admin/status');
  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="Database" title="MongoDB connection" />
      <Loadable label="Checking MongoDB" state={state}>
        {({ mongodb }) => (
          <div className="space-y-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              {mongodb.connected ? <Pill tone="success">Connected</Pill> : <Pill tone={mongodb.configured ? 'danger' : 'warning'}>{mongodb.configured ? 'Not connected' : 'Not set up'}</Pill>}
              {mongodb.database && <span className="text-muted">database <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{mongodb.database}</code></span>}
            </p>
            {mongodb.error && <ErrorAlert message={mongodb.error} />}
            {mongodb.connected ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(mongodb.collections).map(([name, count]) => (
                  <li className="rounded-lg bg-surface-2 px-3 py-2" key={name}><span className="block text-xs text-muted">{name}</span><span className="font-semibold tabular-nums">{count}</span></li>
                ))}
              </ul>
            ) : <MongoHint />}
          </div>
        )}
      </Loadable>
    </section>
  );
}

function SettingsCard() {
  const state = useAdminData('/admin/settings');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="App" title="Settings" />
      <Loadable label="Loading settings" state={state}>
        {({ settings, persisted }) => {
          const form = draft || settings;
          const set = (key, value) => { setSaved(false); setDraft({ ...form, [key]: value }); };
          const save = async (event) => {
            event.preventDefault();
            setSaving(true);
            setError('');
            try {
              await sendJson('/admin/settings', 'PUT', form);
              setDraft(null);
              setSaved(true);
              state.reload();
            } catch (requestError) {
              setError(requestError.message);
            } finally {
              setSaving(false);
            }
          };
          return (
            <form className="space-y-4" onSubmit={save}>
              {[['signupsEnabled', 'Allow new sign-ups', 'Turn off to stop new accounts being created.'], ['feedbackEnabled', 'Accept member feedback', 'Turn off to hide the feedback form.']].map(([key, label, hint]) => (
                <label className="flex items-start gap-3" key={key}>
                  <input checked={form[key]} className="mt-1 h-4 w-4 accent-brand" onChange={(event) => set(key, event.target.checked)} type="checkbox" />
                  <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
                </label>
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field hint="3–50" label="Failed sign-ins before lock-out">
                  <input className="input" max={50} min={3} onChange={(event) => set('loginMaxAttempts', Number(event.target.value))} required type="number" value={form.loginMaxAttempts} />
                </Field>
                <Field hint="1–1440" label="Lock-out window (minutes)">
                  <input className="input" max={1440} min={1} onChange={(event) => set('loginWindowMinutes', Number(event.target.value))} required type="number" value={form.loginWindowMinutes} />
                </Field>
              </div>
              {!persisted && <MongoHint />}
              <ErrorAlert message={error} />
              <div className="flex items-center gap-3">
                <button className="btn-primary btn-sm" disabled={saving || !persisted || !draft} type="submit">{saving && <Spinner />}Save settings</button>
                {saved && <span className="text-sm text-success" role="status">Saved. Changes apply right away.</span>}
              </div>
            </form>
          );
        }}
      </Loadable>
    </section>
  );
}

function ApiUsageCard() {
  const state = useAdminData('/admin/api-usage');
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(null);
  return (
    <section className="card card-pad">
      <SectionTitle
        action={<button className="btn-secondary btn-sm" onClick={() => setClearing(true)} type="button"><Icon name="refresh" />Clear cache</button>}
        eyebrow="ExerciseAPI.dev"
        title="API usage"
      />
      <Loadable label="Loading API usage" state={state}>
        {({ keyConfigured, dailyLimit, days, cache }) => {
          const today = days?.find((day) => day.date === new Date().toISOString().slice(0, 10));
          const used = (today?.miss || 0) + (today?.error || 0);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                {keyConfigured ? <Pill tone="success">API key set</Pill> : <Pill tone="danger">No EXERCISEAPI_KEY</Pill>}
                <Pill>{cache.entries} cached responses{cache.oldest ? ` · oldest ${formatDateTime(cache.oldest)}` : ''}</Pill>
                {cleared !== null && <Pill tone="info">Cleared {cleared}</Pill>}
              </div>
              {days ? (
                <>
                  <p><strong className="tabular-nums">{used}</strong> of about {dailyLimit} upstream requests used today (UTC). Cache hits don’t count.</p>
                  <BarChart
                    ariaLabel="Upstream ExerciseAPI requests per day"
                    data={[...days].reverse().map((day) => ({ label: day.date.slice(5), title: `${day.date}: ${day.hit} cache hits, ${day.stale} stale`, value: day.miss + day.error }))}
                    formatValue={(value) => `${value} requests`}
                  />
                </>
              ) : <MongoHint />}
            </div>
          );
        }}
      </Loadable>
      <ConfirmDialog
        confirmLabel="Clear cache"
        description="Every exercise search will call ExerciseAPI.dev again until the cache refills, which uses the daily quota."
        onClose={() => setClearing(false)}
        onConfirm={async () => { setCleared((await apiRequest('/admin/api-cache', { method: 'DELETE' })).cleared); state.reload(); }}
        open={clearing}
        title="Clear the ExerciseAPI cache?"
        tone="primary"
      />
    </section>
  );
}

export default function System() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <MongoStatusCard />
      <SettingsCard />
      <div className="lg:col-span-2"><ApiUsageCard /></div>
    </div>
  );
}
