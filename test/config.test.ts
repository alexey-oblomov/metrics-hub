import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadApps, parseApps, sourceLabel } from '../src/config.ts';

const valid = [
  {
    id: 'one',
    name: 'Первое',
    domain: 'one.ru',
    sources: {
      metrika: { counterId: '1' },
      umami: { websiteId: 'one' },
      gsc: { siteUrl: 'sc-domain:one.ru' },
      webmaster: { hostId: 'https:one.ru:443' },
    },
  },
];

describe('parseApps', () => {
  it('разбирает валидный конфиг', () => {
    const apps = parseApps(valid);
    assert.equal(apps.length, 1);
    assert.equal(apps[0].id, 'one');
    assert.equal(apps[0].sources.metrika?.counterId, '1');
  });

  it('отбрасывает лишние поля', () => {
    const apps = parseApps([{ ...valid[0], extra: 'x' }]);
    assert.equal('extra' in apps[0], false);
  });

  it('падает на пустом массиве', () => {
    assert.throws(() => parseApps([]), /непустой массив/);
  });

  it('падает на повторяющемся id', () => {
    assert.throws(() => parseApps([valid[0], valid[0]]), /повторяется/);
  });

  it('падает на неверном id', () => {
    assert.throws(
      () => parseApps([{ ...valid[0], id: 'Плохой id' }]),
      /неверный id/,
    );
  });

  it('падает на пустом name и domain', () => {
    assert.throws(() => parseApps([{ ...valid[0], name: ' ' }]), /пустое name/);
    assert.throws(() => parseApps([{ ...valid[0], domain: '' }]), /пустой domain/);
  });

  it('падает на неизвестном источнике', () => {
    assert.throws(
      () => parseApps([{ ...valid[0], sources: { ga4: { id: '1' } } }]),
      /неизвестный источник/,
    );
  });

  it('падает на пустом значении источника', () => {
    assert.throws(
      () => parseApps([{ ...valid[0], sources: { metrika: { counterId: ' ' } } }]),
      /пустое значение/,
    );
  });

  it('падает без sources', () => {
    const raw = { ...valid[0], sources: {} };
    assert.throws(() => parseApps([raw]), /нет ни одного источника/);
  });

  it('загружает apps.json из проекта', () => {
    const apps = loadApps('apps.json');
    assert.ok(apps.length >= 4);
    assert.equal(apps[0].id, 'kalknalog');
    assert.equal(apps.find((app) => app.id === 'kalknalog')?.demo, undefined);
    assert.equal(apps.find((app) => app.id === 'app-template')?.demo, true);
  });
});

describe('sourceLabel', () => {
  it('отдаёт человеческие названия', () => {
    assert.equal(sourceLabel('metrika'), 'Метрика');
    assert.equal(sourceLabel('gsc'), 'Search Console');
    assert.equal(sourceLabel('webmaster'), 'Вебмастер');
  });
});
