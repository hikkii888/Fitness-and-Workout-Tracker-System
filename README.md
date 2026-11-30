# Form — Fitness & Workout Tracker

A fitness platform built with React + Vite + Tailwind on the front end and Node + Express + SQLite on the back end. Exercise data comes from [ExerciseAPI.dev](https://exerciseapi.dev). The API key stays on the server.

## Features

- **Accounts**: sign up (`/signup`), sign in (`/login`), and sign out. Passwords are hashed with salted scrypt, sessions use an HttpOnly cookie, and failed logins are rate-limited. Each account's data is separate.
- **Dashboard**: greeting, today's summary, weekly activity chart, totals, streak, weekly goal ring (sessions and active minutes), recent workouts, this week's plan, and a quick-start button.
- **Workout logger**:
  - Start from your plan, repeat a past workout, or start empty.
  - Pause and resume the timer.
  - Log weight, reps, or time for each set. Add or remove sets and exercises, and reorder exercises.
  - Shows last time's numbers. The weight you enter is copied down to the remaining empty sets.
  - A rest timer starts automatically when you tick a set (−15 s / +15 s / skip, with a beep).
  - The workout survives a page refresh.
  - The finish summary shows new personal records and asks for difficulty, pain, and notes.
- **Exercise library**:
  - ExerciseAPI.dev search with filters for muscle, category, equipment, difficulty, and video.
  - Detail pages with video demos, instructions, tips, common mistakes, and variations.
  - Favorites, add to your plan list, add to the current workout, and private custom exercises.
- **Personalized plan**:
  - Goal (Build Strength, Build Muscle, Lose Weight, Improve Fitness, Get Abs, Stay Active), days per week, and experience.
  - Training split: Recommended, Full Body, Upper/Lower, or Push/Pull/Legs.
  - Each session has a warm-up, main work, and cool-down. You can replace, add, or remove exercises.
- **Schedule**: week view that matches planned sessions against the workouts you actually logged.
- **Progress**:
  - Weekly (12 weeks) and monthly (6 months) charts for workouts, minutes, sets, or volume.
  - Consistency heatmap, goal-completion rates, and streaks.
  - Per-exercise progression (top weight, estimated 1RM, volume, reps, time) and personal records.
  - Body-weight trend and training balance.
- **Muscle map**:
  - A front and back body diagram on Progress shades the muscles you trained in the last 7 or 30 days, by completed sets.
  - "Train by muscle" on the Workout page: tap up to 4 muscles and the app builds a workout from ExerciseAPI.dev at your level.
- **Supersets and circuits**: link exercises with "Superset with next" (3 or more linked exercises form a circuit). No rest between linked exercises; the rest timer starts after the last one. Routines keep the links.
- **Effort and notes**: optional effort rating per set (RPE 6–10, where 10 means no reps left) and a note per exercise. Both show in History and the CSV export.
- **Body measurements**: waist, chest, hips, arm, thigh, neck, and body fat %. Stored in cm and shown in inches when you use pounds. Logged in Profile, with a trend chart on Progress.
- **Saved routines, "next time" suggestions, Tools, and export**:
  - Reusable workout templates.
  - Weight and rep targets based on your last sessions (progressive overload).
  - One-rep-max and plate calculators.
  - A JSON backup and a CSV of every set.
- **History**: grouped list with search and month filter. The detail view shows every set. You can edit everything (date, duration, notes, sets), delete, repeat, and compare two workouts.
- **Profile & settings**:
  - photo, name, email, age, gender, phone, and address;
  - height, target weight, weekly minutes goal, and a body-weight log;
  - kg/lb, light/dark/system theme, change password, sign out, and delete account.
- **Admin portal**: a separate site (see below) showing platform totals to accounts listed in `ADMIN_EMAILS`.
- **Achievements**: 12 badges calculated from your real history.

## Requirements

- Node.js 22.13 or newer (the `--env-file-if-exists` flag is used)
- npm

## Run locally

```sh
npm ci
cp .env.example .env    # then set EXERCISEAPI_KEY and MONGODB_URI (see docs/MONGODB.md)
npm run dev
```

Open http://localhost:5173. The API runs on http://127.0.0.1:3001, and Vite proxies `/api` to it.

**First run after upgrading:** create an account. The **first account created** on a database takes over the workouts, goal, generated plan, favorites, and saved exercises from the earlier single-user version. Later accounts start empty. Databases created by the earlier upgrade build are converted automatically on start-up. Existing accounts keep working, but everyone signs in once more.

The SQLite file is `data/fitness.sqlite` (ignored by Git). To use another file:

```sh
DATABASE_PATH=/path/to/fitness.sqlite npm run api
```

### Admin portal

The administrator portal is a separate website from the workout tracker. To grant admin access, set `ADMIN_EMAILS` to a comma-separated list of existing account emails:

```sh
ADMIN_EMAILS=admin@example.com npm run dev:admin
```

This starts the API and the admin site at `http://localhost:5174`. Only admins can open it: accounts listed in `ADMIN_EMAILS`, or members another admin made an admin from the portal.

The admin portal manages the shared exercise catalog, assigns reusable workout-plan templates to clients, and shows each client's logged workouts and completion progress. A client is active when they have logged a workout in the last 30 days; weekly completion is completed scheduled sessions divided by scheduled sessions for clients with assigned plans.

The portal has Overview (analytics), Members (add, view, edit, disable, delete), Feedback, Announcements, Exercises, Audit
log, and System tabs.

**Databases:** accounts, sign-in sessions, feedback, announcements, the audit log, usage events, and app settings are stored
in **MongoDB** (required: set `MONGODB_URI` in `.env`). Workouts, plans, routines and other training data stay in SQLite.
Existing SQLite accounts move to MongoDB automatically on the first start, after a backup. See
**[docs/MONGODB.md](docs/MONGODB.md)** for Atlas or local setup.

### Production-style run

```sh
npm run build
npm run build:admin
npm start
```

The tracker is served at `/` and the admin portal at `/admin/`, on `PORT` (default 3001).

## Checks

```sh
npm test       # team API tests + upgrade/migration tests + plan generator + stats + workout session
npm run lint
npm run build
```

## Database changes (additive only)

The team's account tables (`users`, `auth_sessions`, `user_favorite_exercises`, `user_plan_exercises`, `user_fitness_profiles`, `user_generated_workout_plans`) are unchanged. Startup migrations only **add**:

| Change | Purpose |
|---|---|
| `users` (new columns) | Preferences: `units`, `theme`, `weekly_minutes_goal`, `height_cm`, `target_weight_kg` |
| `user_fitness_profiles.split` | Chosen training split |
| `body_weights` | Body-weight log per user |
| `workout_sessions.notes` | Workout notes |
| `session_exercises.exercise_id`, `session_exercises.category` | Links logged exercises to the catalog |
| `exercises.muscle` | Target-muscle label |
| `session_exercises.muscles` | Muscles each logged exercise trained (for the muscle map) |
| `session_exercises.notes`, `session_exercises.superset_group` | Per-exercise notes and superset links (RPE lives inside the sets JSON) |
| `body_measurements` | Waist, chest, hips, arm, thigh, neck (cm), and body fat % per date |
| `user_routines` | Saved routines |
| `exercise_api_cache` | Shared server-side cache of ExerciseAPI.dev responses |

Logged sets are still stored as JSON in `session_exercises.sets_json`. Each set now may also include `weight` (always kg) and `durationSeconds`. Older rows without these fields still work.

The original `fitness_profile`, `generated_workout_plan`, `favorite_exercises`, and `plan_exercises` tables are left in place. They are no longer written to.

Databases created by the earlier upgrade build are converted on start-up:

- Missing account columns are added to `users`.
- Rows from `user_favorites` and `user_workout_plans` are copied into the team's tables.
- Old-format sessions are cleared.
- Passwords stored in the old format still work and are converted to the current format on the next sign-in.

## API

Every endpoint except `/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, and `/api/auth/logout` requires a signed-in session. State-changing requests must send JSON; form-encoded bodies are rejected as a CSRF guard.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` / `/api/auth/login` / `/api/auth/logout` | Create account / sign in / sign out |
| `GET` | `/api/auth/me` | Current user (`{ user: null }` when signed out) |
| `PATCH` | `/api/auth/profile` | Update name, email, photo, age, gender, phone, address, and preferences |
| `PATCH` | `/api/auth/password` | Change password (signs out other sessions) |
| `DELETE` | `/api/auth/account` | Delete the account (needs password) |
| `GET` | `/api/admin/overview` | Platform totals (admins only) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/admin/users`, `/api/admin/users/:id` | Members CRUD (MongoDB): search / create / edit name, email, disabled, admin / delete |
| `POST` | `/api/admin/users/:id/reset-password` | Set a one-time temporary password |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/exercises[/:exerciseId]` | Manage the shared exercise catalog |
| `GET` | `/api/admin/plans` | List reusable workout-plan templates |
| `GET` | `/api/admin/clients` | List clients and assigned-plan summaries |
| `GET` | `/api/admin/clients/:id/progress` | A client's logged workouts and completion progress |
| `PUT` | `/api/admin/clients/:id/plan` | Assign a workout-plan template to a client |
| `GET` / `DELETE` | `/api/admin/custom-exercises[/:id]` | Review / delete members' custom exercises |
| `GET` | `/api/admin/analytics`, `/api/admin/status`, `/api/admin/api-usage` | Charts, MongoDB status, ExerciseAPI usage |
| `DELETE` | `/api/admin/api-cache` | Clear the shared ExerciseAPI cache |
| `GET` / `PUT` | `/api/admin/settings` | App settings (MongoDB) |
| `GET` | `/api/admin/audit` | Audit log (MongoDB) |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/announcements[/:id]` | Manage announcements (MongoDB) |
| `GET` / `PATCH` | `/api/admin/feedback[/:id]` | Member feedback, status, reply (MongoDB) |
| `GET` | `/api/announcements` | Live announcements for members |
| `GET` / `POST` | `/api/feedback` | A member's own feedback / send feedback |
| `GET` | `/api/settings` | Public settings (sign-ups and feedback on/off) |
| `GET` | `/api/search?q=` | Search exercises, workouts, and plan sessions |
| `GET` | `/api/notifications` | Notifications, unread count, and reminder preferences |
| `PUT` | `/api/notifications/preferences` | Save reminder times, hydration nudges, time zone |
| `POST` / `PATCH` | `/api/notifications/read-all`, `/api/notifications/:id/read` | Mark notifications read |
| `GET` / `PUT` / `DELETE` | `/api/body-weights`, `/api/body-weights/:date` | Body-weight log |
| `GET` / `PUT` | `/api/fitness-goal` | Goal, days, experience, split |
| `GET` / `PUT` | `/api/workout-plan` | Generated weekly plan |
| `GET` / `POST` | `/api/exercises` | Catalog (shared + your custom) / create a custom exercise |
| `GET` / `PUT` / `DELETE` | `/api/exercises/:id` | Read / edit / delete your custom exercise |
| `GET` / `PUT` / `DELETE` | `/api/favorites`, `/api/favorites/:id` | Favorites |
| `POST` | `/api/favorites/external-exercises` | Favorite an ExerciseAPI.dev exercise |
| `GET` / `PUT` / `DELETE` | `/api/plan/exercises`, `/api/plan/exercises/:id` | Saved-exercise list |
| `POST` | `/api/plan/external-exercises` | Save an ExerciseAPI.dev exercise to the list |
| `GET` / `POST` | `/api/workouts` | List / save workouts (sets: `completed`, `reps`, `weight` kg, `durationSeconds`) |
| `GET` / `PUT` / `DELETE` | `/api/workouts/:id` | Read / edit (incl. sets) / delete |
| `GET` | `/api/progress`, `/api/progress/balance` | Weekly totals, category balance |
| `GET` / `PUT` / `DELETE` | `/api/body-measurements`, `/api/body-measurements/:date` | Body measurements |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/routines`, `/api/routines/:id` | Saved routines |
| `GET` | `/api/export` | Download all of the signed-in account's data (JSON) |
| `GET` | `/api/exercise-api/{status,exercises,exercises/:id,categories,muscles,equipment}` | ExerciseAPI.dev proxy (allow-listed query params) |

## ExerciseAPI.dev notes

- The free tier allows about 100 requests per day and 20 results per request. The browser caches catalog responses for 24 hours and falls back to cached data when a request fails.
- The API returns image *paths*, but no public image host is documented. Catalog cards therefore show a placeholder unless an image loads. Video demos (when provided) play normally.
- Exercise names, instructions, and muscles come from ExerciseAPI.dev. Sets, reps, and rest are app recommendations.

## Team contributions

| Contributor | Responsibilities |
|---|---|
| dvd | Backend and integration; home dashboard and fitness goal selection |
| Ker | Landing page, personalized workout plan, and exercise library |
| Vinz | Sign-up and login screens; workout logging, active workout, and feedback |
| Shann | Achievements and workout history |
| Jeff | Exercise API integration and backend services |

## Source structure

- `src/pages/` contains the screens. File names match the original ownership: `HomeDashboard`, `FitnessGoalSelection`, `WorkoutPlan`, `ExerciseLibrary`, `ActiveWorkout` (with the post-workout feedback step), `AuthScreen`, `Achievements`, `WorkoutHistory`, `ProgressAnalytics`, `WorkoutSchedule`, `ProfilePage`, and `FeedbackPage`.
- `src/components/` contains the shared UI kit, charts, and app shell (sidebar, top bar, and mobile tab bar).
- `src/lib/` contains pure logic with tests: stats, the workout-session state, formatting, and theme.
- `src/App.js` coordinates routing (`react-router-dom`) and app state.
- `admin/` contains the standalone admin portal (one file per tab).
- `server/` contains the Express API, authentication, and SQLite persistence; `server/admin.js` holds the admin API and `server/mongo.js` the MongoDB connection.
