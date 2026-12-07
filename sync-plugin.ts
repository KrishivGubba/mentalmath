import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Auto-save: the app posts its history to /__sync after every run and this writes it to a folder
 * on disk (by default a "mentalmath" folder in Google Drive for desktop), so it is backed up and
 * readable outside the browser.
 *
 * Settings live in sync.local.json next to this file: { "dir": "/path/to/folder", "owner": "..." }.
 * "owner" is the one browser profile whose history is saved; others are refused until they take
 * over from the Settings page, so a second browser cannot silently overwrite the files.
 */

const FILES = ['mentalmath-summary.md', 'mentalmath-sessions.csv', 'mentalmath-problems.csv', 'mentalmath-backup.json'];
const MAX_BODY = 64 * 1024 * 1024;

interface Config {
  dir?: string;
  owner?: string;
  lastSync?: string;
  sessions?: number;
}

function detectDrive(): string | undefined {
  const root = join(homedir(), 'Library', 'CloudStorage');
  try {
    for (const name of readdirSync(root)) {
      const mine = join(root, name, 'My Drive');
      if (name.startsWith('GoogleDrive-') && existsSync(mine)) return join(mine, 'mentalmath');
    }
  } catch {
    // no cloud storage folder on this machine
  }
  return undefined;
}

export function syncPlugin(): Plugin {
  const configPath = resolve(process.env.MM_SYNC_CONFIG ?? 'sync.local.json');
  const load = (): Config => {
    let cfg: Config = {};
    try {
      cfg = JSON.parse(readFileSync(configPath, 'utf8')) as Config;
    } catch {
      // first run: no settings file yet
    }
    if (!cfg.dir) cfg.dir = detectDrive();
    return cfg;
  };
  const save = (cfg: Config) => writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n');
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  const status = (cfg: Config, id: string | null) => ({
    enabled: !!cfg.dir,
    dir: cfg.dir ?? null,
    mine: !cfg.owner || cfg.owner === id,
    lastSync: cfg.lastSync ?? null,
    sessions: cfg.sessions ?? null,
  });
  const localOnly = (req: IncomingMessage) => {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
    } catch {
      return false;
    }
  };

  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/__sync') return next();
    if (!localOnly(req)) return send(res, 403, { error: 'Local requests only.' });
    const cfg = load();
    if (req.method === 'GET') return send(res, 200, status(cfg, url.searchParams.get('id')));
    if (req.method !== 'POST' || !(req.headers['content-type'] ?? '').includes('application/json')) {
      return send(res, 405, { error: 'POST JSON to this address.' });
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          id?: string;
          claim?: boolean;
          sessions?: number;
          files?: Record<string, string>;
        };
        if (!body.id || !body.files) return send(res, 400, { error: 'Missing id or files.' });
        if (!cfg.dir) return send(res, 200, status(cfg, body.id));
        if (cfg.owner && cfg.owner !== body.id && !body.claim) return send(res, 409, status(cfg, body.id));
        mkdirSync(cfg.dir, { recursive: true });
        for (const name of FILES) {
          const content = body.files[name];
          if (typeof content !== 'string') continue;
          writeFileSync(join(cfg.dir, name), content);
        }
        const next: Config = { ...cfg, owner: body.id, lastSync: new Date().toISOString(), sessions: body.sessions };
        save(next);
        send(res, 200, status(next, body.id));
      } catch (e) {
        send(res, 500, { error: e instanceof Error ? e.message : 'Could not save.' });
      }
    });
  };

  return {
    name: 'mentalmath-sync',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
