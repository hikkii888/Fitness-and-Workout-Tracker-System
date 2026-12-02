import { MUSCLE_LABELS } from '../lib/muscles';

// Simplified front (centre x = 100) and back (centre x = 300) figures.
// Each muscle group is a list of shapes; ids match lib/muscles.js MUSCLE_GROUPS.
const mirror = (shape, centre) => ({ ...shape, cx: shape.cx !== undefined ? 2 * centre - shape.cx : undefined, d: shape.d ? mirrorPath(shape.d, centre) : undefined });

function mirrorPath(d, centre) {
  return d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${2 * centre - Number(x)},${y}`);
}

function pair(shape, centre) {
  return [shape, mirror(shape, centre)];
}

const FRONT = {
  shoulders: pair({ cx: 67, cy: 86, rx: 15, ry: 13 }, 100),
  chest: pair({ d: 'M99,76 L76,80 Q68,96 77,113 Q90,118 99,114 Z' }, 100),
  biceps: pair({ cx: 58, cy: 120, rx: 9, ry: 20 }, 100),
  forearms: pair({ cx: 51, cy: 165, rx: 8, ry: 22 }, 100),
  core: [{ d: 'M80,119 Q100,124 120,119 L117,186 Q100,192 83,186 Z' }],
  quadriceps: pair({ cx: 83, cy: 252, rx: 14, ry: 40 }, 100),
  adductors: pair({ cx: 96.5, cy: 234, rx: 4.5, ry: 22 }, 100),
  calves: pair({ cx: 84, cy: 342, rx: 9, ry: 30 }, 100),
};

const BACK = {
  shoulders: pair({ cx: 267, cy: 86, rx: 15, ry: 13 }, 300),
  back: [
    { d: 'M300,64 L272,79 L277,121 L300,130 L323,121 L328,79 Z' },
    { d: 'M276,124 Q269,152 285,178 L300,183 L315,178 Q331,152 324,124 L300,132 Z' },
  ],
  triceps: pair({ cx: 258, cy: 120, rx: 9, ry: 20 }, 300),
  forearms: pair({ cx: 251, cy: 165, rx: 8, ry: 22 }, 300),
  glutes: pair({ cx: 288, cy: 206, rx: 14, ry: 16 }, 300),
  hamstrings: pair({ cx: 284, cy: 256, rx: 13, ry: 34 }, 300),
  calves: pair({ cx: 284, cy: 338, rx: 11, ry: 28 }, 300),
};

function Silhouette({ centre }) {
  const base = 'rgb(var(--surface-2))';
  return (
    <g fill={base} stroke="rgb(var(--line))" strokeWidth="1">
      <circle cx={centre} cy="32" r="19" />
      <rect height="14" rx="4" width="16" x={centre - 8} y="50" />
      <path d={`M${centre - 30},70 Q${centre},62 ${centre + 30},70 L${centre + 26},190 Q${centre},198 ${centre - 26},190 Z`} />
      <path d={`M${centre - 24},188 L${centre + 24},188 L${centre + 28},212 L${centre - 28},212 Z`} />
      {[-1, 1].map((side) => (
        <g key={side}>
          <ellipse cx={centre + side * 42} cy="140" rx="11" ry="58" />
          <circle cx={centre + side * 49} cy="196" r="7" />
          <ellipse cx={centre + side * 16} cy="290" rx="15" ry="92" />
          <ellipse cx={centre + side * 16} cy="388" rx="11" ry="7" />
        </g>
      ))}
    </g>
  );
}

function intensityFill(value, max) {
  if (!value || !max) return 'rgb(var(--muted) / 0.16)';
  const ratio = value / max;
  const alpha = ratio > 0.75 ? 1 : ratio > 0.5 ? 0.78 : ratio > 0.25 ? 0.55 : 0.35;
  return `rgb(var(--brand) / ${alpha})`;
}

/**
 * Front/back body diagram.
 * - Heat mode: pass `values` ({ group: number }) and `max` to shade by training volume.
 * - Select mode: pass `selected` (array of group ids) and `onToggle(groupId)`.
 */
function MuscleMap({ values = {}, max = 0, selected, onToggle, formatValue = (value) => `${value} ${value === 1 ? 'set' : 'sets'}`, className = '' }) {
  const selectable = typeof onToggle === 'function';
  const renderGroups = (groups) => Object.entries(groups).map(([id, shapes]) => {
    const isSelected = selectable && selected?.includes(id);
    const value = values[id] || 0;
    const fill = selectable
      ? (isSelected ? 'rgb(var(--accent))' : 'rgb(var(--brand) / 0.12)')
      : intensityFill(value, max);
    const label = `${MUSCLE_LABELS[id]}${selectable ? (isSelected ? ' (selected)' : '') : `: ${value ? formatValue(value) : 'not trained'}`}`;
    const interactive = selectable ? {
      role: 'button',
      tabIndex: 0,
      'aria-pressed': Boolean(isSelected),
      'aria-label': label,
      onClick: () => onToggle(id),
      onKeyDown: (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onToggle(id);
        }
      },
    } : { role: 'img', 'aria-label': label };
    return (
      <g className={selectable ? 'cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:opacity-70' : undefined} key={id} {...interactive}>
        <title>{label}</title>
        {shapes.map((shape, index) => (shape.d
          ? <path d={shape.d} fill={fill} key={index} stroke={isSelected ? 'rgb(var(--brand))' : 'rgb(var(--surface))'} strokeWidth={isSelected ? 2 : 1.5} />
          : <ellipse cx={shape.cx} cy={shape.cy} fill={fill} key={index} rx={shape.rx} ry={shape.ry} stroke={isSelected ? 'rgb(var(--brand))' : 'rgb(var(--surface))'} strokeWidth={isSelected ? 2 : 1.5} />))}
      </g>
    );
  });

  return (
    <svg className={`h-auto w-full max-w-md ${className}`} role="group" viewBox="0 0 400 405">
      <Silhouette centre={100} />
      <Silhouette centre={300} />
      {renderGroups(FRONT)}
      {renderGroups(BACK)}
      <text className="fill-muted" fontSize="11" textAnchor="middle" x="100" y="402">Front</text>
      <text className="fill-muted" fontSize="11" textAnchor="middle" x="300" y="402">Back</text>
    </svg>
  );
}

export default MuscleMap;
