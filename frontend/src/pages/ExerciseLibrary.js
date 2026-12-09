import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, exerciseApiRequest, sendJson } from '../services/api';
import { useLocation } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import { isExerciseApiCacheFresh, readExerciseApiCache, removeExerciseApiCache, writeExerciseApiCache } from '../services/exerciseApiCache';
import { exerciseImageUrl, isPushUpDemoExercise, pushUpVideoEmbedUrl, tutorialSearchUrl } from '../exerciseMedia';
import Icon from '../components/Icon';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, LoadingBlock, Modal, PageHeader, Segmented, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { addExercise } from '../lib/workoutSession';
import { lastPerformance } from '../lib/stats';

const PAGE_SIZE = 20;
const LEVELS = ['beginner', 'intermediate', 'advanced'];
const LOCAL_CATEGORIES = ['Upper body', 'Lower body', 'Core', 'Cardio', 'Full body', 'Mobility'];

function recommendationFor(profile) {
  if (!profile) return {};
  const category = {
    'Build Strength': 'strength',
    'Build Muscle': 'strength',
    'Improve Endurance': 'conditioning',
    'Lose Weight': 'conditioning',
    'Stay Active': 'mobility',
  }[profile.goal] || '';
  return {
    category,
    muscle: profile.goal === 'Get Abs' ? 'core' : '',
    level: profile.experience?.toLowerCase() || '',
    // No equipment: start on bodyweight exercises (the filter can still be changed).
    equipment: profile.equipment === 'none' ? 'body only' : '',
  };
}

function responseData(response) {
  if (!response || !Array.isArray(response.data)) throw new Error('ExerciseAPI.dev returned an unexpected response. Please try again.');
  return response.data;
}

async function cachedRequest(cacheKey, path, select = (response) => response) {
  const cached = readExerciseApiCache(cacheKey);
  if (cached && isExerciseApiCacheFresh(cached)) return cached.data;
  try {
    const data = select(await exerciseApiRequest(path));
    writeExerciseApiCache(cacheKey, data);
    return data;
  } catch (error) {
    if (cached) return cached.data; // fall back to stale data when offline / rate limited
    throw error;
  }
}

function ApiError({ error, onRetry }) {
  if (!error) return null;
  const retrySeconds = Number(error.retryAfter);
  return (
    <div className="alert-error flex-col sm:flex-row" role="alert">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" name="alert" />
      <div className="flex-1">
        <p className="font-semibold">{error.message || 'The exercise catalog could not be loaded.'}</p>
        {error.hint && <p className="mt-0.5 text-ink/70">{error.hint}</p>}
        {error.code === 'RATE_LIMIT_EXCEEDED' && retrySeconds > 0 && <p className="mt-0.5">Try again in about {retrySeconds} seconds.</p>}
      </div>
      <div className="flex gap-2">
        {onRetry && <button className="btn-secondary btn-sm" onClick={onRetry} type="button">Try again</button>}
        {error.details?.setup_url && <a className="btn-primary btn-sm" href={error.details.setup_url} rel="noreferrer" target="_blank">Get an API key</a>}
      </div>
    </div>
  );
}

function ExerciseThumb({ exercise, className = '' }) {
  const src = exerciseImageUrl(exercise);
  const [failed, setFailed] = useState(false);
  return (
    <div className={cx('relative overflow-hidden bg-surface-2', className)}>
      {src && !failed
        ? <img alt="" className="h-full w-full bg-white object-cover" loading="lazy" onError={() => setFailed(true)} src={src} />
        : <div className="flex h-full w-full items-center justify-center text-muted/50"><Icon className="h-10 w-10" name="dumbbell" /></div>}
    </div>
  );
}

function FavoriteButton({ active, busy, onClick, label }) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={cx('inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur transition', active ? 'border-danger/30 bg-danger/10 text-danger' : 'border-line bg-surface/90 text-muted hover:text-danger')}
      disabled={busy}
      onClick={onClick}
      type="button"
    >
      {busy ? <Spinner className="h-4 w-4" /> : <Icon className={cx('h-4 w-4', active && '[&_path]:fill-current')} name="heart" />}
    </button>
  );
}

function useExerciseActions(localExercises, reloadLocal) {
  const { session, setSession, workouts, notify, refreshPlanExercises, suggestFor } = useApp();
  const [busy, setBusy] = useState('');
  const byId = useMemo(() => new Map(localExercises.map((item) => [item.id, item])), [localExercises]);
  const byName = useMemo(() => new Map(localExercises.map((item) => [item.name.toLowerCase(), item])), [localExercises]);

  const localFor = useCallback((exercise) => {
    if (exercise.isFavorite !== undefined) return exercise;
    return byId.get(`exerciseapi:${exercise.id}`) || byName.get(exercise.name.toLowerCase()) || null;
  }, [byId, byName]);

  const externalBody = (exercise) => ({
    externalId: exercise.id,
    name: exercise.name,
    category: exercise.category || 'Exercise',
    level: exercise.level || 'beginner',
    equipment: exercise.equipment || 'No equipment',
    instruction: (exercise.overview || exercise.instructions?.[0] || 'Follow the exercise instructions in the library.').slice(0, 500),
    muscle: exercise.primaryMuscles?.[0] || null,
  });

  const run = async (key, task, message) => {
    setBusy(key);
    try {
      await task();
      await Promise.all([reloadLocal(), refreshPlanExercises()]);
      if (message) notify(message);
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const toggleFavorite = (exercise) => {
    const local = localFor(exercise);
    if (local?.isFavorite) {
      return run(`fav:${exercise.id}`, () => apiRequest(`/favorites/${encodeURIComponent(local.id)}`, { method: 'DELETE' }), `${exercise.name} removed from favorites.`);
    }
    if (local) return run(`fav:${exercise.id}`, () => apiRequest(`/favorites/${encodeURIComponent(local.id)}`, { method: 'PUT' }), `${exercise.name} added to favorites.`);
    return run(`fav:${exercise.id}`, () => sendJson('/favorites/external-exercises', 'POST', externalBody(exercise)), `${exercise.name} added to favorites.`);
  };

  const togglePlan = (exercise) => {
    const local = localFor(exercise);
    if (local?.isAdded) {
      return run(`plan:${exercise.id}`, () => apiRequest(`/plan/exercises/${encodeURIComponent(local.id)}`, { method: 'DELETE' }), `${exercise.name} removed from your saved list.`);
    }
    if (local) return run(`plan:${exercise.id}`, () => apiRequest(`/plan/exercises/${encodeURIComponent(local.id)}`, { method: 'PUT' }), `${exercise.name} saved to your plan list.`);
    return run(`plan:${exercise.id}`, () => sendJson('/plan/external-exercises', 'POST', externalBody(exercise)), `${exercise.name} saved to your plan list.`);
  };

  const addToWorkout = (exercise) => {
    if (!session) return;
    const source = exercise.isFavorite !== undefined
      ? exercise
      : { ...exercise, source: 'ExerciseAPI', sets: 3, reps: exercise.category === 'stretching' || exercise.category === 'mobility' ? '30 sec' : '10 reps' };
    setSession((current) => addExercise(current, source, lastPerformance(workouts, exercise.name), suggestFor));
    notify(`${exercise.name} added to “${session.name}”.`);
  };

  return { busy, localFor, toggleFavorite, togglePlan, addToWorkout, hasSession: Boolean(session) };
}

function TutorialLink({ name, className = 'btn-ghost btn-sm' }) {
  return (
    <a className={className} href={tutorialSearchUrl(name)} rel="noreferrer" target="_blank">
      <Icon name="video" />Watch tutorial
    </a>
  );
}

function CardActions({ exercise, actions, compact = false }) {
  const local = actions.localFor(exercise);
  return (
    <div className={cx('flex flex-wrap gap-2', compact ? 'mt-3' : '')}>
      <button aria-pressed={Boolean(local?.isAdded)} className={cx('btn-sm', local?.isAdded ? 'btn-secondary' : 'btn-secondary')} disabled={actions.busy === `plan:${exercise.id}`} onClick={() => actions.togglePlan(exercise)} type="button">
        {actions.busy === `plan:${exercise.id}` ? <Spinner /> : <Icon name={local?.isAdded ? 'check' : 'plus'} />}{local?.isAdded ? 'In plan list' : 'Add to plan'}
      </button>
      {actions.hasSession && (
        <button className="btn-accent btn-sm" onClick={() => actions.addToWorkout(exercise)} type="button"><Icon name="play" />Add to workout</button>
      )}
    </div>
  );
}

function ApiExerciseCard({ exercise, actions, onOpen }) {
  const local = actions.localFor(exercise);
  const hasVideo = isPushUpDemoExercise(exercise) || exercise.videos?.some((video) => /^https:\/\//i.test(video?.url || ''));
  return (
    <article className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-pop">
      <div className="relative">
        <button aria-label={`View details for ${exercise.name}`} className="block w-full" onClick={() => onOpen(exercise.id)} type="button">
          <ExerciseThumb className="aspect-[4/3] w-full" exercise={exercise} />
        </button>
        <div className="absolute right-2 top-2">
          <FavoriteButton active={Boolean(local?.isFavorite)} busy={actions.busy === `fav:${exercise.id}`} label={`${local?.isFavorite ? 'Remove' : 'Add'} ${exercise.name} ${local?.isFavorite ? 'from' : 'to'} favorites`} onClick={() => actions.toggleFavorite(exercise)} />
        </div>
        {hasVideo && <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white"><Icon className="h-3 w-3" name="video" />Video</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">{exercise.category?.replaceAll('_', ' ') || 'exercise'}</span>
          {exercise.level && <span className="chip">{exercise.level}</span>}
        </div>
        <button className="mt-2 text-left text-sm font-semibold leading-snug hover:text-brand" onClick={() => onOpen(exercise.id)} type="button">{exercise.name}</button>
        <p className="mt-1 line-clamp-1 text-xs capitalize text-muted">{exercise.primaryMuscles?.slice(0, 2).join(', ')}{exercise.equipment ? ` · ${exercise.equipment}` : ''}</p>
        <div className="mt-auto pt-3"><CardActions actions={actions} exercise={exercise} /></div>
      </div>
    </article>
  );
}

function DetailList({ title, items, tone }) {
  if (!items?.length) return null;
  const tones = { tip: 'text-success', warning: 'text-warning' };
  return (
    <section className="card card-pad">
      <h3 className="mb-3 font-semibold">{title}</h3>
      <ol className="space-y-2.5 text-sm text-muted">
        {items.map((item, index) => (
          <li className="flex gap-3" key={`${index}-${item.slice(0, 12)}`}>
            <span className={cx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-bold', tones[tone] || 'text-ink')}>{tone ? '•' : index + 1}</span>
            <span>{item}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ExerciseDetail({ id, actions, onBack, onOpenByName }) {
  const [state, setState] = useState({ loading: true, item: null, error: null });
  const [token, setToken] = useState(0);
  useEffect(() => {
    let active = true;
    cachedRequest(`exercise:${id}`, `/exercises/${encodeURIComponent(id)}`, (response) => {
      if (!response?.data || typeof response.data !== 'object') throw new Error('ExerciseAPI.dev returned an unexpected exercise detail.');
      return response.data;
    })
      .then((item) => { if (active) setState({ loading: false, item, error: null }); })
      .catch((error) => { if (active) setState({ loading: false, item: null, error }); });
    return () => { active = false; };
  }, [id, token]);

  if (state.loading) return <LoadingBlock label="Loading exercise" rows={4} />;
  if (!state.item) {
    return (
      <div className="space-y-4">
        <button className="btn-ghost" onClick={onBack} type="button"><Icon name="arrow-left" />Back</button>
        <ApiError error={state.error} onRetry={() => { removeExerciseApiCache(`exercise:${id}`); setState({ loading: true, item: null, error: null }); setToken((value) => value + 1); }} />
      </div>
    );
  }
  const exercise = state.item;
  const local = actions.localFor(exercise);
  const images = (exercise.images || []).map(exerciseImageUrl).filter(Boolean);
  const videos = (exercise.videos || []).map((video) => video?.url).filter((url) => /^https:\/\//i.test(url || ''));
  const pushUpVideo = isPushUpDemoExercise(exercise);

  return (
    <article className="space-y-5">
      <button className="btn-ghost -ml-2" onClick={onBack} type="button"><Icon name="arrow-left" />Back to exercises</button>
      <header className="card overflow-hidden lg:grid lg:grid-cols-[1fr_1.2fr]">
        <div className="bg-surface-2">
          {pushUpVideo
            ? <video className="aspect-video h-full w-full bg-black object-contain" controls playsInline poster="/media/push-up-thumbnail.jpg" preload="metadata" src={pushUpVideoEmbedUrl()}>Your browser does not support this video.</video>
            : videos[0]
            ? <video className="aspect-video h-full w-full bg-black object-contain" controls playsInline preload="metadata" src={videos[0]}>Your browser does not support embedded videos.</video>
            : images.length
              ? <div className="grid h-full grid-cols-2 gap-px">{images.slice(0, 2).map((src) => <ExerciseThumb className="aspect-square" exercise={src} key={src} />)}</div>
              : <ExerciseThumb className="aspect-video h-full" exercise={exercise} />}
        </div>
        <div className="card-pad">
          <div className="flex flex-wrap gap-1.5">
            <span className="chip">{exercise.category?.replaceAll('_', ' ')}</span>
            {exercise.level && <span className="chip">{exercise.level}</span>}
            {exercise.equipment && <span className="chip">{exercise.equipment}</span>}
            {exercise.mechanic && <span className="chip">{exercise.mechanic}</span>}
          </div>
          <div className="mt-3 flex items-start justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight">{exercise.name}</h1>
            <FavoriteButton active={Boolean(local?.isFavorite)} busy={actions.busy === `fav:${exercise.id}`} label={local?.isFavorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => actions.toggleFavorite(exercise)} />
          </div>
          {exercise.overview && <p className="mt-2 text-sm text-muted">{exercise.overview}</p>}
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            {exercise.primaryMuscles?.length > 0 && <div><dt className="eyebrow">Primary muscles</dt><dd className="mt-0.5 capitalize">{exercise.primaryMuscles.join(', ')}</dd></div>}
            {exercise.secondaryMuscles?.length > 0 && <div><dt className="eyebrow">Secondary</dt><dd className="mt-0.5 capitalize">{exercise.secondaryMuscles.join(', ')}</dd></div>}
          </dl>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <CardActions actions={actions} exercise={exercise} />
            <TutorialLink name={exercise.name} />
          </div>
          {!pushUpVideo && !videos.length && <p className="mt-3 text-xs text-muted">No video demo in the catalog for this one — the tutorial link searches YouTube for a form guide.</p>}
        </div>
      </header>
      {images.length > 2 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{images.slice(2).map((src) => <ExerciseThumb className="aspect-square rounded-xl" exercise={src} key={src} />)}</div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <DetailList items={exercise.instructions} title="How to do it" />
        <div className="space-y-4">
          <DetailList items={exercise.exerciseTips} title="Tips" tone="tip" />
          <DetailList items={exercise.commonMistakes} title="Common mistakes" tone="warning" />
          {exercise.safetyInfo && <section className="card card-pad"><h3 className="mb-2 font-semibold">Safety</h3><p className="text-sm text-muted">{exercise.safetyInfo}</p></section>}
        </div>
      </div>
      {exercise.variations?.length > 0 && (
        <section>
          <h3 className="h-title mb-3">Variations</h3>
          <div className="flex flex-wrap gap-2">
            {exercise.variations.map((name) => <button className="btn-secondary btn-sm" key={name} onClick={() => onOpenByName(name)} type="button">{name}<Icon name="arrow" /></button>)}
          </div>
        </section>
      )}
    </article>
  );
}

function DiscoverTab({ actions, onOpen }) {
  const { fitnessProfile } = useApp();
  const recommended = useMemo(() => recommendationFor(fitnessProfile), [fitnessProfile]);
  const [configured, setConfigured] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [filters, setFilters] = useState({ q: '', category: recommended.category, muscle: recommended.muscle, level: recommended.level, equipment: recommended.equipment || '', hasVideo: '' });
  const [debouncedQ, setDebouncedQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [references, setReferences] = useState({ categories: [], muscles: [], equipment: [], error: null });
  const [results, setResults] = useState({ key: '', items: [], total: null, error: null, loading: true });
  const [token, setToken] = useState(0);

  useEffect(() => {
    let active = true;
    exerciseApiRequest('/status')
      .then((status) => { if (active) setConfigured(Boolean(status?.configured)); })
      .catch((error) => { if (active) setStatusError(error); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedQ(filters.q.trim()); setOffset(0); }, 300);
    return () => window.clearTimeout(timer);
  }, [filters.q]);

  useEffect(() => {
    if (!configured) return undefined;
    let active = true;
    Promise.all([
      cachedRequest('categories', '/categories', responseData),
      cachedRequest('muscles', '/muscles', responseData),
      cachedRequest('equipment', '/equipment', responseData),
    ])
      .then(([categories, muscles, equipment]) => { if (active) setReferences({ categories, muscles, equipment, error: null }); })
      .catch((error) => { if (active) setReferences((current) => ({ ...current, error })); });
    return () => { active = false; };
  }, [configured]);

  const query = useMemo(() => {
    const parameters = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    if (debouncedQ) parameters.set('q', debouncedQ);
    for (const key of ['category', 'muscle', 'level', 'equipment', 'hasVideo']) if (filters[key]) parameters.set(key, filters[key]);
    return parameters.toString();
  }, [debouncedQ, filters, offset]);

  useEffect(() => {
    if (!configured) return undefined;
    let active = true;
    cachedRequest(`exercises:${query}`, `/exercises?${query}`, (response) => ({ items: responseData(response), total: response.total ?? null }))
      .then((data) => { if (active) setResults({ key: query, ...data, error: null, loading: false }); })
      .catch((error) => { if (active) setResults({ key: query, items: [], total: null, error, loading: false }); });
    return () => { active = false; };
  }, [configured, query, token]);

  const setFilter = (key) => (event) => { setFilters((current) => ({ ...current, [key]: event.target.value })); if (key !== 'q') setOffset(0); };
  const clear = () => { setFilters({ q: '', category: '', muscle: '', level: '', equipment: '', hasVideo: '' }); setOffset(0); };
  const activeFilters = ['category', 'muscle', 'level', 'equipment', 'hasVideo'].filter((key) => filters[key]).length;

  if (statusError) return <ApiError error={statusError} onRetry={() => window.location.reload()} />;
  if (configured === null) return <LoadingBlock label="Checking exercise catalog" />;
  if (!configured) {
    return (
      <EmptyState
        description="Add your ExerciseAPI.dev key to the server’s .env file (EXERCISEAPI_KEY=…) and restart the app to search 2,000+ exercises with instructions and demos. Your own exercises still work in the “My exercises” tab."
        icon="library"
        title="Connect ExerciseAPI.dev"
        action={<a className="btn-primary" href="https://exerciseapi.dev/dashboard" rel="noreferrer" target="_blank">Get an API key</a>}
      />
    );
  }

  const loading = results.loading || results.key !== query;
  const hasNext = typeof results.total === 'number' ? offset + PAGE_SIZE < results.total : results.items.length === PAGE_SIZE;

  return (
    <div className="space-y-4">
      <div className="card p-3 sm:p-4">
        <div className="relative">
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
          <input aria-label="Search exercises" className="input pl-9" onChange={setFilter('q')} placeholder="Search exercises, e.g. bench press, lunge, plank" type="search" value={filters.q} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
          <select aria-label="Muscle group" className="input capitalize" onChange={setFilter('muscle')} value={filters.muscle}>
            <option value="">All muscles</option>
            {references.muscles.map((item) => <option key={item.displayGroup} value={item.displayGroup}>{item.displayGroup}</option>)}
          </select>
          <select aria-label="Category" className="input capitalize" onChange={setFilter('category')} value={filters.category}>
            <option value="">All categories</option>
            {references.categories.map((item) => <option key={item.category} value={item.category}>{item.category.replaceAll('_', ' ')}</option>)}
          </select>
          <select aria-label="Equipment" className="input capitalize" onChange={setFilter('equipment')} value={filters.equipment}>
            <option value="">Any equipment</option>
            {references.equipment.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select aria-label="Difficulty" className="input capitalize" onChange={setFilter('level')} value={filters.level}>
            <option value="">Any difficulty</option>
            {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
          <select aria-label="Media" className="input col-span-2 md:col-span-1" onChange={setFilter('hasVideo')} value={filters.hasVideo}>
            <option value="">All media</option>
            <option value="true">With video demo</option>
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>{loading ? 'Searching…' : typeof results.total === 'number' ? `${results.total.toLocaleString()} exercises` : `${results.items.length} results on this page`}{recommended.category && filters.category === recommended.category && filters.level === recommended.level ? ' · filtered for your goal' : ''}</span>
          {(activeFilters > 0 || filters.q) && <button className="font-semibold text-brand hover:underline" onClick={clear} type="button">Clear filters</button>}
        </div>
      </div>
      <ApiError error={references.error} />
      <ApiError error={results.error} onRetry={() => { removeExerciseApiCache(`exercises:${query}`); setResults((current) => ({ ...current, loading: true })); setToken((value) => value + 1); }} />
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div className="skeleton h-72" key={index} />)}</div>
      ) : results.items.length ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {results.items.map((exercise) => <ApiExerciseCard actions={actions} exercise={exercise} key={exercise.id} onOpen={onOpen} />)}
          </div>
          <div className="flex items-center justify-between">
            <button className="btn-secondary" disabled={offset === 0} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} type="button"><Icon name="chevron-left" />Previous</button>
            <span className="text-xs text-muted">Page {offset / PAGE_SIZE + 1}</span>
            <button className="btn-secondary" disabled={!hasNext} onClick={() => setOffset((value) => value + PAGE_SIZE)} type="button">Next<Icon name="chevron-right" /></button>
          </div>
        </>
      ) : !results.error && (
        <EmptyState action={<button className="btn-secondary" onClick={clear} type="button">Clear filters</button>} description="Try a different search or fewer filters." icon="search" title="No matching exercises" />
      )}
    </div>
  );
}

const emptyCustom = { name: '', category: 'Upper body', level: 'Beginner', sets: 3, reps: '10 reps', equipment: 'No equipment', muscle: '', instruction: '' };

function CustomExerciseModal({ open, exercise, onClose, onSaved }) {
  if (!open) return null;
  return <CustomExerciseForm exercise={exercise} onClose={onClose} onSaved={onSaved} />;
}

function CustomExerciseForm({ exercise, onClose, onSaved }) {
  const [form, setForm] = useState(() => (exercise ? { ...emptyCustom, ...exercise, muscle: exercise.muscle || '' } : emptyCustom));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: key === 'sets' ? Number(event.target.value) : event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return setError('Give the exercise a name.');
    if (!form.instruction.trim()) return setError('Add a short instruction so you remember the form.');
    setSaving(true);
    setError('');
    try {
      const body = { ...form, name: form.name.trim(), muscle: form.muscle.trim() || null, sets: Number(form.sets) };
      const saved = exercise ? await sendJson(`/exercises/${encodeURIComponent(exercise.id)}`, 'PUT', body) : await sendJson('/exercises', 'POST', body);
      onSaved(saved);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      description="Custom exercises are private to your account."
      footer={<><button className="btn-secondary" onClick={onClose} type="button">Cancel</button><button className="btn-primary" disabled={saving} form="custom-exercise-form" type="submit">{saving && <Spinner />}{exercise ? 'Save changes' : 'Create exercise'}</button></>}
      onClose={onClose}
      open
      title={exercise ? 'Edit custom exercise' : 'New custom exercise'}
    >
      <form className="grid gap-4 sm:grid-cols-2" id="custom-exercise-form" onSubmit={submit}>
        <Field className="sm:col-span-2" label="Name"><input className="input" maxLength={80} onChange={update('name')} required value={form.name} /></Field>
        <Field label="Category"><select className="input" onChange={update('category')} value={form.category}>{LOCAL_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Difficulty"><select className="input" onChange={update('level')} value={form.level}>{['Beginner', 'Intermediate', 'Advanced'].map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Target muscle"><input className="input" maxLength={60} onChange={update('muscle')} placeholder="e.g. Chest" value={form.muscle} /></Field>
        <Field label="Equipment"><input className="input" maxLength={60} onChange={update('equipment')} value={form.equipment} /></Field>
        <Field label="Default sets"><input className="input" max={20} min={1} onChange={update('sets')} type="number" value={form.sets} /></Field>
        <Field hint="e.g. 10 reps, 8 / side, 30 sec" label="Default target"><input className="input" maxLength={40} onChange={update('reps')} value={form.reps} /></Field>
        <Field className="sm:col-span-2" label="Instructions"><textarea className="input" maxLength={1000} required onChange={update('instruction')} rows={3} value={form.instruction} /></Field>
      </form>
      <ErrorAlert className="mt-4" message={error} />
    </Modal>
  );
}

function LocalTab({ exercises, loading, error, reload, actions, favoritesOnly, initialQuery = '' }) {
  const { notify } = useApp();
  const [filters, setFilters] = useState({ q: initialQuery, category: '', level: '', equipment: '' });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const equipmentOptions = [...new Set(exercises.map((item) => item.equipment))].sort();
  const categories = [...new Set(exercises.map((item) => item.category))].sort();
  const visible = exercises.filter((item) => (
    (!favoritesOnly || item.isFavorite)
    && (!filters.q || `${item.name} ${item.category} ${item.muscle || ''}`.toLowerCase().includes(filters.q.toLowerCase()))
    && (!filters.category || item.category === filters.category)
    && (!filters.level || item.level.toLowerCase() === filters.level)
    && (!filters.equipment || item.equipment === filters.equipment)
  ));
  const setFilter = (key) => (event) => setFilters((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div className="space-y-4">
      <div className="card flex flex-col gap-2 p-3 sm:p-4 xl:flex-row">
        <div className="relative flex-1">
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
          <input aria-label="Search your exercises" className="input pl-9" onChange={setFilter('q')} placeholder={favoritesOnly ? 'Search favorites' : 'Search your exercises'} type="search" value={filters.q} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 xl:w-[480px]">
          <select aria-label="Category" className="input" onChange={setFilter('category')} value={filters.category}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
          <select aria-label="Difficulty" className="input capitalize" onChange={setFilter('level')} value={filters.level}><option value="">Any level</option>{LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <select aria-label="Equipment" className="input" onChange={setFilter('equipment')} value={filters.equipment}><option value="">Any equipment</option>{equipmentOptions.map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        {!favoritesOnly && <button className="btn-primary" onClick={() => setEditing({})} type="button"><Icon name="plus" />Custom exercise</button>}
      </div>
      <ErrorAlert message={error} onRetry={reload} />
      {loading ? <LoadingBlock /> : visible.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((exercise) => (
            <li className="card flex gap-4 p-4" key={exercise.id}>
              {isPushUpDemoExercise(exercise) && <ExerciseThumb className="h-24 w-24 shrink-0 rounded-xl" exercise={exercise} />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-1.5">
                  <span className="chip">{exercise.category}</span>
                  <span className="chip">{exercise.level}</span>
                  {exercise.isCustom && <span className="chip-accent">Custom</span>}
                  {exercise.id.startsWith('exerciseapi:') && <span className="chip">ExerciseAPI</span>}
                </div>
                <h3 className="mt-2 font-semibold">{exercise.name}</h3>
                <p className="mt-0.5 text-xs text-muted">{exercise.sets} × {exercise.reps}{exercise.muscle ? ` · ${exercise.muscle}` : ''} · {exercise.equipment}</p>
                <p className="mt-2 line-clamp-2 text-sm text-muted">{exercise.instruction}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <CardActions actions={actions} compact exercise={exercise} />
                  <TutorialLink className="btn-ghost btn-sm mt-3" name={exercise.name} />
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <FavoriteButton active={exercise.isFavorite} busy={actions.busy === `fav:${exercise.id}`} label={`${exercise.isFavorite ? 'Remove' : 'Add'} ${exercise.name} ${exercise.isFavorite ? 'from' : 'to'} favorites`} onClick={() => actions.toggleFavorite(exercise)} />
                {exercise.isCustom && <>
                  <button aria-label={`Edit ${exercise.name}`} className="btn-icon h-9 w-9" onClick={() => setEditing(exercise)} type="button"><Icon name="edit" /></button>
                  <button aria-label={`Delete ${exercise.name}`} className="btn-icon h-9 w-9 hover:text-danger" onClick={() => setDeleting(exercise)} type="button"><Icon name="trash" /></button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          description={favoritesOnly ? 'Tap the heart on any exercise to keep it here.' : 'No exercises match these filters.'}
          icon={favoritesOnly ? 'heart' : 'search'}
          title={favoritesOnly ? 'No favorites yet' : 'Nothing found'}
        />
      )}
      <CustomExerciseModal
        exercise={editing?.id ? editing : null}
        onClose={() => setEditing(null)}
        onSaved={async (saved) => { setEditing(null); await reload(); notify(`${saved.name} saved.`); }}
        open={Boolean(editing)}
      />
      <ConfirmDialog
        confirmLabel="Delete exercise"
        description={`“${deleting?.name}” will be removed from your catalog, favorites, and plan list. Past workouts keep their logged sets.`}
        onClose={() => setDeleting(null)}
        onConfirm={async () => { await apiRequest(`/exercises/${encodeURIComponent(deleting.id)}`, { method: 'DELETE' }); await reload(); notify('Custom exercise deleted.'); }}
        open={Boolean(deleting)}
        title="Delete custom exercise?"
      />
    </div>
  );
}

function Library({ searchedName }) {
  const { notify, coreLoading } = useApp();
  const [tab, setTab] = useState(searchedName ? 'mine' : 'discover');
  const [detailId, setDetailId] = useState('');
  const listScroll = useRef(0);
  const [local, setLocal] = useState({ items: [], loading: true, error: '' });

  const reloadLocal = useCallback(() => apiRequest('/exercises')
    .then((items) => setLocal({ items, loading: false, error: '' }))
    .catch((error) => setLocal((current) => ({ ...current, loading: false, error: error.message }))), []);
  useEffect(() => { reloadLocal(); }, [reloadLocal]);
  const actions = useExerciseActions(local.items, reloadLocal);

  const openByName = async (name) => {
    try {
      const parameters = new URLSearchParams({ q: name, limit: '10', offset: '0' });
      const data = await cachedRequest(`exercises:${parameters}`, `/exercises?${parameters}`, (response) => ({ items: responseData(response), total: response.total ?? null }));
      const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const match = data.items.find((item) => item.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized) || data.items[0];
      if (!match) throw new Error(`“${name}” isn’t in the catalog. Try searching for it instead.`);
      setDetailId(match.id);
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  // The list stays mounted (just hidden) while a detail is open, so filters and results survive "Back".
  const openDetail = (id) => {
    listScroll.current = window.scrollY;
    setDetailId(id);
    window.scrollTo(0, 0);
  };
  const closeDetail = () => {
    setDetailId('');
    window.requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
  };

  const favoriteCount = local.items.filter((item) => item.isFavorite).length;
  return (
    <>
    {detailId && <ExerciseDetail actions={actions} id={detailId} key={detailId} onBack={closeDetail} onOpenByName={openByName} />}
    <div hidden={Boolean(detailId)}>
      <PageHeader
        actions={<Segmented label="Exercise source" onChange={setTab} options={[
          { value: 'discover', label: 'Discover' },
          { value: 'mine', label: 'Starter & custom' },
          { value: 'favorites', label: `Favorites${favoriteCount ? ` (${favoriteCount})` : ''}` },
        ]} value={tab} />}
        description="Search the ExerciseAPI.dev catalog, save favorites, and create your own exercises."
        eyebrow="Library"
        title="Exercises"
      />
      {tab === 'discover'
        // Discover's starting filters come from the profile, so wait until it has loaded.
        ? (coreLoading ? <LoadingBlock label="Loading exercises" rows={3} /> : <DiscoverTab actions={actions} onOpen={openDetail} />)
        : <LocalTab actions={actions} error={local.error} exercises={local.items} favoritesOnly={tab === 'favorites'} initialQuery={tab === 'mine' ? searchedName : ''} key={`${tab}-${searchedName}`} loading={local.loading} reload={reloadLocal} />}
    </div>
    </>
  );
}

/** Global search sends an exercise name here; a new search remounts the library on that exercise. */
function LibraryRoute() {
  const searchedName = useLocation().state?.search || '';
  return <Library key={searchedName} searchedName={searchedName} />;
}

export default LibraryRoute;
