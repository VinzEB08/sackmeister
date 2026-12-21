import { DEFAULT_LOOK } from '../shared/look';
// Einstellungen (persistiert im localStorage).
export interface Settings {
  graphics: 'low' | 'medium' | 'high';
  /** Bildstil: Retro-PS2 (grobe Pixel, Dithering) oder glattes Cel-Shading */
  style: 'retro' | 'cel';
  fov: number;
  sensitivity: number;
  invertY: boolean;
  master: number;
  music: number;
  sfx: number;
  autosave: boolean;
  showFps: boolean;
  name: string;
  server: string;
  /** Charakter-Aussehen, siehe shared/look.ts */
  look: number[];
}
const KEY = 'sackmeister_settings_v1';
export const DEFAULTS: Settings = { graphics: 'high', style: 'retro', fov: 78, sensitivity: 1, invertY: false, master: 0.7, music: 0.5, sfx: 0.8, autosave: true, showFps: false, name: '', server: '', look: [...DEFAULT_LOOK] };
export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}
export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
