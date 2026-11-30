import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const databasePath = resolve(process.env.DATABASE_PATH || 'data/fitness.sqlite');
mkdirSync(dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma('journal_mode = WAL');
database.pragma('foreign_keys = ON');

database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    age INTEGER,
    gender TEXT,
    avatar_data_url TEXT,
    phone TEXT,
    address_line1 TEXT,
    address_line2 TEXT,
    city TEXT,
    region TEXT,
    postal_code TEXT,
    country TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    missed_workout_time TEXT NOT NULL DEFAULT '18:00',
    streak_reminder_time TEXT NOT NULL DEFAULT '21:00',
    hydration_enabled INTEGER NOT NULL DEFAULT 0 CHECK (hydration_enabled IN (0, 1)),
    hydration_interval_hours INTEGER NOT NULL DEFAULT 2 CHECK (hydration_interval_hours IN (1, 2, 3, 4, 6)),
    time_zone TEXT NOT NULL DEFAULT 'UTC',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    dedupe_key TEXT NOT NULL,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, dedupe_key)
  );

  CREATE INDEX IF NOT EXISTS notifications_user_created_idx
    ON notifications(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    level TEXT NOT NULL,
    sets INTEGER NOT NULL CHECK (sets > 0),
    reps TEXT NOT NULL,
    instruction TEXT NOT NULL,
    equipment TEXT NOT NULL DEFAULT 'No equipment',
    target_muscle_group TEXT NOT NULL DEFAULT 'Core',
    media_url TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS favorite_exercises (
    exercise_id TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS plan_exercises (
    exercise_id TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS fitness_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    goal TEXT NOT NULL,
    days TEXT NOT NULL,
    experience TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS generated_workout_plan (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    plan_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS workout_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    duration INTEGER NOT NULL CHECK (duration > 0),
    status TEXT NOT NULL DEFAULT 'Completed',
    difficulty TEXT,
    felt_pain INTEGER NOT NULL DEFAULT 0 CHECK (felt_pain IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS session_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    exercise_name TEXT NOT NULL,
    sets_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE INDEX IF NOT EXISTS workout_sessions_date_idx ON workout_sessions(date);
  CREATE INDEX IF NOT EXISTS session_exercises_session_idx ON session_exercises(session_id);

  CREATE TABLE IF NOT EXISTS user_favorite_exercises (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, exercise_id)
  );

  CREATE TABLE IF NOT EXISTS user_plan_exercises (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, exercise_id)
  );

  CREATE TABLE IF NOT EXISTS user_fitness_profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    goal TEXT NOT NULL,
    days TEXT NOT NULL,
    experience TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_generated_workout_plans (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS admin_workout_plan_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_plan_assignments (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    template_id TEXT NOT NULL REFERENCES admin_workout_plan_templates(id),
    assigned_by INTEGER NOT NULL REFERENCES users(id),
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

let exerciseColumns = database.pragma('table_info(exercises)');
if (!exerciseColumns.some((column) => column.name === 'owner_id')) {
  database.exec('ALTER TABLE exercises ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
}
if (!exerciseColumns.some((column) => column.name === 'target_muscle_group')) {
  database.exec(`ALTER TABLE exercises ADD COLUMN target_muscle_group TEXT NOT NULL DEFAULT 'Core'`);
  database.exec(`
    UPDATE exercises
    SET target_muscle_group = CASE id
      WHEN 'squat' THEN 'Legs'
      WHEN 'push-up' THEN 'Chest'
      WHEN 'bridge' THEN 'Legs'
      WHEN 'bird-dog' THEN 'Core'
      WHEN 'lunge' THEN 'Legs'
      WHEN 'row' THEN 'Back'
      WHEN 'plank' THEN 'Core'
      WHEN 'dead-bug' THEN 'Core'
      WHEN 'calf-raise' THEN 'Legs'
      WHEN 'wall-push-up' THEN 'Chest'
      WHEN 'shoulder-press' THEN 'Shoulders'
      WHEN 'step-up' THEN 'Legs'
      WHEN 'side-plank' THEN 'Core'
      WHEN 'march' THEN 'Cardio'
      WHEN 'hinge' THEN 'Legs'
      WHEN category = 'Upper body' THEN 'Chest'
      WHEN category = 'Lower body' THEN 'Legs'
      WHEN category = 'Cardio' THEN 'Cardio'
      ELSE 'Core'
    END
  `);
}
exerciseColumns = database.pragma('table_info(exercises)');
if (!exerciseColumns.some((column) => column.name === 'media_url')) {
  database.exec(`ALTER TABLE exercises ADD COLUMN media_url TEXT NOT NULL DEFAULT ''`);
}
if (!database.pragma('table_info(workout_sessions)').some((column) => column.name === 'user_id')) {
  database.exec('ALTER TABLE workout_sessions ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
}

// ---------------------------------------------------------------------------
// Additive migrations for the upgraded platform (new tables / nullable columns only).
// ---------------------------------------------------------------------------
function addColumnIfMissing(table, column, definition) {
  if (!database.pragma(`table_info(${table})`).some((item) => item.name === column)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function tableExists(name) {
  return Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

database.exec(`
  CREATE TABLE IF NOT EXISTS body_weights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    weight_kg REAL NOT NULL CHECK (weight_kg > 0 AND weight_kg < 700),
    UNIQUE (user_id, date)
  );
  CREATE TABLE IF NOT EXISTS body_measurements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    waist_cm REAL,
    chest_cm REAL,
    hips_cm REAL,
    arm_cm REAL,
    thigh_cm REAL,
    neck_cm REAL,
    body_fat_pct REAL,
    UNIQUE (user_id, date)
  );
  CREATE TABLE IF NOT EXISTS user_challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_workouts INTEGER NOT NULL CHECK (target_workouts BETWEEN 1 AND 200),
    length_days INTEGER NOT NULL DEFAULT 30 CHECK (length_days BETWEEN 7 AND 120),
    start_date TEXT NOT NULL,
    ended_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS user_challenges_user_idx ON user_challenges(user_id);
  CREATE TABLE IF NOT EXISTS exercise_api_cache (
    cache_key TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    notes TEXT,
    exercises_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS user_routines_user_idx ON user_routines(user_id);
  CREATE INDEX IF NOT EXISTS workout_sessions_user_date_idx ON workout_sessions(user_id, date);
  CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id);
`);

// Account columns. A database created by the earlier upgrade build has a users table
// without the profile/salt columns, so every column is added only when missing.
for (const [column, definition] of [
  ['password_salt', 'TEXT'],
  ['age', 'INTEGER'],
  ['gender', 'TEXT'],
  ['avatar_data_url', 'TEXT'],
  ['phone', 'TEXT'],
  ['address_line1', 'TEXT'],
  ['address_line2', 'TEXT'],
  ['city', 'TEXT'],
  ['region', 'TEXT'],
  ['postal_code', 'TEXT'],
  ['country', 'TEXT'],
  ['units', "TEXT NOT NULL DEFAULT 'kg'"],
  ['theme', "TEXT NOT NULL DEFAULT 'system'"],
  ['weekly_minutes_goal', 'INTEGER NOT NULL DEFAULT 150'],
  ['height_cm', 'REAL'],
  ['target_weight_kg', 'REAL'],
  ['workout_time', 'TEXT'],
  ['reminder_minutes', 'INTEGER NOT NULL DEFAULT 15'],
  // Admin portal: admins granted in the app (on top of ADMIN_EMAILS) and disabled accounts.
  ['is_admin', 'INTEGER NOT NULL DEFAULT 0'],
  ['disabled_at', 'TEXT'],
]) addColumnIfMissing('users', column, definition);

addColumnIfMissing('user_fitness_profiles', 'split', "TEXT NOT NULL DEFAULT 'auto'");
addColumnIfMissing('workout_sessions', 'notes', 'TEXT');
addColumnIfMissing('session_exercises', 'exercise_id', 'TEXT');
addColumnIfMissing('session_exercises', 'category', 'TEXT');
addColumnIfMissing('session_exercises', 'muscles', 'TEXT');
addColumnIfMissing('user_routines', 'days_json', "TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing('user_routines', 'time', 'TEXT');
addColumnIfMissing('session_exercises', 'notes', 'TEXT');
addColumnIfMissing('session_exercises', 'superset_group', 'TEXT');
addColumnIfMissing('exercises', 'muscle', 'TEXT');

// Sessions stored by the earlier upgrade build used ISO-text expiry times; this build
// uses millisecond integers. Old sessions are removed (users simply sign in again).
database.exec("DELETE FROM auth_sessions WHERE typeof(expires_at) != 'integer'");

// Copy per-user data saved under the earlier upgrade build's table names.
database.transaction(() => {
  if (tableExists('user_favorites')) {
    database.exec('INSERT OR IGNORE INTO user_favorite_exercises (user_id, exercise_id) SELECT user_id, exercise_id FROM user_favorites');
  }
  if (tableExists('user_workout_plans')) {
    database.exec(`
      INSERT OR IGNORE INTO user_generated_workout_plans (user_id, plan_json, updated_at)
      SELECT user_id, plan_json, updated_at FROM user_workout_plans
    `);
  }
})();

database.exec(`
  UPDATE fitness_profile
  SET goal = CASE goal
    WHEN 'Build strength' THEN 'Build Strength'
    WHEN 'Improve fitness' THEN 'Improve Endurance'
    WHEN 'Lose weight' THEN 'Lose Weight'
    WHEN 'Stay active' THEN 'Stay Active'
    ELSE goal
  END,
  experience = CASE experience
    WHEN 'I''m just starting out' THEN 'Beginner'
    WHEN 'I have some experience' THEN 'Intermediate'
    WHEN 'I am experienced' THEN 'Advanced'
    ELSE experience
  END
  WHERE goal IN ('Build strength', 'Improve fitness', 'Lose weight', 'Stay active')
    OR experience IN ('I''m just starting out', 'I have some experience', 'I am experienced');
`);

const seedExercises = [
  ['squat', 'Bodyweight Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Keep your chest lifted and knees tracking over your toes.', 'Bodyweight', 'Legs'],
  ['push-up', 'Incline Push-up', 'Upper body', 'Beginner', 3, '8 reps', 'Keep your body in a straight line as you lower your chest toward the bench.', 'Bodyweight', 'Chest'],
  ['bridge', 'Glute Bridge', 'Lower body', 'Beginner', 3, '12 reps', 'Press through your heels and squeeze your glutes at the top.', 'Bodyweight', 'Legs'],
  ['bird-dog', 'Bird Dog', 'Core', 'Beginner', 2, '10 / side', 'Reach opposite arm and leg long while keeping your hips level.', 'Bodyweight', 'Core'],
  ['lunge', 'Reverse Lunge', 'Lower body', 'Intermediate', 3, '8 / side', 'Step back softly and keep your front knee stacked over your ankle.', 'Bodyweight', 'Legs'],
  ['row', 'Dumbbell Row', 'Upper body', 'Beginner', 3, '10 / side', 'Pull your elbow toward your hip without rounding your back.', 'Dumbbells', 'Back'],
  ['plank', 'Plank Hold', 'Core', 'Intermediate', 3, '30 sec', 'Brace your core and keep a long, steady line from head to heels.', 'Bodyweight', 'Core'],
  ['dead-bug', 'Dead Bug', 'Core', 'Beginner', 3, '8 / side', 'Keep your lower back gently pressed down as you extend opposite limbs.', 'Bodyweight', 'Core'],
  ['calf-raise', 'Calf Raise', 'Lower body', 'Beginner', 3, '12 reps', 'Rise onto the balls of your feet, pause, and lower with control.', 'Bodyweight', 'Legs'],
  ['wall-push-up', 'Wall Push-up', 'Upper body', 'Beginner', 3, '10 reps', 'Keep your body straight and bring your chest toward the wall.', 'Bodyweight', 'Chest'],
  ['shoulder-press', 'Dumbbell Shoulder Press', 'Upper body', 'Intermediate', 3, '8 reps', 'Press overhead without arching your lower back.', 'Dumbbells', 'Shoulders'],
  ['step-up', 'Step-up', 'Lower body', 'Beginner', 3, '8 / side', 'Plant your whole foot on a stable step and drive through your front heel.', 'Bodyweight', 'Legs'],
  ['side-plank', 'Side Plank', 'Core', 'Intermediate', 2, '20 sec / side', 'Keep your hips lifted and your body in a straight line.', 'Bodyweight', 'Core'],
  ['march', 'March in Place', 'Cardio', 'Beginner', 3, '30 sec', 'Stand tall and alternate lifting your knees at a comfortable pace.', 'Bodyweight', 'Cardio'],
  ['hinge', 'Hip Hinge', 'Lower body', 'Beginner', 3, '10 reps', 'Push your hips back while keeping your spine long and knees soft.', 'Bodyweight', 'Legs'],
];

const insertExercise = database.prepare(`
  INSERT OR IGNORE INTO exercises (
    id, name, category, level, sets, reps, instruction, equipment, target_muscle_group
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const seedMuscles = {
  squat: 'Legs', 'push-up': 'Chest', bridge: 'Glutes', 'bird-dog': 'Core', lunge: 'Legs', row: 'Back',
  plank: 'Core', 'dead-bug': 'Core', 'calf-raise': 'Calves', 'wall-push-up': 'Chest', 'shoulder-press': 'Shoulders',
  'step-up': 'Legs', 'side-plank': 'Core', march: 'Full body', hinge: 'Hamstrings',
};
const setSeedMuscle = database.prepare('UPDATE exercises SET muscle = ? WHERE id = ? AND muscle IS NULL');
const seed = database.transaction(() => {
  for (const exercise of seedExercises) {
    insertExercise.run(...exercise);
    setSeedMuscle.run(seedMuscles[exercise[0]], exercise[0]);
  }
});
seed();

database.exec(`
  UPDATE exercises
  SET equipment = 'Bodyweight'
  WHERE equipment = 'No equipment'
`);

const trainingDays = ['Monday', 'Wednesday', 'Friday'];
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function createTemplateExercise(templateId, sessionIndex, role, details, experience) {
  const isWorkout = role === 'workout';
  return {
    id: `${templateId}-${sessionIndex + 1}-${role}-${details.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    source: 'ExerciseAPI',
    name: details.name,
    category: details.category,
    level: experience.toLowerCase(),
    equipment: details.equipment,
    primaryMuscles: details.primaryMuscles,
    secondaryMuscles: [],
    instructions: [details.instruction],
    overview: details.instruction,
    sets: isWorkout ? 3 : 1,
    reps: isWorkout ? '10 reps' : '30 sec',
    restSeconds: isWorkout ? 60 : 15,
    role,
    completed: false,
    prescriptionSource: 'Application recommendation',
  };
}

function createTemplatePlan(template) {
  const sessions = template.sessions.map((session, index) => ({
    id: `${template.id}-session-${index + 1}`,
    day: trainingDays[index],
    name: session.name,
    focus: session.focus,
    warmup: [createTemplateExercise(template.id, index, 'warm-up', {
      name: 'Dynamic mobility flow',
      category: 'mobility',
      equipment: 'Bodyweight',
      primaryMuscles: ['full body'],
      instruction: 'Move through a comfortable range of motion and prepare for the session.',
    }, template.experience)],
    exercises: session.exercises.map((exercise) => (
      createTemplateExercise(template.id, index, 'workout', exercise, template.experience)
    )),
    cooldown: [createTemplateExercise(template.id, index, 'cool-down', {
      name: 'Gentle full-body stretch',
      category: 'stretching',
      equipment: 'Bodyweight',
      primaryMuscles: ['full body'],
      instruction: 'Breathe slowly and hold each comfortable stretch without bouncing.',
    }, template.experience)],
  }));
  return {
    profile: {
      goal: template.goal,
      days: '3 days per week',
      experience: template.experience,
    },
    generatedAt: new Date().toISOString(),
    recoveryDays: ['Tuesday', 'Thursday', 'Saturday', 'Sunday'],
    templateId: template.id,
    templateName: template.name,
    sessions,
  };
}

const planTemplates = [
  {
    id: 'strength-foundations',
    name: 'Strength Foundations',
    description: 'A beginner-friendly three-day strength routine.',
    goal: 'Build Strength',
    experience: 'Beginner',
    sessions: [
      { name: 'Full Body A', focus: 'Full body strength', exercises: [
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Sit your hips back and keep your knees tracking over your toes.' },
        { name: 'Incline Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body in a straight line and lower with control.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach opposite arm and leg while keeping your hips level.' },
      ] },
      { name: 'Full Body B', focus: 'Full body strength', exercises: [
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and keep your front knee stable.' },
        { name: 'Dumbbell Row', category: 'strength', equipment: 'Dumbbells', primaryMuscles: ['latissimus dorsi', 'biceps'], instruction: 'Pull your elbow toward your hip without rounding your back.' },
        { name: 'Dead Bug', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Keep your lower back gently pressed down as you move.' },
      ] },
      { name: 'Full Body C', focus: 'Full body strength', exercises: [
        { name: 'Step-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Plant your whole foot on a stable step and drive through your heel.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight and bring your chest toward the wall.' },
        { name: 'Side Plank', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['obliques'], instruction: 'Keep your hips lifted and your body in a straight line.' },
      ] },
    ],
  },
  {
    id: 'full-body-starter',
    name: 'Full Body Starter',
    description: 'A balanced introductory routine for building consistency.',
    goal: 'Build Muscle',
    experience: 'Beginner',
    sessions: [
      { name: 'Full Body A', focus: 'Full body training', exercises: [
        { name: 'Glute Bridge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['glutes', 'hamstrings'], instruction: 'Press through your heels and squeeze your glutes at the top.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight and lower toward the wall with control.' },
        { name: 'Dead Bug', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Move opposite limbs while keeping your lower back steady.' },
      ] },
      { name: 'Full Body B', focus: 'Full body training', exercises: [
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Sit your hips back and keep your knees tracking over your toes.' },
        { name: 'Dumbbell Row', category: 'strength', equipment: 'Dumbbells', primaryMuscles: ['latissimus dorsi', 'biceps'], instruction: 'Pull your elbow toward your hip and keep your back neutral.' },
        { name: 'Plank Hold', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Brace your core and keep a steady line from head to heels.' },
      ] },
      { name: 'Full Body C', focus: 'Full body training', exercises: [
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and maintain balance through the movement.' },
        { name: 'Incline Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body aligned and lower your chest toward the bench.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach opposite arm and leg while keeping your hips level.' },
      ] },
    ],
  },
  {
    id: 'endurance-builder',
    name: 'Endurance Builder',
    description: 'Three weekly sessions combining cardio and simple strength work.',
    goal: 'Improve Endurance',
    experience: 'Intermediate',
    sessions: [
      { name: 'Endurance A', focus: 'Cardio intervals', exercises: [
        { name: 'March in Place', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'Stand tall and alternate lifting your knees at a steady pace.' },
        { name: 'Step-up', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a stable step and alternate sides at a controlled rhythm.' },
        { name: 'Plank Hold', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Brace your core and hold a steady position.' },
      ] },
      { name: 'Endurance B', focus: 'Steady-state training', exercises: [
        { name: 'Incline Walk', category: 'conditioning', equipment: 'Machine', primaryMuscles: ['cardiovascular system'], instruction: 'Choose a sustainable pace and maintain relaxed breathing.' },
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Move smoothly and keep your knees tracking over your toes.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach long while keeping your hips level.' },
      ] },
      { name: 'Endurance C', focus: 'Full body circuit', exercises: [
        { name: 'March in Place', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'Maintain a brisk but controlled marching pace.' },
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and alternate legs with control.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight as you press away from the wall.' },
      ] },
    ],
  },
  {
    id: 'mobility-recovery',
    name: 'Mobility & Recovery',
    description: 'Gentle movement sessions focused on mobility and balance.',
    goal: 'Stay Active',
    experience: 'Beginner',
    sessions: [
      { name: 'Mobility A', focus: 'Mobility flow', exercises: [
        { name: 'Hip Hinge', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['hamstrings', 'glutes'], instruction: 'Push your hips back while keeping your spine long.' },
        { name: 'Bird Dog', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Move slowly and keep your hips level.' },
        { name: 'Calf Raise', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['calves'], instruction: 'Rise onto the balls of your feet and lower with control.' },
      ] },
      { name: 'Mobility B', focus: 'Balance and range of motion', exercises: [
        { name: 'Step-up', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a low stable step and move at a comfortable pace.' },
        { name: 'Dead Bug', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Keep your back relaxed against the floor as you move.' },
        { name: 'Glute Bridge', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['glutes'], instruction: 'Lift your hips gently and lower with control.' },
      ] },
      { name: 'Mobility C', focus: 'Gentle full-body movement', exercises: [
        { name: 'March in Place', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'March gently and keep your posture relaxed.' },
        { name: 'Bodyweight Squat', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a comfortable range and keep your movement steady.' },
        { name: 'Side Plank', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['obliques'], instruction: 'Hold a comfortable position and keep your hips lifted.' },
      ] },
    ],
  },
];

const insertTemplate = database.prepare(`
  INSERT OR IGNORE INTO admin_workout_plan_templates (id, name, description, plan_json)
  VALUES (?, ?, ?, ?)
`);
for (const template of planTemplates) {
  insertTemplate.run(
    template.id,
    template.name,
    template.description,
    JSON.stringify(createTemplatePlan(template)),
  );
}

export function claimLegacyData(userId) {
  if (database.prepare('SELECT COUNT(*) AS count FROM users').get().count !== 1) return;

  database.transaction(() => {
    database.prepare('UPDATE workout_sessions SET user_id = ? WHERE user_id IS NULL').run(userId);
    database.prepare(`
      INSERT OR IGNORE INTO user_favorite_exercises (user_id, exercise_id)
      SELECT ?, exercise_id FROM favorite_exercises
    `).run(userId);
    database.prepare(`
      INSERT OR IGNORE INTO user_plan_exercises (user_id, exercise_id, added_at)
      SELECT ?, exercise_id, added_at FROM plan_exercises
    `).run(userId);
    database.prepare(`
      INSERT OR IGNORE INTO user_fitness_profiles (user_id, goal, days, experience, updated_at)
      SELECT ?, goal, days, experience, updated_at FROM fitness_profile WHERE id = 1
    `).run(userId);
    database.prepare(`
      INSERT OR IGNORE INTO user_generated_workout_plans (user_id, plan_json, updated_at)
      SELECT ?, plan_json, updated_at FROM generated_workout_plan WHERE id = 1
    `).run(userId);
  })();
}

export function listExercises(userId, { search = '', category = '', level = '', equipment = '' } = {}) {
  return database.prepare(`
    SELECT e.id, e.name, e.category, e.level, e.sets, e.reps, e.instruction, e.equipment, e.muscle,
      e.owner_id IS NOT NULL AS isCustom,
      EXISTS (SELECT 1 FROM user_favorite_exercises f WHERE f.user_id = @userId AND f.exercise_id = e.id) AS isFavorite,
      EXISTS (SELECT 1 FROM user_plan_exercises p WHERE p.user_id = @userId AND p.exercise_id = e.id) AS isAdded
    FROM exercises e
    WHERE (e.owner_id IS NULL OR e.owner_id = @userId)
      AND (@search = '' OR e.name LIKE @like OR e.category LIKE @like OR e.level LIKE @like OR COALESCE(e.muscle, '') LIKE @like)
      AND (@category = '' OR e.category = @category)
      AND (@level = '' OR e.level = @level)
      AND (@equipment = '' OR e.equipment = @equipment)
    ORDER BY e.category, e.name
  `).all({ userId, search, like: `%${search}%`, category, level, equipment })
    .map((exercise) => ({
      ...exercise,
      sets: Number(exercise.sets),
      isCustom: Boolean(exercise.isCustom),
      isFavorite: Boolean(exercise.isFavorite),
      isAdded: Boolean(exercise.isAdded),
    }));
}

export function getExercise(userId, exerciseId) {
  return listExercises(userId).find((item) => item.id === exerciseId) || null;
}

/** Lists a user's workouts (or one workout) with exercises in logged order. */
export function listWorkouts(userId, workoutId = null) {
  const sessions = database.prepare(`
    SELECT * FROM workout_sessions
    WHERE user_id = ? AND (? IS NULL OR id = ?)
    ORDER BY date DESC, id DESC
  `).all(userId, workoutId, workoutId);
  if (!sessions.length) return [];
  const placeholders = sessions.map(() => '?').join(',');
  const exerciseRows = database.prepare(`
    SELECT session_id, exercise_name, exercise_id, category, muscles, notes, superset_group, sets_json
    FROM session_exercises WHERE session_id IN (${placeholders})
    ORDER BY id
  `).all(...sessions.map((session) => session.id));
  const bySession = new Map();
  for (const row of exerciseRows) {
    if (!bySession.has(row.session_id)) bySession.set(row.session_id, []);
    let sets = [];
    try { sets = JSON.parse(row.sets_json); } catch { sets = []; }
    bySession.get(row.session_id).push({
      name: row.exercise_name,
      exerciseId: row.exercise_id || null,
      category: row.category || null,
      muscles: row.muscles || null,
      notes: row.notes || '',
      supersetGroup: row.superset_group || null,
      sets,
    });
  }
  return sessions.map((row) => ({
    id: row.id,
    name: row.name,
    date: row.date,
    duration: row.duration,
    status: row.status,
    difficulty: row.difficulty,
    feltPain: Boolean(row.felt_pain),
    notes: row.notes || '',
    exercises: bySession.get(row.id) || [],
  }));
}

export function searchFitnessData(userId, searchTerm) {
  const query = typeof searchTerm === 'string' ? searchTerm.trim().slice(0, 100).toLowerCase() : '';
  const visibleExercises = database.prepare(`
    SELECT e.id, e.name, e.category, e.level, e.equipment,
      e.target_muscle_group AS targetMuscleGroup
    FROM exercises e
    WHERE (e.owner_id IS NULL OR e.owner_id = ?)
      AND (
        instr(lower(e.name), ?) > 0
        OR instr(lower(e.category), ?) > 0
        OR instr(lower(e.level), ?) > 0
        OR instr(lower(e.equipment), ?) > 0
        OR instr(lower(e.target_muscle_group), ?) > 0
      )
    ORDER BY
      CASE WHEN instr(lower(e.name), ?) = 1 THEN 0 ELSE 1 END,
      e.name COLLATE NOCASE
    LIMIT 8
  `);
  const popularExercises = database.prepare(`
    SELECT e.id, e.name, e.category, e.level, e.equipment,
      e.target_muscle_group AS targetMuscleGroup,
      (
        SELECT COUNT(*) FROM user_favorite_exercises favorites
        WHERE favorites.exercise_id = e.id
      ) + (
        SELECT COUNT(*) FROM user_plan_exercises planned
        WHERE planned.exercise_id = e.id
      ) AS popularity
    FROM exercises e
    WHERE e.owner_id IS NULL OR e.owner_id = ?
    ORDER BY popularity DESC, e.name COLLATE NOCASE
    LIMIT 6
  `);
  const exercises = query
    ? visibleExercises.all(userId, query, query, query, query, query, query)
    : [];
  const popular = popularExercises.all(userId);

  if (!query) {
    return { exercises: [], workouts: [], popularExercises: popular };
  }

  const savedWorkouts = database.prepare(`
    SELECT s.id, s.name, s.date, s.duration,
      COALESCE(MAX(CASE
        WHEN instr(lower(COALESCE(se.exercise_name, '')), ?) > 0 THEN se.exercise_name
        ELSE ''
      END), '') AS matchingExercise
    FROM workout_sessions s
    LEFT JOIN session_exercises se ON se.session_id = s.id
    WHERE s.user_id = ?
      AND (
        instr(lower(s.name), ?) > 0
        OR instr(lower(COALESCE(se.exercise_name, '')), ?) > 0
      )
    GROUP BY s.id
    ORDER BY s.date DESC, s.id DESC
    LIMIT 6
  `).all(query, userId, query, query).map((workout) => ({
    id: `history:${workout.id}`,
    name: workout.name,
    subtitle: [
      workout.date.slice(0, 10),
      workout.matchingExercise,
      `${workout.duration} min`,
    ].filter(Boolean).join(' · '),
    screen: 'history',
  }));

  const savedPlan = database.prepare(
    'SELECT plan_json FROM user_generated_workout_plans WHERE user_id = ?',
  ).get(userId);
  const plannedWorkouts = savedPlan
    ? JSON.parse(savedPlan.plan_json).sessions
      .filter((session) => {
        const exerciseNames = [
          ...(session.warmup || []),
          ...(session.exercises || []),
          ...(session.cooldown || []),
        ].map((exercise) => exercise.name || '').join(' ');
        return `${session.name} ${session.day} ${session.focus} ${exerciseNames}`.toLowerCase().includes(query);
      })
      .slice(0, 4)
      .map((session, index) => ({
        id: `plan:${session.id || session.day || index}`,
        name: session.name,
        subtitle: [session.day, session.focus].filter(Boolean).join(' · '),
        screen: 'plan',
      }))
    : [];

  return {
    exercises,
    workouts: [...plannedWorkouts, ...savedWorkouts].slice(0, 8),
    popularExercises: [],
  };
}

export function getProgressStats(userId) {
  const rows = database.prepare(`
    SELECT date(s.date, '-' || ((CAST(strftime('%w', s.date) AS INTEGER) + 6) % 7) || ' days') AS week,
      COUNT(*) AS workouts,
      COALESCE(SUM(s.duration), 0) AS minutes,
      COALESCE(SUM((
        SELECT SUM(CAST(json_extract(item.value, '$.reps') AS INTEGER))
        FROM session_exercises se, json_each(se.sets_json) item
        WHERE se.session_id = s.id AND json_extract(item.value, '$.completed') = 1
      )), 0) AS reps
    FROM workout_sessions s
    WHERE s.user_id = ? AND s.date >= date('now', '-56 days')
    GROUP BY week ORDER BY week
  `).all(userId);
  const statsByWeek = new Map(rows.map((row) => [row.week, row]));
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));

  return Array.from({ length: 8 }, (_, index) => {
    const weekStart = new Date(monday);
    weekStart.setUTCDate(monday.getUTCDate() - (7 - index) * 7);
    const week = weekStart.toISOString().slice(0, 10);
    const totals = statsByWeek.get(week);
    return {
      week,
      workouts: totals?.workouts ?? 0,
      minutes: totals?.minutes ?? 0,
      reps: totals?.reps ?? 0,
    };
  });
}

export function getProgressBalance(userId) {
  return database.prepare(`
    SELECT COALESCE(se.category, e.category, 'Other') AS category,
      COUNT(DISTINCT se.session_id) AS workouts,
      COALESCE(SUM((
        SELECT SUM(CAST(json_extract(item.value, '$.reps') AS INTEGER))
        FROM json_each(se.sets_json) item
        WHERE json_extract(item.value, '$.completed') = 1
      )), 0) AS volume
    FROM session_exercises se
    JOIN workout_sessions s ON s.id = se.session_id AND s.user_id = ?
    LEFT JOIN exercises e ON e.name = se.exercise_name
    GROUP BY 1
    ORDER BY volume DESC, category
  `).all(userId);
}

const adminExerciseSelect = `
  SELECT id,
    name,
    target_muscle_group AS targetMuscleGroup,
    CASE
      WHEN lower(equipment) LIKE '%dumbbell%' THEN 'Dumbbells'
      WHEN lower(equipment) LIKE '%barbell%' THEN 'Barbell'
      WHEN lower(equipment) LIKE '%machine%' OR lower(equipment) LIKE '%treadmill%' THEN 'Machine'
      ELSE 'Bodyweight'
    END AS equipment,
    CASE lower(level)
      WHEN 'beginner' THEN 'Beginner'
      WHEN 'intermediate' THEN 'Intermediate'
      WHEN 'advanced' THEN 'Advanced'
      ELSE 'Beginner'
    END AS difficulty,
    media_url AS mediaUrl,
    instruction AS formCues
  FROM exercises
  WHERE owner_id IS NULL
`;

export function listAdminExercises() {
  return database.prepare(`${adminExerciseSelect} ORDER BY name COLLATE NOCASE`).all();
}

export function getAdminExercise(exerciseId) {
  return database.prepare(`${adminExerciseSelect} AND id = ?`).get(exerciseId);
}

export function listAdminWorkoutPlanTemplates() {
  return database.prepare(`
    SELECT id, name, description, plan_json AS planJson
    FROM admin_workout_plan_templates
    ORDER BY name COLLATE NOCASE
  `).all().map((template) => {
    const plan = JSON.parse(template.planJson);
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      goal: plan.profile.goal,
      days: plan.profile.days,
      experience: plan.profile.experience,
    };
  });
}

function currentUtcWeekStart(currentDate = new Date()) {
  const monday = new Date(Date.UTC(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
    currentDate.getUTCDate(),
  ));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday;
}

function utcDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function getClientWeekDay(startedAt, currentDate) {
  const startTime = Date.parse(startedAt);
  if (Number.isNaN(startTime)) return 'Week 1 · Day 1';
  const elapsedDays = Math.max(0, Math.floor((currentDate.getTime() - startTime) / (24 * 60 * 60 * 1000)));
  return `Week ${Math.floor(elapsedDays / 7) + 1} · Day ${(elapsedDays % 7) + 1}`;
}

/**
 * `people` maps user id -> { name, email, isAdmin }. Accounts live in MongoDB; SQLite keeps only id
 * link rows, so names and emails come from there. Admins are not listed as clients.
 */
export function listAdminClients(people = new Map()) {
  const rows = database.prepare(`
    SELECT u.id,
      a.template_id AS templateId,
      t.name AS templateName,
      COALESCE(a.assigned_at, p.updated_at) AS planStartedAt,
      p.plan_json AS planJson,
      MAX(s.date) AS lastActive
    FROM users u
    LEFT JOIN user_plan_assignments a ON a.user_id = u.id
    LEFT JOIN admin_workout_plan_templates t ON t.id = a.template_id
    LEFT JOIN user_generated_workout_plans p ON p.user_id = u.id
    LEFT JOIN workout_sessions s ON s.user_id = u.id
    GROUP BY u.id
  `).all()
    .filter((row) => people.has(row.id) && !people.get(row.id).isAdmin)
    .map((row) => ({ ...row, name: people.get(row.id).name, email: people.get(row.id).email }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const currentDate = new Date();
  const weekStart = currentUtcWeekStart(currentDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const weekStartKey = utcDateKey(weekStart);
  const weekEndKey = utcDateKey(weekEnd);
  const workoutDatesByUser = new Map();
  for (const workout of database.prepare(`
    SELECT user_id AS userId, date(date) AS workoutDate
    FROM workout_sessions
    WHERE date(date) >= ? AND date(date) < ?
  `).all(weekStartKey, weekEndKey)) {
    if (!workoutDatesByUser.has(workout.userId)) workoutDatesByUser.set(workout.userId, new Set());
    workoutDatesByUser.get(workout.userId).add(workout.workoutDate);
  }

  return rows.map((row) => {
    const plan = row.planJson ? JSON.parse(row.planJson) : null;
    const sessions = Array.isArray(plan?.sessions) ? plan.sessions : [];
    const completedDates = workoutDatesByUser.get(row.id) || new Set();
    const scheduledDays = sessions.map((session) => session.day);
    const completedThisWeek = scheduledDays.reduce((count, day) => {
      const dayIndex = weekdays.indexOf(day);
      if (dayIndex < 0) return count;
      const scheduledDate = new Date(weekStart);
      scheduledDate.setUTCDate(scheduledDate.getUTCDate() + dayIndex);
      return count + Number(completedDates.has(utcDateKey(scheduledDate)));
    }, 0);
    const hasPlan = sessions.length > 0;
    const lastActiveTime = row.lastActive ? Date.parse(row.lastActive) : Number.NaN;
    const isActive = !Number.isNaN(lastActiveTime)
      && currentDate.getTime() - lastActiveTime <= 30 * 24 * 60 * 60 * 1000;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      assignedPlanId: row.templateId || plan?.templateId || null,
      assignedPlan: row.templateName
        || plan?.templateName
        || (hasPlan ? `${plan.profile?.goal || 'Personalized'} plan` : null),
      hasPlan,
      currentWeekDay: hasPlan ? getClientWeekDay(row.planStartedAt, currentDate) : null,
      lastActive: row.lastActive,
      status: isActive ? 'Active' : 'Inactive',
      scheduledThisWeek: sessions.length,
      completedThisWeek,
      completionRate: sessions.length ? Math.round((completedThisWeek / sessions.length) * 100) : 0,
    };
  });
}

export function getAdminOverview(people = new Map()) {
  const clients = listAdminClients(people);
  const assignedClients = clients.filter((client) => client.hasPlan);
  const weeklyScheduled = assignedClients.reduce((total, client) => total + client.scheduledThisWeek, 0);
  const weeklyCompleted = assignedClients.reduce((total, client) => total + client.completedThisWeek, 0);
  const activeClients = assignedClients.filter((client) => client.status === 'Active').length;
  const totals = database.prepare(`
    SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM workout_sessions) AS workouts,
      (SELECT COUNT(*) FROM exercises) AS exercises,
      (SELECT COUNT(*) FROM workout_sessions WHERE date >= date('now', '-6 days')) AS workoutsLast7Days,
      (SELECT COUNT(*) FROM exercises WHERE owner_id IS NULL) AS totalExercises,
      (SELECT COUNT(*) FROM admin_workout_plan_templates) AS totalWorkoutPlans
  `).get();
  return {
    ...totals,
    activeClients,
    assignedClients: assignedClients.length,
    weeklyScheduled,
    weeklyCompleted,
    weeklyCompletionRate: weeklyScheduled ? Math.round((weeklyCompleted / weeklyScheduled) * 100) : 0,
  };
}

export function assignAdminWorkoutPlan(userId, templateId, adminUserId) {
  const template = database.prepare(`
    SELECT id, name, plan_json AS planJson
    FROM admin_workout_plan_templates
    WHERE id = ?
  `).get(templateId);
  if (!template) return { error: 'Workout plan template not found.' };

  const user = database.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  if (!user) return { error: 'Client not found.' };

  const plan = JSON.parse(template.planJson);
  plan.generatedAt = new Date().toISOString();
  plan.templateId = template.id;
  plan.templateName = template.name;
  for (const session of plan.sessions) {
    for (const exercise of [...session.warmup, ...session.exercises, ...session.cooldown]) {
      exercise.completed = false;
    }
  }

  const assign = database.transaction(() => {
    database.prepare(`
      INSERT INTO user_fitness_profiles (user_id, goal, days, experience, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        goal = excluded.goal,
        days = excluded.days,
        experience = excluded.experience,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, plan.profile.goal, plan.profile.days, plan.profile.experience);
    database.prepare(`
      INSERT INTO user_generated_workout_plans (user_id, plan_json, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        plan_json = excluded.plan_json,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, JSON.stringify(plan));
    database.prepare(`
      INSERT INTO user_plan_assignments (user_id, template_id, assigned_by, assigned_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        template_id = excluded.template_id,
        assigned_by = excluded.assigned_by,
        assigned_at = CURRENT_TIMESTAMP
    `).run(userId, template.id, adminUserId);
  });
  assign();
  return { assigned: true };
}

export function getAdminClientProgress(userId, people = new Map()) {
  const client = listAdminClients(people).find((item) => item.id === userId);
  if (!client) return null;
  return {
    client,
    workouts: listWorkouts(userId).slice(0, 10),
  };
}
