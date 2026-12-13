import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadApps } from './config.ts';
import { MetricsStore } from './db.ts';
import { loadEnv } from './env.ts';
import { runSync } from './sync.ts';
import type { SyncMode } from './types.ts';

const root = process.cwd();
loadEnv(path.join(root, '.env'));
const apps = loadApps(path.join(root, 'apps.json'));
const mode: SyncMode = process.env.METRICS_MODE === 'live' ? 'live' : 'mock';
const activeApps = mode === 'live' ? apps.filter((app) => !app.demo) : apps;
mkdirSync(path.join(root, 'data'), { recursive: true });
const store = new MetricsStore(path.join(root, 'data', 'metrics.db'));

try {
  store.upsertApps(apps);
  const result = await runSync(store, activeApps, mode);
  console.log(
    result.status === 'ok'
      ? `Синхронизация: ${result.rows} строк, ${result.message}`
      : `Ошибка синхронизации: ${result.message}`,
  );
  process.exitCode = result.status === 'ok' ? 0 : 1;
} finally {
  store.close();
}
