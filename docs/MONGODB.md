# MongoDB setup (admin features)

Form keeps member data (accounts, workouts, plans, routines) in **SQLite**. The admin side uses **MongoDB**:

| Collection | What it stores | Used by |
|---|---|---|
| `audit_logs` | Every admin action: who, what, to whom, when | Admin → Audit log |
| `announcements` | Messages shown on members' dashboards, with start/end times | Admin → Announcements, member dashboard |
| `feedback` | Bug reports and ideas from members, status, admin reply | Member → Send feedback, Admin → Feedback |
| `events` | Usage events: `signup`, `login`, `workout_saved`, `challenge_started`, `feedback_sent` | Admin → Overview |
| `api_usage` | ExerciseAPI.dev requests per day (cache hit / miss / stale / error) | Admin → System |
| `settings` | One document (`_id: "app"`): sign-ups on/off, feedback on/off, sign-in lock-out limits | Admin → System |

MongoDB is optional. Without it the app runs normally; the admin sections above show "MongoDB is not set up yet" and the
settings use their defaults. Members, custom exercises, and the overview charts that come from SQLite still work.

The server creates the collections and indexes on start-up. You don't need to create anything by hand.

## What you need

Two values in `.env`:

```sh
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=form_admin      # optional, this is the default
```

Pick **one** way to get a `MONGODB_URI`:

### Option 1: MongoDB Atlas (free, recommended for a team)

1. Sign up at https://www.mongodb.com/cloud/atlas/register and create a free **M0** cluster.
2. **Database Access** → *Add New Database User*. Choose a username and a strong password, role *Read and write to any database*.
3. **Network Access** → *Add IP Address*. Add your current IP (or `0.0.0.0/0` only for a short class demo; it allows any IP).
4. **Database** → *Connect* → *Drivers* → Node.js. Copy the connection string, replace `<password>` with the user's password
   (URL-encode special characters such as `@` → `%40`), and put it in `.env` as `MONGODB_URI`.

Everyone on the team can use the same cluster; each person puts the URI in their own `.env` (never commit it).

### Option 2: MongoDB on your computer

- **Docker:** `docker run -d --name form-mongo -p 27017:27017 mongo:7`
- **Homebrew (macOS):** `brew tap mongodb/brew && brew install mongodb-community && brew services start mongodb-community`

Then:

```sh
MONGODB_URI=mongodb://127.0.0.1:27017
```

## Check that it works

1. Restart the server (`npm run dev` or `npm run dev:admin`). The API log prints
   `MongoDB connected (database "form_admin").` If it prints `MongoDB connection failed: …`, fix the URI and restart.
2. `curl http://127.0.0.1:3001/api/health` shows `"mongodb":"connected"`.
3. Open the admin portal → **System**. "MongoDB connection" shows *Connected* and the collection counts.

## Admin features at a glance

- **Members:** search, view a member's goal and recent workouts, disable/enable, make admin, reset password (a one-time
  temporary password is shown), delete. Admins listed in `ADMIN_EMAILS` can't be demoted in the app, and you can't disable,
  demote, or delete yourself. Disabled members are signed out immediately and can't sign in.
- **Feedback:** members send from the account menu → *Send feedback*. Admins filter by status, reply, and mark done; the member
  sees the reply on their Feedback page.
- **Announcements:** info / good news / warning banners with optional start and end times. Members can dismiss them.
- **Exercises:** review and delete custom exercises members created.
- **Audit log:** every action above, filterable, with "Load older".
- **System:** MongoDB status, app settings, ExerciseAPI.dev usage per day, and a button to clear the shared API cache.

Deleting a member (by an admin or by the member) also removes their feedback and usage events from MongoDB.

## Tests

`npm test` runs the admin tests against a throwaway MongoDB from the `mongodb-memory-server` dev dependency. The first run
downloads the official `mongod` binary (about 100 MB) to `~/.cache/mongodb-binaries`; later runs reuse it.
