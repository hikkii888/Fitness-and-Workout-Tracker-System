import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';

const backendDirectory = fileURLToPath(new URL('..', import.meta.url));

export const json = (body) => JSON.stringify(body);

/** Runs one SQL statement on the database at `url`. */
export async function runSql(url, sql, values) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
}

/** A new, empty database on the TEST_DATABASE_URL server. The app's own database is never touched. */
export async function createDatabase({ migrate = true, seed = true } = {}) {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) throw new Error('Set TEST_DATABASE_URL in backend/.env (see .env.example) to run the tests.');
  const name = `fitness_test_${randomBytes(6).toString('hex')}`;
  await runSql(serverUrl, `CREATE DATABASE ${name}`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const database = {
    name,
    url: url.href,
    drop: () => runSql(serverUrl, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
  try {
    for (const command of [migrate && 'db:migrate', seed && 'db:seed:all'].filter(Boolean)) {
      await promisify(execFile)(process.execPath, ['node_modules/sequelize-cli/lib/sequelize', command], {
        cwd: backendDirectory,
        env: { ...process.env, DATABASE_URL: database.url },
      });
    }
  } catch (error) {
    await database.drop();
    throw error;
  }
  return database;
}

async function getAvailablePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

/** Starts the real server on a free port against `databaseUrl`. */
export async function startServer(databaseUrl, env = {}) {
  const port = await getAvailablePort();
  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDirectory,
    env: { ...process.env, DATABASE_URL: databaseUrl, EXERCISEAPI_KEY: '', ADMIN_EMAILS: '', ...env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.on('data', (data) => { output += data; });
  server.stderr.on('data', (data) => { output += data; });
  const stop = async () => {
    if (server.exitCode !== null) return;
    server.kill('SIGTERM');
    await once(server, 'exit');
  };
  const apiUrl = `http://127.0.0.1:${port}/api`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`API process exited early: ${output}`);
    try {
      if ((await fetch(`${apiUrl}/health`)).ok) return { apiUrl, stop };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  await stop();
  throw new Error(`API did not start in time: ${output}`);
}

/** A cookie-aware client, so each test user keeps its own session. */
export function createClient(getApiUrl) {
  let cookie = '';
  return {
    async fetch(path, options = {}) {
      const response = await fetch(`${getApiUrl()}${path}`, {
        ...options,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...options.headers,
        },
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0].endsWith('=') ? '' : setCookie.split(';')[0];
      return response;
    },
  };
}
