import type { DrillConfig, Preset, SessionRecord, Settings } from '../lib/types';

export interface PageProps {
  settings: Settings;
  sessions: SessionRecord[];
  userPresets: Preset[];
  savePresets: (presets: Preset[]) => void;
  start: (config: DrillConfig) => void;
}

export const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
