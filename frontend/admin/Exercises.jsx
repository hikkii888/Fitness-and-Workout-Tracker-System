import { useEffect, useState } from 'react';
import { apiRequest } from '../src/services/api.js';
import { ConfirmDialog, EmptyState } from '../src/components/ui.js';
import Icon from '../src/components/Icon.js';
import { useAdminData } from './adminData.js';
import { Loadable } from './shared.jsx';

/** Custom exercises created by members: review and remove inappropriate ones. */
export default function Exercises() {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const state = useAdminData(`/admin/custom-exercises?q=${encodeURIComponent(search)}`);

  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h-title">Custom exercises</h2>
          <p className="text-sm text-muted">Exercises members created themselves. The built-in and ExerciseAPI.dev catalog is not listed.</p>
        </div>
        <input aria-label="Search custom exercises" className="input max-w-xs" onChange={(event) => setQuery(event.target.value)} placeholder="Search name or owner email" type="search" value={query} />
      </div>
      <Loadable label="Loading exercises" state={state}>
        {(items) => (items.length ? (
          <ul className="divide-y divide-line">
            {items.map((exercise) => (
              <li className="flex items-start gap-3 py-3" key={exercise.id}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{exercise.name}</p>
                  <p className="text-xs text-muted">{exercise.category} · {exercise.level} · {exercise.equipment}{exercise.muscle ? ` · ${exercise.muscle}` : ''}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{exercise.instruction}</p>
                  <p className="mt-1 text-xs text-muted">By {exercise.ownerName} ({exercise.ownerEmail})</p>
                </div>
                <button aria-label={`Delete ${exercise.name}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => setDeleting(exercise)} type="button"><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="dumbbell" title={search ? 'No matches' : 'No custom exercises yet'} />)}
      </Loadable>
      <ConfirmDialog
        confirmLabel="Delete exercise"
        description={`“${deleting?.name}” is removed from ${deleting?.ownerName}’s library, favorites, and plan list. Logged workouts keep their sets.`}
        onClose={() => setDeleting(null)}
        onConfirm={async () => { await apiRequest(`/admin/custom-exercises/${encodeURIComponent(deleting.id)}`, { method: 'DELETE' }); state.reload(); }}
        open={Boolean(deleting)}
        title="Delete this custom exercise?"
      />
    </section>
  );
}
