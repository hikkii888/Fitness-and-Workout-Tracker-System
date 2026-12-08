# Form — Fitness & Workout Tracker

Plan workouts, log every set, and follow your progress. Includes a separate admin portal.

| Part | Built with |
|---|---|
| Frontend | React, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express, Sequelize |
| Database | PostgreSQL |
| Exercise data | [ExerciseAPI.dev](https://exerciseapi.dev) (the API key stays on the server) |

**Contents:** [Features](#features) · [Quick start](#quick-start) · [Codespaces](#github-codespaces) · [Admin portal](#admin-portal) · [Commands](#commands) ·
[Project structure](#project-structure) · [Production](#production) · [Team](#team)

## Features

**Training**

- **Dashboard:** today's summary, weekly activity, streak, weekly goals, and quick start.
- **Workout logger:** sets, reps, weight or time, rest timer, supersets and circuits, effort rating (RPE), and notes. A workout in progress survives a page refresh.
- **Personalized plan:** weekly sessions with warm-up, main work, and cool-down, built from your goal, training days, and experience.
- **Train by muscle:** tap up to 4 muscles on the body map to build a workout.
- **Routines and schedule:** reusable workouts, a week view, 30-day challenges, and calendar export with reminders.
- **Exercise library:** search and filters, video demos, favorites, and your own custom exercises.

**Progress**

- **Charts:** weekly and monthly trends, consistency heatmap, muscle balance, personal records, and per-exercise progression.
- **History:** search, edit, repeat, compare, and delete workouts.
- **Body tracking:** weight and measurements, in kg/cm or lb/inches.
- **Tools and achievements:** one-rep-max and plate calculators, next-time weight suggestions, and 12 badges.

**Account**

- Profile and photo, light/dark/system theme, search, notifications, and feedback to the team.
- JSON backup and CSV export of every set.
- Salted scrypt password hashes, HttpOnly session cookies, and rate-limited sign-in.

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer and PostgreSQL 14 or newer. To install PostgreSQL, see
[docs/DATABASE.md](docs/DATABASE.md).

1. **Create the database**

   ```sh
   createdb fitness_tracker
   ```

2. **Install the packages**

   ```sh
   npm ci
   npm --prefix backend ci
   npm --prefix frontend ci
   ```

3. **Create the settings files**

   ```sh
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```

   | File | Setting | What it is |
   |---|---|---|
   | `backend/.env` | `DATABASE_URL` | PostgreSQL connection (required) |
   | `backend/.env` | `EXERCISEAPI_KEY` | ExerciseAPI.dev key, for the exercise library and plans |
   | `backend/.env` | `ADMIN_EMAILS` | Accounts that can open the admin portal |
   | `backend/.env` | `TEST_DATABASE_URL` | PostgreSQL server for the backend tests |
   | `frontend/.env` | `VITE_API_URL` | Where the API runs |

   Never commit `.env` files. The `.env.example` files describe every setting.

4. **Create the tables and starter data**

   ```sh
   npm --prefix backend run db:migrate
   npm --prefix backend run db:seed
   ```

   Moving from the earlier SQLite + MongoDB version? Skip `db:seed` and follow
   [Moving data](docs/DATABASE.md#moving-data-from-sqlite-and-mongodb) instead.

5. **Start the app**

   ```sh
   npm run dev
   ```

   Open http://localhost:5173. The API runs on http://localhost:3001.

> Use `localhost`, not `127.0.0.1`. Otherwise the sign-in cookie is not sent.

## GitHub Codespaces

1. Optional, once: at [github.com/settings/codespaces](https://github.com/settings/codespaces), add the secrets
   `EXERCISEAPI_KEY` and `ADMIN_EMAILS` and give them access to this repository.
2. **Code → Codespaces → Create codespace on main.**
3. First time only, in the Codespace terminal: start PostgreSQL, write the settings files, install, and create the
   tables and starter data. `VITE_API_URL` stays empty so the app sends API calls through its own address.

   ```sh
   docker run -d --name fitness-db --restart unless-stopped -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=fitness_tracker -p 5432:5432 postgres:17
   printf 'DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fitness_tracker\nPORT=3001\n' > backend/.env
   echo 'VITE_API_URL=' > frontend/.env
   npm ci && npm --prefix backend ci && npm --prefix frontend ci
   npm --prefix backend run db:migrate && npm --prefix backend run db:seed
   ```

   If `node -v` shows a version below 22, run `nvm install 22` first.
4. Start everything: `npm run dev:all`. Open the app from the **Ports** tab (port 5173); the admin portal is port 5174.

After the Codespace restarts, run `docker start fitness-db` and then `npm run dev:all`.

## Admin portal

```sh
npm run dev:admin
```

Open http://localhost:5174. This command also starts the API, so stop `npm run dev` first.

Only admins can sign in: accounts listed in `ADMIN_EMAILS`, or members another admin made an admin.

| Tab | Use it to |
|---|---|
| Overview | See totals, growth, and activity |
| Members | Add, edit, disable, or delete members |
| Clients & plans | Assign plan templates and follow completion |
| Catalog | Manage the shared exercises |
| Feedback | Read and answer member feedback |
| Announcements | Post notices for all members |
| Member exercises | Review members' custom exercises |
| Audit log | See every admin action |
| System | Check the database, change settings, and see API usage |

## Commands

Run these from the repository root.

| Command | What it does |
|---|---|
| `npm run dev` | API and app |
| `npm run dev:admin` | API and admin portal |
| `npm test` | All tests (backend needs `TEST_DATABASE_URL`) |
| `npm run lint` | Lint backend and frontend |
| `npm run build` | Build the app to `frontend/dist/` |
| `npm run build:admin` | Build the admin portal to `frontend/dist/admin/` |
| `npm --prefix backend run db:migrate` | Update the database tables |

The backend tests create their own throwaway databases and drop them afterwards.

## Project structure

```text
backend/
  migrations/  seeds/    database tables and starter data
  scripts/               backup and import for the old databases
  tests/
  src/
    routes/              URLs
    middleware/          sign-in checks, security, logging, errors
    validators/          request checks
    controllers/         requests and responses
    services/            business logic
    models/              database tables
frontend/
  admin/                 admin portal, one file per tab
  src/
    routes/              URLs and access rules (ProtectedRoute, PublicOnlyRoute)
    pages/               screens
    components/          shared UI, charts, and app shell
    component/           search, notifications, and icons
    contexts/            session and app data
    services/            API client
    lib/                 logic with tests
docs/                    API and database guides
```

- [docs/API.md](docs/API.md): every endpoint
- [docs/DATABASE.md](docs/DATABASE.md): setup, tables, and data move

## Production

```sh
VITE_API_URL= npm run build          # empty: the API is on the same domain
VITE_API_URL= npm run build:admin    # run after build, which empties frontend/dist/
NODE_ENV=production npm start
```

`npm start` runs only the API. On **one HTTPS domain**, a web server must:

- serve `frontend/dist/`, and `frontend/dist/admin/` at `/admin/`;
- send unknown paths to `index.html`;
- forward `/api` to the backend.

## ExerciseAPI.dev limits

- The free tier allows about 100 requests per day and 20 results per request. The browser caches results for 24 hours and uses them when a request fails.
- No public image host is documented, so cards show a placeholder when an image does not load. Videos play normally.
- Sets, reps, and rest are the app's own recommendations.

## Team

| Contributor | Responsibilities |
|---|---|
| dvd | Backend and integration; home dashboard and fitness goal selection |
| Ker | Landing page, personalized workout plan, and exercise library |
| Vinz | Sign-up and login screens; workout logging, active workout, and feedback |
| Shann | Achievements and workout history |
| Jeff | Exercise API integration and backend services |
