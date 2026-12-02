// Backs up the old databases before the PostgreSQL import. Reads them only; nothing is changed or deleted.
// Usage: node --env-file-if-exists=../.env scripts/backup-legacy.js [path/to/fitness.sqlite]
// The MongoDB driver is not a project dependency: run `npm install --no-save mongodb` first.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const sqlitePath = resolve(process.argv[2] || process.env.DATABASE_PATH || '../data/fitness.sqlite');
const folder = resolve(`../data/backups/${new Date().toISOString().replace(/[:.]/g, '-')}`);
if (!existsSync(sqlitePath)) throw new Error(`SQLite file not found: ${sqlitePath}`);
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set. Pass the old .env file with --env-file.');
mkdirSync(folder, { recursive: true });

// VACUUM INTO copies committed data, including what is still in the WAL file.
const source = new DatabaseSync(sqlitePath, { readOnly: true });
source.prepare('VACUUM INTO ?').run(join(folder, 'fitness.sqlite'));
const tables = source.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
const copy = new DatabaseSync(join(folder, 'fitness.sqlite'), { readOnly: true });
if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('The SQLite backup failed its integrity check.');
for (const { name } of tables) {
  const count = (database) => database.prepare(`SELECT COUNT(*) AS count FROM "${name}"`).get().count;
  if (count(source) !== count(copy)) throw new Error(`SQLite backup row count differs in ${name}.`);
}

const { MongoClient } = await import('mongodb');
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
const counts = {};
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || 'form_admin');
  const dump = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    dump[name] = await db.collection(name).find().toArray();
    counts[name] = dump[name].length;
  }
  // ObjectIds become hex strings and dates become ISO strings. 0600: the file holds password hashes.
  writeFileSync(join(folder, 'mongodb.json'), JSON.stringify(dump, null, 2), { mode: 0o600 });
} finally {
  await client.close();
}
console.log(`Backup written to ${folder}`);
console.log(`SQLite tables: ${tables.length} (integrity ok, row counts match)`);
console.log(`MongoDB documents: ${JSON.stringify(counts)}`);
