import { kgToUnit, roundWeight } from './format.js';

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Neutralise spreadsheet formulas (CSV injection) in user-entered text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One row per logged set, ready to open in Excel / Google Sheets. Weights use the user's units. */
export function workoutsToCsv(workouts = [], units = 'kg') {
  const header = ['date', 'workout', 'duration_min', 'status', 'difficulty', 'exercise', 'superset', 'set', 'completed', 'reps', `weight_${units}`, 'seconds', 'rpe', 'exercise_notes', 'notes'];
  const rows = [header];
  for (const workout of [...workouts].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    for (const exercise of workout.exercises || []) {
      (exercise.sets || []).forEach((set, index) => {
        rows.push([
          workout.date,
          workout.name,
          workout.duration,
          workout.status,
          workout.difficulty || '',
          exercise.name,
          exercise.supersetGroup || '',
          index + 1,
          set.completed ? 'yes' : 'no',
          set.reps ?? '',
          set.weight === null || set.weight === undefined ? '' : roundWeight(kgToUnit(set.weight, units)),
          set.durationSeconds ?? '',
          set.rpe ?? '',
          index === 0 ? exercise.notes || '' : '',
          index === 0 ? workout.notes || '' : '',
        ]);
      });
    }
  }
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function downloadFile(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
