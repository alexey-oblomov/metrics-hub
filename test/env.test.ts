import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { loadEnv, parseEnv } from '../src/env.ts';

describe('parseEnv', () => {
  it('читает обычные значения, комментарии и export', () => {
    const values = parseEnv(`
# comment
FOO=bar
export BAZ="quoted value"
EMPTY=
`);
    assert.deepEqual(values, { FOO: 'bar', BAZ: 'quoted value', EMPTY: '' });
  });

  it('не разворачивает переменные и не ломается на мусоре', () => {
    const values = parseEnv('A=$B\n=bad\n1BAD=x\nGOOD=1\n');
    assert.deepEqual(values, { A: '$B', GOOD: '1' });
  });

  it('поддерживает CRLF', () => {
    assert.deepEqual(parseEnv('A=1\r\nB=2\r\n'), { A: '1', B: '2' });
  });
});

describe('loadEnv', () => {
  it('читает файл и не перетирает уже заданное окружение', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'metrics-env-'));
    const file = path.join(dir, '.env');
    const key = `METRICS_TEST_${Date.now()}`;
    writeFileSync(file, `${key}=from-file\nEXISTING=from-file\n`);

    const previous = process.env.EXISTING;
    process.env.EXISTING = 'from-shell';
    try {
      loadEnv(file);
      assert.equal(process.env[key], 'from-file');
      assert.equal(process.env.EXISTING, 'from-shell');
    } finally {
      delete process.env[key];
      if (previous === undefined) delete process.env.EXISTING;
      else process.env.EXISTING = previous;
    }
  });

  it('молча пропускает отсутствующий файл', () => {
    assert.doesNotThrow(() => loadEnv(path.join(os.tmpdir(), 'metrics-env-missing-file')));
  });
});
