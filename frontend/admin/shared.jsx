import { ErrorAlert, LoadingBlock } from '../src/components/ui.js';
import { cx } from '../src/lib/cx.js';

/** Loading, error, or the children. */
export function Loadable({ state, label, children }) {
  if (state.loading && !state.data) return <LoadingBlock label={label} rows={3} />;
  if (state.error && !state.data) {
    return <ErrorAlert message={state.error.message} onRetry={state.reload} />;
  }
  return children(state.data);
}

const PILL_TONES = {
  neutral: 'bg-surface-2 text-muted',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-info/12 text-info',
  brand: 'bg-brand/10 text-brand',
};

export function Pill({ tone = 'neutral', children }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', PILL_TONES[tone])}>{children}</span>;
}
