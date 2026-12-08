import { useState } from 'react';
import { cx } from '../src/lib/cx.js';
import Icon from '../src/components/Icon.js';
import Announcements from './Announcements.jsx';
import AuditLog from './AuditLog.jsx';
import Catalog from './Catalog.jsx';
import Clients from './Clients.jsx';
import Exercises from './Exercises.jsx';
import Feedback from './Feedback.jsx';
import Members from './Members.jsx';
import Overview from './Overview.jsx';
import System from './System.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'chart' },
  { id: 'members', label: 'Members', icon: 'user' },
  { id: 'clients', label: 'Clients & plans', icon: 'target' },
  { id: 'catalog', label: 'Catalog', icon: 'library' },
  { id: 'feedback', label: 'Feedback', icon: 'message' },
  { id: 'announcements', label: 'Announcements', icon: 'bell' },
  { id: 'exercises', label: 'Member exercises', icon: 'dumbbell' },
  { id: 'audit', label: 'Audit log', icon: 'history' },
  { id: 'system', label: 'System', icon: 'settings' },
];

const readTab = () => {
  const hash = window.location.hash.slice(1);
  return TABS.some((tab) => tab.id === hash) ? hash : 'overview';
};

/** Admin portal with one tab per area; the tab is kept in the URL hash so reloads stay put. */
export default function AdminPortal({ currentUser }) {
  const [tab, setTab] = useState(readTab);
  const open = (id) => {
    setTab(id);
    window.history.replaceState(null, '', `#${id}`);
  };
  return (
    <div className="space-y-6">
      <nav aria-label="Admin sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1 rounded-2xl border border-line bg-surface p-1">
          {TABS.map((item) => (
            <li key={item.id}>
              <button
                aria-current={tab === item.id ? 'page' : undefined}
                className={cx('flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition', tab === item.id ? 'bg-brand text-white' : 'text-muted hover:bg-surface-2 hover:text-ink')}
                onClick={() => open(item.id)}
                type="button"
              >
                <Icon className="h-4 w-4" name={item.icon} />{item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'overview' && <Overview />}
      {tab === 'members' && <Members currentUserId={currentUser.id} />}
      {tab === 'clients' && <Clients />}
      {tab === 'catalog' && <Catalog />}
      {tab === 'feedback' && <Feedback />}
      {tab === 'announcements' && <Announcements />}
      {tab === 'exercises' && <Exercises />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'system' && <System />}
    </div>
  );
}
