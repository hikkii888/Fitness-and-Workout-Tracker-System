import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { ErrorAlert, LoadingBlock, StatCard } from '../components/ui';
import Icon from './Icon';

function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/admin/overview')
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, []);

  if (!overview && !error) {
    return <LoadingBlock label="Loading admin overview" rows={2} />;
  }
  if (!overview) {
    return <ErrorAlert message={`The admin overview could not be loaded: ${error}`} />;
  }

  const metrics = [
    { label: 'Registered members', value: overview.users, icon: 'user', detail: 'All accounts' },
    { label: 'Completed workouts', value: overview.workouts, icon: 'chart', detail: 'Across all members' },
    { label: 'Exercise catalog', value: overview.exercises, icon: 'library', detail: 'Available exercises' },
    { label: 'Workouts this week', value: overview.workoutsLast7Days, icon: 'flame', detail: 'Last 7 days' },
  ];

  return (
    <section aria-label="Admin overview" className="space-y-6">
      <section className="card card-pad flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Platform overview</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">Welcome to your admin dashboard.</h2>
          <p className="mt-1 text-sm text-muted">Monitor membership, workout activity, and the exercise catalog in one place.</p>
        </div>
        <span className="chip-accent"><Icon className="h-3.5 w-3.5" name="chart" /> Admin</span>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {metrics.map((metric) => (
          <StatCard hint={metric.detail} icon={metric.icon} key={metric.label} label={metric.label} value={metric.value.toLocaleString()} />
        ))}
      </div>

      <section className="card card-pad">
        <p className="eyebrow">Admin access</p>
        <h3 className="h-title mt-1">Secure by configuration</h3>
        <p className="mt-2 text-sm text-muted">
          Admin access is granted to the email addresses configured in the server’s
          {' '}<code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">ADMIN_EMAILS</code> environment variable. Separate multiple addresses with commas.
        </p>
      </section>
    </section>
  );
}

export default AdminDashboard;
