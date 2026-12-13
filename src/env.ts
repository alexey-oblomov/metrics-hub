import { existsSync, readFileSync } from 'node:fs';

/**
 * Разбирает .env без зависимостей. Поддерживает комментарии, export и кавычки.
 * Не разворачивает переменные и не делает многострочных значений.
 */
export function parseEnv(text: string): Record<string, string> {
  const result: Record<string, string> = {};

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const separator = normalized.indexOf('=');
    if (separator <= 0) continue;

    const key = normalized.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = normalized.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }

  return result;
}

/** Загружает .env, не перетирая уже заданные переменные окружения. */
export function loadEnv(filePath = '.env'): void {
  if (!existsSync(filePath)) return;

  try {
    const values = parseEnv(readFileSync(filePath, 'utf8'));
    for (const [key, value] of Object.entries(values)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // .env не должен ронять сервер: без него будет понятная ошибка токена.
  }
}
