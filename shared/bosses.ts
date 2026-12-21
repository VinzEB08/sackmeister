// Bossdefinitionen als skriptbare Angriffsabläufe. Jeder Angriff besteht aus zeitgesteuerten Schritten.

export type HzShape = 'circle' | 'cone' | 'line' | 'ring';
export interface HzSpec {
  shape: HzShape;
  at: 'self' | 'target' | 'mark' | 'front' | 'all' | 'rand' | 'around';
  r?: number; // Radius / Länge
  r2?: number; // Ring-Innenradius
  a?: number; // Kegel-Halbwinkel
  w?: number; // Linienbreite
  off?: number; // Vorwärtsversatz
  spread?: number; // Streuradius für rand/around
  n?: number; // Anzahl
  gap?: number; // Zeitversatz zwischen Instanzen
  delay: number;
  dmg: number;
  kb?: number;
  ub?: boolean; // nicht blockbar
  parry?: boolean; // parierbar
  fx?: string; // visueller Effekt
  eff?: 'slow' | 'root' | 'poison' | 'burn' | 'freeze';
  rot?: number; // zusätzliche Rotation
}
export interface Step {
  t: number;
  k: 'anim' | 'face' | 'track' | 'dash' | 'mark' | 'leap' | 'hz' | 'proj' | 'summon' | 'tp' | 'pull' | 'arena' | 'grab' | 'say' | 'knots' | 'invuln' | 'snd';
  [x: string]: any;
}
export interface Attack {
  id: string;
  name: string;
  ph: number[];
  min: number;
  max: number;
  w: number;
  cd: number;
  dur: number;
  steps: Step[];
}
export interface BossDef {
  id: string;
  name: string;
  title: string;
  hp: number;
  size: number;
  speed: number;
  dmgMul: number;
  phases: number[]; // HP-Schwellen in absteigender Reihenfolge, z.B. [0.65, 0.3]
  idle: number[]; // Pause zwischen Angriffen pro Phase
  attacks: Attack[];
  drops: { id: string; min: number; max: number }[];
  trophy?: string;
  xp: number;
  intro: number;
  music: string;
  posture: number;
}

const H = (t: number, spec: HzSpec): Step => ({ t, k: 'hz', ...spec });
const A = (t: number, name: string): Step => ({ t, k: 'anim', name });

// ---------------- Borkenvater ----------------
const borkenvater: BossDef = {
  id: 'borkenvater',
  name: 'Borkenvater',
  title: 'Erster Knoten – Wächter des Waldes',
  hp: 2600,
  size: 3.2,
  speed: 3.2,
  dmgMul: 1,
  phases: [0.5],
  idle: [1.0, 0.6],
  posture: 260,
  xp: 600,
  intro: 3,
  music: 'boss1',
  trophy: 'knot_bark',
  drops: [{ id: 'tr_barkheart', min: 1, max: 1 }, { id: 'iron_bar', min: 6, max: 10 }, { id: 'steel_bar', min: 2, max: 4 }, { id: 'wood', min: 20, max: 30 }],
  attacks: [
    { id: 'astschlag', name: 'Astschlag', ph: [0, 1], min: 0, max: 6, w: 3, cd: 2, dur: 2.0, steps: [{ t: 0, k: 'face' }, A(0, 'windup'), H(0.05, { shape: 'cone', at: 'self', r: 7, a: 0.9, delay: 0.95, dmg: 26, kb: 8, parry: true }), A(1.0, 'slam')] },
    { id: 'wurzelreihe', name: 'Wurzelreihe', ph: [0, 1], min: 4, max: 25, w: 3, cd: 4, dur: 2.4, steps: [{ t: 0, k: 'face' }, A(0, 'cast'), H(0.2, { shape: 'line', at: 'self', r: 26, w: 3, off: 13, delay: 1.0, dmg: 22, kb: 5, ub: true, fx: 'roots', eff: 'root' }), H(0.6, { shape: 'line', at: 'self', r: 26, w: 3, off: 13, rot: 0.45, delay: 1.0, dmg: 22, ub: true, fx: 'roots', eff: 'root' }), H(0.6, { shape: 'line', at: 'self', r: 26, w: 3, off: 13, rot: -0.45, delay: 1.0, dmg: 22, ub: true, fx: 'roots', eff: 'root' })] },
    { id: 'stampfer', name: 'Stampfer', ph: [0, 1], min: 0, max: 7, w: 2, cd: 5, dur: 2.0, steps: [A(0, 'stomp'), H(0, { shape: 'circle', at: 'self', r: 7.5, delay: 1.0, dmg: 28, kb: 10, ub: true, fx: 'dust' })] },
    { id: 'setzlinge', name: 'Setzlinge', ph: [1], min: 0, max: 30, w: 1.5, cd: 14, dur: 1.8, steps: [A(0, 'roar'), { t: 0.6, k: 'summon', enemy: '0_swarm', n: 3 }, { t: 0, k: 'snd', s: 'roar' }] },
    { id: 'dornenring', name: 'Dornenring', ph: [1], min: 0, max: 16, w: 2.5, cd: 7, dur: 3.0, steps: [A(0, 'stomp'), H(0.1, { shape: 'ring', at: 'self', r2: 0, r: 6, delay: 0.9, dmg: 22, ub: true, fx: 'roots' }), H(0.1, { shape: 'ring', at: 'self', r2: 6, r: 11, delay: 1.6, dmg: 22, ub: true, fx: 'roots' }), H(0.1, { shape: 'ring', at: 'self', r2: 11, r: 16, delay: 2.3, dmg: 22, ub: true, fx: 'roots' })] },
    { id: 'wurzelfeld', name: 'Wurzelfeld', ph: [1], min: 0, max: 30, w: 2, cd: 8, dur: 2.6, steps: [A(0, 'cast'), H(0.2, { shape: 'circle', at: 'around', r: 3.2, spread: 7, n: 7, gap: 0.12, delay: 1.2, dmg: 20, ub: true, fx: 'roots', eff: 'root' })] },
  ],
};

// ---------------- Moorhexe ----------------
const moorhexe: BossDef = {
  id: 'moorhexe',
  name: 'Moorhexe',
  title: 'Zweiter Knoten – Hüterin des Moores',
  hp: 3400,
  size: 1.6,
  speed: 4.2,
  dmgMul: 1,
  phases: [0.5],
  idle: [0.9, 0.55],
  posture: 220,
  xp: 900,
  intro: 3,
  music: 'boss1',
  trophy: 'knot_bog',
  drops: [{ id: 'tr_hexeye', min: 1, max: 1 }, { id: 'arcanite', min: 4, max: 7 }, { id: 'bog_resin', min: 6, max: 10 }, { id: 'potion_heal', min: 2, max: 3 }],
  attacks: [
    { id: 'bolzen', name: 'Moorbolzen', ph: [0, 1], min: 3, max: 30, w: 3, cd: 2.5, dur: 1.8, steps: [{ t: 0, k: 'face' }, A(0, 'cast'), { t: 0.7, k: 'proj', n: 3, spread: 0.25, speed: 18, dmg: 18, kind: 'bog', homing: 1.2 }] },
    { id: 'giftkreis', name: 'Giftkreis', ph: [0, 1], min: 0, max: 30, w: 3, cd: 4, dur: 2.2, steps: [A(0, 'cast'), H(0.1, { shape: 'circle', at: 'all', r: 4.2, delay: 1.3, dmg: 24, ub: true, fx: 'poison', eff: 'poison' })] },
    { id: 'kratzen', name: 'Krallenhieb', ph: [0, 1], min: 0, max: 4, w: 3, cd: 2, dur: 1.4, steps: [{ t: 0, k: 'face' }, A(0, 'windup'), H(0.05, { shape: 'cone', at: 'self', r: 4.5, a: 1.0, delay: 0.6, dmg: 20, kb: 6, parry: true })] },
    { id: 'blinzeln', name: 'Teleport', ph: [0, 1], min: 0, max: 6, w: 2.5, cd: 5, dur: 1.0, steps: [A(0, 'vanish'), { t: 0.5, k: 'tp', to: 'away' }] },
    { id: 'spiegel', name: 'Spiegelbilder', ph: [1], min: 0, max: 40, w: 1.5, cd: 16, dur: 1.6, steps: [A(0, 'roar'), { t: 0.5, k: 'summon', enemy: '3_caster', n: 2 }, { t: 0.5, k: 'say', text: 'Welche bin ich wohl?' }] },
    { id: 'seelensturm', name: 'Seelensturm', ph: [1], min: 0, max: 30, w: 2, cd: 9, dur: 3.2, steps: [A(0, 'spin'), { t: 0.6, k: 'proj', n: 14, spread: Math.PI * 2, speed: 12, dmg: 16, kind: 'bog', radial: 1 }, { t: 1.5, k: 'proj', n: 14, spread: Math.PI * 2, speed: 12, dmg: 16, kind: 'bog', radial: 1, rot: 0.22 }, { t: 2.4, k: 'proj', n: 14, spread: Math.PI * 2, speed: 12, dmg: 16, kind: 'bog', radial: 1 }] },
    { id: 'schlammflut', name: 'Schlammflut', ph: [1], min: 0, max: 20, w: 2, cd: 8, dur: 2.6, steps: [A(0, 'cast'), H(0.1, { shape: 'ring', at: 'self', r2: 3, r: 14, delay: 1.6, dmg: 30, ub: true, fx: 'poison', eff: 'slow' })] },
  ],
};

// ---------------- Frostkiefer ----------------
const frostkiefer: BossDef = {
  id: 'frostkiefer',
  name: 'Frostkiefer',
  title: 'Dritter Knoten – Kiefer des ewigen Eises',
  hp: 4600,
  size: 3.0,
  speed: 4.4,
  dmgMul: 1,
  phases: [0.5],
  idle: [0.9, 0.5],
  posture: 380,
  xp: 1400,
  intro: 3,
  music: 'boss2',
  trophy: 'knot_frost',
  drops: [{ id: 'tr_frosteye', min: 1, max: 1 }, { id: 'frost_crystal', min: 8, max: 12 }, { id: 'steel_bar', min: 4, max: 6 }],
  attacks: [
    { id: 'eisatem', name: 'Eisatem', ph: [0, 1], min: 0, max: 14, w: 3, cd: 4, dur: 2.2, steps: [{ t: 0, k: 'face' }, A(0, 'breath'), H(0.1, { shape: 'cone', at: 'self', r: 14, a: 0.55, delay: 0.95, dmg: 30, ub: true, fx: 'frost', eff: 'freeze' })] },
    { id: 'ansturm', name: 'Ansturm', ph: [0, 1], min: 6, max: 30, w: 3, cd: 5, dur: 2.2, steps: [{ t: 0, k: 'face' }, A(0, 'crouch'), H(0.05, { shape: 'line', at: 'self', r: 22, w: 4, off: 11, delay: 0.85, dmg: 32, kb: 12, ub: true }), { t: 0.9, k: 'dash', speed: 26, dur: 0.85 }, A(0.9, 'charge')] },
    { id: 'klauen', name: 'Klauenkombo', ph: [0, 1], min: 0, max: 5, w: 3, cd: 2.5, dur: 2.1, steps: [{ t: 0, k: 'face' }, A(0, 'windup'), H(0.05, { shape: 'cone', at: 'self', r: 5.5, a: 0.9, delay: 0.65, dmg: 22, kb: 4, parry: true }), { t: 0.75, k: 'face' }, A(0.75, 'windup2'), H(0.8, { shape: 'cone', at: 'self', r: 5.5, a: 0.9, delay: 0.5, dmg: 26, kb: 8, parry: true })] },
    { id: 'saeulen', name: 'Eissäulen', ph: [1], min: 0, max: 40, w: 2.5, cd: 8, dur: 3.2, steps: [A(0, 'roar'), H(0.1, { shape: 'circle', at: 'all', r: 3.5, delay: 1.1, dmg: 26, ub: true, fx: 'frost' }), H(0.9, { shape: 'circle', at: 'all', r: 3.5, delay: 1.1, dmg: 26, ub: true, fx: 'frost' }), H(1.7, { shape: 'circle', at: 'all', r: 3.5, delay: 1.1, dmg: 26, ub: true, fx: 'frost' })] },
    { id: 'sprung', name: 'Gletschersprung', ph: [1], min: 5, max: 30, w: 2.5, cd: 6, dur: 2.6, steps: [{ t: 0, k: 'mark' }, A(0, 'crouch'), H(0, { shape: 'circle', at: 'mark', r: 6, delay: 1.5, dmg: 36, kb: 12, ub: true, fx: 'frost' }), { t: 0.6, k: 'leap', dur: 0.9 }] },
    { id: 'blizzard', name: 'Blizzard', ph: [1], min: 0, max: 40, w: 1, cd: 18, dur: 2.0, steps: [A(0, 'roar'), { t: 0.5, k: 'arena', ev: 'blizzard' }, { t: 0, k: 'snd', s: 'roar' }] },
  ],
};

// ---------------- Sandkönigin ----------------
const sandkoenigin: BossDef = {
  id: 'sandkoenigin',
  name: 'Sandkönigin',
  title: 'Vierter Knoten – Herrin der Dünen',
  hp: 5600,
  size: 2.6,
  speed: 4.8,
  dmgMul: 1,
  phases: [0.5],
  idle: [0.8, 0.45],
  posture: 420,
  xp: 1900,
  intro: 3,
  music: 'boss2',
  trophy: 'knot_sand',
  drops: [{ id: 'tr_stinger', min: 1, max: 1 }, { id: 'amber', min: 8, max: 12 }, { id: 'arcanite', min: 3, max: 5 }],
  attacks: [
    { id: 'stachel', name: 'Stachelstoß', ph: [0, 1], min: 0, max: 10, w: 3, cd: 2.5, dur: 1.7, steps: [{ t: 0, k: 'face' }, A(0, 'tail'), H(0.05, { shape: 'line', at: 'self', r: 10, w: 2.4, off: 5, delay: 0.7, dmg: 30, kb: 6, parry: true, eff: 'poison' })] },
    { id: 'zangen', name: 'Zangenkombo', ph: [0, 1], min: 0, max: 5, w: 3, cd: 2.5, dur: 2.0, steps: [{ t: 0, k: 'face' }, A(0, 'windup'), H(0.05, { shape: 'cone', at: 'self', r: 5, a: 0.7, rot: 0.4, delay: 0.55, dmg: 20, parry: true }), H(0.6, { shape: 'cone', at: 'self', r: 5, a: 0.7, rot: -0.4, delay: 0.45, dmg: 22, kb: 6, parry: true })] },
    { id: 'spucke', name: 'Giftspucke', ph: [0, 1], min: 6, max: 30, w: 2.5, cd: 4, dur: 1.6, steps: [{ t: 0, k: 'face' }, A(0, 'cast'), { t: 0.7, k: 'proj', n: 5, spread: 0.7, speed: 20, dmg: 16, kind: 'poison' }] },
    { id: 'eingraben', name: 'Eingraben', ph: [1], min: 0, max: 40, w: 3, cd: 7, dur: 3.0, steps: [A(0, 'burrow'), { t: 0.3, k: 'invuln', on: true }, { t: 0.9, k: 'mark' }, H(0.9, { shape: 'circle', at: 'mark', r: 5, delay: 1.3, dmg: 38, kb: 12, ub: true, fx: 'dust' }), { t: 2.2, k: 'tp', to: 'mark' }, { t: 2.2, k: 'invuln', on: false }, A(2.2, 'emerge')] },
    { id: 'treibsand', name: 'Treibsand', ph: [1], min: 0, max: 30, w: 2, cd: 8, dur: 2.8, steps: [A(0, 'roar'), H(0.1, { shape: 'ring', at: 'self', r2: 4, r: 9, delay: 1.0, dmg: 22, ub: true, fx: 'dust', eff: 'slow' }), H(0.1, { shape: 'ring', at: 'self', r2: 12, r: 17, delay: 1.8, dmg: 22, ub: true, fx: 'dust', eff: 'slow' })] },
    { id: 'brut', name: 'Skarabäenbrut', ph: [1], min: 0, max: 40, w: 1.2, cd: 15, dur: 1.6, steps: [A(0, 'roar'), { t: 0.6, k: 'summon', enemy: '2_swarm', n: 4 }] },
  ],
};

// ---------------- Glutkoloss (geheime Caldera) ----------------
const glutkoloss: BossDef = {
  id: 'glutkoloss',
  name: 'Glutkoloss',
  title: 'Das Feuer, das übrig blieb',
  hp: 7200,
  size: 3.6,
  speed: 3.2,
  dmgMul: 1,
  phases: [0.5],
  idle: [1.0, 0.6],
  posture: 600,
  xp: 2600,
  intro: 3,
  music: 'boss2',
  drops: [{ id: 'tr_emberheart', min: 1, max: 1 }, { id: 'ember_core', min: 5, max: 8 }, { id: 'obsidian', min: 8, max: 12 }],
  attacks: [
    { id: 'magmafaust', name: 'Magmafaust', ph: [0, 1], min: 0, max: 7, w: 3, cd: 2.2, dur: 2.0, steps: [{ t: 0, k: 'face' }, A(0, 'windup'), H(0.05, { shape: 'cone', at: 'self', r: 7, a: 0.8, delay: 1.0, dmg: 40, kb: 10, parry: true, fx: 'fire' })] },
    { id: 'lavaregen', name: 'Lavaregen', ph: [0, 1], min: 0, max: 40, w: 2, cd: 6, dur: 2.8, steps: [A(0, 'roar'), H(0.2, { shape: 'circle', at: 'rand', r: 3, spread: 12, n: 10, gap: 0.15, delay: 1.3, dmg: 30, ub: true, fx: 'fire', eff: 'burn' })] },
    { id: 'beben', name: 'Erdbeben', ph: [0, 1], min: 0, max: 14, w: 2, cd: 6, dur: 2.8, steps: [A(0, 'stomp'), H(0, { shape: 'circle', at: 'self', r: 6, delay: 0.9, dmg: 34, kb: 10, ub: true, fx: 'dust' }), H(0, { shape: 'ring', at: 'self', r2: 6, r: 11, delay: 1.5, dmg: 28, ub: true, fx: 'fire' })] },
    { id: 'meteor', name: 'Meteor', ph: [1], min: 0, max: 40, w: 2.5, cd: 7, dur: 3.0, steps: [A(0, 'cast'), H(0.2, { shape: 'circle', at: 'all', r: 5.5, delay: 2.0, dmg: 55, kb: 12, ub: true, fx: 'meteor', eff: 'burn' })] },
    { id: 'walze', name: 'Flammenwalze', ph: [1], min: 0, max: 20, w: 2.5, cd: 6, dur: 2.6, steps: [{ t: 0, k: 'face' }, A(0, 'breath'), H(0.1, { shape: 'line', at: 'self', r: 24, w: 5, off: 12, delay: 0.9, dmg: 34, ub: true, fx: 'fire', eff: 'burn' }), H(0.7, { shape: 'line', at: 'self', r: 24, w: 5, off: 12, rot: 0.8, delay: 0.9, dmg: 34, ub: true, fx: 'fire', eff: 'burn' }), H(1.3, { shape: 'line', at: 'self', r: 24, w: 5, off: 12, rot: -0.8, delay: 0.9, dmg: 34, ub: true, fx: 'fire', eff: 'burn' })] },
  ],
};

// ---------------- SACKMEISTER ----------------
// Phase 0: Der Sackmeister (100–65 %), Phase 1: Die Entfesselung (65–30 %), Phase 2: Die absolute Eskalation (<30 %)
const sackmeister: BossDef = {
  id: 'sackmeister',
  name: 'SACKMEISTER',
  title: 'Hüter des Urbeutels',
  hp: 36000,
  size: 5.2,
  speed: 4.2,
  dmgMul: 1.45,
  phases: [0.65, 0.3],
  idle: [0.75, 0.5, 0.3],
  posture: 2400,
  xp: 10000,
  intro: 10,
  music: 'sackmeister',
  drops: [{ id: 'tr_urbeutel', min: 1, max: 1 }, { id: 'fold_steel', min: 6, max: 10 }, { id: 'soul_thread', min: 4, max: 6 }],
  attacks: [
    // ---- Phase 1 ----
    { id: 'faust', name: 'Gewaltiger Faustschlag', ph: [0, 1, 2], min: 0, max: 9, w: 3, cd: 2.2, dur: 2.1, steps: [{ t: 0, k: 'face' }, A(0, 'punch_wind'), { t: 0, k: 'snd', s: 'grunt' }, H(0.05, { shape: 'cone', at: 'self', r: 9, a: 0.55, delay: 1.0, dmg: 48, kb: 14, parry: true, fx: 'dust' }), A(1.05, 'punch')] },
    { id: 'kombo', name: 'Doppelfaust-Kombo', ph: [0, 1, 2], min: 0, max: 8, w: 2.4, cd: 3, dur: 3.2, steps: [{ t: 0, k: 'face' }, A(0, 'jab_wind'), H(0.05, { shape: 'cone', at: 'self', r: 7.5, a: 0.7, rot: 0.3, delay: 0.6, dmg: 30, kb: 4, parry: true }), A(0.65, 'jab'), { t: 0.85, k: 'face' }, A(0.85, 'jab2_wind'), H(0.9, { shape: 'cone', at: 'self', r: 7.5, a: 0.7, rot: -0.3, delay: 0.6, dmg: 30, kb: 4, parry: true }), A(1.5, 'jab2'), { t: 1.75, k: 'face' }, A(1.75, 'punch_wind'), H(1.8, { shape: 'cone', at: 'self', r: 9.5, a: 0.5, delay: 0.85, dmg: 44, kb: 14, parry: true, fx: 'dust' }), A(2.65, 'punch')] },
    { id: 'stampfer', name: 'Bodenstampfer', ph: [0, 1, 2], min: 0, max: 9, w: 2.5, cd: 5, dur: 2.2, steps: [A(0, 'stomp_wind'), H(0.05, { shape: 'circle', at: 'self', r: 9, delay: 1.05, dmg: 42, kb: 16, ub: true, fx: 'dust' }), A(1.1, 'stomp'), { t: 1.1, k: 'snd', s: 'slam' }] },
    { id: 'flaeche', name: 'Flächenhieb', ph: [0, 1, 2], min: 0, max: 12, w: 2.5, cd: 4, dur: 2.2, steps: [{ t: 0, k: 'face' }, A(0, 'sweep_wind'), H(0.05, { shape: 'cone', at: 'self', r: 12, a: 1.15, delay: 1.1, dmg: 38, kb: 12, fx: 'dust' }), A(1.15, 'sweep')] },
    { id: 'greifen', name: 'Greifattacke', ph: [0, 1, 2], min: 0, max: 8, w: 2, cd: 7, dur: 2.4, steps: [{ t: 0, k: 'face' }, A(0, 'grab_wind'), H(0.05, { shape: 'cone', at: 'self', r: 9.5, a: 0.5, delay: 0.85, dmg: 0, ub: true, fx: 'grab' }), { t: 0.9, k: 'grab', range: 9.5, arc: 0.5, dmg: 12, dur: 2.5 }, A(0.9, 'grab')] },
    { id: 'pfeife', name: 'Sackbackpfeife', ph: [], min: 0, max: 99, w: 0, cd: 0, dur: 1.3, steps: [A(0, 'backhand_wind'), { t: 0, k: 'say', text: 'Lass das.' }, H(0, { shape: 'circle', at: 'self', r: 6.5, delay: 0.5, dmg: 34, kb: 18, ub: true, fx: 'dust' }), A(0.5, 'backhand')] },
    // ---- Phase 2 ----
    { id: 'schockwelle', name: 'Mächtige Schockwelle', ph: [1, 2], min: 0, max: 30, w: 2.5, cd: 7, dur: 3.4, steps: [A(0, 'stomp_wind'), H(0.05, { shape: 'ring', at: 'self', r2: 0, r: 8, delay: 0.9, dmg: 36, kb: 10, ub: true, fx: 'shock' }), H(0.05, { shape: 'ring', at: 'self', r2: 8, r: 15, delay: 1.5, dmg: 36, kb: 10, ub: true, fx: 'shock' }), H(0.05, { shape: 'ring', at: 'self', r2: 15, r: 23, delay: 2.1, dmg: 36, kb: 10, ub: true, fx: 'shock' }), H(0.05, { shape: 'ring', at: 'self', r2: 23, r: 32, delay: 2.7, dmg: 36, kb: 10, ub: true, fx: 'shock' }), A(0.95, 'stomp')] },
    { id: 'sprung', name: 'Großer Sprung', ph: [1, 2], min: 8, max: 45, w: 3, cd: 6, dur: 3.2, steps: [{ t: 0, k: 'mark' }, A(0, 'crouch'), { t: 0, k: 'say', text: 'Hopp.' }, H(0, { shape: 'circle', at: 'mark', r: 8.5, delay: 1.7, dmg: 55, kb: 16, ub: true, fx: 'shock' }), { t: 0.7, k: 'leap', dur: 1.0 }, H(1.7, { shape: 'ring', at: 'self', r2: 8.5, r: 15, delay: 0.7, dmg: 30, ub: true, fx: 'shock' })] },
    { id: 'sackregen', name: 'Sackregen', ph: [1, 2], min: 0, max: 50, w: 2.5, cd: 8, dur: 3.4, steps: [A(0, 'shake'), { t: 0, k: 'say', text: 'Ich schüttel mal.' }, H(0.3, { shape: 'circle', at: 'around', r: 4, spread: 9, n: 9, gap: 0.18, delay: 2.0, dmg: 40, kb: 8, ub: true, fx: 'sack' })] },
    { id: 'entfesselt', name: 'Entfesselte Kombo', ph: [1, 2], min: 0, max: 10, w: 2.5, cd: 7, dur: 4.4, steps: [{ t: 0, k: 'face' }, A(0, 'punch_wind'), H(0.05, { shape: 'cone', at: 'self', r: 9, a: 0.55, delay: 0.75, dmg: 44, kb: 10, parry: true }), A(0.8, 'punch'), A(1.0, 'stomp_wind'), H(1.0, { shape: 'circle', at: 'self', r: 8, delay: 0.8, dmg: 40, kb: 14, ub: true, fx: 'dust' }), A(1.8, 'stomp'), { t: 2.0, k: 'mark' }, A(2.0, 'crouch'), H(2.0, { shape: 'circle', at: 'mark', r: 7, delay: 1.5, dmg: 50, kb: 14, ub: true, fx: 'shock' }), { t: 2.6, k: 'leap', dur: 0.9 }] },
    // ---- Phase 3 ----
    { id: 'einsacken', name: 'Der Urbeutel: Einsacken', ph: [2], min: 0, max: 60, w: 3, cd: 16, dur: 5.6, steps: [A(0, 'sack_open'), { t: 0, k: 'say', text: 'REIN IN DEN SACK.' }, { t: 0.3, k: 'pull', s: 7.5, dur: 4.2 }, H(0.3, { shape: 'circle', at: 'self', r: 9, delay: 4.2, dmg: 85, kb: 20, ub: true, fx: 'sack' }), A(4.5, 'sack_slam')] },
    { id: 'gaehnen', name: 'Gähnen der Ewigkeit', ph: [2], min: 0, max: 50, w: 2.5, cd: 11, dur: 3.2, steps: [{ t: 0, k: 'face' }, A(0, 'yawn'), { t: 0, k: 'say', text: '*gähnt*' }, H(0.1, { shape: 'cone', at: 'self', r: 34, a: 0.5, delay: 1.6, dmg: 60, kb: 22, ub: true, fx: 'yawn' }), { t: 1.7, k: 'track', dur: 0 }] },
    { id: 'raserei', name: 'Absolute Raserei', ph: [2], min: 0, max: 10, w: 3, cd: 5, dur: 3.4, steps: [{ t: 0, k: 'face' }, A(0, 'jab_wind'), H(0.05, { shape: 'cone', at: 'self', r: 8, a: 0.7, delay: 0.45, dmg: 32, parry: true }), A(0.5, 'jab'), { t: 0.6, k: 'face' }, A(0.6, 'jab2_wind'), H(0.65, { shape: 'cone', at: 'self', r: 8, a: 0.7, delay: 0.4, dmg: 32, parry: true }), A(1.05, 'jab2'), { t: 1.15, k: 'face' }, A(1.15, 'jab_wind'), H(1.2, { shape: 'cone', at: 'self', r: 8, a: 0.7, delay: 0.4, dmg: 32, parry: true }), A(1.6, 'jab'), A(1.75, 'stomp_wind'), H(1.8, { shape: 'circle', at: 'self', r: 10, delay: 0.8, dmg: 46, kb: 16, ub: true, fx: 'shock' }), A(2.6, 'stomp')] },
  ],
};

export const BOSSES: Record<string, BossDef> = { borkenvater, moorhexe, frostkiefer, sandkoenigin, glutkoloss, sackmeister };
