import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api';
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
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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
      onSelect({ type: 'workout', screen: firstWorkout.screen });
    } else if (pageResults[0]) {
      onSelect({ type: 'page', screen: pageResults[0].id });
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section aria-labelledby="global-search-title" aria-modal="true" className="history-dialog global-search-dialog" role="dialog">
        <button aria-label="Close search" className="dialog-close" onClick={onClose} type="button">×</button>
        <span className="dialog-symbol"><Icon name="search" /></span>
        <p className="eyebrow">QUICK FIND</p>
        <h2 id="global-search-title">Search your training space</h2>
        <label className="global-search-field">
          <Icon name="search" />
          <span className="sr-only">Search app sections, exercises, and workouts</span>
          <input
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={submitSearch}
            placeholder="Search pages or exercises..."
            type="search"
            value={query}
          />
        </label>

        <div aria-live="polite" className="global-search-results">
          {searchError && <p className="api-error" role="alert">{searchError}</p>}
          {historyError && <p className="api-error" role="alert">{historyError}</p>}
          {pageResults.length > 0 && (
            <section aria-label="App sections">
              <p className="global-search-group-title">APP SECTIONS</p>
              {pageResults.map((page) => (
                <button
                  className="global-search-result"
                  key={page.id}
                  onClick={() => selectResult({ type: 'page', screen: page.id })}
                  type="button"
                >
                  <Icon name={page.icon} />
                  <span>{page.label}</span>
                  <small>Open section</small>
                </button>
              ))}
            </section>
          )}

          {exerciseResults.length > 0 && (
            <section aria-label="Exercise library results">
              <p className="global-search-group-title">EXERCISES</p>
              {exerciseResults.map((exercise) => (
                <button
                  className="global-search-result"
                  key={exercise.id}
                  onClick={() => selectResult({ type: 'exercise', exerciseName: exercise.name })}
                  type="button"
                >
                  <Icon name="library" />
                  <span>{exercise.name}</span>
                  <small>{[exercise.targetMuscleGroup, exercise.equipment, exercise.category].filter(Boolean).join(' · ')}</small>
                </button>
              ))}
            </section>
          )}

          {workoutResults.length > 0 && (
            <section aria-label="Workouts">
              <p className="global-search-group-title">WORKOUTS</p>
              {workoutResults.map((workout) => (
                <button
                  className="global-search-result"
                  key={workout.id}
                  onClick={() => selectResult({ type: 'workout', screen: workout.screen })}
                  type="button"
                >
                  <Icon name={workout.screen === 'plan' ? 'calendar' : 'history'} />
                  <span>{workout.name}</span>
                  <small>{workout.subtitle}</small>
                </button>
              ))}
            </section>
          )}

          {!normalizedQuery && (
            <>
              {recentSearches.length > 0 && (
                <section aria-label="Recent searches">
                  <p className="global-search-group-title">RECENT SEARCHES</p>
                  {recentSearches.map((recent) => (
                    <button className="global-search-result" key={recent} onClick={() => setQuery(recent)} type="button">
                      <Icon name="history" />
                      <span>{recent}</span>
                      <small>Search again</small>
                    </button>
                  ))}
                </section>
              )}
              {popularExercises.length > 0 && (
                <section aria-label="Popular exercises">
                  <p className="global-search-group-title">POPULAR EXERCISES</p>
                  {popularExercises.map((exercise) => (
                    <button
                      className="global-search-result"
                      key={exercise.id}
                      onClick={() => selectResult({ type: 'exercise', exerciseName: exercise.name })}
                      type="button"
                    >
                      <Icon name="bolt" />
                      <span>{exercise.name}</span>
                      <small>{[exercise.targetMuscleGroup, exercise.equipment].filter(Boolean).join(' · ')}</small>
                    </button>
                  ))}
                </section>
              )}
            </>
          )}

          {(loading || waitingForSearch) && <p className="global-search-empty" role="status">Searching…</p>}
          {normalizedQuery && !loading && !waitingForSearch
            && pageResults.length === 0 && exerciseResults.length === 0 && workoutResults.length === 0 && (
            <p className="global-search-empty">No sections, exercises, or workouts match “{query.trim()}”.</p>
          )}
          {!normalizedQuery && !loading && recentSearches.length === 0 && popularExercises.length === 0 && (
            <p className="global-search-empty">Type a page name or exercise to search.</p>
          )}
        </div>
      </section>
    </div>
  );
}

export default GlobalSearchDialog;
