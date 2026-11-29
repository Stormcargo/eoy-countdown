import { isIsoDate } from './dates.js';

// Built-in defaults. Each can be overridden by an env var, and each date
// setting can be overridden again from the UI (stored in the database).
export const DEFAULTS = {
  startDate: '2026-11-26', // first tracked day
  endDate: '2026-12-19', // last tracked day; the holiday starts after this
  holidayName: 'Holiday',
  awayStart: '2026-12-03', // seeded "Weekend away" event (first run only)
  awayEnd: '2026-12-06',
};

const ENV_KEYS = {
  startDate: 'TRACK_START',
  endDate: 'TRACK_END',
  holidayName: 'HOLIDAY_NAME',
  awayStart: 'AWAY_START',
  awayEnd: 'AWAY_END',
};

export function loadConfig(env = process.env) {
  const values = {};
  const sources = {};
  for (const [key, envKey] of Object.entries(ENV_KEYS)) {
    const raw = env[envKey]?.trim();
    const isDate = key !== 'holidayName';
    if (raw && (!isDate || isIsoDate(raw))) {
      values[key] = raw;
      sources[key] = 'env';
    } else {
      if (raw) console.warn(`Ignoring ${envKey}=${raw}: expected YYYY-MM-DD`);
      values[key] = DEFAULTS[key];
      sources[key] = 'default';
    }
  }
  return {
    port: Number(env.PORT) || 8080,
    host: env.HOST || '0.0.0.0',
    dbPath: env.DB_PATH || './data/tracker.db',
    values,
    sources,
  };
}
