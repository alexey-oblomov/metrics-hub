import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MetricsStore } from '../src/db.ts';
import type { AppConfig, DailyMetric } from '../src/types.ts';

const apps: AppConfig[] = [
  {
    id: 'one',
    name: 'Первое',
    domain: 'one.ru',
    sources: { metrika: { counterId: '1' }, umami: { websiteId: 'one' } },
  },
  {
    id: 'two',
    name: 'Второе',
    domain: 'two.ru',
    sources: { metrika: { counterId: '2' }, gsc: { siteUrl: 'sc-domain:two.ru' } },
  },
];

const END = new Date('2026-12-12T12:00:00Z');

function seededStore(): MetricsStore {
  const store = new MetricsStore();
  store.upsertApps(apps);
  store.seedIfEmpty(apps, 30, END);
  return store;
}

describe('MetricsStore', () => {
  it('создаёт схему и считает строки', () => {
    const store = seededStore();
    assert.ok(store.countMetrics() > 0);
    store.close();
  });

  it('повторный seed ничего не добавляет', () => {
    const store = seededStore();
    const before = store.countMetrics();
    assert.equal(store.seedIfEmpty(apps, 30, END), false);
    assert.equal(store.countMetrics(), before);
    store.close();
  });

  it('overview отдаёт приложения и период', () => {
    const store = seededStore();
    const overview = store.overview(7, 'mock', END);

    assert.equal(overview.days, 7);
    assert.equal(overview.mode, 'mock');
    assert.equal(overview.apps.length, 2);
    assert.equal(overview.apps[0].series.length, 7);
    assert.ok(overview.totals.metrikaVisits > 0);
    store.close();
  });

  it('overview ограничивает период и не падает на мусоре', () => {
    const store = seededStore();
    assert.equal(store.overview(0, 'mock', END).days, 1);
    assert.equal(store.overview(9999, 'mock', END).days, 365);
    store.close();
  });

  it('appOverview находит приложение и возвращает null для чужого', () => {
    const store = seededStore();
    assert.equal(store.appOverview('one', 7, 'mock', END)?.id, 'one');
    assert.equal(store.appOverview('nope', 7, 'mock', END), null);
    store.close();
  });

  it('суммы по источникам не смешиваются', () => {
    const store = seededStore();
    const overview = store.overview(30, 'mock', END);
    const app = overview.apps.find((item) => item.id === 'one');
    assert.ok(app);
    assert.ok((app.metrics.metrika?.visits ?? 0) > 0);
    assert.ok((app.metrics.umami?.visits ?? 0) > 0);
    assert.equal(app.metrics.gsc, undefined);
    store.close();
  });

  it('фильтрует приложения по visibleAppIds', () => {
    const store = seededStore();
    const overview = store.overview(7, 'live', END, ['one']);
    assert.deepEqual(overview.apps.map((app) => app.id), ['one']);
    store.close();
  });

  it('удаляет метрики одного источника перед live-синком', () => {
    const store = seededStore();
    store.deleteMetricsForAppSource('one', 'metrika');
    const app = store.overview(30, 'mock', END).apps.find((item) => item.id === 'one');
    assert.equal(app?.metrics.metrika, undefined);
    assert.ok((app?.metrics.umami?.visits ?? 0) > 0);
    store.close();
  });

  it('CTR пересчитывается как отношение, позиция усредняется', () => {
    const store = new MetricsStore();
    store.upsertApps(apps);
    store.replaceMetrics([
      { appId: 'two', source: 'gsc', date: '2026-12-11', metric: 'search_clicks', value: 10 },
      { appId: 'two', source: 'gsc', date: '2026-12-11', metric: 'search_impressions', value: 100 },
      { appId: 'two', source: 'gsc', date: '2026-12-11', metric: 'search_ctr', value: 0.1 },
      { appId: 'two', source: 'gsc', date: '2026-12-11', metric: 'search_position', value: 10 },
      { appId: 'two', source: 'gsc', date: '2026-12-12', metric: 'search_clicks', value: 30 },
      { appId: 'two', source: 'gsc', date: '2026-12-12', metric: 'search_impressions', value: 100 },
      { appId: 'two', source: 'gsc', date: '2026-12-12', metric: 'search_ctr', value: 0.3 },
      { appId: 'two', source: 'gsc', date: '2026-12-12', metric: 'search_position', value: 20 },
    ]);

    const app = store.overview(2, 'mock', END).apps.find((item) => item.id === 'two');
    assert.equal(app?.metrics.gsc?.search_clicks, 40);
    assert.equal(app?.metrics.gsc?.search_impressions, 200);
    assert.equal(app?.metrics.gsc?.search_ctr, 0.2);
    assert.equal(app?.metrics.gsc?.search_position, 15);
    store.close();
  });

  it('пишет и читает sync_runs', () => {
    const store = seededStore();
    const id = store.startSync('mock');
    store.finishSync(id, 'ok', 'готово', 42);

    const runs = store.syncRuns(5);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'ok');
    assert.equal(runs[0].rows_written, 42);
    assert.equal(runs[0].message, 'готово');
    store.close();
  });

  it('последний успешный синк попадает в overview', () => {
    const store = seededStore();
    const id = store.startSync('mock');
    store.finishSync(id, 'ok', 'готово', 1);

    const overview = store.overview(7, 'mock', END);
    assert.equal(typeof overview.apps[0].lastSync, 'string');
    store.close();
  });

  it('replaceMetrics заменяет данные, upsertMetrics обновляет', () => {
    const store = new MetricsStore();
    store.upsertApps(apps);

    const rows: DailyMetric[] = [
      { appId: 'one', source: 'metrika', date: '2026-12-12', metric: 'visits', value: 10 },
    ];
    store.replaceMetrics(rows);
    assert.equal(store.countMetrics(), 1);

    store.upsertMetrics([
      { appId: 'one', source: 'metrika', date: '2026-12-12', metric: 'visits', value: 20 },
    ]);
    assert.equal(store.countMetrics(), 1);
    const overview = store.overview(1, 'mock', END);
    const app = overview.apps.find((item) => item.id === 'one');
    assert.equal(app?.metrics.metrika?.visits, 20);
    store.close();
  });
});
