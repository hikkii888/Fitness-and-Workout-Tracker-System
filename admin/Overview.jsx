import { BarChart } from '../src/components/charts.js';
import { SectionTitle, StatCard } from '../src/components/ui.js';
import { useAdminData } from './adminData.js';
import { Loadable } from './shared.jsx';

function RankedList({ items, empty }) {
  if (!items.length) return <p className="py-4 text-sm text-muted">{empty}</p>;
  const max = Math.max(...items.map((item) => item.count));
  return (
    <ol className="space-y-2">
      {items.map((item) => (
        <li className="text-sm" key={item.label}>
          <div className="mb-1 flex justify-between gap-3"><span className="truncate font-medium">{item.label}</span><span className="tabular-nums text-muted">{item.count}</span></div>
          <div className="h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(item.count / max) * 100}%` }} /></div>
        </li>
      ))}
    </ol>
  );
}

const SPLIT_LABELS = { auto: 'Recommended', 'full-body': 'Full Body', 'upper-lower': 'Upper / Lower', ppl: 'Push / Pull / Legs' };
const shortDay = (key) => new Date(`${key}T00:00:00`).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });

/** Coaching program numbers: plans assigned, weekly completion, catalog size. */
function ProgramStats() {
  const state = useAdminData('/admin/overview');
  if (!state.data) return null;
  const data = state.data;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatCard hint={`${data.activeClients} active`} icon="target" label="Clients on a plan" value={data.assignedClients} />
      <StatCard hint={`${data.weeklyCompleted} of ${data.weeklyScheduled} scheduled sessions`} icon="check" label="Weekly completion" tone="accent" unit="%" value={data.weeklyCompletionRate} />
      <StatCard hint="Shared catalog" icon="library" label="Exercises" tone="info" value={data.totalExercises} />
      <StatCard hint="Templates to assign" icon="calendar" label="Workout plans" tone="warning" value={data.totalWorkoutPlans} />
    </div>
  );
}

export default function Overview() {
  const state = useAdminData('/admin/analytics');
  return (
    <Loadable label="Loading analytics" state={state}>
      {(data) => (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard hint={`${data.totals.disabled} disabled`} icon="user" label="Members" value={data.totals.members.toLocaleString()} />
            <StatCard hint="Logged a workout in 7 days" icon="flame" label="Active this week" tone="accent" value={data.activeMembers7} />
            <StatCard hint={`${data.activeMembers30} active in 30 days`} icon="chart" label="Workouts logged" tone="info" value={data.totals.workouts.toLocaleString()} />
            <StatCard hint={`${data.totals.challengesStarted} started in total`} icon="target" label="Active challenges" tone="warning" value={data.totals.challengesActive} />
          </div>

          <ProgramStats />

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card card-pad">
              <SectionTitle eyebrow="Growth" title="Sign-ups per week" />
              <BarChart
                ariaLabel="New members per week, last 12 weeks"
                data={data.signupsByWeek.map((week) => ({ label: shortDay(week.week), title: `Week of ${shortDay(week.week)}`, value: week.count }))}
                formatValue={(value) => `${value} sign-up${value === 1 ? '' : 's'}`}
              />
            </section>
            <section className="card card-pad">
              <SectionTitle eyebrow="Activity" title="Workouts per day" />
              <BarChart
                ariaLabel="Workouts logged per day, last 30 days"
                data={data.workoutsByDay.map((day, index) => ({ label: index % 5 === 4 ? shortDay(day.day) : '', title: shortDay(day.day), value: day.count }))}
                formatValue={(value) => `${value} workout${value === 1 ? '' : 's'}`}
              />
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card card-pad">
              <SectionTitle eyebrow="Last 30 days" title="Most-logged exercises" />
              <RankedList empty="No workouts in the last 30 days." items={data.topExercises} />
            </section>
            <section className="card card-pad">
              <SectionTitle eyebrow="Plans" title="Training goals" />
              <RankedList empty="No member has set a goal yet." items={data.goals} />
              <p className="eyebrow mb-2 mt-5">Splits</p>
              <RankedList empty="—" items={data.splits.map((split) => ({ ...split, label: SPLIT_LABELS[split.label] || split.label }))} />
            </section>
            <section className="card card-pad">
              <SectionTitle eyebrow="MongoDB events" title="Usage" />
              {data.mongo ? (
                <>
                  <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-xl bg-surface-2 p-3"><p className="text-2xl font-bold tabular-nums">{data.mongo.signedIn7}</p><p className="text-xs text-muted">signed in, 7 days</p></div>
                    <div className="rounded-xl bg-surface-2 p-3"><p className="text-2xl font-bold tabular-nums">{data.mongo.signedIn30}</p><p className="text-xs text-muted">signed in, 30 days</p></div>
                  </div>
                  <RankedList empty="No events in the last 30 days." items={data.mongo.eventsByType.map((event) => ({ ...event, label: event.label.replace('_', ' ') }))} />
                </>
              ) : <p className="text-sm text-muted">Connect MongoDB to track sign-ins, sign-ups, and other events.</p>}
            </section>
          </div>
        </div>
      )}
    </Loadable>
  );
}
