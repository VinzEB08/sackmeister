// Gegenstände, Ausrüstungsstufen und Rezepte. Waffen/Rüstungen werden pro Stufe generiert.

export type ItemKind =
  | 'material'
  | 'food'
  | 'weapon'
  | 'tool'
  | 'armor'
  | 'placeable'
  | 'ammo'
  | 'key'
  | 'trinket';

export type WeaponType = 'sword' | 'axe' | 'greatsword' | 'spear' | 'dagger' | 'bow' | 'staff' | 'pickaxe';
export type ArmorSlot = 'head' | 'chest' | 'legs';
export type Station = 'hand' | 'workbench' | 'furnace' | 'anvil' | 'campfire' | 'arcane';

export interface WeaponStats {
  type: WeaponType;
  damage: number;
  speed: number; // Animationsgeschwindigkeits-Multiplikator
  range: number;
  arc: number; // Trefferwinkel (rad, gesamt)
  stamina: number;
  poise: number;
  crit: number;
  combo: number; // Anzahl Schläge der leichten Kombo
}

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  desc: string;
  stack: number;
  color: number;
  tier: number;
  weapon?: WeaponStats;
  tool?: { type: 'axe' | 'pickaxe'; power: number; tier: number };
  armor?: { slot: ArmorSlot; armor: number; warm?: boolean };
  food?: { hunger: number; heal: number; buff?: string; buffTime?: number; stamina?: number };
  place?: string;
  trinket?: Partial<Record<StatKey, number>>;
}

export type StatKey =
  | 'maxHp'
  | 'maxStamina'
  | 'meleeDmg'
  | 'rangedDmg'
  | 'magicDmg'
  | 'allDmg'
  | 'crit'
  | 'critDmg'
  | 'armor'
  | 'warm'
  | 'speed';

export interface Recipe {
  id: string;
  out: string;
  count: number;
  inputs: Record<string, number>;
  station: Station;
  cat: 'Werkzeug' | 'Waffen' | 'Rüstung' | 'Bauen' | 'Material' | 'Nahrung' | 'Magie';
}

export const ITEMS: Record<string, ItemDef> = {};
export const RECIPES: Recipe[] = [];

function add(def: Partial<ItemDef> & { id: string; name: string; kind: ItemKind }): ItemDef {
  const d: ItemDef = { desc: '', stack: 1, color: 0xaaaaaa, tier: 0, ...def } as ItemDef;
  ITEMS[d.id] = d;
  return d;
}
function recipe(out: string, inputs: Record<string, number>, station: Station, cat: Recipe['cat'], count = 1) {
  RECIPES.push({ id: 'r_' + out + (RECIPES.some((r) => r.out === out) ? '_' + RECIPES.length : ''), out, count, inputs, station, cat });
}

// ---------- Materialien ----------
const M = (id: string, name: string, color: number, desc: string, tier = 0) =>
  add({ id, name, kind: 'material', stack: 99, color, desc, tier });
M('wood', 'Holz', 0x9b6a3c, 'Gewöhnliches Holz. Fällt beim Holzfällen.');
M('stone', 'Stein', 0x8d8f94, 'Grauer Stein für Werkzeuge und Mauern.');
M('flint', 'Feuerstein', 0x5a5550, 'Scharfkantig. Liegt an Felsen und Ufern.');
M('fiber', 'Pflanzenfaser', 0x7fae4e, 'Aus Gräsern und Sträuchern.');
M('hide', 'Tierhaut', 0xa8774e, 'Von Borstlingen und anderen Tieren.');
M('bone', 'Knochen', 0xe8e0c8, 'Von besiegten Kreaturen.');
M('coal', 'Kohle', 0x2a2a2e, 'Brennstoff für den Schmelzofen.', 1);
M('iron_ore', 'Eisenerz', 0xb07a5a, 'Rostiges Erz. Braucht eine Steinspitzhacke.', 1);
M('iron_bar', 'Eisenbarren', 0xc8ccd2, 'Im Schmelzofen gewonnen.', 2);
M('steel_bar', 'Stahlbarren', 0x9fb6c8, 'Gehärtetes Eisen.', 3);
M('frost_crystal', 'Frostkristall', 0x9fe8ff, 'Ewig kalt. Aus dem Schneegebirge.', 4);
M('amber', 'Wüstenbernstein', 0xf0a830, 'Eingeschlossenes Sonnenlicht aus der Wüste.', 4);
M('bog_resin', 'Moorharz', 0x5e7a2a, 'Klebriges Harz aus den Sümpfen.', 5);
M('arcanite', 'Arkanit', 0xb070ff, 'Leuchtendes Erz. Summt leise.', 5);
M('star_shard', 'Sternsplitter', 0xfff3a0, 'Fiel in einer Sternschnuppennacht vom Himmel.', 5);
M('obsidian', 'Obsidian', 0x2c1f3a, 'Vulkanglas, schärfer als Stahl.', 6);
M('ember_core', 'Glutkern', 0xff5a1f, 'Pulsierender Kern aus dem Vulkan.', 6);
M('fold_ore', 'Faltenerz', 0x6aa08a, 'Erz aus dem Faltenland. Fühlt sich an wie Haut.', 7);
M('fold_steel', 'Faltenstahl', 0x8fd0b0, 'Das Material, aus dem der Sack genäht ist.', 7);
M('soul_thread', 'Seelenfaden', 0xd6f5ff, 'Ein Faden aus der Naht der Welt.', 7);
M('crystal_wood', 'Kristallholz', 0xc6a8ff, 'Gläsernes Holz aus dem Faltenland.', 6);

// ---------- Schlüssel (Bosstrophäen) ----------
add({ id: 'knot_bark', name: 'Borkenknoten', kind: 'key', color: 0x6b8f3a, tier: 4, desc: 'Erster Knoten des Urbeutels. Vom Borkenvater.' });
add({ id: 'knot_frost', name: 'Frostknoten', kind: 'key', color: 0x9fe8ff, tier: 4, desc: 'Zweiter Knoten. Vom Frostkiefer.' });
add({ id: 'knot_sand', name: 'Sandknoten', kind: 'key', color: 0xe8c070, tier: 4, desc: 'Dritter Knoten. Von der Sandkönigin.' });
add({ id: 'knot_bog', name: 'Moorknoten', kind: 'key', color: 0x5e7a2a, tier: 4, desc: 'Vierter Knoten. Von der Moorhexe.' });

// ---------- Talismane ----------
add({ id: 'tr_barkheart', name: 'Borkenherz', kind: 'trinket', color: 0x7a5a2a, tier: 4, desc: '+30 max. Leben', trinket: { maxHp: 30 } });
add({ id: 'tr_frosteye', name: 'Frostauge', kind: 'trinket', color: 0x9fe8ff, tier: 4, desc: '+30 Ausdauer, Kälteschutz', trinket: { maxStamina: 30, warm: 1 } });
add({ id: 'tr_stinger', name: 'Königinnenstachel', kind: 'trinket', color: 0xe8c070, tier: 5, desc: '+12% Krit-Chance, +25% Krit-Schaden', trinket: { crit: 0.12, critDmg: 0.25 } });
add({ id: 'tr_hexeye', name: 'Hexenauge', kind: 'trinket', color: 0x7fff7a, tier: 5, desc: '+35% Magieschaden', trinket: { magicDmg: 0.35 } });
add({ id: 'tr_emberheart', name: 'Glutherz', kind: 'trinket', color: 0xff5a1f, tier: 6, desc: '+18% Schaden, +20 Rüstung', trinket: { allDmg: 0.18, armor: 20 } });
add({ id: 'tr_urbeutel', name: 'Der Urbeutel', kind: 'trinket', color: 0x2b2b2b, tier: 8, desc: 'LEGENDÄR. Der Sack, der die Welt hielt. +30% Schaden, +60 Leben, +60 Ausdauer, +10% Tempo', trinket: { allDmg: 0.3, maxHp: 60, maxStamina: 60, speed: 0.1, warm: 1 } });

// ---------- Nahrung ----------
const F = (id: string, name: string, color: number, desc: string, food: ItemDef['food']) =>
  add({ id, name, kind: 'food', stack: 30, color, desc, food });
F('berries', 'Waldbeeren', 0xc0283c, 'Süß. Stillt etwas Hunger.', { hunger: 12, heal: 4 });
F('mushroom', 'Pilz', 0xd8b08a, 'Roh essbar, gekocht besser.', { hunger: 8, heal: 1 });
F('raw_meat', 'Rohes Fleisch', 0xd06060, 'Sollte gebraten werden.', { hunger: 10, heal: -3 });
F('cooked_meat', 'Gebratenes Fleisch', 0x8a4a2a, 'Sättigend und heilend.', { hunger: 35, heal: 18 });
F('cactus_fruit', 'Kaktusfrucht', 0xe85a8a, 'Kühlt. Schützt vor Wüstenhitze.', { hunger: 14, heal: 6, buff: 'cool', buffTime: 180 });
F('glow_mushroom', 'Leuchtpilz', 0x6affd0, 'Beschleunigt die Ausdauerregeneration.', { hunger: 6, heal: 2, buff: 'stam', buffTime: 90 });
F('ember_pepper', 'Glutpfeffer', 0xff3a10, 'Brennt höllisch. +20% Schaden.', { hunger: 5, heal: -2, buff: 'str', buffTime: 90 });
F('stew', 'Eintopf', 0xa0602a, 'Herzhaft. Regeneriert Leben.', { hunger: 60, heal: 35, buff: 'regen', buffTime: 120 });
F('pepper_stew', 'Pfeffereintopf', 0xd0401a, 'Wärmt und stärkt.', { hunger: 55, heal: 30, buff: 'warmstr', buffTime: 240 });
F('potion_heal', 'Heiltrank', 0xff4a6a, 'Heilt sofort 70 Leben.', { hunger: 0, heal: 70 });
F('potion_stamina', 'Ausdauertrank', 0x4affb0, 'Füllt Ausdauer, starke Regeneration.', { hunger: 0, heal: 0, stamina: 999, buff: 'stam', buffTime: 60 });

add({ id: 'arrow', name: 'Pfeil', kind: 'ammo', stack: 99, color: 0xc8b090, desc: 'Munition für Bögen.' });

// ---------- Platzierbares ----------
const P = (id: string, name: string, color: number, desc: string) =>
  add({ id, name, kind: 'placeable', stack: 10, color, desc, place: id });
P('workbench', 'Werkbank', 0x9b6a3c, 'Ermöglicht fortgeschrittenes Handwerk.');
P('campfire', 'Lagerfeuer', 0xff8a3a, 'Kochen, Licht, Wärme. Hält Nachtgegner fern.');
P('torch', 'Fackel', 0xffb050, 'Licht und Wärme.');
P('furnace', 'Schmelzofen', 0x777777, 'Schmilzt Erze zu Barren.');
P('anvil', 'Amboss', 0x505860, 'Schmiedet Metallwaffen und -rüstungen.');
P('arcane_table', 'Arkantisch', 0xa070ff, 'Für magische und legendäre Ausrüstung.');
P('wood_wall', 'Holzwand', 0x8a5a2c, 'Einfache Verteidigung.');
P('stone_wall', 'Steinwand', 0x8d8f94, 'Robuste Verteidigung.');
P('spikes', 'Stachelfalle', 0x6a5040, 'Verletzt Gegner, die hineinlaufen.');
P('ballista', 'Balliste', 0x6a4a2a, 'Schießt automatisch auf Gegner.');
P('bed', 'Bett', 0xb04040, 'Setzt deinen Wiederbelebungspunkt.');

// ---------- Stufen ----------
export const TIER_NAMES_WEAPON = ['Primitiv', 'Stein', 'Eisen', 'Stahl', 'Kristall', 'Arkan', 'Glutobsidian', 'Faltenstahl'];
export const TIER_NAMES_ARMOR = ['Faser', 'Leder', 'Eisen', 'Stahl', 'Kristall', 'Arkan', 'Glutobsidian', 'Faltenstahl'];
export const TIER_COLORS = [0x9b7a4c, 0x8d8f94, 0xc8ccd2, 0x9fb6c8, 0x9fe8ff, 0xb070ff, 0xff6a2a, 0x8fffd0];
export const TIER_DAMAGE = [7, 11, 17, 25, 35, 47, 62, 82];
const TIER_ARMOR = [3, 5, 8, 12, 16, 21, 27, 34];

const W_MATS: { st: Station; m: Record<string, number> }[] = [
  { st: 'hand', m: { wood: 5, flint: 2, fiber: 2 } },
  { st: 'workbench', m: { wood: 4, stone: 8, fiber: 2 } },
  { st: 'anvil', m: { iron_bar: 5, wood: 3 } },
  { st: 'anvil', m: { steel_bar: 5, iron_bar: 2, hide: 2 } },
  { st: 'anvil', m: { frost_crystal: 6, amber: 4, steel_bar: 3 } },
  { st: 'arcane', m: { arcanite: 6, bog_resin: 4, star_shard: 1 } },
  { st: 'arcane', m: { obsidian: 8, ember_core: 3, arcanite: 3 } },
  { st: 'arcane', m: { fold_steel: 6, soul_thread: 3, ember_core: 2 } },
];
const A_MATS: { st: Station; m: Record<string, number> }[] = [
  { st: 'hand', m: { fiber: 10, wood: 2 } },
  { st: 'workbench', m: { hide: 5, fiber: 4 } },
  { st: 'anvil', m: { iron_bar: 6, hide: 2 } },
  { st: 'anvil', m: { steel_bar: 6, hide: 3 } },
  { st: 'anvil', m: { frost_crystal: 6, amber: 3, steel_bar: 2 } },
  { st: 'arcane', m: { arcanite: 6, bog_resin: 4 } },
  { st: 'arcane', m: { obsidian: 8, ember_core: 2 } },
  { st: 'arcane', m: { fold_steel: 6, soul_thread: 4 } },
];

interface WType {
  type: WeaponType;
  name: string;
  dmg: number;
  speed: number;
  range: number;
  arc: number;
  stamina: number;
  poise: number;
  crit: number;
  combo: number;
  matMul: number;
  extra?: Record<string, number>;
  desc: string;
}
export const WEAPON_TYPES: WType[] = [
  { type: 'sword', name: 'Schwert', dmg: 1.0, speed: 1.0, range: 2.9, arc: 1.9, stamina: 12, poise: 12, crit: 0.1, combo: 3, matMul: 1, desc: 'Ausgewogen. 3er-Kombo, schwerer Überkopfhieb.' },
  { type: 'axe', name: 'Axt', dmg: 1.15, speed: 0.85, range: 2.7, arc: 1.6, stamina: 14, poise: 16, crit: 0.08, combo: 2, matMul: 1, desc: 'Fällt Bäume. Wuchtige Hiebe.' },
  { type: 'greatsword', name: 'Zweihänder', dmg: 1.95, speed: 0.6, range: 3.6, arc: 2.5, stamina: 24, poise: 32, crit: 0.08, combo: 2, matMul: 1.6, desc: 'Langsam, gewaltig. Schwerer Angriff: Wirbel.' },
  { type: 'spear', name: 'Speer', dmg: 1.05, speed: 1.05, range: 4.4, arc: 0.7, stamina: 12, poise: 10, crit: 0.14, combo: 3, matMul: 0.9, extra: { wood: 2 }, desc: 'Große Reichweite. Schwerer Angriff: Ausfallstoß.' },
  { type: 'dagger', name: 'Dolch', dmg: 0.62, speed: 1.65, range: 2.2, arc: 1.3, stamina: 7, poise: 5, crit: 0.28, combo: 4, matMul: 0.6, desc: 'Blitzschnell, hohe Krit-Chance. Schwer: Sprungstich.' },
  { type: 'bow', name: 'Bogen', dmg: 1.2, speed: 1.0, range: 60, arc: 0, stamina: 10, poise: 8, crit: 0.12, combo: 1, matMul: 0.8, extra: { fiber: 4 }, desc: 'Fernkampf. Gedrückt halten zum Spannen. Braucht Pfeile.' },
  { type: 'staff', name: 'Stab', dmg: 1.1, speed: 0.95, range: 50, arc: 0, stamina: 16, poise: 8, crit: 0.08, combo: 1, matMul: 0.9, extra: { fiber: 2 }, desc: 'Magie. Leicht: Arkanbolzen. Schwer: Nova.' },
];

const scaleMats = (m: Record<string, number>, mul: number, extra?: Record<string, number>) => {
  const out: Record<string, number> = {};
  for (const k in m) out[k] = Math.max(1, Math.round(m[k] * mul));
  if (extra) for (const k in extra) out[k] = (out[k] || 0) + extra[k];
  return out;
};

for (let t = 0; t < 8; t++) {
  for (const w of WEAPON_TYPES) {
    const id = `${w.type}_${t}`;
    add({
      id,
      name: t === 0 ? `${w.type === 'sword' ? 'Primitives' : w.type === 'axe' ? 'Primitive' : 'Primitiver'} ${w.name}` : `${TIER_NAMES_WEAPON[t]}-${w.name}`,
      kind: 'weapon',
      color: TIER_COLORS[t],
      tier: t,
      desc: w.desc,
      weapon: {
        type: w.type,
        damage: Math.round(TIER_DAMAGE[t] * w.dmg),
        speed: w.speed,
        range: w.range,
        arc: w.arc,
        stamina: w.stamina,
        poise: w.poise * (1 + t * 0.12),
        crit: w.crit,
        combo: w.combo,
      },
      tool: w.type === 'axe' ? { type: 'axe', power: 1 + t * 0.6, tier: t } : undefined,
    });
    recipe(id, scaleMats(W_MATS[t].m, w.matMul, w.extra), W_MATS[t].st, 'Waffen');
  }
  // Spitzhacke
  const pid = `pickaxe_${t}`;
  add({
    id: pid,
    name: `${TIER_NAMES_WEAPON[t]}-Spitzhacke`.replace('Primitiv-', 'Primitive '),
    kind: 'tool',
    color: TIER_COLORS[t],
    tier: t,
    desc: `Baut Stein und Erze ab (Stufe ${t}).`,
    weapon: { type: 'pickaxe', damage: Math.round(TIER_DAMAGE[t] * 0.6), speed: 0.95, range: 2.6, arc: 1.2, stamina: 10, poise: 8, crit: 0.05, combo: 1 },
    tool: { type: 'pickaxe', power: 1 + t * 0.6, tier: t },
  });
  recipe(pid, scaleMats(W_MATS[t].m, 0.8), W_MATS[t].st, 'Werkzeug');
  // Rüstung
  const slots: { s: ArmorSlot; n: string; mul: number; arm: number }[] = [
    { s: 'head', n: 'helm', mul: 0.6, arm: 0.8 },
    { s: 'chest', n: 'harnisch', mul: 1.2, arm: 1.4 },
    { s: 'legs', n: 'beinlinge', mul: 0.9, arm: 1.0 },
  ];
  for (const sl of slots) {
    const aid = `${sl.s}_${t}`;
    add({
      id: aid,
      name: `${TIER_NAMES_ARMOR[t]}${sl.n}`,
      kind: 'armor',
      color: TIER_COLORS[t],
      tier: t,
      desc: `Rüstung Stufe ${t + 1}.${t >= 4 ? ' Schützt vor Kälte.' : ''}`,
      armor: { slot: sl.s, armor: Math.round(TIER_ARMOR[t] * sl.arm), warm: t >= 4 },
    });
    recipe(aid, scaleMats(A_MATS[t].m, sl.mul), A_MATS[t].st, 'Rüstung');
  }
}

// ---------- Weitere Rezepte ----------
recipe('workbench', { wood: 15 }, 'hand', 'Bauen');
recipe('campfire', { wood: 6, stone: 4 }, 'hand', 'Bauen');
recipe('torch', { wood: 2, fiber: 2 }, 'hand', 'Bauen', 2);
recipe('wood_wall', { wood: 8 }, 'workbench', 'Bauen');
recipe('spikes', { wood: 6, flint: 4 }, 'workbench', 'Bauen');
recipe('bed', { wood: 10, fiber: 12, hide: 3 }, 'workbench', 'Bauen');
recipe('furnace', { stone: 20, wood: 5 }, 'workbench', 'Bauen');
recipe('stone_wall', { stone: 10 }, 'workbench', 'Bauen');
recipe('anvil', { iron_bar: 6, stone: 10 }, 'workbench', 'Bauen');
recipe('ballista', { iron_bar: 4, wood: 10, fiber: 6 }, 'anvil', 'Bauen');
recipe('arcane_table', { arcanite: 4, bog_resin: 6, steel_bar: 4 }, 'anvil', 'Bauen');

recipe('arrow', { wood: 1, flint: 1 }, 'workbench', 'Waffen', 5);
recipe('arrow', { wood: 1, bone: 1 }, 'workbench', 'Waffen', 5);
recipe('soul_thread', { fiber: 10, star_shard: 1, crystal_wood: 2 }, 'arcane', 'Material');

recipe('stew', { raw_meat: 1, mushroom: 2, berries: 2 }, 'campfire', 'Nahrung');
recipe('pepper_stew', { ember_pepper: 1, cooked_meat: 1, mushroom: 1 }, 'campfire', 'Nahrung');
recipe('potion_heal', { berries: 3, glow_mushroom: 2 }, 'arcane', 'Magie');
recipe('potion_stamina', { cactus_fruit: 2, glow_mushroom: 1 }, 'arcane', 'Magie');

export const STATION_NAMES: Record<Station, string> = {
  hand: 'Hand',
  workbench: 'Werkbank',
  furnace: 'Schmelzofen',
  anvil: 'Amboss',
  campfire: 'Lagerfeuer',
  arcane: 'Arkantisch',
};
export const STATION_BUILDING: Record<Station, string | null> = {
  hand: null,
  workbench: 'workbench',
  furnace: 'furnace',
  anvil: 'anvil',
  campfire: 'campfire',
  arcane: 'arcane_table',
};

export interface Stack {
  id: string;
  n: number;
}

export const INV_SIZE = 36;
export const HOTBAR = 8;
export const EQUIP_SLOTS = ['head', 'chest', 'legs', 'trinket'] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
export const EQUIP_INDEX: Record<EquipSlot, number> = { head: 100, chest: 101, legs: 102, trinket: 103 };

export function item(id: string): ItemDef {
  const d = ITEMS[id];
  if (!d) throw new Error('Unbekanntes Item ' + id);
  return d;
}

// ---- Verarbeitungsstationen (laufen mit der Zeit, wie ein Ofen) ----
/** Eingang -> Ausgang. n Eingangsstücke ergeben 1 Ausgang nach t Sekunden. */
export const PROCESS: Record<string, Record<string, { out: string; n: number; t: number }>> = {
  furnace: {
    iron_ore: { out: 'iron_bar', n: 1, t: 3 },
    iron_bar: { out: 'steel_bar', n: 2, t: 5 },
    fold_ore: { out: 'fold_steel', n: 2, t: 7 },
  },
  campfire: {
    raw_meat: { out: 'cooked_meat', n: 1, t: 4 },
  },
};
/** Brenndauer in Sekunden. Das Lagerfeuer brennt von selbst. */
export const FUEL: Record<string, number> = { coal: 24, wood: 8, crystal_wood: 16, bog_resin: 12 };
export const NEEDS_FUEL: Record<string, boolean> = { furnace: true, campfire: false };
