export type SourceKind = 'metrika' | 'umami' | 'gsc' | 'webmaster';

export type SyncMode = 'mock' | 'live';

export interface AppConfig {
  id: string;
  name: string;
  domain: string;
  sources: Partial<Record<SourceKind, Record<string, string>>>;
  /** Демо-заготовка: в live-режиме не синхронизируется и не показывается. */
  demo?: boolean;
}

export interface DailyMetric {
  appId: string;
  source: SourceKind;
  date: string;
  metric: string;
  value: number;
}

export interface SeriesPoint {
  date: string;
  metrikaVisits: number;
  umamiVisits: number;
  searchClicks: number;
  calcResult: number;
}

export interface AppOverview {
  id: string;
  name: string;
  domain: string;
  metrics: Partial<Record<SourceKind, Record<string, number>>>;
  series: SeriesPoint[];
  lastSync: string | null;
}

export interface Totals {
  apps: number;
  metrikaVisits: number;
  umamiVisits: number;
  calcResult: number;
  searchClicks: number;
  errors: number;
}

export interface Overview {
  days: number;
  generatedAt: string;
  mode: SyncMode;
  apps: AppOverview[];
  totals: Totals;
}
