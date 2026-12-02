# Form — Fitness & Workout Tracker

A fitness platform built with React + Vite + Tailwind on the front end and Node + Express + Sequelize + PostgreSQL on the back end. Exercise data comes from [ExerciseAPI.dev](https://exerciseapi.dev). The API key stays on the server.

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
- PostgreSQL 14 or newer (see [docs/DATABASE.md](docs/DATABASE.md))

## Run locally

Set up PostgreSQL and the backend first: [docs/DATABASE.md](docs/DATABASE.md). In short:

```sh
npm ci
npm --prefix backend ci
npm --prefix frontend ci
cp backend/.env.example backend/.env    # then set DATABASE_URL, EXERCISEAPI_KEY, ADMIN_EMAILS
cp frontend/.env.example frontend/.env  # VITE_API_URL: where the API runs
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npm run dev
```

Open http://localhost:5173. The frontend calls the API at http://localhost:3001 (`VITE_API_URL`). Use `localhost`, not
`127.0.0.1`: the sign-in cookie is not sent between the two.

To move data from the earlier SQLite + MongoDB version, follow "Moving data" in [docs/DATABASE.md](docs/DATABASE.md) instead of
seeding.

### Admin portal

The administrator portal is a separate website from the workout tracker. To grant admin access, set `ADMIN_EMAILS` in `backend/.env` to a comma-separated list of existing account emails, then run:

```sh
npm run dev:admin
```

This starts the API and the admin site at `http://localhost:5174`. Only admins can open it: accounts listed in `ADMIN_EMAILS`, or members another admin made an admin from the portal.

The admin portal manages the shared exercise catalog, assigns reusable workout-plan templates to clients, and shows each client's logged workouts and completion progress. A client is active when they have logged a workout in the last 30 days; weekly completion is completed scheduled sessions divided by scheduled sessions for clients with assigned plans.

The portal has Overview (analytics), Members (add, view, edit, disable, delete), Feedback, Announcements, Exercises, Audit
log, and System tabs.

### Production-style run

```sh
VITE_API_URL= npm run build          # empty: the API is on the same domain as the pages
VITE_API_URL= npm run build:admin
NODE_ENV=production npm start
```

`npm start` runs only the API. Serve `frontend/dist/` (tracker) and `frontend/dist/admin/` (admin portal, at `/admin/`) with a web server that
sends unknown paths to `index.html` and forwards `/api` to the backend, all on **one domain** over HTTPS. The sign-in cookie is
`Secure` in production.

## Checks

```sh
npm test                       # all tests, backend then frontend (needs TEST_DATABASE_URL)
npm --prefix backend test      # API, admin, notification, and import tests
npm --prefix frontend test     # plan generator, stats, and workout session logic
npm run lint
npm run build
```

The backend tests create their own throwaway databases on the `TEST_DATABASE_URL` server and drop them afterwards.

## API

Every endpoint is listed in [docs/API.md](docs/API.md).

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

- `frontend/src/pages/` contains the screens. File names match the original ownership: `HomeDashboard`, `FitnessGoalSelection`, `WorkoutPlan`, `ExerciseLibrary`, `ActiveWorkout` (with the post-workout feedback step), `AuthScreen`, `Achievements`, `WorkoutHistory`, `ProgressAnalytics`, `WorkoutSchedule`, `ProfilePage`, and `FeedbackPage`.
- `frontend/src/routes/` contains the URLs (`AppRoutes`) and their access rules: `ProtectedRoute` for signed-in pages and `PublicOnlyRoute` for sign-in and sign-up.
- `frontend/src/contexts/` contains the session (`AuthContext`) and the signed-in user's data and actions (`AppContext`).
- `frontend/src/services/` contains the API client (`api.js`) and the ExerciseAPI.dev requests and cache.
- `frontend/src/components/` contains the shared UI kit, charts, and app shell (sidebar, top bar, and mobile tab bar). `frontend/src/component/` contains search, notifications, and icons.
- `frontend/src/lib/` contains pure logic with tests: stats, the workout-session state, formatting, and theme.
- `frontend/admin/` contains the standalone admin portal (one file per tab).
- `backend/src/` contains the API in layers: `routes/` → `middleware/` and `validators/` → `controllers/` → `services/` → `models/`.
  Business logic is in the services. `backend/migrations/` and `backend/seeds/` define the database, and `backend/scripts/` holds the
  backup and import scripts for the old databases.
