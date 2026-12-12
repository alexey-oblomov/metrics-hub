import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, dateKey, dateRange } from '../src/dates.ts';
import { generateMockMetricsForApps } from '../src/mock.ts';
import type { AppConfig } from '../src/types.ts';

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

const END = new Date('2026-12-12T18:30:00Z');

describe('dates', () => {
  it('dateKey отдаёт UTC-дату', () => {
    assert.equal(dateKey(new Date('2026-12-12T23:59:59Z')), '2026-12-12');
  });

  it('addDays не мутирует исходную дату', () => {
    const source = new Date('2026-12-12T00:00:00Z');
    const next = addDays(source, 1);
    assert.equal(dateKey(source), '2026-12-12');
    assert.equal(dateKey(next), '2026-12-13');
  });

  it('dateRange включает конечный день и идёт по порядку', () => {
    const range = dateRange(3, END);
    assert.deepEqual(range, ['2026-12-10', '2026-12-11', '2026-12-12']);
  });

  it('dateRange(0) и отрицательное — пусто', () => {
    assert.deepEqual(dateRange(0, END), []);
    assert.deepEqual(dateRange(-5, END), []);
  });
});

describe('generateMockMetricsForApps', () => {
  it('детерминирован: одинаковые входы дают одинаковые строки', () => {
    const first = generateMockMetricsForApps(apps, 3, END);
    const second = generateMockMetricsForApps(apps, 3, END);
    assert.deepEqual(first, second);
  });

  it('разные приложения дают разные ряды', () => {
    const rows = generateMockMetricsForApps(apps, 1, END);
    const one = rows.filter((row) => row.appId === 'one' && row.metric === 'visits');
    const two = rows.filter((row) => row.appId === 'two' && row.metric === 'visits');
    assert.notDeepEqual(one, two);
  });

  it('пишет метрики только для источников приложения', () => {
    const rows = generateMockMetricsForApps(apps, 2, END);
    assert.equal(rows.some((row) => row.appId === 'two' && row.source === 'umami'), false);
    assert.equal(rows.some((row) => row.appId === 'one' && row.source === 'gsc'), false);
  });

  it('все значения неотрицательные и конечные', () => {
    for (const row of generateMockMetricsForApps(apps, 5, END)) {
      assert.equal(Number.isFinite(row.value), true);
      assert.ok(row.value >= 0, `${row.appId}/${row.source}/${row.metric}`);
    }
  });

  it('клики не больше показов, результат не больше старта', () => {
    const rows = generateMockMetricsForApps(apps, 5, END);
    const byKey = new Map(rows.map((row) => [`${row.appId}|${row.source}|${row.date}|${row.metric}`, row.value]));

    for (const row of rows) {
      if (row.metric === 'search_clicks') {
        const impressions = byKey.get(`${row.appId}|${row.source}|${row.date}|search_impressions`) ?? 0;
        assert.ok(row.value <= impressions, `${row.appId}/${row.source}/${row.date}`);
      }
      if (row.metric === 'calc_result') {
        const started = byKey.get(`${row.appId}|${row.source}|${row.date}|calc_started`) ?? 0;
        assert.ok(row.value <= started, `${row.appId}/${row.source}/${row.date}`);
      }
    }
  });

  it('на 90 дней получается 90 дат на приложение', () => {
    const rows = generateMockMetricsForApps(apps, 90, END);
    const dates = new Set(rows.filter((row) => row.appId === 'one').map((row) => row.date));
    assert.equal(dates.size, 90);
  });
});
