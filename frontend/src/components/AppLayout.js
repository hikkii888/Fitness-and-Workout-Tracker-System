import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import AppShell from './AppShell';
import { LoadingBlock } from './ui';

/** The app shell around the current page. */
function AppLayout() {
  const { path } = useApp();
  const [section] = path.split('/').filter(Boolean);
  return (
    <AppShell section={section || 'home'}>
      <div className="animate-fade-in" key={section || 'home'}>
        <Suspense fallback={<LoadingBlock label="Loading page" rows={3} />}>
          <Outlet />
        </Suspense>
      </div>
    </AppShell>
  );
}

export default AppLayout;
