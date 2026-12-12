import type { MetricsStore } from './db.ts';
import { generateMockMetricsForApps } from './mock.ts';
import type { AppConfig, SyncMode } from './types.ts';

export interface SyncResult {
  status: 'ok' | 'error';
  mode: SyncMode;
  rows: number;
  message: string;
}

/**
 * Пока live-адаптеры не подключены, mock-режим обновляет демо-данные.
 * Ошибка одного источника в будущем не должна ронять остальные.
 */
export function runSync(
  store: MetricsStore,
  apps: AppConfig[],
  mode: SyncMode = 'mock',
  days = 90,
  end = new Date(),
): SyncResult {
  const runId = store.startSync(mode);

  try {
    if (mode !== 'mock') {
      throw new Error(
        'Live-синхронизация ещё не подключена: нужны токены и адаптеры Метрики, Umami и GSC.',
      );
    }

    const rows = generateMockMetricsForApps(apps, days, end);
    store.upsertMetrics(rows);
    const message = `демо-данные за ${days} дней`;
    store.finishSync(runId, 'ok', message, rows.length);

    return { status: 'ok', mode, rows: rows.length, message };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    store.finishSync(runId, 'error', message, 0);
    return { status: 'error', mode, rows: 0, message };
  }
}
