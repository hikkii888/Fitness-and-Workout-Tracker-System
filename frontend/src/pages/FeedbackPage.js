import { useEffect, useState } from 'react';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { EmptyState, ErrorAlert, Field, LoadingBlock, PageHeader, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { formatDate } from '../lib/format';
import Icon from '../components/Icon';

const CATEGORIES = [['bug', 'Something is broken'], ['idea', 'Idea or request'], ['other', 'Something else']];
const STATUS = { open: ['Received', 'bg-warning/15 text-warning'], 'in-progress': ['In progress', 'bg-info/12 text-info'], done: ['Done', 'bg-success/15 text-success'] };

/** Members send feedback to the admins and read their replies. */
function FeedbackPage() {
  const { notify } = useApp();
  const [list, setList] = useState({ items: [], loading: true, error: null });
  const [enabled, setEnabled] = useState(true);
  const [category, setCategory] = useState('idea');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/settings').then((settings) => { if (active) setEnabled(settings.feedbackEnabled); }).catch(() => {});
    apiRequest('/feedback')
      .then((items) => { if (active) setList({ items, loading: false, error: null }); })
      .catch((requestError) => { if (active) setList({ items: [], loading: false, error: requestError }); });
    return () => { active = false; };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const saved = await sendJson('/feedback', 'POST', { category, message });
      setList((current) => ({ ...current, items: [saved, ...current.items] }));
      setMessage('');
      notify('Thanks! Your feedback was sent to the team.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  const unavailable = list.error?.status === 503;
  return (
    <div className="space-y-6">
      <PageHeader description="Report a problem or suggest an improvement. The team can reply here." eyebrow="Help" title="Send feedback" />

      {unavailable ? (
        <EmptyState description="Feedback isn’t set up on this server yet. Please try again later." icon="message" title="Feedback is unavailable" />
      ) : (
        <section className="card card-pad">
          {enabled ? (
            <form className="space-y-4" onSubmit={submit}>
              <fieldset>
                <legend className="field-label">What is it about?</legend>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map(([value, label]) => (
                    <button aria-pressed={category === value} className={cx('rounded-full border px-3 py-1.5 text-sm font-medium transition', category === value ? 'border-brand bg-brand/10 text-brand' : 'border-line hover:bg-surface-2')} key={value} onClick={() => setCategory(value)} type="button">{label}</button>
                  ))}
                </div>
              </fieldset>
              <Field hint={`${message.trim().length}/2000 · at least 5 characters`} label="Your message">
                <textarea className="input" maxLength={2000} minLength={5} onChange={(event) => setMessage(event.target.value)} required rows={4} value={message} />
              </Field>
              <ErrorAlert message={error} />
              <button className="btn-primary" disabled={sending || message.trim().length < 5} type="submit">{sending ? <Spinner /> : <Icon name="message" />}Send feedback</button>
            </form>
          ) : <p className="text-sm text-muted">The team has paused new feedback for now. You can still read replies below.</p>}
        </section>
      )}

      {!unavailable && (
        <section className="card card-pad">
          <h2 className="h-title mb-3">Your feedback</h2>
          {list.loading ? <LoadingBlock label="Loading your feedback" rows={2} /> : list.error ? <ErrorAlert message={list.error.message} /> : list.items.length ? (
            <ul className="divide-y divide-line">
              {list.items.map((item) => {
                const [label, tone] = STATUS[item.status] || STATUS.open;
                return (
                  <li className="space-y-2 py-3" key={item.id}>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className={cx('rounded-full px-2 py-0.5 font-semibold', tone)}>{label}</span>
                      <span>{CATEGORIES.find(([value]) => value === item.category)?.[1]}</span>
                      <span>· {formatDate(item.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{item.message}</p>
                    {item.reply && (
                      <div className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
                        <p className="text-xs font-semibold text-brand">Reply from the team · {formatDate(item.repliedAt)}</p>
                        <p className="mt-1 whitespace-pre-wrap">{item.reply}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-muted">You haven’t sent any feedback yet.</p>}
        </section>
      )}
    </div>
  );
}

export default FeedbackPage;
