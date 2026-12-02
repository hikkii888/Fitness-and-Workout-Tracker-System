import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../services/api';
import { ErrorAlert, Modal } from '../components/ui';
import Icon from './Icon';

const emptySearchData = { exercises: [], workouts: [], popularExercises: [] };
const recentSearchLimit = 6;

function getRecentSearchesKey(userId) {
  return `form:recent-searches:v1:${userId}`;
}

function loadRecentSearches(userId) {
  try {
    const saved = window.localStorage.getItem(getRecentSearchesKey(userId));
    if (saved === null) return { searches: [], error: '' };
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
      throw new Error('Saved recent searches are not a list of search terms.');
    }
    return { searches: parsed.slice(0, recentSearchLimit), error: '' };
  } catch (storageError) {
    return { searches: [], error: `Recent searches could not be loaded: ${storageError.message}` };
  }
}

function ResultGroup({ label, children }) {
  return (
    <section aria-label={label}>
      <p className="eyebrow mb-1 mt-3 px-1">{label}</p>
      <ul className="space-y-0.5">{children}</ul>
    </section>
  );
}

function ResultButton({ icon, title, subtitle, onClick }) {
  return (
    <li>
      <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-surface-2" onClick={onClick} type="button">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted"><Icon className="h-4 w-4" name={icon} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{title}</span>
          {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
        </span>
      </button>
    </li>
  );
}

function GlobalSearchDialog({ pages, onClose, onSelect, userId }) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchData, setSearchData] = useState(emptySearchData);
  const [initialHistory] = useState(() => loadRecentSearches(userId));
  const [recentSearches, setRecentSearches] = useState(initialHistory.searches);
  const [searchState, setSearchState] = useState({ query: null, error: '' });
  const [historyError, setHistoryError] = useState(initialHistory.error);
  const pageResults = useMemo(() => (
    (normalizedQuery
      ? pages.filter((page) => `${page.label} ${page.id}`.toLowerCase().includes(normalizedQuery))
      : pages.slice(0, 6)).slice(0, 6)
  ), [normalizedQuery, pages]);
  const waitingForSearch = Boolean(normalizedQuery && normalizedQuery !== debouncedQuery);
  const loading = searchState.query !== debouncedQuery;
  const searchError = searchState.error;
  const visibleSearchData = normalizedQuery === debouncedQuery ? searchData : emptySearchData;
  const exerciseResults = visibleSearchData.exercises;
  const workoutResults = visibleSearchData.workouts;
  const popularExercises = visibleSearchData.popularExercises;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(normalizedQuery), normalizedQuery ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [normalizedQuery]);

  useEffect(() => {
    let active = true;
    apiRequest(`/search${debouncedQuery ? `?q=${encodeURIComponent(debouncedQuery)}` : ''}`)
      .then((response) => {
        if (active) {
          setSearchData(response);
          setSearchState({ query: debouncedQuery, error: '' });
        }
      })
      .catch((requestError) => {
        if (active) setSearchState({ query: debouncedQuery, error: requestError.message });
      });
    return () => { active = false; };
  }, [debouncedQuery]);

  const rememberSearch = (searchTerm) => {
    const term = searchTerm.trim();
    if (!term) return;
    const nextSearches = [
      term,
      ...recentSearches.filter((recent) => recent.toLowerCase() !== term.toLowerCase()),
    ].slice(0, recentSearchLimit);
    try {
      window.localStorage.setItem(getRecentSearchesKey(userId), JSON.stringify(nextSearches));
      setRecentSearches(nextSearches);
      setHistoryError('');
    } catch (storageError) {
      setHistoryError(`Recent search could not be saved: ${storageError.message}`);
    }
  };

  const selectResult = (selection) => {
    rememberSearch(query);
    onSelect(selection);
  };

  const submitSearch = (event) => {
    if (event.key !== 'Enter' || !normalizedQuery) return;
    event.preventDefault();
    rememberSearch(normalizedQuery);
    const firstExercise = exerciseResults[0];
    const firstWorkout = workoutResults[0];
    if (firstExercise) {
      onSelect({ type: 'exercise', exerciseName: firstExercise.name });
    } else if (firstWorkout) {
      onSelect({ type: 'workout', id: firstWorkout.id, screen: firstWorkout.screen });
    } else if (pageResults[0]) {
      onSelect({ type: 'page', screen: pageResults[0].id });
    }
  };

  return (
    <Modal onClose={onClose} open size="lg" title="Search">
      <label className="relative block">
        <span className="sr-only">Search app sections, exercises, and workouts</span>
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
        <input
          autoFocus
          className="input pl-9"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={submitSearch}
          placeholder="Search pages, exercises, or workouts…"
          type="search"
          value={query}
        />
      </label>

      <div aria-live="polite" className="mt-2 max-h-[60vh] overflow-y-auto">
        <ErrorAlert className="mt-3" message={searchError} />
        <ErrorAlert className="mt-3" message={historyError} />
        {pageResults.length > 0 && (
          <ResultGroup label="App sections">
            {pageResults.map((page) => (
              <ResultButton icon={page.icon} key={page.id} onClick={() => selectResult({ type: 'page', screen: page.id })} subtitle="Open section" title={page.label} />
            ))}
          </ResultGroup>
        )}

        {exerciseResults.length > 0 && (
          <ResultGroup label="Exercises">
            {exerciseResults.map((exercise) => (
              <ResultButton
                icon="library"
                key={exercise.id}
                onClick={() => selectResult({ type: 'exercise', exerciseName: exercise.name })}
                subtitle={[exercise.targetMuscleGroup, exercise.equipment, exercise.category].filter(Boolean).join(' · ')}
                title={exercise.name}
              />
            ))}
          </ResultGroup>
        )}

        {workoutResults.length > 0 && (
          <ResultGroup label="Workouts">
            {workoutResults.map((workout) => (
              <ResultButton
                icon={workout.screen === 'plan' ? 'calendar' : 'history'}
                key={workout.id}
                onClick={() => selectResult({ type: 'workout', id: workout.id, screen: workout.screen })}
                subtitle={workout.subtitle}
                title={workout.name}
              />
            ))}
          </ResultGroup>
        )}

        {!normalizedQuery && (
          <>
            {recentSearches.length > 0 && (
              <ResultGroup label="Recent searches">
                {recentSearches.map((recent) => (
                  <ResultButton icon="history" key={recent} onClick={() => setQuery(recent)} subtitle="Search again" title={recent} />
                ))}
              </ResultGroup>
            )}
            {popularExercises.length > 0 && (
              <ResultGroup label="Popular exercises">
                {popularExercises.map((exercise) => (
                  <ResultButton
                    icon="bolt"
                    key={exercise.id}
                    onClick={() => selectResult({ type: 'exercise', exerciseName: exercise.name })}
                    subtitle={[exercise.targetMuscleGroup, exercise.equipment].filter(Boolean).join(' · ')}
                    title={exercise.name}
                  />
                ))}
              </ResultGroup>
            )}
          </>
        )}

        {(loading || waitingForSearch) && <p className="px-1 py-4 text-sm text-muted" role="status">Searching…</p>}
        {normalizedQuery && !loading && !waitingForSearch
          && pageResults.length === 0 && exerciseResults.length === 0 && workoutResults.length === 0 && (
          <p className="px-1 py-4 text-sm text-muted">No sections, exercises, or workouts match “{query.trim()}”.</p>
        )}
        {!normalizedQuery && !loading && recentSearches.length === 0 && popularExercises.length === 0 && (
          <p className="px-1 py-4 text-sm text-muted">Type a page name or exercise to search.</p>
        )}
      </div>
    </Modal>
  );
}

export default GlobalSearchDialog;
