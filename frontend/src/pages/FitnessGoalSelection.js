import { useState } from 'react';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { ErrorAlert, LoadingBlock, PageHeader, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { EXPERIENCE_LEVELS, FITNESS_GOALS, SPLIT_GOALS, TRAINING_SPLITS, normalizeFitnessProfile } from '../workoutPlan';

const goalDetails = {
  'Build Strength': { icon: 'dumbbell', text: 'Get stronger with compound lifts and progressive loading.' },
  'Build Muscle': { icon: 'layers', text: 'Grow muscle with moderate reps and plenty of volume.' },
  'Lose Weight': { icon: 'flame', text: 'Burn energy with conditioning and full-body strength.' },
  'Improve Endurance': { icon: 'heart', text: 'Improve fitness with intervals and steady cardio work.' },
  'Get Abs': { icon: 'target', text: 'Focus your training on core strength and stability.' },
  'Stay Active': { icon: 'star', text: 'Move consistently with mobility and gentle sessions.' },
};

const experienceDetails = {
  Beginner: 'New to training or returning after a long break',
  Intermediate: 'Training regularly for 6+ months',
  Advanced: 'Several years of consistent training',
};

const equipmentOptions = [
  { value: 'any', label: 'I have equipment', description: 'Dumbbells, machines, cables, or a gym.' },
  { value: 'none', label: 'No equipment', description: 'Bodyweight only: train anywhere, no gear needed.' },
];

// The form copies the saved profile into its state once, so wait until the profile has loaded.
function GoalsScreen() {
  const { coreLoading } = useApp();
  return coreLoading ? <LoadingBlock label="Loading your goal" rows={3} /> : <GoalsForm />;
}

function GoalsForm() {
  const { fitnessProfile, saveFitnessProfile, navigate } = useApp();
  const initial = normalizeFitnessProfile(fitnessProfile);
  const [goal, setGoal] = useState(initial?.goal || 'Build Strength');
  const [days, setDays] = useState(Number(initial?.days?.match(/\d/)?.[0]) || 3);
  const [experience, setExperience] = useState(initial?.experience || 'Beginner');
  const [split, setSplit] = useState(initial?.split || 'auto');
  const [equipment, setEquipment] = useState(initial?.equipment || 'any');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const splitApplies = SPLIT_GOALS.includes(goal);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await saveFitnessProfile({ goal, days: `${days} days per week`, experience, split: splitApplies ? split : 'auto', equipment });
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  };

  return (
    <form className="mx-auto max-w-4xl space-y-8" onSubmit={submit}>
      <PageHeader description="Your answers shape a weekly plan with warm-ups, main work, and cool-downs. You can change them any time." eyebrow="Personalize" title="Set your fitness goal" />

      <section>
        <h2 className="h-title mb-1">1. What’s your main goal?</h2>
        <p className="mb-4 text-sm text-muted">Pick the one that matters most right now.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup">
          {FITNESS_GOALS.map((item) => {
            const selected = goal === item;
            return (
              <button
                aria-checked={selected}
                className={cx('card flex items-start gap-3 p-4 text-left transition hover:-translate-y-0.5', selected ? 'border-brand ring-2 ring-brand/30' : 'hover:shadow-pop')}
                key={item}
                onClick={() => setGoal(item)}
                role="radio"
                type="button"
              >
                <span className={cx('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', selected ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted')}><Icon className="h-5 w-5" name={goalDetails[item].icon} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{item === 'Improve Endurance' ? 'Improve Fitness' : item}</span>
                  <span className="mt-0.5 block text-xs text-muted">{goalDetails[item].text}</span>
                </span>
                <span className={cx('mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-brand bg-brand text-white' : 'border-line')}>{selected && <Icon className="h-3 w-3" name="check" />}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="h-title mb-1">2. How many days a week?</h2>
          <p className="mb-4 text-sm text-muted">Be realistic — consistency beats intensity.</p>
          <div className="grid grid-cols-5 gap-2" role="radiogroup">
            {[2, 3, 4, 5, 6].map((count) => (
              <button aria-checked={days === count} className={cx('rounded-xl border py-3 text-center transition', days === count ? 'border-brand bg-brand/10 font-bold text-ink' : 'border-line text-muted hover:bg-surface-2')} key={count} onClick={() => setDays(count)} role="radio" type="button">
                <span className="block text-xl font-bold">{count}</span>
                <span className="text-[11px]">days</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <h2 className="h-title mb-1">3. Your experience</h2>
          <p className="mb-4 text-sm text-muted">This sets the difficulty, sets, reps, and rest times.</p>
          <div className="space-y-2" role="radiogroup">
            {EXPERIENCE_LEVELS.map((level) => (
              <button aria-checked={experience === level} className={cx('flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition', experience === level ? 'border-brand bg-brand/10' : 'border-line hover:bg-surface-2')} key={level} onClick={() => setExperience(level)} role="radio" type="button">
                <span className={cx('inline-flex h-4 w-4 rounded-full border-2', experience === level ? 'border-brand bg-brand shadow-[inset_0_0_0_2px_rgb(var(--surface))]' : 'border-line')} />
                <span><span className="block text-sm font-semibold">{level}</span><span className="block text-xs text-muted">{experienceDetails[level]}</span></span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <h2 className="h-title mb-1">4. Training split</h2>
        <p className="mb-4 text-sm text-muted">{splitApplies ? 'How your sessions divide the body across the week.' : 'Your goal uses its own session types (core, conditioning, or mobility), so a split isn’t needed.'}</p>
        <div className={cx('grid gap-3 sm:grid-cols-2 lg:grid-cols-4', !splitApplies && 'pointer-events-none opacity-50')} role="radiogroup">
          {TRAINING_SPLITS.map((option) => (
            <button aria-checked={split === option.value} className={cx('rounded-xl border p-4 text-left transition', split === option.value ? 'border-brand bg-brand/10' : 'border-line hover:bg-surface-2')} disabled={!splitApplies} key={option.value} onClick={() => setSplit(option.value)} role="radio" type="button">
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="h-title mb-1">5. Equipment</h2>
        <p className="mb-4 text-sm text-muted">Training at home with nothing? Your plan, muscle workouts, and exercise suggestions will use bodyweight moves only.</p>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
          {equipmentOptions.map((option) => (
            <button aria-checked={equipment === option.value} className={cx('rounded-xl border p-4 text-left transition', equipment === option.value ? 'border-brand bg-brand/10' : 'border-line hover:bg-surface-2')} key={option.value} onClick={() => setEquipment(option.value)} role="radio" type="button">
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className="mt-0.5 block text-xs text-muted">{option.description}</span>
            </button>
          ))}
        </div>
      </section>

      <ErrorAlert message={error} />
      <div className="flex flex-col-reverse gap-2 border-t border-line pt-6 sm:flex-row sm:justify-end">
        <button className="btn-secondary" onClick={() => navigate(fitnessProfile ? '/plan' : '/')} type="button">Cancel</button>
        <button className="btn-primary h-12 px-6" disabled={saving} type="submit">{saving ? <Spinner /> : <Icon name="bolt" />}Save & build my plan</button>
      </div>
    </form>
  );
}

export default GoalsScreen;
