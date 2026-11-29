import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { buildApp } from './app.js';

const config = loadConfig();
const db = openDb(config.dbPath, config);
const staticDir = fileURLToPath(new URL('../web/dist', import.meta.url));
const app = buildApp({ db, config, staticDir, logger: { level: process.env.LOG_LEVEL || 'info' } });

app.log.info({ dbPath: config.dbPath, ...config.values }, 'config loaded');

async function shutdown(signal) {
  app.log.info(`${signal} received, shutting down`);
  try {
    await app.close();
  } finally {
    db.close();
    process.exit(0);
  }
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

await app.listen({ port: config.port, host: config.host });
