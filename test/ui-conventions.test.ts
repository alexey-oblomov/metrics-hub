import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = process.cwd();
const css = readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');
const html = readFileSync(path.join(root, 'public', 'index.html'), 'utf8');

function luminance(hex: string): number {
  const values = hex
    .replace('#', '')
    .match(/[a-f0-9]{2}/gi)
    ?.map((part) => Number.parseInt(part, 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));

  if (!values || values.length !== 3) throw new Error(`Не цвет: ${hex}`);
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

function contrast(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('Mission Control: визуальные конвенции', () => {
  it('палитра закреплена в CSS', () => {
    assert.match(css, /--bg:\s*#0b1120/i);
    assert.match(css, /--amber:\s*#ffb800/i);
    assert.match(css, /--cyan:\s*#00d4ff/i);
    assert.match(css, /--text:\s*#e8f0fe/i);
    assert.doesNotMatch(css, /--paper:/i);
    assert.doesNotMatch(css, /#f1eadc/i);
  });

  it('контраст текста и акцентов проходит WCAG AA', () => {
    assert.ok(contrast('#e8f0fe', '#0b1120') >= 7, 'основной текст');
    assert.ok(contrast('#ffb800', '#111827') >= 4.5, 'янтарные цифры');
    assert.ok(contrast('#8ba3c7', '#111827') >= 4.5, 'вторичный текст');
  });

  it('разметка содержит рабочую консоль, а не старую бумажную тему', () => {
    assert.match(html, /MISSION CONTROL/);
    assert.match(html, /id="summary"/);
    assert.match(html, /id="apps-body"/);
    assert.match(html, /id="chart"/);
    assert.match(html, /id="modal"/);
    assert.match(html, /id="sync"/);
  });

  it('интерактивные элементы получают pointer', () => {
    assert.match(css, /cursor:\s*pointer/);
    assert.match(css, /button:disabled/);
    assert.match(css, /cursor:\s*not-allowed/);
  });

  it('фавиконка на месте', () => {
    assert.equal(existsSync(path.join(root, 'public', 'favicon.svg')), true);
    assert.match(html, /rel="icon"/);
  });
});
