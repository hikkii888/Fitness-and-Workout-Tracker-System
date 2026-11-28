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

  CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    level TEXT NOT NULL,
    sets INTEGER NOT NULL CHECK (sets > 0),
    reps TEXT NOT NULL,
    instruction TEXT NOT NULL,
    equipment TEXT NOT NULL DEFAULT 'No equipment'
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
`);

if (!database.pragma('table_info(exercises)').some((column) => column.name === 'owner_id')) {
  database.exec('ALTER TABLE exercises ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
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
  ['squat', 'Bodyweight Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Keep your chest lifted and knees tracking over your toes.'],
  ['push-up', 'Incline Push-up', 'Upper body', 'Beginner', 3, '8 reps', 'Keep your body in a straight line as you lower your chest toward the bench.'],
  ['bridge', 'Glute Bridge', 'Lower body', 'Beginner', 3, '12 reps', 'Press through your heels and squeeze your glutes at the top.'],
  ['bird-dog', 'Bird Dog', 'Core', 'Beginner', 2, '10 / side', 'Reach opposite arm and leg long while keeping your hips level.'],
  ['lunge', 'Reverse Lunge', 'Lower body', 'Intermediate', 3, '8 / side', 'Step back softly and keep your front knee stacked over your ankle.'],
  ['row', 'Dumbbell Row', 'Upper body', 'Beginner', 3, '10 / side', 'Pull your elbow toward your hip without rounding your back.'],
  ['plank', 'Plank Hold', 'Core', 'Intermediate', 3, '30 sec', 'Brace your core and keep a long, steady line from head to heels.'],
  ['dead-bug', 'Dead Bug', 'Core', 'Beginner', 3, '8 / side', 'Keep your lower back gently pressed down as you extend opposite limbs.'],
  ['calf-raise', 'Calf Raise', 'Lower body', 'Beginner', 3, '12 reps', 'Rise onto the balls of your feet, pause, and lower with control.'],
  ['wall-push-up', 'Wall Push-up', 'Upper body', 'Beginner', 3, '10 reps', 'Keep your body straight and bring your chest toward the wall.'],
  ['shoulder-press', 'Dumbbell Shoulder Press', 'Upper body', 'Intermediate', 3, '8 reps', 'Press overhead without arching your lower back.'],
  ['step-up', 'Step-up', 'Lower body', 'Beginner', 3, '8 / side', 'Plant your whole foot on a stable step and drive through your front heel.'],
  ['side-plank', 'Side Plank', 'Core', 'Intermediate', 2, '20 sec / side', 'Keep your hips lifted and your body in a straight line.'],
  ['march', 'March in Place', 'Cardio', 'Beginner', 3, '30 sec', 'Stand tall and alternate lifting your knees at a comfortable pace.'],
  ['hinge', 'Hip Hinge', 'Lower body', 'Beginner', 3, '10 reps', 'Push your hips back while keeping your spine long and knees soft.'],
];

const insertExercise = database.prepare(`
  INSERT OR IGNORE INTO exercises (id, name, category, level, sets, reps, instruction)
  VALUES (?, ?, ?, ?, ?, ?, ?)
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
