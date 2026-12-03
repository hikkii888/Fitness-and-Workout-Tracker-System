import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { formatClock } from '../lib/format';
import { elapsedSeconds, sessionProgress } from '../lib/workoutSession';
import GlobalSearchDialog from '../component/GlobalSearchDialog';
import Icon from '../component/Icon';
import NotificationsPanel from '../component/NotificationsPanel';
import { Avatar } from './ui';
import { cx } from '../lib/cx';

const NAV_ITEMS = [
  { id: 'home', path: '/', label: 'Dashboard', icon: 'home' },
  { id: 'workout', path: '/workout', label: 'Workout', icon: 'play' },
  { id: 'plan', path: '/plan', label: 'My Plan', icon: 'target' },
  { id: 'schedule', path: '/schedule', label: 'Schedule', icon: 'calendar' },
  { id: 'library', path: '/library', label: 'Exercises', icon: 'library' },
  { id: 'progress', path: '/progress', label: 'Progress', icon: 'trend' },
  { id: 'history', path: '/history', label: 'History', icon: 'history' },
  { id: 'achievements', path: '/achievements', label: 'Achievements', icon: 'trophy' },
  { id: 'tools', path: '/tools', label: 'Tools', icon: 'scale' },
  { id: 'profile', path: '/profile', label: 'Profile', icon: 'user' },
  { id: 'settings', path: '/settings', label: 'Settings', icon: 'settings' },
];

const MOBILE_TABS = ['home', 'plan', 'workout', 'progress', 'history'];

function Brand() {
  return (
    <Link className="flex items-center gap-2.5 px-2 text-lg font-bold tracking-tight text-ink" to="/">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-sm">
        <Icon className="h-[18px] w-[18px]" name="bolt" />
      </span>
      form<span className="-ml-2 text-brand">.</span>
    </Link>
  );
}

function ThemeToggle() {
  const { user, setUser, notify } = useApp();
  const next = { system: 'light', light: 'dark', dark: 'system' }[user.theme] || 'system';
  const icon = { system: 'monitor', light: 'sun', dark: 'moon' }[user.theme] || 'monitor';
  const change = async () => {
    const previous = user.theme;
    setUser({ ...user, theme: next });
    try {
      const { user: saved } = await sendJson('/auth/profile', 'PATCH', { theme: next });
      setUser(saved);
    } catch (error) {
      setUser({ ...user, theme: previous });
      notify(error.message, 'error');
    }
  };
  return (
    <button aria-label={`Theme: ${user.theme}. Switch to ${next}`} className="btn-icon" onClick={change} title={`Theme: ${user.theme}`} type="button">
      <Icon name={icon} />
    </button>
  );
}

function ActiveWorkoutBanner() {
  const { session, navigate, path } = useApp();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!session || session.pausedAt) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session]);
  if (!session || path.startsWith('/workout')) return null;
  const { done, total } = sessionProgress(session);
  return (
    <button
      className="fixed inset-x-3 bottom-[76px] z-30 flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-left text-primary-fg shadow-pop transition hover:brightness-110 lg:bottom-5 lg:left-auto lg:right-6 lg:w-80"
      onClick={() => navigate('/workout')}
      type="button"
    >
      <span className={cx('h-2.5 w-2.5 rounded-full', session.pausedAt ? 'bg-warning' : 'animate-pulse bg-accent')} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{session.name}</span>
        <span className="block text-xs opacity-75">{session.pausedAt ? 'Paused' : 'In progress'} · {done}/{total} sets</span>
      </span>
      <span className="font-mono text-sm font-semibold tabular-nums">{formatClock(elapsedSeconds(session, now))}</span>
      <Icon className="h-4 w-4" name="chevron-right" />
    </button>
  );
}

/** Where a search result leads: a section, an exercise in the library, a past workout, or the plan. */
function searchDestination(selection) {
  if (selection.type === 'exercise') return ['/library', { state: { search: selection.exerciseName } }];
  if (selection.type === 'workout') {
    const [kind, id] = String(selection.id || '').split(':');
    return [kind === 'history' && id ? `/history/${id}` : selection.screen === 'plan' ? '/plan' : '/history'];
  }
  return [NAV_ITEMS.find((item) => item.id === selection.screen)?.path || '/'];
}

function AppShell({ section, children }) {
  const { user, navigate, signOut, session } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Unread reminders: checked on load and every minute (the server creates them on a schedule).
  useEffect(() => {
    let active = true;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const refresh = () => apiRequest(`/notifications?timeZone=${encodeURIComponent(timeZone)}`)
      .then((response) => { if (active) setUnreadCount(response.unreadCount); })
      .catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user.id]);
  const [menuSection, setMenuSection] = useState(section);
  // Close menus when navigating (adjusting state when a prop changes, without an effect).
  if (menuSection !== section) {
    setMenuSection(section);
    setDrawerOpen(false);
    setMenuOpen(false);
  }

  const navButton = (item, compact = false) => {
    const active = section === item.id;
    return (
      <Link
        aria-current={active ? 'page' : undefined}
        className={cx(
          'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
          active ? 'bg-surface-2 text-ink' : 'text-muted hover:bg-surface-2/70 hover:text-ink',
          compact && 'py-2',
        )}
        key={item.id}
        to={item.path}
      >
        <Icon className={cx('h-[18px] w-[18px]', active ? 'text-brand' : '')} name={item.icon} />
        <span className="flex-1">{item.label}</span>
        {item.id === 'workout' && session && <span className="h-2 w-2 rounded-full bg-accent ring-2 ring-surface" />}
      </Link>
    );
  };

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <Brand />
      <button className="btn-accent w-full" onClick={() => navigate('/workout')} type="button">
        <Icon name={session ? 'play' : 'plus'} />{session ? 'Resume workout' : 'Start workout'}
      </button>
      <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map((item) => navButton(item))}
      </nav>
      <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <Avatar name={user.name} src={user.avatarDataUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
        <button aria-label="Sign out" className="btn-icon h-8 w-8" onClick={signOut} title="Sign out" type="button"><Icon name="logout" /></button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-line bg-surface lg:block">{sidebar}</aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} type="button" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-fade-up border-r border-line bg-surface">{sidebar}</aside>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <button aria-label="Open menu" className="btn-icon -ml-2 lg:hidden" onClick={() => setDrawerOpen(true)} type="button"><Icon name="menu" /></button>
          <div className="lg:hidden"><Brand /></div>
          <div className="flex-1" />
          <button aria-label="Search" className="btn-icon" onClick={() => setSearchOpen(true)} title="Search" type="button"><Icon name="search" /></button>
          <button
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            className="btn-icon relative"
            onClick={() => setNotificationsOpen(true)}
            title="Notifications"
            type="button"
          >
            <Icon name="bell" />
            {unreadCount > 0 && (
              <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <ThemeToggle />
          <div className="relative">
            <button
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 rounded-full p-1 pr-2 transition hover:bg-surface-2"
              onClick={() => setMenuOpen((open) => !open)}
              type="button"
            >
              <Avatar className="h-8 w-8 text-[11px]" name={user.name} src={user.avatarDataUrl} />
              <span className="hidden max-w-[140px] truncate text-sm font-medium sm:block">{user.name.split(' ')[0]}</span>
              <Icon className="h-4 w-4 text-muted" name="chevron-down" />
            </button>
            {menuOpen && (
              <>
                <button aria-label="Close account menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} type="button" />
                <div className="absolute right-0 z-20 mt-2 w-56 animate-scale-in rounded-2xl border border-line bg-surface p-1.5 shadow-pop" role="menu">
                  <div className="px-3 py-2">
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                  <Link className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" to="/profile" role="menuitem"><Icon className="h-4 w-4" name="user" />Profile</Link>
                  <Link className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" to="/settings" role="menuitem"><Icon className="h-4 w-4" name="settings" />Settings</Link>
                  <Link className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" to="/achievements" role="menuitem"><Icon className="h-4 w-4" name="trophy" />Achievements</Link>
                  <Link className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" to="/feedback" role="menuitem"><Icon className="h-4 w-4" name="message" />Send feedback</Link>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10" onClick={signOut} role="menuitem" type="button"><Icon className="h-4 w-4" name="logout" />Sign out</button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 lg:pb-16 lg:pt-8">{children}</main>

      <ActiveWorkoutBanner />

      {searchOpen && (
        <GlobalSearchDialog
          onClose={() => setSearchOpen(false)}
          onSelect={(selection) => { setSearchOpen(false); navigate(...searchDestination(selection)); }}
          pages={NAV_ITEMS}
          userId={user.id}
        />
      )}
      {notificationsOpen && <NotificationsPanel onClose={() => setNotificationsOpen(false)} onUnreadCountChange={setUnreadCount} />}

      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {MOBILE_TABS.map((id) => {
            const item = NAV_ITEMS.find((navItem) => navItem.id === id);
            const active = section === id;
            if (id === 'workout') {
              return (
                <Link aria-current={active ? 'page' : undefined} className="flex flex-col items-center justify-center py-1.5" to="/workout" key={id}>
                  <span className={cx('-mt-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl shadow-pop transition', session ? 'bg-accent text-accent-fg' : 'bg-primary text-primary-fg')}>
                    <Icon className="h-5 w-5" name={session ? 'timer' : 'play'} />
                  </span>
                  <span className="mt-0.5 text-[10px] font-semibold text-muted">{session ? 'Active' : 'Start'}</span>
                </Link>
              );
            }
            return (
              <Link aria-current={active ? 'page' : undefined} className={cx('flex flex-col items-center gap-1 py-2.5 text-[10px] font-semibold', active ? 'text-ink' : 'text-muted')} to={`${item.path}`} key={id}>
                <Icon className={cx('h-5 w-5', active && 'text-brand')} name={item.icon} />
                {item.label.replace('My ', '')}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AppShell;
