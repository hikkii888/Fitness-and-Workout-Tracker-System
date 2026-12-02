import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ConfirmDialog, Toast } from '../components/ui';
import { setGeneratedPlanShown } from '../lib/preferences';
import { suggestNext } from '../lib/progression';
import { exerciseHistory, lastPerformance } from '../lib/stats';
import { applyTheme } from '../lib/theme';
import { createSession, loadStoredSession, storeSession } from '../lib/workoutSession';
import { apiRequest, sendJson } from '../services/api';
import { fetchWorkoutExerciseCandidates } from '../services/exerciseApiService';
import { createWorkoutPlan } from '../workoutPlan';
import { useAuth } from './AuthContext';

const AppContext = createContext(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside the app shell.');
  return value;
}

/** Scrolls to the top whenever the route changes. */
function useRouterNavigation() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [location.pathname]);
  const navigate = useCallback((next, options) => routerNavigate(next, options), [routerNavigate]);
  return [location.pathname, navigate];
}

/** The signed-in user's data and actions. Sits above the pages, so it stays loaded between them. */
export function AppProvider({ children, initialUser }) {
  const { signOut } = useAuth();
  const [user, setUser] = useState(initialUser);
  const [path, navigate] = useRouterNavigation();
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const [workouts, setWorkouts] = useState([]);
  const [workoutsState, setWorkoutsState] = useState({ loading: true, error: '' });
  const [fitnessProfile, setFitnessProfile] = useState(null);
  const [workoutPlan, setWorkoutPlan] = useState(null);
  const [planExercises, setPlanExercises] = useState([]);
  const [bodyWeights, setBodyWeights] = useState([]);
  const [bodyMeasurements, setBodyMeasurements] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [challenge, setChallenge] = useState(null);
  const [coreState, setCoreState] = useState({ loading: true, error: '' });
  const [planStatus, setPlanStatus] = useState({ loading: false, error: '' });
  const [session, setSessionState] = useState(() => loadStoredSession(initialUser.id));
  const [pendingStart, setPendingStart] = useState(null);

  const notify = useCallback((message, tone = 'success') => {
    window.clearTimeout(toastTimer.current);
    setToast({ message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => { applyTheme(user.theme); }, [user.theme]);
  useEffect(() => {
    if (user.theme !== 'system') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [user.theme]);

  // Data requests return promises; state is only updated when they settle.
  const fetchWorkouts = useCallback(() => apiRequest('/workouts')
    .then((items) => {
      setWorkouts(items);
      setWorkoutsState({ loading: false, error: '' });
    })
    .catch((error) => setWorkoutsState({ loading: false, error: error.message })), []);

  const fetchCore = useCallback(() => Promise.all([
    apiRequest('/fitness-goal'),
    apiRequest('/workout-plan'),
    apiRequest('/plan/exercises'),
    apiRequest('/body-weights'),
    apiRequest('/body-measurements'),
    apiRequest('/routines'),
    apiRequest('/challenge'),
  ])
    .then(([profile, plan, planned, weights, measurements, savedRoutines, activeChallenge]) => {
      setFitnessProfile(profile);
      setWorkoutPlan(plan);
      setPlanExercises(planned);
      setBodyWeights(weights);
      setBodyMeasurements(measurements);
      setRoutines(savedRoutines);
      setChallenge(activeChallenge);
      setCoreState({ loading: false, error: '' });
    })
    .catch((error) => setCoreState({ loading: false, error: error.message })), []);

  const reloadRoutines = useCallback(() => apiRequest('/routines').then(setRoutines), []);

  const reloadWorkouts = useCallback(() => {
    setWorkoutsState((current) => ({ ...current, loading: true, error: '' }));
    return fetchWorkouts();
  }, [fetchWorkouts]);

  const loadCore = useCallback(() => {
    setCoreState({ loading: true, error: '' });
    return fetchCore();
  }, [fetchCore]);

  // Initial data load for the signed-in user (state starts as "loading").
  useEffect(() => {
    fetchWorkouts();
    fetchCore();
  }, [fetchWorkouts, fetchCore]);

  const setSession = useCallback((update) => {
    setSessionState((current) => {
      const next = typeof update === 'function' ? update(current) : update;
      storeSession(initialUser.id, next);
      return next;
    });
  }, [initialUser.id]);

  const previousFor = useCallback((name) => lastPerformance(workouts, name), [workouts]);
  const suggestFor = useCallback((info) => suggestNext(info, exerciseHistory(workouts, info.name), user.units), [workouts, user.units]);

  const beginSession = useCallback(({ name, exercises, source }) => {
    setSession(createSession({ name, exercises, source, previousFor, suggestFor }));
    navigate('/workout');
  }, [navigate, previousFor, setSession, suggestFor]);

  /** Starts a workout; asks first when another one is already in progress. */
  const startWorkout = useCallback((name, exercises = [], source = { type: 'quick' }) => {
    if (session) {
      setPendingStart({ name, exercises, source });
      return;
    }
    beginSession({ name, exercises, source });
  }, [beginSession, session]);

  const refreshPlanExercises = useCallback(async () => {
    setPlanExercises(await apiRequest('/plan/exercises'));
  }, []);

  const generateWorkoutPlan = useCallback(async (profile, forceRefresh = false) => {
    setPlanStatus({ loading: true, error: '' });
    try {
      const candidates = await fetchWorkoutExerciseCandidates(profile, { forceRefresh });
      const generated = createWorkoutPlan(profile, candidates);
      const saved = await sendJson('/workout-plan', 'PUT', generated);
      setWorkoutPlan(saved);
      setPlanStatus({ loading: false, error: '' });
      setGeneratedPlanShown(true); // the user asked for this plan, so show it in My Plan
      notify('Your personalized weekly plan is ready.');
      return saved;
    } catch (error) {
      setPlanStatus({ loading: false, error: error.message || 'The workout plan could not be generated.' });
      return null;
    }
  }, [notify]);

  const saveFitnessProfile = useCallback(async (profile) => {
    const saved = await sendJson('/fitness-goal', 'PUT', profile);
    setFitnessProfile(saved);
    navigate('/plan');
    void generateWorkoutPlan(saved);
    return saved;
  }, [generateWorkoutPlan, navigate]);

  const saveWorkoutPlan = useCallback(async (plan) => {
    const saved = await sendJson('/workout-plan', 'PUT', plan);
    setWorkoutPlan(saved);
    return saved;
  }, []);

  const value = useMemo(() => ({
    user,
    setUser,
    units: user.units,
    navigate,
    path,
    notify,
    workouts,
    setWorkouts,
    workoutsLoading: workoutsState.loading,
    workoutsError: workoutsState.error,
    reloadWorkouts,
    fitnessProfile,
    workoutPlan,
    planStatus,
    generateWorkoutPlan,
    saveFitnessProfile,
    saveWorkoutPlan,
    planExercises,
    refreshPlanExercises,
    bodyWeights,
    setBodyWeights,
    bodyMeasurements,
    setBodyMeasurements,
    routines,
    reloadRoutines,
    challenge,
    setChallenge,
    coreLoading: coreState.loading,
    coreError: coreState.error,
    reloadCore: loadCore,
    session,
    setSession,
    startWorkout,
    suggestFor,
    signOut,
  }), [user, navigate, path, notify, workouts, workoutsState, reloadWorkouts, fitnessProfile, workoutPlan, planStatus,
    generateWorkoutPlan, saveFitnessProfile, saveWorkoutPlan, planExercises, refreshPlanExercises, bodyWeights, bodyMeasurements, routines, reloadRoutines, challenge,
    coreState, loadCore, session, setSession, startWorkout, signOut, suggestFor]);

  return (
    <AppContext.Provider value={value}>
      {children}
      <Toast onDismiss={() => setToast(null)} toast={toast} />
      <ConfirmDialog
        confirmLabel="Discard and start"
        description={`You have “${session?.name}” in progress. Starting “${pendingStart?.name || 'a new workout'}” will discard the unsaved one.`}
        onClose={() => setPendingStart(null)}
        onConfirm={async () => beginSession(pendingStart)}
        open={Boolean(pendingStart)}
        title="Replace the workout in progress?"
      />
    </AppContext.Provider>
  );
}
