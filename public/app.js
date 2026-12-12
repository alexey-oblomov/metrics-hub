const state = { days: 30, data: null, loading: false };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const numberFormat = new Intl.NumberFormat('ru-RU');
const percentFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' });

const els = {
  mode: $('#mode'),
  sync: $('#sync'),
  summary: $('#summary'),
  status: $('#status'),
  updated: $('#updated'),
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
  els.sync.textContent = isLoading ? 'Загрузка…' : 'Синхронизировать';
  if (isLoading) setStatus('Загрузка…');
}

function renderSummary(data) {
  const totals = data.totals;
  const cards = [
    { label: 'Приложений', value: int(totals.apps), hint: 'в конфиге' },
    { label: 'Метрика', value: int(totals.metrikaVisits), hint: `визиты за ${data.days} дн.`, className: 'accent' },
    { label: 'Umami', value: int(totals.umamiVisits), hint: `визиты за ${data.days} дн.`, className: 'blue' },
    { label: 'Цели', value: int(totals.calcResult), hint: 'calc_result' },
    { label: 'Поиск', value: int(totals.searchClicks), hint: 'клики GSC' },
  ];

  els.summary.innerHTML = cards
    .map(
      (card) => `
        <div class="card ${card.className ?? ''}">
          <div class="card-label">${card.label}</div>
          <div class="card-value">${card.value}</div>
          <div class="card-hint">${card.hint}</div>
        </div>`,
    )
    .join('');
}

function renderTable(data) {
  if (data.apps.length === 0) {
    els.body.innerHTML = '<tr><td colspan="7" class="empty">Пока нет приложений в конфиге.</td></tr>';
    return;
  }

  els.body.innerHTML = data.apps
    .map((app) => {
      const metrika = app.metrics.metrika ?? {};
      const umami = app.metrics.umami ?? {};
      const gsc = app.metrics.gsc ?? {};
      return `
        <tr data-app="${escapeHtml(app.id)}" tabindex="0" aria-label="Открыть ${escapeHtml(app.name)}">
          <td>
            <span class="app-name">${escapeHtml(app.name)}</span>
            <span class="app-domain">${escapeHtml(app.domain)}</span>
          </td>
          <td class="num">${int(metrika.visits)}</td>
          <td class="num">${int(umami.visits)}</td>
          <td class="num">${int(metrika.calc_result)}</td>
          <td class="num search">${int(gsc.search_clicks)}<small>${int(gsc.search_impressions)} показов</small></td>
          <td class="num">${int(metrika.errors)}</td>
          <td><span class="chip">${shortDate(app.lastSync?.slice(0, 10))}</span></td>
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

  els.mode.textContent = data.mode === 'live' ? 'live' : 'демо';
  els.mode.classList.toggle('live', data.mode === 'live');
  els.mode.title =
    data.mode === 'live' ? 'Реальные данные из API' : 'Демо-данные, API ещё не подключены';

  renderSummary(data);
  renderTable(data);

  setStatus(`Приложений: ${data.apps.length}. Период: ${data.days} дней`);
  els.updated.textContent = `Обновлено ${dateTime(data.generatedAt)}`;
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
  const gsc = app.metrics.gsc ?? {};

  els.modalCards.innerHTML = [
    { label: 'Визиты', value: int(n(metrika.visits) + n(umami.visits)), hint: 'Метрика + Umami' },
    { label: 'Цели', value: int(metrika.calc_result), hint: 'calc_result' },
    { label: 'Поиск', value: int(gsc.search_clicks), hint: 'клики GSC' },
    { label: 'Ошибки', value: int(metrika.errors), hint: 'js_error' },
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

  els.modalChart.innerHTML = renderChart(app.series);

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

function renderChart(series) {
  if (!series || series.length < 2) {
    return '<p class="empty">Нет данных за период.</p>';
  }

  const width = 780;
  const height = 220;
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
      return `<line x1="${padding}" y1="${lineY}" x2="${width - padding}" y2="${lineY}" stroke="#cfc4b1" stroke-width="1" />
        <text x="${padding - 8}" y="${lineY + 4}" fill="#6b6457" font-size="10" text-anchor="end">${int(value)}</text>`;
    })
    .join('');

  const lines = [
    { key: 'metrikaVisits', color: '#b83a1c', label: 'Метрика' },
    { key: 'umamiVisits', color: '#2348b8', label: 'Umami' },
  ]
    .map((line) => {
      const points = series.map((point, index) => `${x(index)},${y(point[line.key])}`).join(' ');
      return `<polyline points="${points}" fill="none" stroke="${line.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`;
    })
    .join('');

  const first = series[0].date;
  const last = series[series.length - 1].date;
  const labels = `<text x="${padding}" y="${height - 8}" fill="#6b6457" font-size="10">${shortDate(first)}</text>
    <text x="${width - padding}" y="${height - 8}" fill="#6b6457" font-size="10" text-anchor="end">${shortDate(last)}</text>`;

  return `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Визиты Метрики и Umami за период">
      ${grid}
      ${lines}
      ${labels}
    </svg>
    <div class="legend">
      <span><i class="dot" style="background:#b83a1c"></i>Метрика</span>
      <span><i class="dot" style="background:#2348b8"></i>Umami</span>
    </div>`;
}

async function syncNow() {
  if (state.loading) return;
  els.sync.disabled = true;
  els.sync.textContent = 'Синхронизация…';
  setStatus('Синхронизация…');
  try {
    const result = await api('/api/sync', { method: 'POST' });
    if (result.status !== 'ok') throw new Error(result.message || 'Синхронизация не удалась');
    showToast(`Обновлено: ${int(result.rows)} строк`);
    await load();
  } catch (error) {
    setStatus(`Ошибка: ${error.message}`, true);
    showToast(error.message, true);
    els.sync.disabled = false;
    els.sync.textContent = 'Синхронизировать';
  }
}

async function load() {
  if (state.loading) return;
  setLoading(true);
  try {
    state.data = await api(`/api/overview?days=${state.days}`);
    render();
  } catch (error) {
    setStatus(`Ошибка: ${error.message}`, true);
    els.summary.innerHTML = '';
    els.body.innerHTML = `<tr><td colspan="7" class="empty">Не удалось загрузить данные.</td></tr>`;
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
