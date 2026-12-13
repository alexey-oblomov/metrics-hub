import { fetchMetricaDaily } from './adapters/yandex-metrica.ts';
import { dateRange } from './dates.ts';
import type { MetricsStore } from './db.ts';
import { generateMockMetricsForApps } from './mock.ts';
import type { AppConfig, DailyMetric, SourceKind, SyncMode } from './types.ts';

const LIVE_SOURCES: SourceKind[] = ['metrika'];

export interface SyncResult {
  status: 'ok' | 'error';
  mode: SyncMode;
  rows: number;
  message: string;
}

function metricaRows(appId: string, daily: Awaited<ReturnType<typeof fetchMetricaDaily>>): DailyMetric[] {
  return daily.flatMap((day) => [
    { appId, source: 'metrika' as const, date: day.date, metric: 'visits', value: day.visits },
    { appId, source: 'metrika' as const, date: day.date, metric: 'users', value: day.users },
    { appId, source: 'metrika' as const, date: day.date, metric: 'pageviews', value: day.pageviews },
    {
      appId,
      source: 'metrika' as const,
      date: day.date,
      metric: 'calc_started',
      value: day.calcStarted,
    },
    {
      appId,
      source: 'metrika' as const,
      date: day.date,
      metric: 'calc_result',
      value: day.calcResult,
    },
    { appId, source: 'metrika' as const, date: day.date, metric: 'errors', value: day.errors },
  ]);
}

/**
 * Mock обновляет демо-данные. Live пока умеет только Метрику:
 * Umami, GSC и Вебмастер подключаются отдельными адаптерами.
 */
export async function runSync(
  store: MetricsStore,
  apps: AppConfig[],
  mode: SyncMode = 'mock',
  days = 90,
  end = new Date(),
): Promise<SyncResult> {
  const runId = store.startSync(mode);

  try {
    if (mode === 'mock') {
      const rows = generateMockMetricsForApps(apps, days, end);
      store.upsertMetrics(rows);
      const message = `демо-данные за ${days} дней`;
      store.finishSync(runId, 'ok', message, rows.length);
      return { status: 'ok', mode, rows: rows.length, message };
    }

    const token = process.env.YANDEX_METRIKA_TOKEN?.trim();
    if (!token) {
      throw new Error('Нет YANDEX_METRIKA_TOKEN в .env: live-синхронизация невозможна');
    }

    const activeApps = apps.filter((app) => !app.demo && app.sources.metrika?.counterId);
    if (activeApps.length === 0) {
      throw new Error('Нет приложений с настроенным счётчиком Метрики для live-режима');
    }

    const dates = dateRange(days, end);
    const from = dates[0];
    const to = dates[dates.length - 1];
    let rowsWritten = 0;
    const details: string[] = [];

    for (const app of activeApps) {
      const counterId = app.sources.metrika?.counterId ?? '';
      const daily = await fetchMetricaDaily({ counterId, token }, from, to);
      const rows = metricaRows(app.id, daily);

      // Удаляем старые демо-строки только после успешного ответа API.
      store.deleteMetricsForAppSource(app.id, 'metrika');
      for (const source of ['umami', 'gsc', 'webmaster'] as const) {
        if (!LIVE_SOURCES.includes(source)) {
          store.deleteMetricsForAppSource(app.id, source);
        }
      }
      store.upsertMetrics(rows);
      rowsWritten += rows.length;
      details.push(`${app.id}: ${daily.length} дней`);
    }

    const message = `metrika: ${details.join(', ')}; ${rowsWritten} строк`;
    store.finishSync(runId, 'ok', message, rowsWritten);
    return { status: 'ok', mode, rows: rowsWritten, message };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    store.finishSync(runId, 'error', message, 0);
    return { status: 'error', mode, rows: 0, message };
  }
}
