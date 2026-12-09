# API

Base URL in development: `http://localhost:3001/api`. All bodies and responses are JSON.

Every endpoint except `/api/health`, `/api/settings`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, and `/api/auth/logout` requires a signed-in session. State-changing requests must send JSON; form-encoded bodies are rejected as a CSRF guard.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Server and database check (503 when PostgreSQL is down) |
| `POST` | `/api/auth/register` / `/api/auth/login` / `/api/auth/logout` | Create account / sign in / sign out |
| `GET` | `/api/auth/me` | Current user (`{ user: null }` when signed out) |
| `PATCH` | `/api/auth/profile` | Update name, email, photo, age, gender, phone, address, and preferences |
| `PATCH` | `/api/auth/password` | Change password (signs out other sessions) |
| `DELETE` | `/api/auth/account` | Delete the account (needs password) |
| `GET` | `/api/admin/overview` | Platform totals (admins only) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/admin/users`, `/api/admin/users/:id` | Members: search / create / edit name, email, disabled, admin / delete |
| `POST` | `/api/admin/users/:id/reset-password` | Set a one-time temporary password |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/exercises[/:exerciseId]` | Manage the shared exercise catalog |
| `GET` | `/api/admin/plans` | List reusable workout-plan templates |
| `GET` | `/api/admin/clients` | List clients and assigned-plan summaries |
| `GET` | `/api/admin/clients/:id/progress` | A client's logged workouts and completion progress |
| `PUT` | `/api/admin/clients/:id/plan` | Assign a workout-plan template to a client |
| `GET` / `DELETE` | `/api/admin/custom-exercises[/:id]` | Review / delete members' custom exercises |
| `GET` | `/api/admin/analytics`, `/api/admin/status`, `/api/admin/api-usage` | Charts, database status, ExerciseAPI usage |
| `DELETE` | `/api/admin/api-cache` | Clear the shared ExerciseAPI cache |
| `GET` / `PUT` | `/api/admin/settings` | App settings |
| `GET` | `/api/admin/audit` | Audit log |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/announcements[/:id]` | Manage announcements |
| `GET` / `PATCH` | `/api/admin/feedback[/:id]` | Member feedback, status, reply |
| `GET` | `/api/announcements` | Live announcements for members |
| `GET` / `POST` | `/api/feedback` | A member's own feedback / send feedback |
| `GET` | `/api/settings` | Public settings (sign-ups and feedback on/off) |
| `GET` | `/api/search?q=` | Search exercises, workouts, and plan sessions |
| `GET` | `/api/notifications` | Notifications, unread count, and reminder preferences |
| `PUT` | `/api/notifications/preferences` | Save reminder times, hydration nudges, time zone |
| `POST` / `PATCH` | `/api/notifications/read-all`, `/api/notifications/:id/read` | Mark notifications read |
| `GET` / `PUT` / `DELETE` | `/api/body-weights`, `/api/body-weights/:date` | Body-weight log |
| `GET` / `PUT` | `/api/fitness-goal` | Goal, days, experience, split, equipment (`any`, or `none` for bodyweight only) |
| `GET` / `PUT` | `/api/workout-plan` | Generated weekly plan |
| `GET` / `POST` | `/api/exercises` | Catalog (shared + your custom) / create a custom exercise |
| `GET` / `PUT` / `DELETE` | `/api/exercises/:id` | Read / edit / delete your custom exercise |
| `GET` / `PUT` / `DELETE` | `/api/favorites`, `/api/favorites/:id` | Favorites |
| `POST` | `/api/favorites/external-exercises` | Favorite an ExerciseAPI.dev exercise |
| `GET` / `PUT` / `DELETE` | `/api/plan/exercises`, `/api/plan/exercises/:id` | Saved-exercise list |
| `POST` | `/api/plan/external-exercises` | Save an ExerciseAPI.dev exercise to the list |
| `GET` / `PUT` / `DELETE` | `/api/challenge` | The active workout goal |
| `GET` / `POST` | `/api/workouts` | List / save workouts (sets: `completed`, `reps`, `weight` kg, `durationSeconds`) |
| `GET` / `PUT` / `DELETE` | `/api/workouts/:id` | Read / edit (incl. sets) / delete |
| `GET` | `/api/progress`, `/api/progress/balance` | Weekly totals, category balance |
| `GET` / `PUT` / `DELETE` | `/api/body-measurements`, `/api/body-measurements/:date` | Body measurements |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/routines`, `/api/routines/:id` | Saved routines |
| `GET` | `/api/export` | Download all of the signed-in account's data (JSON) |
| `GET` | `/api/exercise-api/{status,exercises,exercises/:id,categories,muscles,equipment}` | ExerciseAPI.dev proxy (allow-listed query params) |

## Request bodies

A body must be a JSON object with only the fields the endpoint knows. Types are not converted: `"age": "23"` is rejected.
Endpoints without input (`/auth/logout`, `/notifications/read-all`, ...) reject a body. The `date` of `POST /api/workouts` is
checked but not used: the database dates new workouts. `PUT /api/workouts/:id` can change the date afterwards.

## Errors

Errors look like `{ "error": "Message for the user." }`. The ExerciseAPI.dev proxy returns
`{ "error": { "code", "message", "hint", "docs_url", "details" } }`.

| Status | Meaning |
|---|---|
| 400 | Missing or malformed JSON, or an invalid, missing, wrongly typed or unknown field |
| 401 | Not signed in, or wrong password |
| 403 | Not allowed (not an admin, disabled account, or a feature is turned off) |
| 404 | Not found, or owned by someone else |
| 409 | Email or exercise name already used |
| 413 | Body larger than 800 kB |
| 415 | Form-encoded body (send JSON) |
| 429 | Too many sign-in attempts, or the ExerciseAPI.dev limit |
| 502 / 503 | ExerciseAPI.dev cannot be reached / has no key |

## Sessions and browsers on another origin

Signing in sets the HttpOnly cookie `fitness_session` (30 days, `SameSite=Lax`, `Secure` in production). Send requests with
`credentials: 'include'`. Only the origins in `CORS_ORIGINS` may call the API with credentials. The frontend and the API must be
on the same site: in development use `localhost` for both (not `127.0.0.1`), in production use one domain.
