import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA_V1 = `
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE meals (
  date       TEXT NOT NULL,
  slot       TEXT NOT NULL CHECK (slot IN ('lunch', 'dinner')),
  plan       TEXT NOT NULL DEFAULT '',
  notes      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (date, slot)
);
CREATE TABLE exclusions (
  date  TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('day', 'lunch', 'dinner')),
  PRIMARY KEY (date, scope)
);
CREATE TABLE habits (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  sort       INTEGER NOT NULL DEFAULT 0,
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE habit_checks (
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date     TEXT NOT NULL,
  PRIMARY KEY (habit_id, date)
);
CREATE TABLE events (
  id         INTEGER PRIMARY KEY,
  title      TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date   TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  CHECK (end_date >= start_date)
);
`;

// MIGRATIONS[n] upgrades a database from version n-1 to n. Never edit a shipped step; add a new one.
const MIGRATIONS = [
  null,
  (db) => db.exec(SCHEMA_V1),
  (db) =>
    db.exec(`
      CREATE TABLE advent (
        date   TEXT PRIMARY KEY,
        opened INTEGER NOT NULL DEFAULT 0,
        note   TEXT NOT NULL DEFAULT ''
      );
    `),
];
export const SCHEMA_VERSION = MIGRATIONS.length - 1;

/**
 * Open (and if needed create + seed) the database.
 * @param {string} path  file path, or ':memory:'
 * @param {{ values: Record<string,string> }} config
 */
export function openDb(path, config) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');

  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database schema v${version} is newer than this app (v${SCHEMA_VERSION})`);
  }
  if (version < SCHEMA_VERSION) {
    tx(db, () => {
      for (let v = version + 1; v <= SCHEMA_VERSION; v++) MIGRATIONS[v](db);
      if (version === 0) seed(db, config);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  }
  return db;
}

function seed(db, config) {
  const { awayStart, awayEnd } = config.values;
  if (awayEnd >= awayStart) {
    db.prepare('INSERT INTO events (title, start_date, end_date) VALUES (?, ?, ?)').run(
      'Weekend away',
      awayStart,
      awayEnd,
    );
  }
}

/** Wrap fn in a transaction. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
