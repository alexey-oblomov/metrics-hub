import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadApps } from './config.ts';
import { MetricsStore } from './db.ts';
import { runSync } from './sync.ts';

const root = process.cwd();
const apps = loadApps(path.join(root, 'apps.json'));
mkdirSync(path.join(root, 'data'), { recursive: true });
const store = new MetricsStore(path.join(root, 'data', 'metrics.db'));

try {
  store.upsertApps(apps);
  const result = runSync(store, apps, 'mock');
  console.log(
    result.status === 'ok'
      ? `Синхронизация: ${result.rows} строк, ${result.message}`
      : `Ошибка синхронизации: ${result.message}`,
  );
  process.exitCode = result.status === 'ok' ? 0 : 1;
} finally {
  store.close();
}
