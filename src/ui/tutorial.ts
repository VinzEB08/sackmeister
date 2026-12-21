// Kleines Einsteiger-Tutorial oben rechts: Schritte haken sich selbst ab, Fortschritt bleibt im Browser gespeichert.
import type { Game } from '../game/game';

type Step = { t: string; how: string; done: (g: Game, c: Ctx) => boolean };
type Ctx = { moved: number; has: (id: string) => number; hasAny: (prefix: string) => boolean; built: (type: string) => boolean };

const STEPS: Step[] = [
  { t: 'Bewegen', how: 'WASD laufen · Maus schauen · Leertaste springen · Shift sprinten', done: (_, c) => c.moved > 12 },
  { t: 'Holz sammeln', how: 'Heb Geröll mit E auf, nimm einen Stein in die Hand und schlag Bäume mit Linksklick. Ziel: 15 Holz', done: (_, c) => c.has('wood') >= 15 || c.has('workbench') > 0 || c.built('workbench') },
  { t: 'Werkbank herstellen', how: 'Tab öffnen → Bauen → Werkbank → Herstellen', done: (_, c) => c.has('workbench') > 0 || c.built('workbench') },
  { t: 'Werkbank aufstellen', how: 'Werkbank in der Leiste wählen (1–8), mit R drehen, Linksklick stellt sie auf', done: (_, c) => c.built('workbench') },
  { t: 'Spitzhacke bauen', how: 'Geröll mit E aufsammeln (Feuerstein), Fasern von Büschen, dann Tab → Werkzeug → Primitive Spitzhacke', done: (_, c) => c.hasAny('pickaxe_') },
  { t: 'Lagerfeuer für die Nacht', how: 'Steine abbauen, dann Tab → Bauen → Lagerfeuer. Feuer hält Nachtgegner fern', done: (_, c) => c.built('campfire') },
  { t: 'Das Ziel', how: 'M öffnet die Karte. Finde die Verliese und hol dir die vier Knoten für das Sacktor', done: (g) => g.zoneKind === 'dungeon' },
];
const KEY = 'sackmeister.tutorial';

export class Tutorial {
  private el: HTMLElement;
  private i = Number(localStorage.getItem(KEY) || 0);
  private last: { x: number; z: number } | null = null;
  private moved = 0;
  private flash = 0;
  constructor(el: HTMLElement) {
    this.el = el;
    this.render();
  }
  frame(dt: number, g: Game) {
    if (this.i >= STEPS.length || !g.you) return;
    // Aufgaben gelten auf der Insel; im Verlies oder in der Arena stört der Kasten nur
    const away = g.zoneKind !== 'island' && this.i < STEPS.length - 1;
    this.el.classList.toggle('hidden', away);
    if (away) return;
    const p = g.player.pos;
    if (this.last) this.moved += Math.min(2, Math.hypot(p.x - this.last.x, p.z - this.last.z));
    this.last = { x: p.x, z: p.z };
    const inv = g.you.inv;
    const ctx: Ctx = {
      moved: this.moved,
      has: (id) => inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0),
      hasAny: (prefix) => inv.some((s) => s?.id.startsWith(prefix)) || Object.values(g.you!.eq).some((e) => e?.startsWith(prefix)),
      built: (type) => [...g.wv.buildings.values()].some((b) => b.userData.type === type),
    };
    // mehrere Schritte auf einmal abhaken (z. B. wenn ein Spielstand weiter ist)
    let changed = false;
    while (this.i < STEPS.length && STEPS[this.i].done(g, ctx)) {
      this.i++;
      changed = true;
    }
    if (changed) {
      localStorage.setItem(KEY, String(this.i));
      this.flash = 0.6;
      this.render();
    }
    if (this.flash > 0) {
      this.flash -= dt;
      this.el.classList.toggle('done', this.flash > 0);
    }
  }
  private render() {
    if (this.i >= STEPS.length) {
      this.el.classList.add('hidden');
      return;
    }
    const s = STEPS[this.i];
    this.el.classList.remove('hidden');
    this.el.innerHTML = `<div class="tt">Erste Schritte · ${this.i + 1}/${STEPS.length}</div><b>${s.t}</b><div class="how">${s.how}</div>`;
  }
}
