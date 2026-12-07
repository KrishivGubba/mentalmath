import type { Preset, SessionRecord, Settings } from './types';

const KEYS = {
  sessions: 'mm.sessions.v1',
  presets: 'mm.presets.v1',
  settings: 'mm.settings.v1',
  ui: 'mm.ui.v1',
};

export const DEFAULT_SETTINGS: Settings = { theme: 'dark', separators: true, requireLowestTerms: true };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const loadSessions = (): SessionRecord[] => {
  const s = read<SessionRecord[]>(KEYS.sessions, []);
  return Array.isArray(s) ? s : [];
};

/**
 * Write sessions. If the browser's localStorage quota is hit, drop the
 * per-problem records from the oldest sessions (their summaries are kept) and retry.
 * Returns how many sessions were trimmed.
 */
const changeListeners = new Set<() => void>();
/** Called after the stored sessions change (a run saved, a backup imported, history cleared). */
export function onSessionsChanged(cb: () => void): void {
  changeListeners.add(cb);
}
const changed = () => changeListeners.forEach((cb) => cb());

export function writeSessions(sessions: SessionRecord[]): number {
  let trimmed = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      localStorage.setItem(KEYS.sessions, JSON.stringify(sessions));
      changed();
      return trimmed;
    } catch {
      const withDetail = sessions.filter((s) => s.problems.length > 0);
      if (!withDetail.length) throw new Error('Storage is full. Export a backup and clear history.');
      const oldest = withDetail.sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, Math.max(1, Math.ceil(withDetail.length / 5)));
      for (const s of oldest) s.problems = [];
      trimmed += oldest.length;
    }
  }
  throw new Error('Storage is full. Export a backup and clear history.');
}

export function saveSession(session: SessionRecord): void {
  const all = loadSessions();
  all.push(session);
  writeSessions(all);
}

export const loadUserPresets = (): Preset[] => {
  const p = read<Preset[]>(KEYS.presets, []);
  return Array.isArray(p) ? p : [];
};
export const saveUserPresets = (presets: Preset[]): void => localStorage.setItem(KEYS.presets, JSON.stringify(presets));

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(KEYS.settings, {}) });
export const saveSettings = (s: Settings): void => localStorage.setItem(KEYS.settings, JSON.stringify(s));

export const loadUi = <T>(key: string, fallback: T): T => {
  const all = read<Record<string, unknown>>(KEYS.ui, {});
  return key in all ? (all[key] as T) : fallback;
};
export const saveUi = (key: string, value: unknown): void => {
  const all = read<Record<string, unknown>>(KEYS.ui, {});
  all[key] = value;
  localStorage.setItem(KEYS.ui, JSON.stringify(all));
};

// ---------- backup ----------

interface Backup {
  app: 'mentalmath';
  version: 1;
  exportedAt: string;
  settings: Settings;
  presets: Preset[];
  sessions: SessionRecord[];
}

export function exportBackup(): string {
  const backup: Backup = {
    app: 'mentalmath',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    presets: loadUserPresets(),
    sessions: loadSessions(),
  };
  return JSON.stringify(backup, null, 1);
}

const isSession = (s: unknown): s is SessionRecord => {
  const x = s as SessionRecord;
  return !!x && typeof x.id === 'string' && typeof x.date === 'string' && typeof x.presetId === 'string' &&
    typeof x.score === 'number' && Array.isArray(x.problems);
};
const isPreset = (p: unknown): p is Preset => {
  const x = p as Preset;
  return !!x && typeof x.id === 'string' && typeof x.name === 'string' && !!x.config && Array.isArray(x.config.mix);
};

/** Merge a backup into what is already stored (sessions and presets are matched by id). */
export function importBackup(json: string): { sessionsAdded: number; presetsAdded: number } {
  let data: Partial<Backup>;
  try {
    data = JSON.parse(json) as Partial<Backup>;
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!data || data.app !== 'mentalmath' || !Array.isArray(data.sessions)) {
    throw new Error('That file is not a Mental Math backup.');
  }
  const sessions = loadSessions();
  const haveS = new Set(sessions.map((s) => s.id));
  const newSessions = data.sessions.filter(isSession).filter((s) => !haveS.has(s.id));
  writeSessions([...sessions, ...newSessions]);

  const presets = loadUserPresets();
  const incoming = (Array.isArray(data.presets) ? data.presets : []).filter(isPreset).map((p) => ({ ...p, builtin: false }));
  const incomingIds = new Set(incoming.map((p) => p.id));
  const haveP = new Set(presets.map((p) => p.id));
  saveUserPresets([...presets.filter((p) => !incomingIds.has(p.id)), ...incoming]);

  if (data.settings && typeof data.settings === 'object') saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
  return { sessionsAdded: newSessions.length, presetsAdded: incoming.filter((p) => !haveP.has(p.id)).length };
}

export function clearHistory(): void {
  localStorage.removeItem(KEYS.sessions);
  changed();
}

export function download(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
