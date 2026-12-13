export interface MetricaDaily {
  date: string;
  visits: number;
  users: number;
  pageviews: number;
  calcStarted: number;
  calcResult: number;
  errors: number;
}

export interface MetricaOptions {
  counterId: string;
  token: string;
  fetchImpl?: typeof fetch;
}

interface MetricaGoal {
  id?: number;
  name?: string;
}

interface MetricaRow {
  dimensions?: Array<{ id?: string; name?: string } | string>;
  metrics?: number[];
}

interface MetricaResponse {
  data?: MetricaRow[];
}

export class MetricaApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'MetricaApiError';
    this.status = status;
  }
}

function normalizeGoalName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

/** Имена целей в Метрике бывают русскими и с пробелами. */
function goalKind(name: string): 'calc_started' | 'calc_result' | 'js_error' | null {
  const lower = name.trim().toLowerCase();
  const normalized = normalizeGoalName(name);

  if (
    normalized === 'js_error' ||
    normalized === 'errors' ||
    lower.includes('ошибка js') ||
    lower.includes('ошибка javascript')
  ) {
    return 'js_error';
  }
  if (normalized === 'calc_started' || lower.includes('начали расчёт') || lower.includes('начали расчет')) {
    return 'calc_started';
  }
  if (
    normalized === 'calc_result' ||
    lower.includes('дошли до результата') ||
    lower.includes('дошли до расчёта')
  ) {
    return 'calc_result';
  }
  return null;
}

function dimensionDate(row: MetricaRow): string | null {
  const dimension = row.dimensions?.[0];
  if (typeof dimension === 'string') return dimension;
  if (dimension && typeof dimension.name === 'string') return dimension.name;
  if (dimension && typeof dimension.id === 'string') return dimension.id;
  return null;
}

async function requestJson<T>(url: string, token: string, fetchImpl: typeof fetch): Promise<T> {
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `OAuth ${token}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    const suffix = body ? `: ${body.slice(0, 200)}` : '';
    throw new MetricaApiError(
      response.status,
      `Метрика API ответила ${response.status}${suffix}`,
    );
  }

  return (await response.json()) as T;
}

/**
 * Забирает дневные визиты и цели Метрики.
 * Один запрос к целям + один отчёт на приложение; в отчёте сразу все метрики.
 */
export async function fetchMetricaDaily(
  options: MetricaOptions,
  dateFrom: string,
  dateTo: string,
): Promise<MetricaDaily[]> {
  const { counterId, token } = options;
  const fetchImpl = options.fetchImpl ?? fetch;

  if (!counterId) throw new Error('Не задан counterId Метрики');
  if (!token) throw new Error('Не задан YANDEX_METRIKA_TOKEN');

  const goalsPayload = await requestJson<{ goals?: MetricaGoal[] }>(
    `https://api-metrika.yandex.net/management/v1/counter/${encodeURIComponent(counterId)}/goals`,
    token,
    fetchImpl,
  );

  const goals = goalsPayload.goals ?? [];
  const goalsByKind = new Map<'calc_started' | 'calc_result' | 'js_error', number>();
  for (const goal of goals) {
    if (goal.id === undefined || !goal.name) continue;
    const kind = goalKind(goal.name);
    if (kind && !goalsByKind.has(kind)) goalsByKind.set(kind, goal.id);
  }

  const metricNames = ['ym:s:visits', 'ym:s:users', 'ym:s:pageviews'];
  const goalIndexes: Partial<Record<'calc_started' | 'calc_result' | 'js_error', number>> = {};

  for (const goalName of ['calc_started', 'calc_result', 'js_error'] as const) {
    const id = goalsByKind.get(goalName);
    if (id !== undefined) {
      goalIndexes[goalName] = metricNames.length;
      metricNames.push(`ym:s:goal${id}reaches`);
    }
  }

  const params = new URLSearchParams({
    ids: counterId,
    date1: dateFrom,
    date2: dateTo,
    metrics: metricNames.join(','),
    dimensions: 'ym:s:date',
    sort: 'ym:s:date',
    limit: '1000',
  });

  const report = await requestJson<MetricaResponse>(
    `https://api-metrika.yandex.net/stat/v1/data?${params.toString()}`,
    token,
    fetchImpl,
  );

  const rows = report.data ?? [];
  return rows
    .map((row): MetricaDaily | null => {
      const date = dimensionDate(row);
      if (!date) return null;
      const values = row.metrics ?? [];
      const at = (index: number | undefined): number =>
        index === undefined ? 0 : Number(values[index] ?? 0);

      return {
        date,
        visits: Number(values[0] ?? 0),
        users: Number(values[1] ?? 0),
        pageviews: Number(values[2] ?? 0),
        calcStarted: at(goalIndexes.calc_started),
        calcResult: at(goalIndexes.calc_result),
        errors: at(goalIndexes.js_error),
      };
    })
    .filter((row): row is MetricaDaily => row !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}
