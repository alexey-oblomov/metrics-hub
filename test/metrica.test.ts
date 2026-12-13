import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fetchMetricaDaily, MetricaApiError } from '../src/adapters/yandex-metrica.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Response): typeof fetch {
  return (async (input: string, init?: RequestInit) =>
    handler(String(input), init)) as unknown as typeof fetch;
}

describe('fetchMetricaDaily', () => {
  it('разбирает визиты и цели по именам', async () => {
    const urls: string[] = [];
    const authorizations: string[] = [];
    const fetchImpl = fakeFetch((url, init) => {
      urls.push(url);
      authorizations.push(new Headers(init?.headers).get('Authorization') ?? '');
      if (url.includes('/goals')) {
        return jsonResponse({
          goals: [
            { id: 101, name: 'calc_started' },
            { id: 102, name: 'calc_result' },
            { id: 103, name: 'js_error' },
          ],
        });
      }
      return jsonResponse({
        data: [
          {
            dimensions: [{ name: '2026-12-12' }],
            metrics: [12, 9, 22, 4, 3, 1],
          },
          {
            dimensions: [{ name: '2026-12-11' }],
            metrics: [10, 8, 20, 3, 2, 0],
          },
        ],
      });
    });

    const rows = await fetchMetricaDaily(
      { counterId: '114845830', token: 'test-token', fetchImpl },
      '2026-12-11',
      '2026-12-12',
    );

    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], {
      date: '2026-12-11',
      visits: 10,
      users: 8,
      pageviews: 20,
      calcStarted: 3,
      calcResult: 2,
      errors: 0,
    });
    assert.equal(rows[1].date, '2026-12-12');
    assert.equal(rows[1].calcResult, 3);
    assert.ok(urls[1].includes('ym%3As%3Agoal101reaches'));
    assert.ok(authorizations.every((value) => value === 'OAuth test-token'));
  });

  it('без целей отдаёт нули, а не падает', async () => {
    const fetchImpl = fakeFetch((url) => {
      if (url.includes('/goals')) return jsonResponse({ goals: [] });
      return jsonResponse({
        data: [{ dimensions: [{ name: '2026-12-12' }], metrics: [7, 6, 9] }],
      });
    });

    const rows = await fetchMetricaDaily(
      { counterId: '1', token: 't', fetchImpl },
      '2026-12-12',
      '2026-12-12',
    );
    assert.equal(rows[0].visits, 7);
    assert.equal(rows[0].calcStarted, 0);
    assert.equal(rows[0].errors, 0);
  });

  it('узнаёт цель «Ошибка JS» по русскому имени', async () => {
    let reportUrl = '';
    const fetchImpl = fakeFetch((url) => {
      if (url.includes('/goals')) {
        return jsonResponse({ goals: [{ id: 728245544, name: 'Ошибка JS' }] });
      }
      reportUrl = url;
      return jsonResponse({
        data: [{ dimensions: [{ name: '2026-12-12' }], metrics: [3, 3, 5, 2] }],
      });
    });

    const rows = await fetchMetricaDaily(
      { counterId: '114845830', token: 't', fetchImpl },
      '2026-12-12',
      '2026-12-12',
    );
    assert.equal(rows[0].errors, 2);
    assert.ok(reportUrl.includes('ym%3As%3Agoal728245544reaches'));
  });

  it('пустой ответ API — пустой массив', async () => {
    const fetchImpl = fakeFetch((url) =>
      url.includes('/goals') ? jsonResponse({ goals: [] }) : jsonResponse({ data: [] }),
    );
    assert.deepEqual(
      await fetchMetricaDaily({ counterId: '1', token: 't', fetchImpl }, '2026-12-01', '2026-12-12'),
      [],
    );
  });

  it('пробрасывает статус ошибки без токена в тексте', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ message: 'forbidden' }, 403));
    await assert.rejects(
      () =>
        fetchMetricaDaily(
          { counterId: '1', token: 'secret-token', fetchImpl },
          '2026-12-01',
          '2026-12-12',
        ),
      (error: unknown) => {
        assert.ok(error instanceof MetricaApiError);
        assert.equal(error.status, 403);
        assert.equal(error.message.includes('secret-token'), false);
        return true;
      },
    );
  });

  it('падает без токена до запроса', async () => {
    let called = false;
    const fetchImpl = fakeFetch(() => {
      called = true;
      return jsonResponse({});
    });
    await assert.rejects(
      () => fetchMetricaDaily({ counterId: '1', token: '', fetchImpl }, '2026-12-01', '2026-12-12'),
      /YANDEX_METRIKA_TOKEN/,
    );
    assert.equal(called, false);
  });
});
