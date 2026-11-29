import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { isIsoDate, dateRange } from './dates.js';
import { tx } from './db.js';

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const SLOT = { type: 'string', enum: ['lunch', 'dinner'] };
const SCOPE = { type: 'string', enum: ['day', 'lunch', 'dinner'] };
const ID = { type: 'object', required: ['id'], properties: { id: { type: 'integer', minimum: 1 } } };
const EDITABLE_SETTINGS = ['startDate', 'endDate', 'holidayName'];
const MAX_RANGE_DAYS = 400;

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function assertDate(value, field) {
  if (!isIsoDate(value)) throw new HttpError(400, `${field} must be a valid YYYY-MM-DD date`);
}

/**
 * @param {{ db: import('node:sqlite').DatabaseSync, config: ReturnType<import('./config.js').loadConfig>, staticDir?: string, logger?: boolean|object }} opts
 */
export function buildApp({ db, config, staticDir, logger = false }) {
  const app = Fastify({ logger });

  // ---------- settings ----------
  function getSettings() {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const settings = {};
    const sources = {};
    const defaults = {};
    for (const key of EDITABLE_SETTINGS) {
      defaults[key] = config.values[key];
      if (stored[key] !== undefined) {
        settings[key] = stored[key];
        sources[key] = 'saved';
      } else {
        settings[key] = config.values[key];
        sources[key] = config.sources[key];
      }
    }
    return { ...settings, sources, defaults };
  }

  function getState() {
    return {
      settings: getSettings(),
      meals: db.prepare('SELECT date, slot, plan, notes FROM meals ORDER BY date, slot').all(),
      exclusions: db.prepare('SELECT date, scope FROM exclusions ORDER BY date, scope').all(),
      habits: db
        .prepare('SELECT id, name, sort, archived FROM habits ORDER BY sort, id')
        .all()
        .map((h) => ({ ...h, archived: !!h.archived })),
      checks: db.prepare('SELECT habit_id AS habitId, date FROM habit_checks ORDER BY date').all(),
      events: db
        .prepare(
          'SELECT id, title, start_date AS startDate, end_date AS endDate, notes FROM events ORDER BY start_date, id',
        )
        .all(),
      advent: db
        .prepare('SELECT date, opened, note FROM advent ORDER BY date')
        .all()
        .map((a) => ({ ...a, opened: !!a.opened })),
    };
  }

  app.get('/healthz', async () => {
    db.prepare('SELECT 1').get();
    return { ok: true };
  });

  app.get('/api/state', async () => getState());

  app.put(
    '/api/settings',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            startDate: DATE,
            endDate: DATE,
            holidayName: { type: 'string', minLength: 1, maxLength: 60 },
          },
        },
      },
    },
    async (req) => {
      const current = getSettings();
      const next = { ...current, ...req.body };
      assertDate(next.startDate, 'startDate');
      assertDate(next.endDate, 'endDate');
      if (next.endDate < next.startDate) throw new HttpError(400, 'endDate must be on or after startDate');
      if (dateRange(next.startDate, next.endDate).length > MAX_RANGE_DAYS)
        throw new HttpError(400, `Range is limited to ${MAX_RANGE_DAYS} days`);
      const upsert = db.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      );
      tx(db, () => {
        for (const [key, value] of Object.entries(req.body)) upsert.run(key, value.trim());
      });
      return getSettings();
    },
  );

  // Reset one or all settings back to the env/default value.
  app.delete('/api/settings/:key', async (req) => {
    const { key } = req.params;
    if (key === 'all') db.prepare('DELETE FROM settings').run();
    else if (EDITABLE_SETTINGS.includes(key)) db.prepare('DELETE FROM settings WHERE key = ?').run(key);
    else throw new HttpError(404, `Unknown setting ${key}`);
    const s = getSettings();
    if (s.endDate < s.startDate) {
      // Resetting one side produced an invalid range; reset both.
      db.prepare('DELETE FROM settings WHERE key IN (?, ?)').run('startDate', 'endDate');
      return getSettings();
    }
    return s;
  });

  // ---------- meals ----------
  app.put(
    '/api/meals/:date/:slot',
    {
      schema: {
        params: { type: 'object', properties: { date: DATE, slot: SLOT } },
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            plan: { type: 'string', maxLength: 500 },
            notes: { type: 'string', maxLength: 2000 },
          },
        },
      },
    },
    async (req) => {
      const { date, slot } = req.params;
      assertDate(date, 'date');
      const existing = db.prepare('SELECT plan, notes FROM meals WHERE date = ? AND slot = ?').get(date, slot);
      const plan = (req.body.plan ?? existing?.plan ?? '').trim();
      const notes = (req.body.notes ?? existing?.notes ?? '').trim();
      if (!plan && !notes) {
        db.prepare('DELETE FROM meals WHERE date = ? AND slot = ?').run(date, slot);
      } else {
        db.prepare(
          `INSERT INTO meals (date, slot, plan, notes) VALUES (?, ?, ?, ?)
           ON CONFLICT(date, slot) DO UPDATE SET plan = excluded.plan, notes = excluded.notes, updated_at = datetime('now')`,
        ).run(date, slot, plan, notes);
      }
      return { date, slot, plan, notes };
    },
  );

  // ---------- exclusions ----------
  app.put(
    '/api/exclusions',
    {
      schema: {
        body: {
          type: 'object',
          required: ['dates', 'scope', 'excluded'],
          additionalProperties: false,
          properties: {
            dates: { type: 'array', items: DATE, minItems: 1, maxItems: MAX_RANGE_DAYS },
            scope: SCOPE,
            excluded: { type: 'boolean' },
          },
        },
      },
    },
    async (req) => {
      const { dates, scope, excluded } = req.body;
      dates.forEach((d) => assertDate(d, 'dates[]'));
      const stmt = excluded
        ? db.prepare('INSERT OR IGNORE INTO exclusions (date, scope) VALUES (?, ?)')
        : db.prepare('DELETE FROM exclusions WHERE date = ? AND scope = ?');
      tx(db, () => dates.forEach((d) => stmt.run(d, scope)));
      return db.prepare('SELECT date, scope FROM exclusions ORDER BY date, scope').all();
    },
  );

  // ---------- habits ----------
  app.post(
    '/api/habits',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name'],
          additionalProperties: false,
          properties: { name: { type: 'string', minLength: 1, maxLength: 80 } },
        },
      },
    },
    async (req, reply) => {
      const name = req.body.name.trim();
      if (!name) throw new HttpError(400, 'name is required');
      const { next } = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM habits').get();
      const { lastInsertRowid } = db.prepare('INSERT INTO habits (name, sort) VALUES (?, ?)').run(name, next);
      reply.code(201);
      return { id: Number(lastInsertRowid), name, sort: next, archived: false };
    },
  );

  app.patch(
    '/api/habits/:id',
    {
      schema: {
        params: ID,
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 80 },
            archived: { type: 'boolean' },
            sort: { type: 'integer' },
          },
        },
      },
    },
    async (req) => {
      const { id } = req.params;
      const h = db.prepare('SELECT * FROM habits WHERE id = ?').get(id);
      if (!h) throw new HttpError(404, 'Habit not found');
      const name = req.body.name?.trim() || h.name;
      const archived = req.body.archived ?? !!h.archived;
      const sort = req.body.sort ?? h.sort;
      db.prepare('UPDATE habits SET name = ?, archived = ?, sort = ? WHERE id = ?').run(name, archived ? 1 : 0, sort, id);
      return { id, name, sort, archived };
    },
  );

  app.delete('/api/habits/:id', { schema: { params: ID } }, async (req, reply) => {
    const { changes } = db.prepare('DELETE FROM habits WHERE id = ?').run(req.params.id);
    if (!changes) throw new HttpError(404, 'Habit not found');
    reply.code(204);
  });

  app.put(
    '/api/habits/:id/checks/:date',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'integer', minimum: 1 }, date: DATE },
        },
        body: {
          type: 'object',
          required: ['done'],
          additionalProperties: false,
          properties: { done: { type: 'boolean' } },
        },
      },
    },
    async (req) => {
      const { id, date } = req.params;
      assertDate(date, 'date');
      if (!db.prepare('SELECT 1 FROM habits WHERE id = ?').get(id)) throw new HttpError(404, 'Habit not found');
      if (req.body.done) db.prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)').run(id, date);
      else db.prepare('DELETE FROM habit_checks WHERE habit_id = ? AND date = ?').run(id, date);
      return { habitId: id, date, done: req.body.done };
    },
  );

  // ---------- advent calendar (1–24 December) ----------
  app.put(
    '/api/advent/:date',
    {
      schema: {
        params: { type: 'object', properties: { date: DATE } },
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            opened: { type: 'boolean' },
            note: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (req) => {
      const { date } = req.params;
      assertDate(date, 'date');
      const [, month, day] = date.split('-').map(Number);
      if (month !== 12 || day > 24) throw new HttpError(400, 'Advent doors run from 1 to 24 December');
      const existing = db.prepare('SELECT opened, note FROM advent WHERE date = ?').get(date);
      const opened = req.body.opened ?? !!existing?.opened;
      const note = (req.body.note ?? existing?.note ?? '').trim();
      if (!opened && !note) {
        db.prepare('DELETE FROM advent WHERE date = ?').run(date);
      } else {
        db.prepare(
          `INSERT INTO advent (date, opened, note) VALUES (?, ?, ?)
           ON CONFLICT(date) DO UPDATE SET opened = excluded.opened, note = excluded.note`,
        ).run(date, opened ? 1 : 0, note);
      }
      return { date, opened, note };
    },
  );

  // ---------- events ----------
  const eventBody = (required) => ({
    type: 'object',
    required,
    additionalProperties: false,
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 120 },
      startDate: DATE,
      endDate: DATE,
      notes: { type: 'string', maxLength: 2000 },
    },
  });

  function validateEvent(e) {
    if (!e.title?.trim()) throw new HttpError(400, 'title is required');
    assertDate(e.startDate, 'startDate');
    assertDate(e.endDate, 'endDate');
    if (e.endDate < e.startDate) throw new HttpError(400, 'endDate must be on or after startDate');
  }

  app.post('/api/events', { schema: { body: eventBody(['title', 'startDate']) } }, async (req, reply) => {
    const e = { notes: '', endDate: req.body.startDate, ...req.body };
    validateEvent(e);
    const { lastInsertRowid } = db
      .prepare('INSERT INTO events (title, start_date, end_date, notes) VALUES (?, ?, ?, ?)')
      .run(e.title.trim(), e.startDate, e.endDate, e.notes.trim());
    reply.code(201);
    return { id: Number(lastInsertRowid), title: e.title.trim(), startDate: e.startDate, endDate: e.endDate, notes: e.notes.trim() };
  });

  app.patch('/api/events/:id', { schema: { params: ID, body: eventBody([]) } }, async (req) => {
    const { id } = req.params;
    const row = db
      .prepare('SELECT id, title, start_date AS startDate, end_date AS endDate, notes FROM events WHERE id = ?')
      .get(id);
    if (!row) throw new HttpError(404, 'Event not found');
    const e = { ...row, ...req.body };
    validateEvent(e);
    db.prepare('UPDATE events SET title = ?, start_date = ?, end_date = ?, notes = ? WHERE id = ?').run(
      e.title.trim(),
      e.startDate,
      e.endDate,
      e.notes.trim(),
      id,
    );
    return { ...e, id, title: e.title.trim(), notes: e.notes.trim() };
  });

  app.delete('/api/events/:id', { schema: { params: ID } }, async (req, reply) => {
    const { changes } = db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id);
    if (!changes) throw new HttpError(404, 'Event not found');
    reply.code(204);
  });

  // ---------- frontend ----------
  if (staticDir && existsSync(staticDir)) {
    app.register(fastifyStatic, { root: staticDir, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      reply.code(404).send({ error: 'Not found' });
    });
  }

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    reply.code(status).send({ error: status >= 500 ? 'Internal error' : err.message });
  });

  return app;
}
