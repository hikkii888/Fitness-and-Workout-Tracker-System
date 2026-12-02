// Groups the tables by purpose (auth, admin, public), gives them singular names, and lets PostgreSQL stamp updated_at.
// Rows, columns, keys and indexes are kept: tables are only moved and renamed.
const tables = {
  auth: { users: 'user', sessions: 'session' },
  admin: {
    announcements: 'announcement',
    feedback: 'feedback',
    audit_logs: 'audit_log',
    events: 'event',
    api_usage: 'api_usage',
    settings: 'setting',
  },
  public: {
    exercises: 'exercise',
    user_favorite_exercises: 'user_favorite_exercise',
    user_plan_exercises: 'user_plan_exercise',
    exercise_api_cache: 'exercise_api_cache',
    user_fitness_profiles: 'user_fitness_profile',
    user_generated_workout_plans: 'user_generated_workout_plan',
    admin_workout_plan_templates: 'admin_workout_plan_template',
    user_plan_assignments: 'user_plan_assignment',
    workout_sessions: 'workout_session',
    session_exercises: 'session_exercise',
    workout_sets: 'workout_set',
    body_weights: 'body_weight',
    body_measurements: 'body_measurement',
    user_challenges: 'user_challenge',
    user_routines: 'user_routine',
    notifications: 'notification',
    notification_preferences: 'notification_preference',
  },
};

const stamped = [
  'auth.user', 'admin.announcement', 'admin.feedback', 'admin.setting',
  'public.exercise', 'public.user_fitness_profile', 'public.user_generated_workout_plan', 'public.admin_workout_plan_template',
  'public.workout_session', 'public.body_weight', 'public.body_measurement', 'public.user_routine', 'public.notification_preference',
];

const moves = Object.entries(tables).flatMap(([schema, names]) => (
  Object.entries(names).map(([before, after]) => ({ schema, before, after }))
));

const up = [
  'CREATE SCHEMA auth;',
  'CREATE SCHEMA admin;',
  ...moves.flatMap(({ schema, before, after }) => [
    before === after ? '' : `ALTER TABLE public.${before} RENAME TO "${after}";`,
    schema === 'public' ? '' : `ALTER TABLE public."${after}" SET SCHEMA ${schema};`,
  ]),
  `CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    NEW.updated_at = now();
    RETURN NEW;
  END $$;`,
  ...stamped.map((table) => `CREATE TRIGGER set_updated_at BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();`),
].join('\n');

const down = [
  ...stamped.map((table) => `DROP TRIGGER set_updated_at ON ${table};`),
  'DROP FUNCTION public.set_updated_at();',
  ...moves.flatMap(({ schema, before, after }) => [
    schema === 'public' ? '' : `ALTER TABLE ${schema}."${after}" SET SCHEMA public;`,
    before === after ? '' : `ALTER TABLE public."${after}" RENAME TO ${before};`,
  ]),
  'DROP SCHEMA admin;',
  'DROP SCHEMA auth;',
].join('\n');

module.exports = {
  up: ({ sequelize }) => sequelize.transaction((transaction) => sequelize.query(up, { transaction })),
  down: ({ sequelize }) => sequelize.transaction((transaction) => sequelize.query(down, { transaction })),
};
