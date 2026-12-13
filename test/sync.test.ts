import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MetricsStore } from '../src/db.ts';
import { runSync } from '../src/sync.ts';
import type { AppConfig } from '../src/types.ts';

const apps: AppConfig[] = [
  {
    id: 'real',
    name: 'Реальное',
    domain: 'real.ru',
    sources: { metrika: { counterId: '1' } },
  },
  {
    id: 'demo',
    name: 'Демо',
    domain: 'demo.ru',
    sources: { metrika: { counterId: '2' } },
    demo: true,
  },
];

let originalToken: string | undefined;

before(() => {
  originalToken = process.env.YANDEX_METRIKA_TOKEN;
});

after(() => {
  if (originalToken === undefined) delete process.env.YANDEX_METRIKA_TOKEN;
  else process.env.YANDEX_METRIKA_TOKEN = originalToken;
});

describe('runSync', () => {
  it('mock пишет строки и успешный прогон', async () => {
    const store = new MetricsStore();
    store.upsertApps(apps);
    const result = await runSync(store, apps, 'mock', 3, new Date('2026-12-12T12:00:00Z'));
    assert.equal(result.status, 'ok');
    assert.ok(result.rows > 0);
    assert.equal(store.syncRuns(1)[0].status, 'ok');
    store.close();
  });

  it('live без токена даёт понятную ошибку', async () => {
    delete process.env.YANDEX_METRIKA_TOKEN;
    const store = new MetricsStore();
    store.upsertApps(apps);
    const result = await runSync(store, apps, 'live', 3, new Date('2026-12-12T12:00:00Z'));
    assert.equal(result.status, 'error');
    assert.match(result.message, /YANDEX_METRIKA_TOKEN/);
    assert.equal(store.syncRuns(1)[0].status, 'error');
    store.close();
  });

  it('live без реальных приложений не идёт в API', async () => {
    process.env.YANDEX_METRIKA_TOKEN = 'test-token';
    const store = new MetricsStore();
    store.upsertApps(apps);
    const result = await runSync(
      store,
      apps.filter((app) => app.demo),
      'live',
      3,
      new Date('2026-12-12T12:00:00Z'),
    );
    assert.equal(result.status, 'error');
    assert.match(result.message, /Нет приложений/);
    store.close();
  });
});
