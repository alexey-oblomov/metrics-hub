import { dateRange } from './dates.ts';
import type { AppConfig, DailyMetric, SourceKind } from './types.ts';

/** Детерминированный псевдослучайный ряд: одинаковые входы — одинаковые цифры. */
function hash(input: string): number {
  let value = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) / 4294967295;
}

function add(
  rows: DailyMetric[],
  appId: string,
  source: SourceKind,
  date: string,
  metric: string,
  value: number,
): void {
  rows.push({ appId, source, date, metric, value: Math.round(value * 100) / 100 });
}

function generateForApp(app: AppConfig, dates: string[]): DailyMetric[] {
  const rows: DailyMetric[] = [];

  for (const date of dates) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const weekend = weekday === 0 || weekday === 6 ? 0.72 : 1;
    const seed = hash(`${app.id}|${date}`);
    const visits = Math.max(3, Math.round((35 + seed * 55) * weekend));

    if (app.sources.metrika) {
      const metrikaUsers = Math.max(
        1,
        Math.round(visits * (0.72 + hash(`${app.id}|${date}|u`) * 0.12)),
      );
      const metrikaPageviews = Math.round(
        visits * (1.35 + hash(`${app.id}|${date}|p`) * 0.35),
      );
      const started = Math.max(
        0,
        Math.round(visits * (0.18 + hash(`${app.id}|${date}|s`) * 0.14)),
      );
      const finished = Math.max(
        0,
        Math.round(started * (0.45 + hash(`${app.id}|${date}|f`) * 0.25)),
      );
      const errors = hash(`${app.id}|${date}|e`) > 0.93 ? 1 : 0;

      add(rows, app.id, 'metrika', date, 'visits', visits);
      add(rows, app.id, 'metrika', date, 'users', metrikaUsers);
      add(rows, app.id, 'metrika', date, 'pageviews', metrikaPageviews);
      add(rows, app.id, 'metrika', date, 'calc_started', started);
      add(rows, app.id, 'metrika', date, 'calc_result', finished);
      add(rows, app.id, 'metrika', date, 'errors', errors);
    }

    if (app.sources.umami) {
      const umamiVisits = Math.max(
        2,
        Math.round(visits * (0.5 + hash(`${app.id}|${date}|um`) * 0.22)),
      );
      const umamiStarted = Math.max(
        0,
        Math.round(umamiVisits * (0.16 + hash(`${app.id}|${date}|us`) * 0.14)),
      );
      const umamiFinished = Math.max(
        0,
        Math.round(umamiStarted * (0.4 + hash(`${app.id}|${date}|uf`) * 0.3)),
      );

      add(rows, app.id, 'umami', date, 'visits', umamiVisits);
      add(rows, app.id, 'umami', date, 'users', Math.max(1, Math.round(umamiVisits * 0.76)));
      add(rows, app.id, 'umami', date, 'pageviews', Math.round(umamiVisits * 1.42));
      add(rows, app.id, 'umami', date, 'calc_started', umamiStarted);
      add(rows, app.id, 'umami', date, 'calc_result', umamiFinished);
    }

    for (const source of ['gsc', 'webmaster'] as const) {
      if (!app.sources[source]) continue;
      const sourceSeed = hash(`${app.id}|${date}|${source}`);
      const impressions = Math.round(140 + sourceSeed * 460);
      const clicks = Math.min(
        impressions,
        Math.round(impressions * (0.008 + hash(`${app.id}|${date}|${source}|c`) * 0.04)),
      );
      const ctr = impressions > 0 ? clicks / impressions : 0;
      const position = Math.round((6 + hash(`${app.id}|${date}|${source}|p`) * 18) * 10) / 10;

      add(rows, app.id, source, date, 'search_clicks', clicks);
      add(rows, app.id, source, date, 'search_impressions', impressions);
      add(rows, app.id, source, date, 'search_ctr', ctr);
      add(rows, app.id, source, date, 'search_position', position);
    }
  }

  return rows;
}

export function generateMockMetricsForApps(
  apps: AppConfig[],
  days = 90,
  end = new Date(),
): DailyMetric[] {
  const dates = dateRange(days, end);
  return apps.flatMap((app) => generateForApp(app, dates));
}
