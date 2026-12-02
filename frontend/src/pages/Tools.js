import { useMemo, useState } from 'react';
import { useApp } from '../contexts/AppContext';
import { Field, PageHeader, SectionTitle } from '../components/ui';
import { cx } from '../lib/cx';
import { DEFAULT_BAR, DEFAULT_PLATES, PERCENT_TABLE, oneRepMax, platesPerSide } from '../lib/calculators';
import { formatWeight, roundWeight, unitToKg } from '../lib/format';
import { personalRecords } from '../lib/stats';

function OneRepMaxCard() {
  const { units, workouts } = useApp();
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('5');
  const result = oneRepMax(Number(weight.replace(',', '.')), Number(reps));
  const records = useMemo(() => personalRecords(workouts).filter((record) => record.bestOneRepMax).slice(0, 5), [workouts]);
  const repsNumber = Number(reps);

  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="Strength" title="One-rep max calculator" />
      <p className="mb-4 text-sm text-muted">Enter a recent hard set to estimate the most you could lift once — without actually testing it.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Weight lifted (${units})`}><input className="input" inputMode="decimal" onChange={(event) => setWeight(event.target.value)} placeholder={units === 'lb' ? '185' : '80'} value={weight} /></Field>
        <Field hint="Most accurate for 1–10 reps" label="Reps completed"><input className="input" inputMode="numeric" max={30} min={1} onChange={(event) => setReps(event.target.value)} type="number" value={reps} /></Field>
      </div>
      {weight && (!result || repsNumber > 30) && <p className="mt-3 text-sm text-danger">Enter a weight above 0 and 1–30 reps.</p>}
      {result && (
        <div className="mt-5 animate-fade-up">
          <div className="rounded-2xl bg-accent/20 p-4 text-center dark:bg-accent/10">
            <p className="eyebrow">Estimated 1RM</p>
            <p className="mt-1 text-4xl font-bold tabular-nums">{roundWeight(result.average)} <span className="text-lg text-muted">{units}</span></p>
            <p className="mt-1 text-xs text-muted">Epley {roundWeight(result.epley)} · Brzycki {roundWeight(result.brzycki)} · Lombardi {roundWeight(result.lombardi)}</p>
          </div>
          {repsNumber > 10 && <p className="mt-2 text-xs text-warning">Estimates get less reliable above 10 reps.</p>}
          <table className="mt-4 w-full text-sm">
            <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-2">% of 1RM</th><th className="py-2">Weight</th><th className="py-2 text-right">About this many reps</th></tr></thead>
            <tbody>
              {PERCENT_TABLE.map((row) => (
                <tr className="border-b border-line/60" key={row.percent}>
                  <td className="py-1.5 font-semibold">{row.percent}%</td>
                  <td className="py-1.5 tabular-nums">{roundWeight((result.average * row.percent) / 100)} {units}</td>
                  <td className="py-1.5 text-right tabular-nums text-muted">{row.reps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {records.length > 0 && (
        <div className="mt-5">
          <p className="field-label">Your best estimated 1RMs (from logged sets)</p>
          <ul className="divide-y divide-line text-sm">
            {records.map((record) => (
              <li className="flex justify-between py-1.5" key={record.key}><span>{record.name}</span><strong className="tabular-nums">{formatWeight(record.bestOneRepMax.value, units)}</strong></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const PLATE_COLORS = ['bg-danger', 'bg-info', 'bg-warning', 'bg-success', 'bg-ink', 'bg-muted', 'bg-brand'];

function PlateCalculatorCard() {
  const { units } = useApp();
  const [target, setTarget] = useState('');
  const [bar, setBar] = useState(String(DEFAULT_BAR[units]));
  const [enabled, setEnabled] = useState(() => DEFAULT_PLATES[units]);
  const plates = DEFAULT_PLATES[units];
  const result = target ? platesPerSide(Number(target.replace(',', '.')), Number(bar), enabled) : null;

  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="Barbell" title="Plate calculator" />
      <p className="mb-4 text-sm text-muted">Which plates to put on <strong>each side</strong> of the bar for your target weight.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Target total (${units})`}><input className="input" inputMode="decimal" onChange={(event) => setTarget(event.target.value)} placeholder={units === 'lb' ? '225' : '100'} value={target} /></Field>
        <Field label={`Bar weight (${units})`}>
          <select className="input" onChange={(event) => setBar(event.target.value)} value={bar}>
            {(units === 'lb' ? [45, 35, 25, 15] : [20, 15, 10, 7]).map((value) => <option key={value} value={value}>{value} {units}{value === DEFAULT_BAR[units] ? ' (standard)' : ''}</option>)}
          </select>
        </Field>
      </div>
      <p className="field-label mt-4">Plates you have</p>
      <div className="flex flex-wrap gap-2">
        {plates.map((plate) => {
          const on = enabled.includes(plate);
          return (
            <button aria-pressed={on} className={cx('rounded-lg border px-3 py-1.5 text-xs font-semibold transition', on ? 'border-brand bg-brand/10 text-ink' : 'border-line text-muted line-through')} key={plate} onClick={() => setEnabled((current) => (on ? current.filter((item) => item !== plate) : [...current, plate]))} type="button">
              {plate} {units}
            </button>
          );
        })}
      </div>
      {result?.error && <p className="mt-4 text-sm text-danger">{result.error}</p>}
      {result && !result.error && (
        <div className="mt-5 animate-fade-up">
          <div aria-hidden="true" className="flex items-center justify-center gap-0.5 rounded-2xl bg-surface-2 px-3 py-5">
            <span className="h-2 w-16 rounded-l-full bg-muted/60" />
            {result.perSide.flatMap((item) => Array.from({ length: item.count }, (_, copy) => (
              <span className={cx('w-3 rounded-sm', PLATE_COLORS[plates.indexOf(item.plate) % PLATE_COLORS.length])} key={`${item.plate}-${copy}`} style={{ height: `${28 + (item.plate / plates[0]) * 52}px` }} title={`${item.plate} ${units}`} />
            )))}
            <span className="h-2 w-6 bg-muted/60" />
          </div>
          {result.perSide.length ? (
            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              {result.perSide.map((item) => <li className="chip normal-case" key={item.plate}>{item.count} × {item.plate} {units}</li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-muted">Just the empty bar.</p>}
          <p className="mt-3 text-sm">
            Total loaded: <strong className="tabular-nums">{result.achieved} {units}</strong>
            {result.leftoverPerSide > 0 && <span className="text-warning"> — {roundWeight(result.leftoverPerSide * 2)} {units} short of your target with these plates.</span>}
          </p>
          <p className="mt-1 text-xs text-muted">≈ {formatWeight(unitToKg(result.achieved, units), units === 'kg' ? 'lb' : 'kg')}</p>
        </div>
      )}
    </section>
  );
}

function Tools() {
  return (
    <div className="space-y-6">
      <PageHeader description="Quick calculators for planning your lifts. Results use your preferred units." eyebrow="Tools" title="Training tools" />
      <div className="grid gap-4 lg:grid-cols-2">
        <OneRepMaxCard />
        <PlateCalculatorCard />
      </div>
    </div>
  );
}

export default Tools;
