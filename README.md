# metrics-hub

[![CI](https://github.com/alexey-oblomov/metrics-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/alexey-oblomov/metrics-hub/actions/workflows/ci.yml)

Сводный дашборд метрик для приложений «Сто проектов». Один экран вместо кабинетов Метрики, Umami и Search Console.

![Дашборд](docs/dashboard.png)

Live-режим с реальной Метрикой:

![Live](docs/dashboard-live.png)

## Варианты дизайна

Пять направлений на одних данных: [design-previews](design-previews/README.md). Там же HTML-макеты и скриншоты.

## Запуск

```powershell
pnpm install
pnpm run typecheck
pnpm test
pnpm start
```

Открыть `http://127.0.0.1:4310`.

По умолчанию `METRICS_MODE=mock`: база заполняется детерминированными демо-данными за 90 дней, реальные API не вызываются.

## Визуальный язык

Mission Control: тёмный фон `#0b1120`, панели `#111827`, янтарные цифры `#ffb800`, циан `#00d4ff`, моноширинные подписи. Пять альтернативных направлений лежат в [design-previews](design-previews/README.md), выбран этот.

## Что показывает

- карточки: приложения, визиты Метрики, визиты Umami, `calc_result`, клики GSC;
- таблицу приложений: Метрика, Umami, цели, поиск, ошибки, последний синк;
- карточку приложения: график визитов, разбивка по источникам, воронка, поиск, ошибки;
- период 7/30/90 дней и ручную синхронизацию.

## Конфиг приложений

`apps.json` — публичные идентификаторы, без секретов:

```json
{
  "id": "kalknalog",
  "name": "Калкналог",
  "domain": "kalknalog.ru",
  "sources": {
    "metrika": { "counterId": "114845830" },
    "umami": { "websiteId": "..." },
    "gsc": { "siteUrl": "sc-domain:kalknalog.ru" },
    "webmaster": { "hostId": "https:kalknalog.ru:443" }
  }
}
```

Источники можно указывать частично: у приложения может не быть Вебмастера или GSC.

## Секреты

Скопировать `.env.example` в `.env` и заполнить только нужное. Секреты не коммитятся.

- `YANDEX_METRIKA_TOKEN` — OAuth-приложение с `metrika:read`.
- `YANDEX_WEBMASTER_TOKEN` — OAuth-приложение Вебмастера.
- `UMAMI_API_KEY` — Umami Cloud → Settings → API keys. Ключ доступен только на Pro, $20/мес; на Hobby API нет.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` — OAuth Search Console.
- `GOOGLE_SERVICE_ACCOUNT_JSON` — альтернатива OAuth; service account должен быть владельцем/пользователем GSC.

## Live-режим

Сейчас live умеет только Метрику:

```env
METRICS_MODE=live
YANDEX_METRIKA_TOKEN=...
```

`pnpm sync` забирает дневные визиты и цели через Management и Reporting API. Приложения с `"demo": true` в `apps.json` в live не синхронизируются и не показываются.

Чтобы `calc_started` и `calc_result` были не нулями, в Метрике нужны цели типа JavaScript-событие с такими идентификаторами. `js_error` уже есть как «Ошибка JS».

## API

| Метод | Что делает |
|---|---|
| `GET /api/health` | статус, режим, число приложений и строк |
| `GET /api/overview?days=30` | сводка по всем приложениям |
| `GET /api/apps/:id?days=30` | одно приложение |
| `POST /api/sync` | синхронизация; в mock обновляет демо-данные |
| `GET /api/sync-runs` | последние запуски |

## Источники и ограничения

- **Метрика:** 5 000 запросов/день, 200 отчётов/5 минут, 3 параллельных; OAuth `metrika:read`.
- **Umami Cloud:** 50 вызовов/15 секунд на API key; база `https://api.umami.is/v1`.
- **GSC:** только верхние строки, `rowLimit` до 25 000, задержка данных; OAuth `webmasters.readonly`.
- **Вебмастер:** API 4.1, нужен user-id и host-id.
- **Часовые пояса:** GSC — America/Los_Angeles, Метрика — пояс счётчика, Umami — UTC. В MVP храним дату источника как есть; при подключении live-адаптеров нормализация будет отдельным слоем.

Метрика и Umami — независимые источники трафика, их цифры не суммируются. GSC — поиск, а не трафик.

## Структура

```
src/
  server.ts        HTTP API и статика
  db.ts            SQLite (node:sqlite), схема и запросы
  mock.ts          детерминированные демо-данные
  config.ts        apps.json, валидация
  sync.ts          запуск синхронизации
  sync-cli.ts      ручной прогон
  dates.ts         даты
public/
  index.html       дашборд
  app.js           рендер, график, модальное окно
  styles.css       тёмная тема
test/
  config.test.ts
  metrics.test.ts
  store.test.ts
  server.test.ts
```

## Дальше

1. Live-адаптеры Метрики, Umami, GSC и Вебмастера.
2. `apps.json` на все приложения.
3. Cron/планировщик и алерты.
4. VPS и бэкап SQLite.
