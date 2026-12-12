import assert from 'node:assert/strict';
import { once } from 'node:events';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { loadApps } from '../src/config.ts';
import { MetricsStore } from '../src/db.ts';
import { createMetricsServer } from '../src/server.ts';

const apps = loadApps('apps.json');
const END = new Date('2026-12-12T12:00:00Z');

let server: Server;
let store: MetricsStore;
let base = '';

before(async () => {
  store = new MetricsStore();
  store.upsertApps(apps);
  store.seedIfEmpty(apps, 30, END);
  server = createMetricsServer({
    store,
    apps,
    mode: 'mock',
    publicDir: path.resolve('public'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  store.close();
});

describe('HTTP API', () => {
  it('health отдаёт режим и число приложений', async () => {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; mode: string; apps: number };
    assert.equal(body.ok, true);
    assert.equal(body.mode, 'mock');
    assert.equal(body.apps, apps.length);
  });

  it('overview отдаёт период и приложения', async () => {
    const response = await fetch(`${base}/api/overview?days=7`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      days: number;
      apps: { id: string; series: unknown[] }[];
      totals: { apps: number };
    };
    assert.equal(body.days, 7);
    assert.equal(body.apps.length, apps.length);
    assert.equal(body.apps[0].series.length, 7);
    assert.equal(body.totals.apps, apps.length);
  });

  it('overview чинит странный days', async () => {
    const response = await fetch(`${base}/api/overview?days=abc`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { days: number };
    assert.equal(body.days, 30);
  });

  it('app отдаёт одно приложение и 404 для чужого', async () => {
    const ok = await fetch(`${base}/api/apps/kalknalog?days=7`);
    assert.equal(ok.status, 200);
    const app = (await ok.json()) as { id: string };
    assert.equal(app.id, 'kalknalog');

    const missing = await fetch(`${base}/api/apps/nope`);
    assert.equal(missing.status, 404);
  });

  it('sync запускает синхронизацию и пишет прогон', async () => {
    const response = await fetch(`${base}/api/sync`, { method: 'POST' });
    assert.equal(response.status, 200);
    const result = (await response.json()) as { status: string; rows: number };
    assert.equal(result.status, 'ok');
    assert.ok(result.rows > 0);

    const runs = await fetch(`${base}/api/sync-runs`);
    const body = (await runs.json()) as { runs: { status: string }[] };
    assert.ok(body.runs.length > 0);
    assert.equal(body.runs[0].status, 'ok');
  });

  it('неизвестный API отдаёт JSON 404', async () => {
    const response = await fetch(`${base}/api/nope`);
    assert.equal(response.status, 404);
    const body = (await response.json()) as { error: string };
    assert.equal(body.error, 'Метод не найден');
  });
});

describe('статика', () => {
  it('корень отдаёт дашборд', async () => {
    const response = await fetch(`${base}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.match(await response.text(), /Метрики/);
  });

  it('app.js и styles.css отдаются', async () => {
    const js = await fetch(`${base}/app.js`);
    const css = await fetch(`${base}/styles.css`);
    assert.equal(js.status, 200);
    assert.equal(css.status, 200);
    assert.match(js.headers.get('content-type') ?? '', /javascript/);
    assert.match(css.headers.get('content-type') ?? '', /css/);
  });

  it('несуществующий путь — 404', async () => {
    const response = await fetch(`${base}/nope`);
    assert.equal(response.status, 404);
  });

  it('не отдаёт файлы за пределами public', async () => {
    const response = await fetch(`${base}/%2e%2e/package.json`);
    assert.equal(response.status, 404);
  });
});
