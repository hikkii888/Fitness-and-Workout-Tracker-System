import { useMemo } from 'react';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { LoadingBlock, PageHeader, ProgressBar } from '../components/ui';
import { cx } from '../lib/cx';
import { computeAchievements } from '../lib/stats';

function AchievementsScreen() {
  const { workouts, workoutsLoading } = useApp();
  const achievements = useMemo(() => computeAchievements(workouts), [workouts]);
  const unlocked = achievements.filter((item) => item.unlocked).length;
  if (workoutsLoading) return <LoadingBlock label="Loading achievements" />;
  const next = achievements.filter((item) => !item.unlocked).sort((a, b) => b.progress / b.target - a.progress / a.target)[0];

  return (
    <div className="space-y-6">
      <PageHeader description="Earned from your real workout history — no shortcuts." eyebrow="Achievements" title="Small wins add up" />
      <section className="relative overflow-hidden rounded-3xl bg-[#0f2a24] p-6 text-white sm:p-8">
        <div aria-hidden="true" className="absolute -right-10 -top-16 h-64 w-64 rounded-full bg-[#c4ee4a]/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#c4ee4a] text-[#0f2a24]"><Icon className="h-10 w-10" name="trophy" /></div>
          <div className="flex-1">
            <p className="text-3xl font-bold">{unlocked} <span className="text-lg font-semibold text-white/60">of {achievements.length} unlocked</span></p>
            {next && <p className="mt-1 text-sm text-white/70">Closest next: <strong className="text-white">{next.title}</strong> — {next.progress.toLocaleString()} / {next.target.toLocaleString()}</p>}
          </div>
        </div>
      </section>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {achievements.map((item) => (
          <article className={cx('card card-pad transition', item.unlocked ? 'border-accent/60' : '')} key={item.id}>
            <div className="flex items-start gap-3">
              <span className={cx('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', item.unlocked ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted')}><Icon className="h-5 w-5" name={item.icon} /></span>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="text-sm text-muted">{item.description}</p>
              </div>
              {item.unlocked && <Icon className="h-5 w-5 text-success" name="check" />}
            </div>
            <div className="mt-4">
              <ProgressBar label={`${item.title} progress`} max={item.target} value={item.progress} />
              <p className="mt-1.5 text-right text-xs tabular-nums text-muted">{item.unlocked ? 'Unlocked' : `${item.progress.toLocaleString()} / ${item.target.toLocaleString()}`}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default AchievementsScreen;
