#!/usr/bin/env bash
# Runs once when the Codespace is created: settings files, packages, tables and starter data.
set -euo pipefail

# EXERCISEAPI_KEY and ADMIN_EMAILS are left out on purpose: add them as Codespaces secrets
# (github.com/settings/codespaces). Node reads them from the environment before .env.
if [ ! -f backend/.env ]; then
  cat > backend/.env <<'EOF'
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fitness_tracker
PORT=3001
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres
EOF
fi

# Empty: the browser calls /api on the page's own address and Vite forwards it to the API.
if [ ! -f frontend/.env ]; then
  echo 'VITE_API_URL=' > frontend/.env
fi

npm ci
npm --prefix backend ci
npm --prefix frontend ci

# PostgreSQL may still be starting.
for attempt in $(seq 1 30); do
  if npm --prefix backend run db:migrate; then break; fi
  if [ "$attempt" = 30 ]; then echo 'PostgreSQL did not start.' >&2; exit 1; fi
  sleep 2
done
npm --prefix backend run db:seed
