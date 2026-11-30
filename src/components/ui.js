import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/cx';
import Icon from '../component/Icon';

export function Spinner({ className = 'h-4 w-4' }) {
  return (
    <svg aria-hidden="true" className={cx('animate-spin', className)} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-20" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
    </svg>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ eyebrow, title, action }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="eyebrow mb-0.5">{eyebrow}</p>}
        <h2 className="h-title">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function ErrorAlert({ message, onRetry, className = '' }) {
  if (!message) return null;
  return (
    <div className={cx('alert-error', className)} role="alert">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" name="alert" />
      <p className="flex-1">{message}</p>
      {onRetry && <button className="text-xs font-semibold underline underline-offset-2" onClick={onRetry} type="button">Try again</button>}
    </div>
  );
}

export function EmptyState({ icon = 'info', title, description, action, className = '' }) {
  return (
    <div className={cx('flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-12 text-center', className)}>
      <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
        <Icon className="h-6 w-6" name={icon} />
      </span>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading…', rows = 3 }) {
  return (
    <div aria-label={label} className="space-y-3" role="status">
      {Array.from({ length: rows }, (_, index) => <div className="skeleton h-16" key={index} />)}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function StatCard({ icon, label, value, unit, hint, tone = 'brand' }) {
  const tones = {
    brand: 'bg-brand/10 text-brand',
    accent: 'bg-accent/25 text-accent-fg dark:bg-accent/15 dark:text-accent',
    warning: 'bg-warning/15 text-warning',
    info: 'bg-info/12 text-info',
    danger: 'bg-danger/10 text-danger',
  };
  return (
    <article className="card card-pad animate-fade-up">
      <div className="mb-3 flex items-center justify-between">
        <p className="eyebrow">{label}</p>
        {icon && <span className={cx('inline-flex h-8 w-8 items-center justify-center rounded-lg', tones[tone])}><Icon className="h-4 w-4" name={icon} /></span>}
      </div>
      <p className="stat-value">
        {value}
        {unit && <span className="ml-1 text-sm font-semibold text-muted">{unit}</span>}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </article>
  );
}

export function ProgressBar({ value, max = 100, className = '', label }) {
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div aria-label={label} aria-valuemax={max} aria-valuemin={0} aria-valuenow={Math.round(value)} className={cx('h-2 overflow-hidden rounded-full bg-surface-2', className)} role="progressbar">
      <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div aria-label={label} className="segmented" role="group">
      {options.map((option) => {
        const item = typeof option === 'string' ? { value: option, label: option } : option;
        return (
          <button aria-pressed={value === item.value} key={item.value} onClick={() => onChange(item.value)} type="button">
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ open, title, description, onClose, children, footer, size = 'md' }) {
  const titleId = useId();
  const panelRef = useRef(null);
  // Keep the latest onClose without re-running the open/focus effect. Parents often pass a
  // new function on every render (e.g. while a workout timer ticks); re-running the effect
  // used to move focus back to the first field and interrupt typing.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      // Only set the initial focus if nothing inside the dialog has it yet.
      if (!panelRef.current?.contains(document.activeElement)) {
        panelRef.current?.querySelector('input, select, textarea, button:not([data-close])')?.focus();
      }
    }, 30);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}
    >
      <section
        aria-labelledby={titleId}
        aria-modal="true"
        className={cx('flex max-h-[92vh] w-full animate-scale-in flex-col rounded-t-3xl border border-line bg-surface shadow-pop sm:rounded-3xl', widths[size])}
        ref={panelRef}
        role="dialog"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-ink" id={titleId}>{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          <button aria-label="Close" className="btn-icon -mr-2 -mt-1" data-close onClick={onClose} type="button"><Icon name="x" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4 sm:px-6">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', tone = 'danger', onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (requestError) {
      setError(requestError.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      footer={<>
        <button className="btn-secondary" disabled={busy} onClick={onClose} type="button">Cancel</button>
        <button className={tone === 'danger' ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={run} type="button">
          {busy && <Spinner />}{confirmLabel}
        </button>
      </>}
      onClose={busy ? undefined : onClose}
      open={open}
      size="sm"
      title={title}
    >
      <p className="text-sm text-muted">{description}</p>
      <ErrorAlert className="mt-4" message={error} />
    </Modal>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={cx('block', className)}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  const tones = { success: 'check', error: 'alert', info: 'info' };
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 lg:bottom-6" role="status">
      <div className="pointer-events-auto flex max-w-md animate-fade-up items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm font-medium text-bg shadow-pop">
        <Icon className={cx('h-4 w-4 shrink-0', toast.tone === 'error' ? 'text-danger' : 'text-accent')} name={tones[toast.tone] || 'info'} />
        <span>{toast.message}</span>
        <button aria-label="Dismiss notification" className="ml-1 opacity-60 hover:opacity-100" onClick={onDismiss} type="button"><Icon className="h-4 w-4" name="x" /></button>
      </div>
    </div>
  );
}

export function Avatar({ name, src, className = 'h-9 w-9 text-xs' }) {
  if (src) return <img alt="" className={cx('shrink-0 rounded-full object-cover', className)} src={src} />;
  const parts = (name || '?').trim().split(/\s+/);
  const letters = (parts.length > 1 ? parts[0][0] + parts.at(-1)[0] : parts[0].slice(0, 2)).toUpperCase();
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-fg', className)}>
      {letters}
    </span>
  );
}
