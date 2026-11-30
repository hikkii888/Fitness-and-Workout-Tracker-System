import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api';
import Icon from '../component/Icon';

const muscleGroups = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio'];
const equipmentOptions = ['Bodyweight', 'Dumbbells', 'Barbell', 'Machine'];
const difficultyLevels = ['Beginner', 'Intermediate', 'Advanced'];

function createExerciseDraft() {
  return {
    name: '',
    targetMuscleGroup: 'Chest',
    equipment: 'Bodyweight',
    difficulty: 'Beginner',
    mediaUrl: '',
    formCues: '',
  };
}

function formatDate(date) {
  if (!date) return 'Never';
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getSetTotals(workout) {
  return workout.exercises.reduce((totals, exercise) => {
    const sets = Array.isArray(exercise.sets) ? exercise.sets : [];
    return {
      completed: totals.completed + sets.filter((set) => set.completed).length,
      total: totals.total + sets.length,
    };
  }, { completed: 0, total: 0 });
}

function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [exercises, setExercises] = useState([]);
  const [clients, setClients] = useState([]);
  const [workoutPlans, setWorkoutPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [exerciseDraft, setExerciseDraft] = useState(createExerciseDraft);
  const [editingExerciseId, setEditingExerciseId] = useState('');
  const [showExerciseForm, setShowExerciseForm] = useState(false);
  const [savingExercise, setSavingExercise] = useState(false);
  const [assignmentClientId, setAssignmentClientId] = useState('');
  const [assignmentPlanId, setAssignmentPlanId] = useState('');
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientProgress, setClientProgress] = useState(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest('/admin/overview'),
      apiRequest('/admin/exercises'),
      apiRequest('/admin/clients'),
      apiRequest('/admin/plans'),
    ])
      .then(([dashboardOverview, library, clientList, plans]) => {
        if (!active) return;
        setOverview(dashboardOverview);
        setExercises(library);
        setClients(clientList);
        setWorkoutPlans(plans);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reloadKey]);

  const selectedClient = clients.find((client) => client.id === selectedClientId);
  const assignmentClient = clients.find((client) => client.id === assignmentClientId);
  const filteredExercises = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return exercises.filter((exercise) => (
      (!normalizedSearch || `${exercise.name} ${exercise.targetMuscleGroup} ${exercise.equipment}`.toLowerCase().includes(normalizedSearch))
      && (!muscleFilter || exercise.targetMuscleGroup === muscleFilter)
      && (!difficultyFilter || exercise.difficulty === difficultyFilter)
    ));
  }, [difficultyFilter, exercises, muscleFilter, search]);

  const showNotice = (message) => {
    setNotice(message);
    setError('');
  };

  const openNewExerciseForm = () => {
    setExerciseDraft(createExerciseDraft());
    setEditingExerciseId('');
    setShowExerciseForm(true);
  };

  const openEditExerciseForm = (exercise) => {
    setExerciseDraft({
      name: exercise.name,
      targetMuscleGroup: exercise.targetMuscleGroup,
      equipment: exercise.equipment,
      difficulty: exercise.difficulty,
      mediaUrl: exercise.mediaUrl || '',
      formCues: exercise.formCues,
    });
    setEditingExerciseId(exercise.id);
    setShowExerciseForm(true);
  };

  const saveExercise = async (event) => {
    event.preventDefault();
    setSavingExercise(true);
    setError('');
    try {
      const savedExercise = await apiRequest(
        editingExerciseId ? `/admin/exercises/${encodeURIComponent(editingExerciseId)}` : '/admin/exercises',
        {
          method: editingExerciseId ? 'PUT' : 'POST',
          body: JSON.stringify(exerciseDraft),
        },
      );
      if (editingExerciseId) {
        setExercises((current) => current.map((exercise) => (
          exercise.id === editingExerciseId ? savedExercise : exercise
        )));
        showNotice(`${savedExercise.name} updated.`);
      } else {
        setExercises((current) => [...current, savedExercise].sort((a, b) => a.name.localeCompare(b.name)));
        setOverview((current) => ({
          ...current,
          exercises: current.exercises + 1,
          totalExercises: current.totalExercises + 1,
        }));
        showNotice(`${savedExercise.name} added to the exercise library.`);
      }
      setShowExerciseForm(false);
      setEditingExerciseId('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingExercise(false);
    }
  };

  const deleteExercise = async (exercise) => {
    if (!window.confirm(`Delete ${exercise.name} from the exercise library?`)) return;
    setError('');
    try {
      await apiRequest(`/admin/exercises/${encodeURIComponent(exercise.id)}`, { method: 'DELETE' });
      setExercises((current) => current.filter((item) => item.id !== exercise.id));
      setOverview((current) => ({
        ...current,
        exercises: current.exercises - 1,
        totalExercises: current.totalExercises - 1,
      }));
      showNotice(`${exercise.name} removed from the exercise library.`);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openAssignment = (client) => {
    setAssignmentClientId(client.id);
    setAssignmentPlanId(client.assignedPlanId || workoutPlans[0]?.id || '');
  };

  const saveAssignment = async (event) => {
    event.preventDefault();
    if (!assignmentClient || !assignmentPlanId) return;
    setSavingAssignment(true);
    setError('');
    try {
      const updatedClient = await apiRequest(`/admin/clients/${assignmentClient.id}/plan`, {
        method: 'PUT',
        body: JSON.stringify({ templateId: assignmentPlanId }),
      });
      setClients((current) => current.map((client) => (
        client.id === updatedClient.id ? updatedClient : client
      )));
      const updatedOverview = await apiRequest('/admin/overview');
      setOverview(updatedOverview);
      showNotice(`${updatedClient.assignedPlan} assigned to ${updatedClient.name}.`);
      setAssignmentClientId('');
      setAssignmentPlanId('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingAssignment(false);
    }
  };

  const openClientProgress = async (client) => {
    setSelectedClientId(client.id);
    setClientProgress(null);
    setProgressError('');
    setProgressLoading(true);
    try {
      const progress = await apiRequest(`/admin/clients/${client.id}/progress`);
      setClientProgress(progress);
    } catch (requestError) {
      setProgressError(requestError.message);
    } finally {
      setProgressLoading(false);
    }
  };

  const metrics = overview ? [
    { label: 'Workout plans created', value: overview.totalWorkoutPlans, detail: 'Shared templates available', icon: 'calendar' },
    { label: 'Exercises in library', value: overview.totalExercises, detail: 'Global library entries', icon: 'library' },
    { label: 'Active clients assigned', value: overview.activeClients, detail: `Of ${overview.assignedClients} assigned clients`, icon: 'user' },
    { label: 'Weekly completion rate', value: `${overview.weeklyCompletionRate}%`, detail: `${overview.weeklyCompleted} of ${overview.weeklyScheduled} scheduled sessions`, icon: 'chart' },
  ] : [];
  const retryDashboard = () => {
    setError('');
    setLoading(true);
    setReloadKey((value) => value + 1);
  };

  if (loading && !overview) {
    return <p className="history-loading admin-loading" role="status">Loading admin dashboard…</p>;
  }

  if (!overview) {
    return (
      <section className="admin-section-stack" aria-label="Admin dashboard error">
        <p className="api-error" role="alert">The admin dashboard could not be loaded: {error}</p>
        <button className="admin-secondary-button" onClick={retryDashboard} type="button">Retry</button>
      </section>
    );
  }

  return (
    <section className="admin-workspace" aria-label="Admin dashboard">
      <section className="admin-welcome">
        <div>
          <p className="eyebrow">PLATFORM OVERVIEW</p>
          <h2>Welcome to your admin dashboard.</h2>
          <p>Manage your exercise library and keep track of client progress.</p>
        </div>
        <span className="admin-badge"><Icon name="chart" /> ADMIN</span>
      </section>

      <div className="admin-prototype-note" role="note">
        <span className="admin-prototype-pill">Connected</span>
        <p>Dashboard data is live. Exercise changes and plan assignments are saved to the app database.</p>
      </div>

      {error && <p className="api-error" role="alert">{error}</p>}
      {notice && <p className="admin-feedback" role="status">{notice}</p>}

      <nav className="admin-tabs" aria-label="Admin sections">
        {[
          ['overview', 'Overview'],
          ['exercises', 'Exercise library'],
          ['clients', 'Clients & progress'],
        ].map(([tab, label]) => (
          <button
            aria-current={activeTab === tab ? 'page' : undefined}
            className={`admin-tab ${activeTab === tab ? 'is-active' : ''}`}
            key={tab}
            onClick={() => setActiveTab(tab)}
            type="button"
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'overview' && (
        <div className="admin-section-stack">
          <div className="admin-metric-grid">
            {metrics.map((metric) => (
              <article className="admin-metric-card" key={metric.label}>
                <span className="admin-metric-icon"><Icon name={metric.icon} /></span>
                <strong>{metric.value.toLocaleString()}</strong>
                <b>{metric.label}</b>
                <small>{metric.detail}</small>
              </article>
            ))}
          </div>
          <section className="admin-panel admin-overview-panel">
            <div className="admin-section-heading">
              <div>
                <p className="eyebrow">QUICK ACTIONS</p>
                <h3>Keep your program moving</h3>
              </div>
            </div>
            <div className="admin-quick-actions">
              <button className="admin-quick-action" onClick={openNewExerciseForm} type="button">
                <span className="admin-quick-icon"><Icon name="plus" /></span>
                <span><strong>Add an exercise</strong><small>Expand the shared exercise library</small></span>
                <Icon name="arrow" />
              </button>
              <button className="admin-quick-action" onClick={() => setActiveTab('clients')} type="button">
                <span className="admin-quick-icon"><Icon name="user" /></span>
                <span><strong>Review client progress</strong><small>See assignments and recent workouts</small></span>
                <Icon name="arrow" />
              </button>
            </div>
          </section>
          <section className="admin-panel admin-info-panel">
            <p className="eyebrow">ADMIN ACCESS</p>
            <h3>Secure by configuration</h3>
            <p>
              Admin access is granted to the email addresses configured in the server’s
              {' '}<code>ADMIN_EMAILS</code> environment variable. Separate multiple addresses with commas.
            </p>
          </section>
        </div>
      )}

      {activeTab === 'exercises' && (
        <section className="admin-section-stack" aria-labelledby="admin-exercises-title">
          <div className="admin-section-heading">
            <div>
              <p className="eyebrow">TRAINING CONTENT</p>
              <h2 id="admin-exercises-title">Exercise library</h2>
              <p>Manage shared exercises by target area, equipment, and difficulty.</p>
            </div>
            <button className="admin-primary-button" onClick={openNewExerciseForm} type="button">
              <Icon name="plus" /> Add exercise
            </button>
          </div>

          <section className="admin-panel">
            <div className="admin-filter-bar">
              <label className="admin-search">
                <Icon name="search" />
                <span className="sr-only">Search exercises</span>
                <input
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search exercises..."
                  type="search"
                  value={search}
                />
              </label>
              <label className="admin-filter">
                <span className="sr-only">Filter by muscle group</span>
                <select onChange={(event) => setMuscleFilter(event.target.value)} value={muscleFilter}>
                  <option value="">All muscle groups</option>
                  {muscleGroups.map((group) => <option key={group}>{group}</option>)}
                </select>
              </label>
              <label className="admin-filter">
                <span className="sr-only">Filter by difficulty</span>
                <select onChange={(event) => setDifficultyFilter(event.target.value)} value={difficultyFilter}>
                  <option value="">All difficulty levels</option>
                  {difficultyLevels.map((level) => <option key={level}>{level}</option>)}
                </select>
              </label>
            </div>
            <div className="admin-exercise-grid">
              {filteredExercises.map((exercise) => (
                <article className="admin-exercise-card" key={exercise.id}>
                  <div className="admin-exercise-card-top">
                    <span className="admin-exercise-icon"><Icon name="bolt" /></span>
                    <span className={`admin-level-tag is-${exercise.difficulty.toLowerCase()}`}>{exercise.difficulty}</span>
                  </div>
                  <p className="admin-exercise-group">{exercise.targetMuscleGroup} <span>·</span> {exercise.equipment}</p>
                  <h3>{exercise.name}</h3>
                  <p className="admin-exercise-cues">{exercise.formCues}</p>
                  <p className="admin-media-link">
                    {exercise.mediaUrl
                      ? <a href={exercise.mediaUrl} rel="noreferrer" target="_blank">Open video / image <Icon name="arrow" /></a>
                      : 'No video or image link'}
                  </p>
                  <div className="admin-card-actions">
                    <button className="admin-secondary-button" onClick={() => openEditExerciseForm(exercise)} type="button">
                      <Icon name="edit" /> Edit
                    </button>
                    <button className="admin-danger-button" onClick={() => deleteExercise(exercise)} type="button">
                      <Icon name="trash" /> Delete
                    </button>
                  </div>
                </article>
              ))}
              {filteredExercises.length === 0 && (
                <p className="admin-empty-state">No exercises match these filters. Try a different search or add an exercise.</p>
              )}
            </div>
          </section>
        </section>
      )}

      {activeTab === 'clients' && (
        <section className="admin-section-stack" aria-labelledby="admin-clients-title">
          <div className="admin-section-heading">
            <div>
              <p className="eyebrow">MEMBERSHIP</p>
              <h2 id="admin-clients-title">Clients & progress</h2>
              <p>Assign a shared plan and review each client’s recent training activity.</p>
            </div>
            <span className="admin-count-badge">{clients.length} clients</span>
          </div>
          <section className="admin-panel admin-client-panel">
            {clients.length ? (
              <div className="admin-table-scroll">
                <table className="admin-client-table">
                  <thead>
                    <tr>
                      <th scope="col">Client</th>
                      <th scope="col">Assigned workout plan</th>
                      <th scope="col">Current week / day</th>
                      <th scope="col">Last active</th>
                      <th scope="col">Status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((client) => (
                      <tr key={client.id}>
                        <td>
                          <div className="admin-client-identity">
                            <span className="admin-client-avatar">{client.name.split(' ').map((part) => part[0]).join('')}</span>
                            <span><strong>{client.name}</strong><small>{client.email}</small></span>
                          </div>
                        </td>
                        <td><span className="admin-plan-name">{client.assignedPlan || 'No plan assigned'}</span></td>
                        <td>{client.currentWeekDay || '—'}</td>
                        <td>{formatDate(client.lastActive)}</td>
                        <td><span className={`admin-status-pill ${client.status === 'Active' ? 'is-active' : 'is-inactive'}`}>{client.status}</span></td>
                        <td>
                          <div className="admin-row-actions">
                            <button className="admin-secondary-button" onClick={() => openAssignment(client)} type="button">
                              {client.hasPlan ? 'Change plan' : 'Assign plan'}
                            </button>
                            <button className="admin-text-button" onClick={() => openClientProgress(client)} type="button">
                              View progress
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-empty-state">No client accounts are available yet. Registered non-admin users will appear here.</p>
            )}
            <p className="admin-table-footnote">Active means a workout was logged within the last 30 days.</p>
          </section>
        </section>
      )}

      {showExerciseForm && (
        <div
          className="admin-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingExercise) setShowExerciseForm(false);
          }}
        >
          <section aria-labelledby="exercise-form-title" aria-modal="true" className="admin-modal" role="dialog">
            <div className="admin-modal-heading">
              <div>
                <p className="eyebrow">EXERCISE LIBRARY</p>
                <h2 id="exercise-form-title">{editingExerciseId ? 'Edit exercise' : 'Add exercise'}</h2>
              </div>
              <button aria-label="Close exercise form" className="admin-modal-close" disabled={savingExercise} onClick={() => setShowExerciseForm(false)} type="button">×</button>
            </div>
            <form className="admin-exercise-form" onSubmit={saveExercise}>
              <label>
                Exercise name
                <input maxLength={100} onChange={(event) => setExerciseDraft((current) => ({ ...current, name: event.target.value }))} required value={exerciseDraft.name} />
              </label>
              <div className="admin-form-row">
                <label>
                  Target muscle group
                  <select onChange={(event) => setExerciseDraft((current) => ({ ...current, targetMuscleGroup: event.target.value }))} value={exerciseDraft.targetMuscleGroup}>
                    {muscleGroups.map((group) => <option key={group}>{group}</option>)}
                  </select>
                </label>
                <label>
                  Equipment needed
                  <select onChange={(event) => setExerciseDraft((current) => ({ ...current, equipment: event.target.value }))} value={exerciseDraft.equipment}>
                    {equipmentOptions.map((equipment) => <option key={equipment}>{equipment}</option>)}
                  </select>
                </label>
              </div>
              <label>
                Difficulty level
                <select onChange={(event) => setExerciseDraft((current) => ({ ...current, difficulty: event.target.value }))} value={exerciseDraft.difficulty}>
                  {difficultyLevels.map((level) => <option key={level}>{level}</option>)}
                </select>
              </label>
              <label>
                Video / image URL <span className="admin-optional-label">Optional</span>
                <input
                  onChange={(event) => setExerciseDraft((current) => ({ ...current, mediaUrl: event.target.value }))}
                  placeholder="https://..."
                  type="url"
                  value={exerciseDraft.mediaUrl}
                />
              </label>
              <label>
                Form cues / notes
                <textarea maxLength={1000} onChange={(event) => setExerciseDraft((current) => ({ ...current, formCues: event.target.value }))} required rows={4} value={exerciseDraft.formCues} />
              </label>
              <div className="admin-modal-actions">
                <button className="admin-secondary-button" disabled={savingExercise} onClick={() => setShowExerciseForm(false)} type="button">Cancel</button>
                <button className="admin-primary-button" disabled={savingExercise} type="submit">{savingExercise ? 'Saving…' : editingExerciseId ? 'Save changes' : 'Add exercise'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {assignmentClient && (
        <div className="admin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingAssignment) setAssignmentClientId('');
        }}>
          <section aria-labelledby="assignment-title" aria-modal="true" className="admin-modal admin-small-modal" role="dialog">
            <div className="admin-modal-heading">
              <div>
                <p className="eyebrow">CLIENT ASSIGNMENT</p>
                <h2 id="assignment-title">{assignmentClient.hasPlan ? 'Change workout plan' : 'Assign workout plan'}</h2>
              </div>
              <button aria-label="Close assignment dialog" className="admin-modal-close" disabled={savingAssignment} onClick={() => setAssignmentClientId('')} type="button">×</button>
            </div>
            <p className="admin-modal-description">Choose a plan for {assignmentClient.name}. It will replace their current plan.</p>
            <form className="admin-exercise-form" onSubmit={saveAssignment}>
              <label>
                Workout plan
                <select disabled={savingAssignment || workoutPlans.length === 0} onChange={(event) => setAssignmentPlanId(event.target.value)} required value={assignmentPlanId}>
                  {workoutPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.experience}</option>)}
                </select>
              </label>
              {workoutPlans.length === 0 && <p className="admin-empty-state">No shared workout plans are available.</p>}
              <div className="admin-modal-actions">
                <button className="admin-secondary-button" disabled={savingAssignment} onClick={() => setAssignmentClientId('')} type="button">Cancel</button>
                <button className="admin-primary-button" disabled={savingAssignment || workoutPlans.length === 0} type="submit">{savingAssignment ? 'Assigning…' : 'Save assignment'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedClient && (
        <div className="admin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedClientId('');
        }}>
          <section aria-labelledby="client-progress-title" aria-modal="true" className="admin-modal admin-progress-modal" role="dialog">
            <div className="admin-modal-heading">
              <div>
                <p className="eyebrow">CLIENT PROGRESS</p>
                <h2 id="client-progress-title">{selectedClient.name}</h2>
                <p className="admin-modal-subtitle">{selectedClient.email} · {selectedClient.assignedPlan || 'No plan assigned'}</p>
              </div>
              <button aria-label="Close client progress" className="admin-modal-close" onClick={() => setSelectedClientId('')} type="button">×</button>
            </div>
            {progressLoading ? (
              <p className="history-loading" role="status">Loading workout history…</p>
            ) : progressError ? (
              <p className="api-error" role="alert">{progressError}</p>
            ) : clientProgress && (
              <>
                <div className="admin-client-progress-summary">
                  <div>
                    <span className="eyebrow">THIS WEEK</span>
                    <strong>{clientProgress.client.completedThisWeek} / {clientProgress.client.scheduledThisWeek}</strong>
                    <small>scheduled workouts completed</small>
                  </div>
                  <span className="admin-progress-percent">{clientProgress.client.completionRate}%</span>
                </div>
                <div className="admin-progress-track">
                  <span style={{ width: `${clientProgress.client.completionRate}%` }} />
                </div>
                <div className="admin-history-heading">
                  <h3>Recent logged workouts</h3>
                  <span>{clientProgress.workouts.length} sessions</span>
                </div>
                <div className="admin-workout-history">
                  {clientProgress.workouts.map((workout) => {
                    const setTotals = getSetTotals(workout);
                    return (
                      <article className="admin-workout-row" key={workout.id}>
                        <span className="admin-workout-icon"><Icon name="check" /></span>
                        <div><strong>{workout.name}</strong><small>{formatDate(workout.date)} · {workout.duration} min</small></div>
                        <span className="admin-workout-completion">{setTotals.completed}/{setTotals.total} sets</span>
                      </article>
                    );
                  })}
                  {clientProgress.workouts.length === 0 && <p className="admin-empty-state">No workouts have been logged yet.</p>}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export default AdminDashboard;
