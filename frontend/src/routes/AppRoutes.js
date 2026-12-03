import { lazy } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import AppLayout from '../components/AppLayout';
import { AppProvider } from '../contexts/AppContext';
import { useAuth } from '../contexts/AuthContext';
import ActiveWorkout from '../pages/ActiveWorkout';
import AuthScreen from '../pages/AuthScreen';
import Dashboard from '../pages/HomeDashboard';
import ProtectedRoute from './ProtectedRoute';
import PublicOnlyRoute from './PublicOnlyRoute';

// Less frequently used pages load on demand to keep the first download small.
const Library = lazy(() => import('../pages/ExerciseLibrary'));
const PlanScreen = lazy(() => import('../pages/WorkoutPlan'));
const GoalsScreen = lazy(() => import('../pages/FitnessGoalSelection'));
const ScheduleScreen = lazy(() => import('../pages/WorkoutSchedule'));
const ProgressScreen = lazy(() => import('../pages/ProgressAnalytics'));
const HistoryScreen = lazy(() => import('../pages/WorkoutHistory'));
const ProfileScreen = lazy(() => import('../pages/ProfilePage'));
const SettingsScreen = lazy(() => import('../pages/SettingsPage'));
const AchievementsScreen = lazy(() => import('../pages/Achievements'));
const Tools = lazy(() => import('../pages/Tools'));
const FeedbackPage = lazy(() => import('../pages/FeedbackPage'));

function HistoryRoute() {
  const { workoutId } = useParams();
  return <HistoryScreen workoutId={workoutId ? Number(workoutId) : null} />;
}

function AuthRoute({ mode }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  return <AuthScreen mode={mode} onAuthenticated={signIn} onModeChange={(next) => navigate(next === 'signup' ? '/signup' : '/login')} />;
}

function SignedInLayout() {
  const { user } = useAuth();
  return <AppProvider initialUser={user} key={user.id}><AppLayout /></AppProvider>;
}

function NotFound() {
  const navigate = useNavigate();
  return (
    <div className="py-20 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <button className="btn-primary mt-4" onClick={() => navigate('/')} type="button">Go to dashboard</button>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnlyRoute><AuthRoute mode="login" /></PublicOnlyRoute>} />
      <Route path="/signup" element={<PublicOnlyRoute><AuthRoute mode="signup" /></PublicOnlyRoute>} />

      {/* One layout for all signed-in pages, so their shared data stays loaded between them. */}
      <Route element={<ProtectedRoute><SignedInLayout /></ProtectedRoute>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/workout" element={<ActiveWorkout />} />
        <Route path="/library" element={<Library />} />
        <Route path="/plan" element={<PlanScreen />} />
        <Route path="/goals" element={<GoalsScreen />} />
        <Route path="/schedule" element={<ScheduleScreen />} />
        <Route path="/progress" element={<ProgressScreen />} />
        <Route path="/history" element={<HistoryRoute />} />
        <Route path="/history/:workoutId" element={<HistoryRoute />} />
        <Route path="/profile" element={<ProfileScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/achievements" element={<AchievementsScreen />} />
        <Route path="/tools" element={<Tools />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/home" element={<Navigate replace to="/" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default AppRoutes;
