// Gegnerdefinitionen: Archetypen × Biome, Nachtgegner, Mini-Bosse.
import type { DropDef } from './world';

export type Archetype = 'swarm' | 'brute' | 'archer' | 'assassin' | 'caster' | 'animal' | 'ghost' | 'knot' | 'boss';

export interface EnemyDef {
  id: string;
  name: string;
  arch: Archetype;
  biome: number;
  hp: number;
  dmg: number;
  speed: number;
  range: number;
  windup: number;
  recover: number;
  cooldown: number;
  poise: number;
  xp: number;
  size: number;
  detect: number;
  color: number;
  color2: number;
  drops: DropDef[];
  projSpeed?: number;
  miniboss?: boolean;
}

const ARCH: Record<string, Omit<EnemyDef, 'id' | 'name' | 'biome' | 'color' | 'color2' | 'drops'>> = {
  swarm: { arch: 'swarm', hp: 28, dmg: 7, speed: 6.2, range: 1.8, windup: 0.5, recover: 0.5, cooldown: 1.1, poise: 8, xp: 6, size: 0.7, detect: 26 },
  brute: { arch: 'brute', hp: 130, dmg: 20, speed: 3.4, range: 3.3, windup: 1.05, recover: 1.0, cooldown: 2.0, poise: 55, xp: 22, size: 1.7, detect: 24 },
  archer: { arch: 'archer', hp: 45, dmg: 11, speed: 4.6, range: 20, windup: 0.9, recover: 0.6, cooldown: 2.3, poise: 12, xp: 14, size: 1.0, detect: 34, projSpeed: 26 },
  assassin: { arch: 'assassin', hp: 55, dmg: 13, speed: 7.8, range: 2.3, windup: 0.42, recover: 0.45, cooldown: 1.6, poise: 14, xp: 18, size: 0.95, detect: 30 },
  caster: { arch: 'caster', hp: 50, dmg: 18, speed: 4.0, range: 18, windup: 1.1, recover: 0.8, cooldown: 3.4, poise: 12, xp: 18, size: 1.0, detect: 32 },
  animal: { arch: 'animal', hp: 24, dmg: 0, speed: 6.5, range: 0, windup: 0, recover: 0, cooldown: 0, poise: 5, xp: 3, size: 0.9, detect: 14 },
  ghost: { arch: 'ghost', hp: 40, dmg: 14, speed: 7.2, range: 2.2, windup: 0.45, recover: 0.5, cooldown: 1.4, poise: 10, xp: 15, size: 1.0, detect: 40 },
};

const NAMES: string[][] = [
  ['Moosling', 'Borkenbrecher', 'Dornschütze', 'Waldschleicher', 'Pilzschamane', 'Borstling'],
  ['Frostwichtel', 'Yeti', 'Eisspäher', 'Schneepirscher', 'Frosthexer', 'Bergziege'],
  ['Sandflitzer', 'Dünenkoloss', 'Skarabäusschütze', 'Wüstenklinge', 'Sonnenpriester', 'Sandechse'],
  ['Moorkriecher', 'Sumpfschläger', 'Giftspucker', 'Schlickschatten', 'Moorschamane', 'Sumpfkröte'],
  ['Glutling', 'Magmabrute', 'Aschenschleuder', 'Funkenklinge', 'Flammenrufer', 'Ascheschwein'],
  ['Faltling', 'Nahtkoloss', 'Fadenschütze', 'Saumschleicher', 'Knotenweber', 'Wollbock'],
];
const COLORS: [number, number][] = [
  [0x5a8a3a, 0x9bd06a],
  [0xdfe8f2, 0x7ab8e8],
  [0xc8a060, 0xf0d080],
  [0x3a4a2a, 0x7fff7a],
  [0x3a2a26, 0xff6a2a],
  [0x7a6aa0, 0x8fffd0],
];
const BIOME_DROPS: DropDef[][] = [
  [{ id: 'bone', min: 0, max: 1, chance: 0.5 }, { id: 'fiber', min: 1, max: 2, chance: 0.4 }],
  [{ id: 'bone', min: 0, max: 1, chance: 0.5 }, { id: 'frost_crystal', min: 1, max: 1, chance: 0.18 }, { id: 'hide', min: 1, max: 2, chance: 0.4 }],
  [{ id: 'bone', min: 1, max: 2, chance: 0.6 }, { id: 'amber', min: 1, max: 1, chance: 0.18 }],
  [{ id: 'bog_resin', min: 1, max: 1, chance: 0.3 }, { id: 'glow_mushroom', min: 1, max: 1, chance: 0.3 }, { id: 'bone', min: 0, max: 1, chance: 0.4 }],
  [{ id: 'ember_core', min: 1, max: 1, chance: 0.12 }, { id: 'obsidian', min: 1, max: 1, chance: 0.2 }, { id: 'coal', min: 1, max: 2, chance: 0.4 }],
  [{ id: 'soul_thread', min: 1, max: 1, chance: 0.15 }, { id: 'fold_ore', min: 1, max: 1, chance: 0.2 }, { id: 'star_shard', min: 1, max: 1, chance: 0.05 }],
];
const ORDER: Archetype[] = ['swarm', 'brute', 'archer', 'assassin', 'caster', 'animal'];

export const ENEMIES: Record<string, EnemyDef> = {};
for (let b = 0; b < 6; b++) {
  ORDER.forEach((a, i) => {
    const id = `${b}_${a}`;
    const drops = a === 'animal' ? [{ id: 'raw_meat', min: 1, max: 2 }, { id: 'hide', min: 1, max: 2 }] : BIOME_DROPS[b];
    ENEMIES[id] = { ...ARCH[a], id, name: NAMES[b][i], biome: b, color: COLORS[b][0], color2: COLORS[b][1], drops } as EnemyDef;
    if (a === 'caster') ENEMIES[id].drops = [...drops, { id: 'star_shard', min: 1, max: 1, chance: 0.04 }];
  });
}
ENEMIES['ghost'] = { ...ARCH.ghost, id: 'ghost', name: 'Nachtmahr', biome: -1, color: 0x2a1a3a, color2: 0xb070ff, drops: [{ id: 'soul_thread', min: 1, max: 1, chance: 0.04 }, { id: 'bone', min: 1, max: 1, chance: 0.5 }] } as EnemyDef;
ENEMIES['knot'] = { arch: 'knot', id: 'knot', name: 'Sackknoten', biome: 5, hp: 420, dmg: 0, speed: 0, range: 0, windup: 0, recover: 0, cooldown: 0, poise: 9999, xp: 0, size: 1.6, detect: 0, color: 0xd6c08a, color2: 0xd6f5ff, drops: [] };

export const MINIBOSSES: { id: string; name: string; base: string }[] = [
  { id: 'mb0', name: 'Der Alte Moosbär', base: '0_brute' },
  { id: 'mb1', name: 'Eisgrimm', base: '1_brute' },
  { id: 'mb2', name: 'Dünenfürst', base: '2_caster' },
  { id: 'mb3', name: 'Sumpfvater', base: '3_brute' },
  { id: 'mb4', name: 'Aschefürst', base: '4_caster' },
  { id: 'mb5', name: 'Der Nahtlose', base: '5_brute' },
];
for (let b = 0; b < 6; b++) {
  const m = MINIBOSSES[b];
  const base = ENEMIES[m.base];
  ENEMIES[m.id] = { ...base, id: m.id, name: m.name, hp: base.hp * 6, dmg: base.dmg * 1.4, size: base.size * 1.6, xp: base.xp * 8, poise: base.poise * 3, miniboss: true, drops: [...base.drops, { id: 'star_shard', min: 1, max: 2 }, { id: 'potion_heal', min: 1, max: 1 }] };
}
