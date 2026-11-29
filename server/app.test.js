import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from './config.js';
import { openDb, SCHEMA_VERSION, MIGRATIONS } from './db.js';
import { buildApp } from './app.js';

let app;

function setup(env = {}) {
  const config = loadConfig(env);
  const db = openDb(':memory:', config);
  app = buildApp({ db, config });
}

const req = async (method, url, payload) => {
  const res = await app.inject({ method, url, payload });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
};

beforeEach(() => setup());

test('healthz', async () => {
  assert.deepEqual(await req('GET', '/healthz'), { status: 200, body: { ok: true } });
});

test('default settings and seeded weekend away', async () => {
  const { body } = await req('GET', '/api/state');
  assert.equal(body.settings.startDate, '2026-11-26');
  assert.equal(body.settings.endDate, '2026-12-19');
  assert.equal(body.settings.sources.endDate, 'default');
  assert.equal(body.events.length, 1);
  assert.deepEqual(
    { title: body.events[0].title, s: body.events[0].startDate, e: body.events[0].endDate },
    { title: 'Weekend away', s: '2026-12-03', e: '2026-12-06' },
  );
});

test('env vars override defaults; saved settings override env; reset returns to env', async () => {
  setup({ TRACK_END: '2026-12-23', AWAY_START: '2026-12-10', AWAY_END: '2026-12-12', HOLIDAY_NAME: 'Xmas' });
  let { body } = await req('GET', '/api/state');
  assert.equal(body.settings.endDate, '2026-12-23');
  assert.equal(body.settings.sources.endDate, 'env');
  assert.equal(body.settings.holidayName, 'Xmas');
  assert.equal(body.events[0].startDate, '2026-12-10');

  ({ body } = await req('PUT', '/api/settings', { endDate: '2026-12-18' }));
  assert.equal(body.endDate, '2026-12-18');
  assert.equal(body.sources.endDate, 'saved');
  assert.equal(body.defaults.endDate, '2026-12-23');

  ({ body } = await req('DELETE', '/api/settings/endDate'));
  assert.equal(body.endDate, '2026-12-23');
  assert.equal(body.sources.endDate, 'env');
});

test('invalid env date falls back to default', () => {
  const c = loadConfig({ TRACK_END: '2026-02-30' });
  assert.equal(c.values.endDate, '2026-12-19');
});

test('settings reject end before start and invalid dates', async () => {
  assert.equal((await req('PUT', '/api/settings', { endDate: '2026-11-01' })).status, 400);
  assert.equal((await req('PUT', '/api/settings', { startDate: '2026-13-01' })).status, 400);
  // Unknown keys are stripped by Fastify's validator, not stored.
  const { body } = await req('PUT', '/api/settings', { bogus: 1 });
  assert.equal(body.bogus, undefined);
  assert.equal(body.sources.endDate, 'default');
});

test('meals upsert, partial update and delete when emptied', async () => {
  await req('PUT', '/api/meals/2026-11-27/dinner', { plan: ' Tacos ' });
  await req('PUT', '/api/meals/2026-11-27/dinner', { notes: 'buy limes' });
  let { body } = await req('GET', '/api/state');
  assert.deepEqual(body.meals, [{ date: '2026-11-27', slot: 'dinner', plan: 'Tacos', notes: 'buy limes' }]);

  await req('PUT', '/api/meals/2026-11-27/dinner', { plan: '', notes: '' });
  ({ body } = await req('GET', '/api/state'));
  assert.deepEqual(body.meals, []);

  assert.equal((await req('PUT', '/api/meals/2026-11-27/breakfast', { plan: 'x' })).status, 400);
});

test('exclusions bulk add/remove', async () => {
  let { body } = await req('PUT', '/api/exclusions', {
    dates: ['2026-11-28', '2026-11-29'],
    scope: 'lunch',
    excluded: true,
  });
  assert.equal(body.length, 2);
  ({ body } = await req('PUT', '/api/exclusions', { dates: ['2026-11-28'], scope: 'lunch', excluded: false }));
  assert.deepEqual(body, [{ date: '2026-11-29', scope: 'lunch' }]);
});

test('habits CRUD and checks cascade on delete', async () => {
  const { status, body: h } = await req('POST', '/api/habits', { name: 'Gym' });
  assert.equal(status, 201);
  await req('PUT', `/api/habits/${h.id}/checks/2026-11-26`, { done: true });
  await req('PUT', `/api/habits/${h.id}/checks/2026-11-26`, { done: true }); // idempotent
  let { body } = await req('GET', '/api/state');
  assert.deepEqual(body.checks, [{ habitId: h.id, date: '2026-11-26' }]);

  ({ body } = await req('PATCH', `/api/habits/${h.id}`, { name: 'Gym session', archived: true }));
  assert.equal(body.name, 'Gym session');
  assert.equal(body.archived, true);

  assert.equal((await req('DELETE', `/api/habits/${h.id}`)).status, 204);
  ({ body } = await req('GET', '/api/state'));
  assert.deepEqual(body.checks, []);
  assert.equal((await req('PUT', `/api/habits/${h.id}/checks/2026-11-26`, { done: true })).status, 404);
});

test('advent doors: open, note, clear, and door limits', async () => {
  let { body } = await req('PUT', '/api/advent/1', { opened: true });
  assert.deepEqual(body, { door: 1, opened: true, note: '' });
  await req('PUT', '/api/advent/1', { note: ' Chocolate bell ' });
  ({ body } = await req('GET', '/api/state'));
  assert.deepEqual(body.advent, [{ door: 1, opened: true, note: 'Chocolate bell' }]);

  await req('PUT', '/api/advent/1', { opened: false, note: '' });
  ({ body } = await req('GET', '/api/state'));
  assert.deepEqual(body.advent, []);

  assert.equal((await req('PUT', '/api/advent/0', { opened: true })).status, 400);
  assert.equal((await req('PUT', '/api/advent/25', { opened: true })).status, 400);
  assert.equal((await req('PUT', '/api/advent/24', { opened: true })).status, 200);
});

test('migrates a v2 database (date-keyed advent) to the current schema', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { DatabaseSync } = await import('node:sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'eoy-'));
  const file = join(dir, 'v2.db');
  const config = loadConfig({});
  try {
    // Hand-build a v2 database with data in it.
    let raw = new DatabaseSync(file);
    MIGRATIONS[1](raw);
    MIGRATIONS[2](raw);
    raw.exec('PRAGMA user_version = 2');
    raw.prepare("INSERT INTO habits (name) VALUES ('Gym')").run();
    raw.prepare("INSERT INTO advent (date, opened, note) VALUES ('2026-12-03', 1, 'Star')").run();
    raw.close();

    const db = openDb(file, config);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
    app = buildApp({ db, config });
    const { body } = await req('GET', '/api/state');
    assert.equal(body.habits[0].name, 'Gym');
    assert.equal(body.events.length, 0, 'seed must not run on upgrade');
    assert.deepEqual(body.advent, [{ door: 3, opened: true, note: 'Star' }]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('events CRUD with validation', async () => {
  const { body: e } = await req('POST', '/api/events', { title: 'Work party', startDate: '2026-12-11' });
  assert.equal(e.endDate, '2026-12-11');
  assert.equal((await req('PATCH', `/api/events/${e.id}`, { endDate: '2026-12-01' })).status, 400);
  const { body } = await req('PATCH', `/api/events/${e.id}`, { endDate: '2026-12-12' });
  assert.equal(body.endDate, '2026-12-12');
  assert.equal((await req('DELETE', `/api/events/${e.id}`)).status, 204);
  assert.equal((await req('DELETE', `/api/events/${e.id}`)).status, 404);
});
