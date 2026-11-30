import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { cx } from '../lib/cx';
import Icon from '../component/Icon';

const DISMISSED_KEY = 'form.dismissedAnnouncements';
const TONES = {
  info: ['border-info/30 bg-info/10', 'info'],
  success: ['border-success/30 bg-success/10', 'check'],
  warning: ['border-warning/40 bg-warning/10', 'alert'],
};

// Dismissed announcements are remembered per browser; storage may be unavailable.
function readDismissed() {
  try {
    return JSON.parse(window.localStorage.getItem(DISMISSED_KEY) || '[]');
  } catch {
    return [];
  }
}

/** Live admin announcements on the dashboard. Shows nothing when there are none or MongoDB is off. */
function AnnouncementBanner() {
  const [items, setItems] = useState([]);
  const [dismissed, setDismissed] = useState(readDismissed);

  useEffect(() => {
    let active = true;
    apiRequest('/announcements').then((list) => { if (active) setItems(list); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const dismiss = (id) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    try {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  };

  const visible = items.filter((item) => !dismissed.includes(item.id));
  if (!visible.length) return null;
  return (
    <div aria-label="Announcements" className="space-y-2" role="region">
      {visible.map((item) => {
        const [tone, icon] = TONES[item.level] || TONES.info;
        return (
          <div className={cx('flex items-start gap-3 rounded-2xl border px-4 py-3', tone)} key={item.id}>
            <Icon className="mt-0.5 h-5 w-5 shrink-0" name={icon} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">{item.title}</p>
              <p className="mt-0.5 whitespace-pre-wrap text-muted">{item.message}</p>
            </div>
            <button aria-label={`Dismiss ${item.title}`} className="btn-icon -mr-1 h-8 w-8" onClick={() => dismiss(item.id)} type="button"><Icon name="x" /></button>
          </div>
        );
      })}
    </div>
  );
}

export default AnnouncementBanner;
