# PostgreSQL database

PostgreSQL is the only application database. It replaces SQLite (training data) and MongoDB (accounts, sessions, admin data).
The backend uses [Sequelize](https://sequelize.org) models (`backend/src/models`) and migrations (`backend/migrations`).

## Set up

macOS with Homebrew:

```sh
brew install postgresql@17
export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"
brew services start postgresql@17      # starts now and at login
createdb fitness_tracker
```

Windows or Linux: install PostgreSQL 14 or newer from https://www.postgresql.org/download/, then create a database named
`fitness_tracker` with `createdb` or pgAdmin.

Then, in `backend/`:

```sh
npm ci
cp .env.example .env     # set DATABASE_URL, e.g. postgresql://user:password@localhost:5432/fitness_tracker
npm run db:migrate       # creates the tables
npm run db:seed          # 15 exercises and 4 plan templates; safe to run again
npm run dev
```

`npm run db:rollback` undoes the last migration. **The first migration creates every table, so rolling it back deletes all data.**

If PostgreSQL stops with "postmaster became multithreaded during startup" on macOS, start it once by hand:

```sh
LC_ALL=en_US.UTF-8 pg_ctl -D /opt/homebrew/var/postgresql@17 -l /opt/homebrew/var/log/postgresql@17.log start
```

## Schemas and tables

Tables are grouped in three PostgreSQL schemas. Code names both parts: `auth.user`, `public.exercise`.

| Schema | Area | Tables |
|---|---|---|
| `auth` | Accounts | `user`, `session` |
| `admin` | Admin portal | `announcement`, `feedback`, `audit_log`, `event`, `api_usage`, `setting` |
| `public` | Exercises | `exercise` (shared and custom), `user_favorite_exercise`, `user_plan_exercise`, `exercise_api_cache` |
| `public` | Plans | `user_fitness_profile`, `user_generated_workout_plan`, `admin_workout_plan_template`, `user_plan_assignment` |
| `public` | Workouts | `workout_session` → `session_exercise` → `workout_set` |
| `public` | Tracking | `body_weight`, `body_measurement`, `user_challenge`, `user_routine` |
| `public` | Notifications | `notification`, `notification_preference` |

The second migration moved and renamed the tables. Rolling it back (`npm run db:rollback`) keeps all rows. Code from before it
does not work on a migrated database, so run `npm run db:migrate` together with the matching code. Index and constraint names
keep their old wording.

- PostgreSQL decides when things happened: `created_at` is a column default, `updated_at` a trigger, and other times use
  `now()`. Dates a person picks (body-weight day, challenge start, an edited workout date) are stored as sent.
- A new workout is dated `now()` minus its duration. Plan dates (`generatedAt`) are set when the plan is saved.
- Deleting a user deletes everything the user owns (`ON DELETE CASCADE`). Audit entries and plan assignments outlive the admin
  who made them; `audit_log.admin_email` still says who it was.
- Times are stored with a time zone (UTC). Weights are stored in kg, lengths in cm.
- `session_exercise.exercise_id` has no foreign key on purpose: most logged exercises come from ExerciseAPI.dev and are not in
  the catalog.

## Moving data from SQLite and MongoDB

Run this once, with the old app stopped. The old databases are only read. Nothing in them is changed or deleted.

1. **Back up both databases.** The old `.env` (with `MONGODB_URI`, `MONGODB_DB`) stays at the repository root.

   ```sh
   cd backend
   npm install --no-save mongodb        # only the backup needs this driver
   node --env-file=../.env scripts/backup-legacy.js
   ```

   The backup goes to `data/backups/<time>/` (ignored by Git). It holds a checked copy of the SQLite file and every MongoDB
   document. It contains password hashes, so keep it private.

2. **Import it** into a migrated database that has no accounts yet:

   ```sh
   npm run db:migrate
   npm run db:import -- ../data/backups/<time>
   ```

   The import runs in one transaction. It checks row counts, accounts and password hashes, workout minutes, and set totals.
   If any check fails, the database stays as it was. Seeded exercises and templates are replaced by the ones in the backup.

3. Keep the old files and the backup until you are sure everything is there.

Everyone keeps their password. Sign-in sessions from MongoDB are kept too.

### What is not imported

These rows stay in the backup. The import prints how many it found.

| Old data | Why |
|---|---|
| `fitness_profile`, `generated_workout_plan`, `favorite_exercises`, `plan_exercises` | From the version before accounts existed; no longer read by the app |
| `user_workout_plans`, `user_favorites` rows that have a newer counterpart | The newer row is imported instead |
| SQLite `auth_sessions` | Old sessions; those users sign in again |
| `app_meta`, MongoDB `meta` and `counters` | Only linked the two old databases. User ids continue after the old counter |

The import takes one SQLite file and its matching MongoDB database. It does not merge several teammates' databases.
