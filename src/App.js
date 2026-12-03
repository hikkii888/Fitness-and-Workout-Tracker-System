import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiRequest, sendJson } from './api';
import { AppContext } from './context';
import { fetchWorkoutExerciseCandidates } from './exerciseApiService';
import { applyTheme, readStoredTheme } from './lib/theme';
import { exerciseHistory, lastPerformance } from './lib/stats';
import { suggestNext } from './lib/progression';
import { createSession, loadStoredSession, storeSession } from './lib/workoutSession';
import { createWorkoutPlan } from './workoutPlan';
import AppShell from './components/AppShell';
import { ConfirmDialog, LoadingBlock, Spinner, Toast } from './components/ui';
import AuthScreen from './pages/AuthScreen';
import Dashboard from './pages/HomeDashboard';
import ActiveWorkout from './pages/ActiveWorkout';
import { setGeneratedPlanShown } from './lib/preferences';

// Less frequently used pages load on demand to keep the first download small.
const Library = lazy(() => import('./pages/ExerciseLibrary'));
const PlanScreen = lazy(() => import('./pages/WorkoutPlan'));
const GoalsScreen = lazy(() => import('./pages/FitnessGoalSelection'));
const ScheduleScreen = lazy(() => import('./pages/WorkoutSchedule'));
const ProgressScreen = lazy(() => import('./pages/ProgressAnalytics'));
const HistoryScreen = lazy(() => import('./pages/WorkoutHistory'));
const ProfileScreen = lazy(() => import('./pages/ProfilePage'));
const SettingsScreen = lazy(() => import('./pages/SettingsPage'));
const AchievementsScreen = lazy(() => import('./pages/Achievements'));
const Tools = lazy(() => import('./pages/Tools'));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage'));

/** Scrolls to the top whenever the route changes. */
function useRouterNavigation() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [location.pathname]);
  const navigate = useCallback((next, options) => routerNavigate(next, options), [routerNavigate]);
  return [location.pathname, navigate];
}

function HistoryRoute() {
  const { workoutId } = useParams();
  return <HistoryScreen workoutId={workoutId ? Number(workoutId) : null} />;
}

function SignedInApp({ initialUser, onSignedOut }) {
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

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Even if the request fails, clear local state.
    }
    onSignedOut();
  }, [onSignedOut]);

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

  const [section] = path.split('/').filter(Boolean);
  return (
    <AppContext.Provider value={value}>
      <AppShell section={section || 'home'}>
        <div className="animate-fade-in" key={section || 'home'}>
          <Suspense fallback={<LoadingBlock label="Loading page" rows={3} />}>
          <Routes>
            <Route element={<Dashboard />} path="/" />
            <Route element={<ActiveWorkout />} path="/workout" />
            <Route element={<Library />} path="/library" />
            <Route element={<PlanScreen />} path="/plan" />
            <Route element={<GoalsScreen />} path="/goals" />
            <Route element={<ScheduleScreen />} path="/schedule" />
            <Route element={<ProgressScreen />} path="/progress" />
            <Route element={<HistoryRoute />} path="/history" />
            <Route element={<HistoryRoute />} path="/history/:workoutId" />
            <Route element={<ProfileScreen />} path="/profile" />
            <Route element={<SettingsScreen />} path="/settings" />
            <Route element={<AchievementsScreen />} path="/achievements" />
            <Route element={<Tools />} path="/tools" />
            <Route element={<FeedbackPage />} path="/feedback" />
            <Route element={<Navigate replace to="/" />} path="/home" />
            <Route element={<ReturnAfterSignIn />} path="/login" />
            <Route element={<ReturnAfterSignIn />} path="/signup" />
            <Route element={(
              <div className="py-20 text-center">
                <h1 className="text-xl font-semibold">Page not found</h1>
                <button className="btn-primary mt-4" onClick={() => navigate('/')} type="button">Go to dashboard</button>
              </div>
            )} path="*" />
          </Routes>
          </Suspense>
        </div>
      </AppShell>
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

/** After signing in on /login or /signup, go back to the page that asked for sign-in. */
function ReturnAfterSignIn() {
  const from = useLocation().state?.from;
  return <Navigate replace to={from && !/^\/(login|signup)\b/.test(from) ? from : '/'} />;
}

function App() {
  const [auth, setAuth] = useState({ status: 'loading', user: null, error: '' });
  const navigate = useNavigate();
  const location = useLocation();

  const checkSession = useCallback(() => apiRequest('/auth/me')
    .then(({ user }) => setAuth(user ? { status: 'signed-in', user, error: '' } : { status: 'signed-out', user: null, error: '' }))
    .catch((error) => setAuth({ status: error.status === 401 ? 'signed-out' : 'error', user: null, error: error.message })), []);

  useEffect(() => {
    applyTheme(readStoredTheme());
    checkSession();
    const onExpired = () => setAuth({ status: 'signed-out', user: null, error: '' });
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [checkSession]);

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
  if (auth.status === 'signed-out') {
    const onAuthenticated = (user) => {
      // The signed-in /login route then sends the user back to the page they asked for.
      setAuth({ status: 'signed-in', user, error: '' });
    };
    return (
      <Routes>
        <Route element={<AuthScreen mode="login" onAuthenticated={onAuthenticated} onModeChange={(mode) => navigate(mode === 'signup' ? '/signup' : '/login')} />} path="/login" />
        <Route element={<AuthScreen mode="signup" onAuthenticated={onAuthenticated} onModeChange={(mode) => navigate(mode === 'signup' ? '/signup' : '/login')} />} path="/signup" />
        <Route element={<Navigate replace state={{ from: location.pathname }} to="/login" />} path="*" />
      </Routes>
    );
  }
  return (
    <SignedInApp
      initialUser={auth.user}
      key={auth.user.id}
      onSignedOut={() => {
        setAuth({ status: 'signed-out', user: null, error: '' });
        navigate('/login', { replace: true });
      }}
    />
  );
}

export default App;
