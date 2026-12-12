import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  packageManager?: string;
  scripts?: Record<string, string>;
};

describe('пакетный менеджер', () => {
  it('закреплён pnpm, а не npm', () => {
    assert.match(pkg.packageManager ?? '', /^pnpm@\d+\./);
    assert.equal(existsSync(path.join(root, 'pnpm-lock.yaml')), true);
    assert.equal(existsSync(path.join(root, 'package-lock.json')), false);
  });

  it('скрипты не вызывают npm', () => {
    for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
      assert.doesNotMatch(script, /\bnpm\b/, `${name}: ${script}`);
    }
  });
});
