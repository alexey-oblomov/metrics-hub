import { DatabaseSync } from 'node:sqlite';
import { dateRange } from './dates.ts';
import { generateMockMetricsForApps } from './mock.ts';
import type {
  AppConfig,
  AppOverview,
  DailyMetric,
  Overview,
  SeriesPoint,
  SourceKind,
  SyncMode,
  Totals,
} from './types.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  config_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_metrics (
  app_id TEXT NOT NULL,
  source TEXT NOT NULL,
  date TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL,
  PRIMARY KEY (app_id, source, date, metric)
);

CREATE INDEX IF NOT EXISTS idx_daily_metrics_date ON daily_metrics(date);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  mode TEXT NOT NULL,
  message TEXT,
  rows_written INTEGER NOT NULL DEFAULT 0
);
`;

interface AppRow {
  id: string;
  name: string;
  domain: string;
}

interface MetricAggRow {
  app_id: string;
  source: string;
  metric: string;
  value: number;
}

interface SeriesRow {
  app_id: string;
  date: string;
  source: string;
  metric: string;
  value: number;
}

interface SyncRow {
  id: number;
  started_at: string;
  finished_at: string | null;
  status: string;
  mode: string;
  message: string | null;
  rows_written: number;
}

export class MetricsStore {
  private readonly db: DatabaseSync;

  constructor(file = ':memory:') {
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  private transaction(run: () => void): void {
    this.db.exec('BEGIN');
    try {
      run();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  upsertApps(apps: AppConfig[]): void {
    const statement = this.db.prepare(
      `INSERT INTO apps (id, name, domain, config_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         domain = excluded.domain,
         config_json = excluded.config_json`,
    );

    this.transaction(() => {
      for (const app of apps) {
        statement.run(app.id, app.name, app.domain, JSON.stringify(app.sources));
      }
    });
  }

  countMetrics(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM daily_metrics').get() as
      | { count: number }
      | undefined;
    return Number(row?.count ?? 0);
  }

  replaceMetrics(rows: DailyMetric[]): void {
    const statement = this.db.prepare(
      `INSERT INTO daily_metrics (app_id, source, date, metric, value)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(app_id, source, date, metric) DO UPDATE SET value = excluded.value`,
    );

    this.transaction(() => {
      this.db.exec('DELETE FROM daily_metrics');
      for (const row of rows) {
        statement.run(row.appId, row.source, row.date, row.metric, row.value);
      }
    });
  }

  upsertMetrics(rows: DailyMetric[]): void {
    const statement = this.db.prepare(
      `INSERT INTO daily_metrics (app_id, source, date, metric, value)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(app_id, source, date, metric) DO UPDATE SET value = excluded.value`,
    );

    this.transaction(() => {
      for (const row of rows) {
        statement.run(row.appId, row.source, row.date, row.metric, row.value);
      }
    });
  }

  deleteMetricsForAppSource(appId: string, source: SourceKind): void {
    this.db
      .prepare('DELETE FROM daily_metrics WHERE app_id = ? AND source = ?')
      .run(appId, source);
  }

  seedIfEmpty(apps: AppConfig[], days = 90, end = new Date()): boolean {
    if (this.countMetrics() > 0) return false;
    this.replaceMetrics(generateMockMetricsForApps(apps, days, end));
    return true;
  }

  overview(days = 30, mode: SyncMode = 'mock', now = new Date(), visibleAppIds?: string[]): Overview {
    const safeDays = Math.max(1, Math.min(365, Math.floor(days)));
    const dates = dateRange(safeDays, now);
    const from = dates[0];
    const to = dates[dates.length - 1];

    const appRows = (
      this.db
        .prepare('SELECT id, name, domain FROM apps ORDER BY name')
        .all() as unknown as AppRow[]
    ).filter((app) => !visibleAppIds || visibleAppIds.includes(app.id));

    const metricRows = this.db
      .prepare(
        `SELECT app_id, source, metric,
           CASE WHEN metric = 'search_position' THEN AVG(value) ELSE SUM(value) END AS value
         FROM daily_metrics
         WHERE date >= ? AND date <= ?
         GROUP BY app_id, source, metric`,
      )
      .all(from, to) as unknown as MetricAggRow[];

    const seriesRows = this.db
      .prepare(
        `SELECT app_id, date, source, metric, value
         FROM daily_metrics
         WHERE date >= ? AND date <= ?
           AND metric IN ('visits', 'calc_result', 'search_clicks')`,
      )
      .all(from, to) as unknown as SeriesRow[];

    const lastSyncRow = this.db
      .prepare(
        `SELECT finished_at FROM sync_runs
         WHERE status = 'ok' AND finished_at IS NOT NULL
         ORDER BY id DESC LIMIT 1`,
      )
      .get() as { finished_at: string } | undefined;

    const metrics = new Map<string, Partial<Record<SourceKind, Record<string, number>>>>();
    for (const row of metricRows) {
      const appMetrics = metrics.get(row.app_id) ?? {};
      const sourceMetrics = appMetrics[row.source as SourceKind] ?? {};
      sourceMetrics[row.metric] = Number(row.value);
      appMetrics[row.source as SourceKind] = sourceMetrics;
      metrics.set(row.app_id, appMetrics);
    }

    // CTR нельзя суммировать по дням: это отношение, а не счётчик.
    for (const appMetrics of metrics.values()) {
      for (const source of ['gsc', 'webmaster'] as const) {
        const sourceMetrics = appMetrics[source];
        if (!sourceMetrics) continue;
        const impressions = Number(sourceMetrics.search_impressions ?? 0);
        const clicks = Number(sourceMetrics.search_clicks ?? 0);
        sourceMetrics.search_ctr = impressions > 0 ? clicks / impressions : 0;
      }
    }

    const series = new Map<string, SeriesPoint>();
    for (const app of appRows) {
      for (const date of dates) {
        series.set(`${app.id}|${date}`, {
          date,
          metrikaVisits: 0,
          umamiVisits: 0,
          searchClicks: 0,
          calcResult: 0,
        });
      }
    }

    for (const row of seriesRows) {
      const point = series.get(`${row.app_id}|${row.date}`);
      if (!point) continue;
      if (row.source === 'metrika' && row.metric === 'visits') {
        point.metrikaVisits = Number(row.value);
      }
      if (row.source === 'umami' && row.metric === 'visits') {
        point.umamiVisits = Number(row.value);
      }
      if (row.source === 'gsc' && row.metric === 'search_clicks') {
        point.searchClicks = Number(row.value);
      }
      if (row.source === 'metrika' && row.metric === 'calc_result') {
        point.calcResult = Number(row.value);
      }
    }

    const apps: AppOverview[] = appRows.map((app) => ({
      id: app.id,
      name: app.name,
      domain: app.domain,
      metrics: metrics.get(app.id) ?? {},
      series: dates.map(
        (date): SeriesPoint =>
          series.get(`${app.id}|${date}`) ?? {
            date,
            metrikaVisits: 0,
            umamiVisits: 0,
            searchClicks: 0,
            calcResult: 0,
          },
      ),
      lastSync: lastSyncRow?.finished_at ?? null,
    }));

    const totals: Totals = {
      apps: apps.length,
      metrikaVisits: 0,
      umamiVisits: 0,
      calcResult: 0,
      searchClicks: 0,
      errors: 0,
    };

    for (const app of apps) {
      totals.metrikaVisits += app.metrics.metrika?.visits ?? 0;
      totals.umamiVisits += app.metrics.umami?.visits ?? 0;
      totals.calcResult += app.metrics.metrika?.calc_result ?? 0;
      totals.searchClicks += app.metrics.gsc?.search_clicks ?? 0;
      totals.errors += app.metrics.metrika?.errors ?? 0;
    }

    totals.metrikaVisits = Math.round(totals.metrikaVisits);
    totals.umamiVisits = Math.round(totals.umamiVisits);
    totals.calcResult = Math.round(totals.calcResult);
    totals.searchClicks = Math.round(totals.searchClicks);
    totals.errors = Math.round(totals.errors);

    return {
      days: safeDays,
      generatedAt: new Date().toISOString(),
      mode,
      apps,
      totals,
    };
  }

  appOverview(
    id: string,
    days = 30,
    mode: SyncMode = 'mock',
    now = new Date(),
    visibleAppIds?: string[],
  ): AppOverview | null {
    return this.overview(days, mode, now, visibleAppIds).apps.find((app) => app.id === id) ?? null;
  }

  startSync(mode: SyncMode): number {
    const result = this.db
      .prepare('INSERT INTO sync_runs (started_at, status, mode) VALUES (?, ?, ?)')
      .run(new Date().toISOString(), 'running', mode);
    return Number(result.lastInsertRowid);
  }

  finishSync(
    id: number,
    status: 'ok' | 'error',
    message: string,
    rowsWritten: number,
  ): void {
    this.db
      .prepare(
        `UPDATE sync_runs
         SET finished_at = ?, status = ?, message = ?, rows_written = ?
         WHERE id = ?`,
      )
      .run(new Date().toISOString(), status, message, rowsWritten, id);
  }

  syncRuns(limit = 10): SyncRow[] {
    return this.db
      .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?')
      .all(Math.max(1, Math.min(100, Math.floor(limit)))) as unknown as SyncRow[];
  }
}
