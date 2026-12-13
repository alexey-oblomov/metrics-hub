import { readFileSync } from 'node:fs';
import type { AppConfig, SourceKind } from './types.ts';

export const SOURCE_KINDS: SourceKind[] = ['metrika', 'umami', 'gsc', 'webmaster'];

const SOURCE_LABELS: Record<SourceKind, string> = {
  metrika: 'Метрика',
  umami: 'Umami',
  gsc: 'Search Console',
  webmaster: 'Вебмастер',
};

const ID = /^[a-z0-9][a-z0-9-]*$/;

export function sourceLabel(source: SourceKind): string {
  return SOURCE_LABELS[source];
}

function fail(message: string): never {
  throw new Error(`apps.json: ${message}`);
}

/** Валидирует конфиг и отдаёт копию без лишних полей. */
export function parseApps(raw: unknown): AppConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    fail('ожидался непустой массив приложений');
  }

  const seen = new Set<string>();
  const apps: AppConfig[] = [];

  for (const [index, item] of raw.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail(`элемент ${index} — не объект`);
    }

    const value = item as Record<string, unknown>;
    const id = String(value.id ?? '').trim();
    const name = String(value.name ?? '').trim();
    const domain = String(value.domain ?? '').trim();

    if (!ID.test(id)) fail(`неверный id «${id}»`);
    if (seen.has(id)) fail(`id «${id}» повторяется`);
    if (!name) fail(`у ${id} пустое name`);
    if (!domain) fail(`у ${id} пустой domain`);
    if (value.demo !== undefined && typeof value.demo !== 'boolean') {
      fail(`у ${id} demo должен быть boolean`);
    }

    const rawSources = value.sources;
    if (!rawSources || typeof rawSources !== 'object' || Array.isArray(rawSources)) {
      fail(`у ${id} нет sources`);
    }

    const sources: AppConfig['sources'] = {};
    for (const [source, config] of Object.entries(rawSources)) {
      if (!SOURCE_KINDS.includes(source as SourceKind)) {
        fail(`у ${id} неизвестный источник «${source}»`);
      }
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        fail(`у ${id} источник «${source}» должен быть объектом`);
      }
      const normalized: Record<string, string> = {};
      for (const [key, entry] of Object.entries(config)) {
        if (typeof entry !== 'string' || !entry.trim()) {
          fail(`у ${id}.${source}.${key} пустое значение`);
        }
        normalized[key] = entry.trim();
      }
      sources[source as SourceKind] = normalized;
    }

    if (Object.keys(sources).length === 0) fail(`у ${id} нет ни одного источника`);

    seen.add(id);
    apps.push({ id, name, domain, sources, ...(value.demo === true ? { demo: true } : {}) });
  }

  return apps;
}

export function loadApps(filePath: string): AppConfig[] {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  return parseApps(raw);
}
