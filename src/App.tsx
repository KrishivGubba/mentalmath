import { useEffect, useState } from 'react';
import { fmtPct } from './lib/format';
import { todaySummary } from './lib/stats';
import { loadSessions, loadSettings, loadUserPresets, saveSettings, saveUserPresets } from './lib/storage';
import type { DrillConfig, Preset, Settings } from './lib/types';
import { usePersisted } from './ui/common';
import { CustomPage } from './ui/CustomPage';
import { LearnPage, WeakPage } from './ui/LearnWeakPages';
import { OptiverPage } from './ui/OptiverPage';
import type { PageProps } from './ui/pageTypes';
import { Run } from './ui/Run';
import { SettingsPage } from './ui/SettingsPage';
import { StatsPage } from './ui/StatsPage';
import { ZetamacPage } from './ui/ZetamacPage';

type View = 'zetamac' | 'optiver' | 'custom' | 'learn' | 'weak' | 'stats' | 'settings';
const TABS: { id: View; label: string }[] = [
  { id: 'zetamac', label: 'Zetamac' },
  { id: 'optiver', label: 'Optiver' },
  { id: 'custom', label: 'Custom' },
  { id: 'learn', label: 'Learn' },
  { id: 'weak', label: 'Weak spots' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: 'Settings' },
];

export function App() {
  const [view, setView] = usePersisted<View>('view', 'zetamac');
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [userPresets, setUserPresets] = useState<Preset[]>(loadUserPresets);
  const [sessions, setSessions] = useState(loadSessions);
  const [run, setRun] = useState<{ config: DrillConfig; key: number } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  const setSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  };
  const savePresets = (presets: Preset[]) => {
    setUserPresets(presets);
    saveUserPresets(presets);
  };
  const reload = () => {
    setSessions(loadSessions());
    setUserPresets(loadUserPresets());
    setSettingsState(loadSettings());
  };

  if (run) {
    return (
      <Run
        key={run.key}
        config={run.config}
        settings={settings}
        onRestart={() => setRun({ config: run.config, key: run.key + 1 })}
        onExit={() => {
          reload();
          setRun(null);
        }}
      />
    );
  }

  const props: PageProps = {
    settings,
    sessions,
    userPresets,
    savePresets,
    start: (config) => setRun({ config, key: 0 }),
  };
  const today = todaySummary(sessions);

  return (
    <div className="shell">
      <nav className="nav">
        <span className="brand">Mental Math</span>
        {TABS.map((t) => (
          <button key={t.id} className={t.id === view ? 'on' : ''} onClick={() => setView(t.id)}>
            {t.label}
          </button>
        ))}
        <span className="today">
          {today.sessions
            ? `Today: ${today.sessions} run${today.sessions > 1 ? 's' : ''} · ${today.problems} problems · ${fmtPct(today.accuracy)}`
            : 'Nothing yet today'}
        </span>
      </nav>
      {view === 'zetamac' && <ZetamacPage {...props} />}
      {view === 'optiver' && <OptiverPage {...props} />}
      {view === 'custom' && <CustomPage {...props} />}
      {view === 'learn' && <LearnPage {...props} />}
      {view === 'weak' && <WeakPage {...props} />}
      {view === 'stats' && <StatsPage {...props} />}
      {view === 'settings' && (
        <SettingsPage settings={settings} setSettings={setSettings} sessionCount={sessions.length} onDataChanged={reload} />
      )}
    </div>
  );
}
