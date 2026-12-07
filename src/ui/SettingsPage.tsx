import { useEffect, useRef, useState } from 'react';
import { clearHistory, download, exportBackup, importBackup } from '../lib/storage';
import { onSyncStatus, syncNow, syncStatus } from '../lib/sync';
import type { Settings } from '../lib/types';
import { Check, Seg } from './common';

interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  sessionCount: number;
  onDataChanged: () => void;
}

export function SettingsPage({ settings, setSettings, sessionCount, onDataChanged }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [sync, setSync] = useState(syncStatus);
  useEffect(() => onSyncStatus(setSync), []);

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const res = importBackup(await f.text());
      setMessage({ ok: true, text: `Imported ${res.sessionsAdded} new session${res.sessionsAdded === 1 ? '' : 's'} and ${res.presetsAdded} new preset${res.presetsAdded === 1 ? '' : 's'}.` });
      onDataChanged();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Import failed.' });
    }
    if (file.current) file.current.value = '';
  };

  return (
    <div className="page">
      <h2>Settings</h2>
      <div className="card">
        <div className="row">
          <span className="muted" style={{ minWidth: 90 }}>Theme</span>
          <Seg value={settings.theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(theme) => setSettings({ ...settings, theme })} />
        </div>
        <Check checked={settings.separators} onChange={(separators) => setSettings({ ...settings, separators })}>
          Thousands separators (5,203 instead of 5203)
        </Check>
        <Check checked={settings.requireLowestTerms} onChange={(requireLowestTerms) => setSettings({ ...settings, requireLowestTerms })}>
          Typed fractions must be in lowest terms (6/8 is marked wrong when the answer is 3/4)
        </Check>
      </div>

      <div className="section">
        <h3>Backup</h3>
        <div className="card">
          <p className="muted small">Everything lives in this browser's localStorage. {sessionCount} session{sessionCount === 1 ? '' : 's'} saved. Export a JSON backup now and then; importing merges with what is already here.</p>
          <div className="row">
            <button className="btn" onClick={() => download(`mentalmath-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(), 'application/json')}>Export JSON backup</button>
            <button className="btn" onClick={() => file.current?.click()}>Import JSON backup</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
          </div>
          {message && <p className={message.ok ? 'good' : 'bad'}>{message.text}</p>}
        </div>
      </div>

      <div className="section">
        <h3>Auto-save to a folder</h3>
        <div className="card">
          {!sync.enabled ? (
            <p className="muted small">
              Off. {sync.error ?? 'No folder is set.'} Auto-save needs the app to be started with npm run dev and a folder in sync.local.json (see the README).
            </p>
          ) : !sync.mine ? (
            <>
              <p className="small">A different browser is the one being saved to <span className="mono">{sync.dir}</span>, so this browser's history is not being written there.</p>
              <div className="row">
                <button className="btn" onClick={() => void syncNow(true)}>Save from this browser instead</button>
              </div>
            </>
          ) : (
            <>
              <p className="small">
                On. After every run your history is written to <span className="mono">{sync.dir}</span> as a summary, two CSV files and a full backup.
                {sync.lastSync && <> Last saved {new Date(sync.lastSync).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })} ({sync.sessions} session{sync.sessions === 1 ? '' : 's'}).</>}
              </p>
              <div className="row">
                <button className="btn" onClick={() => void syncNow()}>Save now</button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="section">
        <h3>Reset</h3>
        <div className="card">
          {confirmClear ? (
            <div className="row">
              <span>Delete all {sessionCount} saved sessions? Presets and settings are kept.</span>
              <button
                className="btn"
                onClick={() => {
                  clearHistory();
                  setConfirmClear(false);
                  setMessage(null);
                  onDataChanged();
                }}
              >
                Yes, delete history
              </button>
              <button className="btn" onClick={() => setConfirmClear(false)}>Cancel</button>
            </div>
          ) : (
            <div className="row">
              <button className="btn" onClick={() => setConfirmClear(true)} disabled={sessionCount === 0}>Clear session history</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
