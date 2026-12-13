const state = { days: 30, data: null, loading: false };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const numberFormat = new Intl.NumberFormat('ru-RU');
const percentFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' });

const els = {
  mode: $('#mode'),
  sync: $('#sync'),
  unitCode: $('#unit-code'),
  periodLabel: $('#period-label'),
  periodDays: $('#period-days'),
  heroTotal: $('#hero-total'),
  heroSpark: $('#hero-spark'),
  summary: $('#summary'),
  chart: $('#chart'),
  status: $('#status'),
  updated: $('#updated'),
  appsCount: $('#apps-count'),
  avgVisits: $('#avg-visits'),
  goalRate: $('#goal-rate'),
  errorsTotal: $('#errors-total'),
  body: $('#apps-body'),
  modal: $('#modal'),
  modalTitle: $('#modal-title'),
  modalDomain: $('#modal-domain'),
  modalCards: $('#modal-cards'),
  modalChart: $('#modal-chart'),
  modalSources: $('#modal-sources'),
  modalClose: $('#modal-close'),
  toast: $('#toast'),
};

const n = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const int = (value) => numberFormat.format(Math.round(n(value)));
const pct = (value) => `${percentFormat.format(n(value) * 100)}%`;
const pos = (value) => percentFormat.format(n(value));
const hasSource = (data, source) => data.apps.some((app) => Boolean(app.metrics[source]));

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

const shortDate = (iso) => {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
};

const dateTime = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { Accept: 'application/json' },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

let toastTimer;

function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3500);
}

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle('error', isError);
}

function setLoading(isLoading) {
  state.loading = isLoading;
  els.sync.disabled = isLoading;
  els.sync.textContent = isLoading ? 'SYNCING...' : 'SYNC NOW';
  if (isLoading) setStatus('LOADING...');
}

function sparkline(series, color = '#FFB800') {
  if (!series || series.length < 2) return '';
  const width = 230;
  const height = 54;
  const max = Math.max(1, ...series.map((point) => n(point.metrikaVisits)));
  const points = series
    .map((point, index) => {
      const x = (index * width) / Math.max(1, series.length - 1);
      const y = height - (n(point.metrikaVisits) / max) * height;
      return `${x},${y}`;
    })
    .join(' ');
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" /></svg>`;
}

function renderSummary(data) {
  const totals = data.totals;
  const hasUmami = hasSource(data, 'umami');
  const hasGsc = hasSource(data, 'gsc');
  const readouts = [
    {
      label: 'UMAMI / VISITS',
      value: hasUmami ? int(totals.umamiVisits) : '—',
      className: 'cyan',
    },
    { label: 'CALC_RESULT', value: int(totals.calcResult), className: '' },
    { label: 'GSC / CLICKS', value: hasGsc ? int(totals.searchClicks) : '—', className: 'green' },
  ];

  els.summary.innerHTML = readouts
    .map(
      (readout) => `
        <div class="panel readout ${readout.className}">
          <span class="readout-label">${readout.label}</span>
          <strong>${readout.value}</strong>
        </div>`,
    )
    .join('');
}

function renderTable(data) {
  if (data.apps.length === 0) {
    els.body.innerHTML = '<tr><td colspan="6" class="empty">Пока нет приложений в конфиге.</td></tr>';
    return;
  }

  els.body.innerHTML = data.apps
    .map((app) => {
      const metrika = app.metrics.metrika ?? {};
      const umami = app.metrics.umami;
      const gsc = app.metrics.gsc;
      const errors = n(metrika.errors);
      const statusClass = errors > 2 ? 'bad' : errors > 0 ? 'warn' : '';
      const umamiValue = umami ? int(umami.visits) : '—';
      const searchValue = gsc ? int(gsc.search_clicks) : '—';
      const impressions = gsc ? int(gsc.search_impressions) : '—';
      return `
        <tr data-app="${escapeHtml(app.id)}" tabindex="0" aria-label="Открыть ${escapeHtml(app.name)}">
          <td class="name">
            <i class="sig ${statusClass}"></i>
            ${escapeHtml(app.name)}
            <small>${escapeHtml(app.domain)}</small>
          </td>
          <td>${int(metrika.visits)}</td>
          <td>${umamiValue}</td>
          <td>${int(metrika.calc_result)}</td>
          <td class="search">${searchValue}<small>${impressions} показов</small></td>
          <td>${int(errors)}</td>
        </tr>`;
    })
    .join('');

  $$('#apps-body tr[data-app]').forEach((row) => {
    row.addEventListener('click', () => openApp(row.dataset.app));
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openApp(row.dataset.app);
      }
    });
  });
}

function render() {
  const { data } = state;
  if (!data) return;

  const kalk = data.apps.find((app) => app.id === 'kalknalog') ?? data.apps[0];
  const totals = data.totals;

  els.mode.textContent = data.mode === 'live' ? 'LIVE' : 'DEMO';
  els.mode.closest('.console-status')?.classList.toggle('live', data.mode === 'live');
  els.mode.title =
    data.mode === 'live' ? 'Реальные данные из API' : 'Демо-данные, API ещё не подключены';
  els.unitCode.textContent = `MC / ${String(data.apps.length).padStart(2, '0')}`;
  els.periodLabel.textContent = `${data.days} DAY WINDOW`;
  els.periodDays.textContent = data.days;
  els.heroTotal.textContent = int(totals.metrikaVisits);
  els.heroSpark.innerHTML = kalk ? sparkline(kalk.series) : '';

  renderSummary(data);
  renderTable(data);

  els.chart.innerHTML = kalk
    ? renderChart(kalk.series, { width: 620, height: 190 })
    : '<p class="empty">Нет данных за период.</p>';

  els.appsCount.textContent = int(totals.apps);
  els.avgVisits.textContent = int(totals.metrikaVisits / Math.max(1, data.days));
  els.goalRate.textContent = totals.metrikaVisits
    ? pct(totals.calcResult / totals.metrikaVisits)
    : '0%';
  els.errorsTotal.textContent = int(totals.errors);

  const unitLabel = data.apps.length === 1 ? 'UNIT' : 'UNITS';
  setStatus(`${data.apps.length} ${unitLabel} / ${data.days} DAYS`);
  els.updated.textContent = `GENERATED / ${dateTime(data.generatedAt)}`;
}

function formatValue(key, value) {
  if (key === 'search_ctr') return pct(value);
  if (key === 'search_position') return pos(value);
  return int(value);
}

const SOURCE_FIELDS = [
  {
    key: 'metrika',
    title: 'Яндекс Метрика',
    fields: [
      ['visits', 'Визиты'],
      ['users', 'Пользователи'],
      ['pageviews', 'Просмотры'],
      ['calc_started', 'Начали расчёт'],
      ['calc_result', 'Дошли до результата'],
      ['errors', 'Ошибки JS'],
    ],
  },
  {
    key: 'umami',
    title: 'Umami',
    fields: [
      ['visits', 'Визиты'],
      ['users', 'Посетители'],
      ['pageviews', 'Просмотры'],
      ['calc_started', 'Начали расчёт'],
      ['calc_result', 'Дошли до результата'],
    ],
  },
  {
    key: 'gsc',
    title: 'Google Search Console',
    fields: [
      ['search_clicks', 'Клики'],
      ['search_impressions', 'Показы'],
      ['search_ctr', 'CTR'],
      ['search_position', 'Средняя позиция'],
    ],
  },
  {
    key: 'webmaster',
    title: 'Яндекс Вебмастер',
    fields: [
      ['search_clicks', 'Клики'],
      ['search_impressions', 'Показы'],
      ['search_ctr', 'CTR'],
      ['search_position', 'Средняя позиция'],
    ],
  },
];

function openApp(id) {
  const app = state.data?.apps.find((item) => item.id === id);
  if (!app) return;

  els.modalTitle.textContent = app.name;
  els.modalDomain.textContent = app.domain;

  const metrika = app.metrics.metrika ?? {};
  const umami = app.metrics.umami ?? {};
  const gsc = app.metrics.gsc;
  const searchValue = gsc ? int(gsc.search_clicks) : '—';

  els.modalCards.innerHTML = [
    { label: 'VISITS', value: int(n(metrika.visits) + n(umami.visits)), hint: 'METRIKA + UMAMI' },
    { label: 'CALC_RESULT', value: int(metrika.calc_result), hint: 'GOALS' },
    { label: 'SEARCH', value: searchValue, hint: 'GSC CLICKS' },
    { label: 'ERRORS', value: int(metrika.errors), hint: 'JS_ERROR' },
  ]
    .map(
      (card) => `
        <div class="card">
          <div class="card-label">${card.label}</div>
          <div class="card-value">${card.value}</div>
          <div class="card-hint">${card.hint}</div>
        </div>`,
    )
    .join('');

  els.modalChart.innerHTML = renderChart(app.series, { width: 780, height: 220 });

  const sourceCards = SOURCE_FIELDS.map((source) => {
    const metrics = app.metrics[source.key];
    if (!metrics) return '';
    const rows = source.fields
      .map(
        ([key, label]) =>
          `<div><dt>${label}</dt><dd>${formatValue(key, metrics[key])}</dd></div>`,
      )
      .join('');
    return `<div class="source-card"><h3>${source.title}</h3><dl>${rows}</dl></div>`;
  }).join('');

  els.modalSources.innerHTML = sourceCards || '<p class="empty">Нет данных по источникам.</p>';
  els.modal.hidden = false;
  document.body.style.overflow = 'hidden';
  els.modalClose.focus();
}

function closeModal() {
  els.modal.hidden = true;
  document.body.style.overflow = '';
}

function renderChart(series, options = {}) {
  if (!series || series.length < 2) {
    return '<p class="empty">Нет данных за период.</p>';
  }

  const width = options.width ?? 780;
  const height = options.height ?? 220;
  const padding = 28;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;
  const max = Math.max(1, ...series.map((point) => Math.max(point.metrikaVisits, point.umamiVisits)));
  const x = (index) => padding + (index * innerWidth) / Math.max(1, series.length - 1);
  const y = (value) => height - padding - (n(value) / max) * innerHeight;

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((part) => {
      const value = Math.round(max * part);
      const lineY = y(value);
      return `<line x1="${padding}" y1="${lineY}" x2="${width - padding}" y2="${lineY}" stroke="#1E3A5F" stroke-width="1" />
        <text x="${padding - 8}" y="${lineY + 4}" fill="#4A6080" font-size="10" text-anchor="end">${int(value)}</text>`;
    })
    .join('');

  const lines = [
    { key: 'metrikaVisits', color: '#FFB800' },
    { key: 'umamiVisits', color: '#00D4FF' },
  ]
    .map((line) => {
      const points = series.map((point, index) => `${x(index)},${y(point[line.key])}`).join(' ');
      return `<polyline points="${points}" fill="none" stroke="${line.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`;
    })
    .join('');

  const first = series[0].date;
  const last = series[series.length - 1].date;
  const labels = `<text x="${padding}" y="${height - 8}" fill="#4A6080" font-size="10">${shortDate(first)}</text>
    <text x="${width - padding}" y="${height - 8}" fill="#4A6080" font-size="10" text-anchor="end">${shortDate(last)}</text>`;

  return `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Визиты Метрики и Umami за период">
      ${grid}
      ${lines}
      ${labels}
    </svg>
    <div class="legend">
      <span><i style="background:#FFB800"></i>Метрика</span>
      <span><i style="background:#00D4FF"></i>Umami</span>
    </div>`;
}

async function syncNow() {
  if (state.loading) return;
  els.sync.disabled = true;
  els.sync.textContent = 'SYNCING...';
  setStatus('SYNCING...');
  try {
    const result = await api('/api/sync', { method: 'POST' });
    if (result.status !== 'ok') throw new Error(result.message || 'Синхронизация не удалась');
    showToast(`SYNC COMPLETE / ${int(result.rows)} ROWS`);
    await load();
  } catch (error) {
    setStatus(`ERROR / ${error.message}`, true);
    showToast(error.message, true);
    els.sync.disabled = false;
    els.sync.textContent = 'SYNC NOW';
  }
}

async function load() {
  if (state.loading) return;
  setLoading(true);
  try {
    state.data = await api(`/api/overview?days=${state.days}`);
    render();
  } catch (error) {
    setStatus(`ERROR / ${error.message}`, true);
    els.summary.innerHTML = '';
    els.body.innerHTML = `<tr><td colspan="6" class="empty">Не удалось загрузить данные.</td></tr>`;
  } finally {
    setLoading(false);
  }
}

$$('.range button').forEach((button) => {
  button.addEventListener('click', () => {
    state.days = Number(button.dataset.days);
    $$('.range button').forEach((item) => item.classList.toggle('active', item === button));
    load();
  });
});

els.sync.addEventListener('click', syncNow);
els.modalClose.addEventListener('click', closeModal);
els.modal.addEventListener('click', (event) => {
  if (event.target === els.modal) closeModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !els.modal.hidden) closeModal();
});

load();
