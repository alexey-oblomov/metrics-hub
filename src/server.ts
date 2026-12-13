import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApps } from './config.ts';
import { MetricsStore } from './db.ts';
import { loadEnv } from './env.ts';
import { runSync } from './sync.ts';
import type { AppConfig, SyncMode } from './types.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/vnd.microsoft.icon',
};

export interface ServerOptions {
  store: MetricsStore;
  apps: AppConfig[];
  mode: SyncMode;
  publicDir: string;
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(text);
}

function parseDays(value: string | null): number {
  const parsed = Number(value ?? 30);
  if (!Number.isFinite(parsed)) return 30;
  return Math.max(1, Math.min(365, Math.floor(parsed)));
}

function serveStatic(
  request: IncomingMessage,
  response: ServerResponse,
  publicDir: string,
  pathname: string,
): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;

  const root = path.resolve(publicDir);
  const relative = pathname === '/' ? '/index.html' : pathname;
  const target = path.resolve(root, `.${relative}`);

  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return false;
  if (!existsSync(target) || !statSync(target).isFile()) return false;

  response.writeHead(200, {
    'Content-Type': MIME[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  if (request.method === 'HEAD') {
    response.end();
    return true;
  }
  createReadStream(target).pipe(response);
  return true;
}

export function createMetricsServer(options: ServerOptions): Server {
  const { store, mode, publicDir } = options;
  const apps = mode === 'live' ? options.apps.filter((app) => !app.demo) : options.apps;
  const visibleAppIds = apps.map((app) => app.id);

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === '/api/health') {
        sendJson(response, 200, {
          ok: true,
          mode,
          apps: apps.length,
          metrics: store.countMetrics(),
          now: new Date().toISOString(),
        });
        return;
      }

      if (pathname === '/api/overview' && request.method === 'GET') {
        sendJson(
          response,
          200,
          store.overview(parseDays(url.searchParams.get('days')), mode, new Date(), visibleAppIds),
        );
        return;
      }

      const appMatch = pathname.match(/^\/api\/apps\/([^/]+)\/?$/);
      if (appMatch && request.method === 'GET') {
        const app = store.appOverview(
          decodeURIComponent(appMatch[1]),
          parseDays(url.searchParams.get('days')),
          mode,
          new Date(),
          visibleAppIds,
        );
        if (!app) {
          sendJson(response, 404, { error: 'Приложение не найдено' });
          return;
        }
        sendJson(response, 200, app);
        return;
      }

      if (pathname === '/api/sync' && request.method === 'POST') {
        const result = await runSync(store, apps, mode);
        sendJson(response, result.status === 'ok' ? 200 : 501, result);
        return;
      }

      if (pathname === '/api/sync-runs' && request.method === 'GET') {
        sendJson(response, 200, { runs: store.syncRuns(20) });
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(response, 404, { error: 'Метод не найден' });
        return;
      }

      if (serveStatic(request, response, publicDir, pathname)) return;
      sendText(response, 404, 'Не найдено');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!response.headersSent) sendJson(response, 500, { error: message });
      else response.end();
    }
  });
}

function main(): void {
  const root = process.cwd();
  const dataDir = path.join(root, 'data');
  mkdirSync(dataDir, { recursive: true });
  loadEnv(path.join(root, '.env'));

  const apps = loadApps(path.join(root, 'apps.json'));
  const store = new MetricsStore(path.join(dataDir, 'metrics.db'));
  store.upsertApps(apps);

  const mode: SyncMode = process.env.METRICS_MODE === 'live' ? 'live' : 'mock';
  if (mode === 'mock') store.seedIfEmpty(apps, 90);

  const port = Number(process.env.PORT ?? 4310);
  const host = process.env.HOST ?? '127.0.0.1';
  const server = createMetricsServer({
    store,
    apps,
    mode,
    publicDir: path.join(root, 'public'),
  });

  server.listen(port, host, () => {
    console.log(`metrics-hub: http://${host}:${port} (${mode})`);
  });

  const shutdown = (): void => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
