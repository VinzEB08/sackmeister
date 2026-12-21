// Einstellungs-Formular (Hauptmenü und Pausemenü).
import { type Settings, saveSettings } from '../settings';

export function buildSettings(root: HTMLElement, s: Settings, onChange: (s: Settings) => void) {
  root.innerHTML = '';
  const row = (label: string, el: HTMLElement) => {
    const r = document.createElement('label');
    r.className = 'set-row';
    const span = document.createElement('span');
    span.textContent = label;
    r.append(span, el);
    root.appendChild(r);
  };
  const commit = () => {
    saveSettings(s);
    onChange(s);
  };
  const range = (key: 'fov' | 'sensitivity' | 'master' | 'music' | 'sfx', min: number, max: number, step: number, fmt: (v: number) => string) => {
    const wrap = document.createElement('div');
    wrap.className = 'set-range';
    const i = document.createElement('input');
    i.type = 'range';
    i.min = String(min);
    i.max = String(max);
    i.step = String(step);
    i.value = String(s[key]);
    const v = document.createElement('em');
    v.textContent = fmt(s[key]);
    i.oninput = () => {
      s[key] = +i.value;
      v.textContent = fmt(s[key]);
      commit();
    };
    wrap.append(i, v);
    return wrap;
  };
  const sel = document.createElement('select');
  for (const [v, t] of [
    ['low', 'Niedrig (keine Schatten)'],
    ['medium', 'Mittel'],
    ['high', 'Hoch'],
  ]) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    sel.appendChild(o);
  }
  sel.value = s.graphics;
  sel.onchange = () => {
    s.graphics = sel.value as Settings['graphics'];
    commit();
  };
  const check = (key: 'invertY' | 'autosave' | 'showFps') => {
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = s[key];
    c.onchange = () => {
      s[key] = c.checked;
      commit();
    };
    return c;
  };
  const pct = (v: number) => Math.round(v * 100) + '%';
  row('Grafikqualität', sel);
  const styleSel = document.createElement('select');
  for (const [v, t] of [
    ['retro', 'Retro (PS2-Pixel)'],
    ['cel', 'Cel-Shading (glatt)'],
  ]) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    styleSel.appendChild(o);
  }
  styleSel.value = s.style;
  styleSel.onchange = () => {
    s.style = styleSel.value as Settings['style'];
    commit();
  };
  row('Bildstil', styleSel);
  row('Sichtfeld', range('fov', 50, 95, 1, (v) => v + '°'));
  row('Mausempfindlichkeit', range('sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2)));
  row('Maus Y invertieren', check('invertY'));
  row('Gesamtlautstärke', range('master', 0, 1, 0.01, pct));
  row('Musik', range('music', 0, 1, 0.01, pct));
  row('Effekte', range('sfx', 0, 1, 0.01, pct));
  row('Automatisch speichern', check('autosave'));
  row('FPS anzeigen', check('showFps'));
}
