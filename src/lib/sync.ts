import { problemsCsv, sessionsCsv } from './stats';
import { exportBackup, loadSessions, onSessionsChanged } from './storage';
import { summaryMarkdown } from './summary';

export interface SyncStatus {
  /** False when the app is not served by its own dev server, or no folder is configured. */
  enabled: boolean;
  dir: string | null;
  /** False when another browser profile is the one being saved. */
  mine: boolean;
  lastSync: string | null;
  sessions: number | null;
  error?: string;
}

const OFF: SyncStatus = { enabled: false, dir: null, mine: true, lastSync: null, sessions: null };
const ID_KEY = 'mm.syncId.v1';

function browserId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

let latest: SyncStatus = OFF;
const listeners = new Set<(s: SyncStatus) => void>();
const publish = (s: SyncStatus) => {
  latest = s;
  for (const l of listeners) l(s);
};
export const syncStatus = (): SyncStatus => latest;
export function onSyncStatus(cb: (s: SyncStatus) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Write the whole history to the folder on disk. `claim` takes over from another browser. */
export async function syncNow(claim = false): Promise<SyncStatus> {
  try {
    const sessions = loadSessions();
    const res = await fetch('/__sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: browserId(),
        claim,
        sessions: sessions.length,
        files: {
          'mentalmath-summary.md': summaryMarkdown(sessions),
          'mentalmath-sessions.csv': sessionsCsv(sessions),
          'mentalmath-problems.csv': problemsCsv(sessions),
          'mentalmath-backup.json': exportBackup(),
        },
      }),
    });
    const body = (await res.json()) as SyncStatus & { error?: string };
    if (typeof body.enabled !== 'boolean') throw new Error(body.error ?? 'Auto-save is not available.');
    publish(body);
  } catch (e) {
    publish({ ...OFF, error: e instanceof Error ? e.message : 'Auto-save is not available.' });
  }
  return latest;
}

let timer: number | undefined;
/** Sync shortly after a change; several changes in a row cause one write. */
export function scheduleSync(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), 400);
}

/** Save once on load and again whenever the stored sessions change. */
export function startAutoSync(): void {
  onSessionsChanged(scheduleSync);
  scheduleSync();
}
