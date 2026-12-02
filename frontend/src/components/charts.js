import { useId, useMemo, useState } from 'react';
import {  } from './ui';
import { cx } from '../lib/cx';

function niceMax(value) {
  if (value <= 0) return 1;
  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * exponent;
}

function compactNumber(value) {
  if (Math.abs(value) >= 1000) return `${Math.round((value / 1000) * 10) / 10}k`;
  return String(Math.round(value * 10) / 10);
}

/** x and y are percentages of the chart box. */
function Tooltip({ x, y, title, value }) {
  const shift = x < 15 ? '0%' : x > 85 ? '-100%' : '-50%';
  return (
    <div
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-pop"
      style={{ left: `${x}%`, top: `${y}%`, transform: `translate(${shift}, calc(-100% - 8px))` }}
    >
      <p className="text-muted">{title}</p>
      <p className="font-semibold tabular-nums text-ink">{value}</p>
    </div>
  );
}

/**
 * Single-series vertical bar chart with hover tooltips.
 * data: [{ label, value, title?, highlight? }]
 */
export function BarChart({ data, height = 180, formatValue = (value) => value, ariaLabel, emptyLabel = 'No data yet' }) {
  const [hover, setHover] = useState(null);
  const width = 640;
  const padding = { top: 12, right: 8, bottom: 26, left: 36 };
  const max = niceMax(Math.max(0, ...data.map((item) => item.value)));
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const slot = innerWidth / Math.max(1, data.length);
  const barWidth = Math.min(36, slot * 0.62);
  const ticks = [0, max / 2, max];
  const allZero = data.every((item) => !item.value);

  return (
    <figure className="relative" onMouseLeave={() => setHover(null)}>
      <svg aria-label={ariaLabel} className="h-auto w-full overflow-visible" role="img" viewBox={`0 0 ${width} ${height}`}>
        {ticks.map((tick) => {
          const y = padding.top + innerHeight - (tick / max) * innerHeight;
          return (
            <g key={tick}>
              <line stroke="rgb(var(--line))" strokeDasharray={tick ? '3 4' : undefined} x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text className="fill-muted" fontSize="11" textAnchor="end" x={padding.left - 8} y={y + 4}>{compactNumber(tick)}</text>
            </g>
          );
        })}
        {data.map((item, index) => {
          const barHeight = item.value > 0 ? Math.max(4, (item.value / max) * innerHeight) : 0;
          const x = padding.left + slot * index + (slot - barWidth) / 2;
          const y = padding.top + innerHeight - barHeight;
          const radius = Math.min(4, barWidth / 2, barHeight);
          return (
            <g key={item.label + index}>
              {barHeight > 0 && (
                <path
                  className={cx('transition-opacity', hover !== null && hover !== index && 'opacity-50')}
                  d={`M${x},${y + barHeight} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + barWidth - radius} Q${x + barWidth},${y} ${x + barWidth},${y + radius} V${y + barHeight} Z`}
                  fill={item.highlight ? 'rgb(var(--brand))' : 'rgb(var(--brand) / 0.55)'}
                />
              )}
              <text className={item.highlight ? 'fill-ink font-semibold' : 'fill-muted'} fontSize="11" textAnchor="middle" x={x + barWidth / 2} y={height - 8}>{item.label}</text>
              <rect
                fill="transparent"
                height={innerHeight + padding.top}
                onFocus={() => setHover(index)}
                onMouseEnter={() => setHover(index)}
                tabIndex={-1}
                width={slot}
                x={padding.left + slot * index}
                y={0}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <Tooltip
          title={data[hover].title || data[hover].label}
          value={formatValue(data[hover].value)}
          x={((padding.left + slot * hover + slot / 2) / width) * 100}
          y={((padding.top + innerHeight - (data[hover].value / max) * innerHeight) / height) * 100}
        />
      )}
      {allZero && <figcaption className="pointer-events-none absolute inset-0 flex items-center justify-center pb-6 text-xs text-muted">{emptyLabel}</figcaption>}
      <table className="sr-only">
        <tbody>{data.map((item) => <tr key={item.label}><th>{item.title || item.label}</th><td>{formatValue(item.value)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

/**
 * Single-series line chart with crosshair tooltip.
 * points: [{ label, value, title? }] in chronological order.
 */
export function LineChart({ points, height = 200, formatValue = (value) => value, ariaLabel, emptyLabel = 'No data yet', minZero = false }) {
  const gradientId = useId();
  const [hover, setHover] = useState(null);
  const width = 640;
  const padding = { top: 14, right: 14, bottom: 26, left: 44 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const { min, max } = useMemo(() => {
    const values = points.map((point) => point.value);
    if (!values.length) return { min: 0, max: 1 };
    let low = minZero ? 0 : Math.min(...values);
    let high = Math.max(...values);
    if (high === low) { high += 1; low = Math.max(0, low - 1); }
    const pad = (high - low) * 0.12;
    return { min: minZero ? 0 : Math.max(0, low - pad), max: high + pad };
  }, [points, minZero]);

  const coordinates = points.map((point, index) => ({
    ...point,
    x: padding.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth),
    y: padding.top + innerHeight - ((point.value - min) / (max - min)) * innerHeight,
  }));
  const path = coordinates.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');
  const area = coordinates.length > 1
    ? `${path} L${coordinates.at(-1).x},${padding.top + innerHeight} L${coordinates[0].x},${padding.top + innerHeight} Z`
    : '';
  const ticks = [min, (min + max) / 2, max];
  const labelEvery = Math.ceil(points.length / 8);

  const onMove = (event) => {
    if (!coordinates.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    coordinates.forEach((point, index) => {
      if (Math.abs(point.x - x) < Math.abs(coordinates[nearest].x - x)) nearest = index;
    });
    setHover(nearest);
  };

  if (!points.length) {
    return <div className="flex items-center justify-center rounded-xl bg-surface-2/60 text-xs text-muted" style={{ height: height * 0.8 }}>{emptyLabel}</div>;
  }

  const active = hover !== null ? coordinates[hover] : null;
  return (
    <figure className="relative">
      <svg
        aria-label={ariaLabel}
        className="h-auto w-full touch-none overflow-visible"
        onMouseLeave={() => setHover(null)}
        onMouseMove={onMove}
        onTouchMove={(event) => onMove(event.touches[0] ? { ...event, clientX: event.touches[0].clientX, currentTarget: event.currentTarget } : event)}
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity="0.22" />
            <stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((tick, index) => {
          const y = padding.top + innerHeight - ((tick - min) / (max - min)) * innerHeight;
          return (
            <g key={index}>
              <line stroke="rgb(var(--line))" strokeDasharray={index ? '3 4' : undefined} x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text className="fill-muted" fontSize="11" textAnchor="end" x={padding.left - 8} y={y + 4}>{compactNumber(tick)}</text>
            </g>
          );
        })}
        {area && <path d={area} fill={`url(#${gradientId})`} />}
        <path d={path} fill="none" stroke="rgb(var(--brand))" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {coordinates.map((point, index) => (
          index % labelEvery === 0 || index === coordinates.length - 1 ? (
            <text className="fill-muted" fontSize="11" key={`label-${index}`} textAnchor="middle" x={point.x} y={height - 8}>{point.label}</text>
          ) : null
        ))}
        {coordinates.length <= 24 && coordinates.map((point, index) => (
          <circle cx={point.x} cy={point.y} fill="rgb(var(--brand))" key={`dot-${index}`} r={hover === index ? 5 : 3} stroke="rgb(var(--surface))" strokeWidth="2" />
        ))}
        {active && <line stroke="rgb(var(--muted) / 0.5)" strokeDasharray="2 3" x1={active.x} x2={active.x} y1={padding.top} y2={padding.top + innerHeight} />}
        {active && coordinates.length > 24 && <circle cx={active.x} cy={active.y} fill="rgb(var(--brand))" r="5" stroke="rgb(var(--surface))" strokeWidth="2" />}
      </svg>
      {active && (
        <Tooltip title={active.title || active.label} value={formatValue(active.value)} x={(active.x / width) * 100} y={(active.y / height) * 100} />
      )}
      <table className="sr-only">
        <tbody>{points.map((point, index) => <tr key={index}><th>{point.title || point.label}</th><td>{formatValue(point.value)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

/** GitHub-style consistency grid. weeks: Array<Array<{ key, date, count, minutes, future }>> */
export function Heatmap({ weeks }) {
  const [hover, setHover] = useState(null);
  const maxMinutes = Math.max(1, ...weeks.flat().map((day) => day.minutes));
  const level = (day) => {
    if (!day.count) return 0;
    const ratio = day.minutes / maxMinutes;
    return ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
  };
  const fills = ['rgb(var(--surface-2))', 'rgb(var(--brand) / 0.35)', 'rgb(var(--brand) / 0.55)', 'rgb(var(--brand) / 0.78)', 'rgb(var(--brand))'];
  const dayLabels = ['M', '', 'W', '', 'F', '', 'S'];
  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <div className="flex gap-1">
        <div className="mr-1 grid grid-rows-7 gap-1 text-[10px] leading-none text-muted">
          {dayLabels.map((label, index) => <span className="flex h-full items-center" key={index}>{label}</span>)}
        </div>
        <div className="grid flex-1 grid-flow-col gap-1" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`, gridTemplateRows: 'repeat(7, minmax(0, 1fr))' }}>
          {weeks.flat().map((day) => (
            <span
              aria-label={`${day.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${day.count ? `${day.count} workout${day.count > 1 ? 's' : ''}, ${day.minutes} min` : 'no workout'}`}
              className={cx('aspect-square rounded-[4px] transition', day.future && 'opacity-30')}
              key={day.key}
              onMouseEnter={() => setHover(day)}
              role="img"
              style={{ background: fills[level(day)] }}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
        <span className="min-h-[16px]">
          {hover ? `${hover.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${hover.count ? `${hover.count} workout${hover.count > 1 ? 's' : ''}, ${hover.minutes} min` : 'Rest day'}` : 'Hover a day for details'}
        </span>
        <span className="flex items-center gap-1">Less {fills.map((fill) => <span className="h-2.5 w-2.5 rounded-[3px]" key={fill} style={{ background: fill }} />)} More</span>
      </div>
    </div>
  );
}

export function Ring({ value, max = 100, size = 120, stroke = 10, children, label }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const percent = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div aria-label={label} className="relative inline-flex items-center justify-center" role="img" style={{ width: size, height: size }}>
      <svg className="-rotate-90" height={size} width={size}>
        <circle cx={size / 2} cy={size / 2} fill="none" r={radius} stroke="rgb(var(--surface-2))" strokeWidth={stroke} />
        <circle
          className="transition-[stroke-dashoffset] duration-700"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          stroke="rgb(var(--brand))"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent)}
          strokeLinecap="round"
          strokeWidth={stroke}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
