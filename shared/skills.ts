import { applyPowerups } from './powerups';
// Skilltree mit sechs Spezialisierungen und die Ableitung der Spielerwerte.
import { ITEMS, type StatKey } from './items';

export interface SkillNode {
  id: string;
  branch: string;
  name: string;
  desc: string;
  req: string | null;
  cost: number;
  capstone?: boolean;
}

export const BRANCHES = [
  { id: 'melee', name: 'Nahkampf', color: '#ff6b4a' },
  { id: 'ranged', name: 'Fernkampf', color: '#ffd24a' },
  { id: 'defense', name: 'Verteidigung', color: '#5aa8ff' },
  { id: 'stamina', name: 'Ausdauer', color: '#6aff8a' },
  { id: 'magic', name: 'Magie', color: '#c070ff' },
  { id: 'survival', name: 'Überleben', color: '#c8a060' },
];

const S = (branch: string, n: number, name: string, desc: string, cost = 1, capstone = false): SkillNode => ({
  id: `${branch}${n}`,
  branch,
  name,
  desc,
  req: n > 1 ? `${branch}${n - 1}` : null,
  cost,
  capstone,
});

export const SKILLS: SkillNode[] = [
  S('melee', 1, 'Scharfe Klinge', '+12% Nahkampfschaden'),
  S('melee', 2, 'Kampfrausch', '+15% Angriffsgeschwindigkeit'),
  S('melee', 3, 'Brutale Wucht', '+30% Haltungsschaden, schwere Angriffe +20%'),
  S('melee', 4, 'Präzision', '+8% Krit-Chance, +30% Krit-Schaden', 2),
  S('melee', 5, 'Wirbelwind', 'Schwere Angriffe treffen rundum. +15% Nahkampfschaden', 3, true),
  S('ranged', 1, 'Adlerauge', '+15% Fernkampfschaden'),
  S('ranged', 2, 'Schnellspanner', 'Bogen spannt 30% schneller'),
  S('ranged', 3, 'Sparsamkeit', '35% Chance, keinen Pfeil zu verbrauchen'),
  S('ranged', 4, 'Schwachstellen', '+12% Krit-Chance mit Bögen', 2),
  S('ranged', 5, 'Dreifachschuss', 'Voll gespannte Schüsse feuern 3 Pfeile', 3, true),
  S('defense', 1, 'Dicke Haut', '+10 Rüstung'),
  S('defense', 2, 'Fester Stand', 'Blocken kostet 30% weniger Ausdauer'),
  S('defense', 3, 'Konter-Instinkt', 'Parierfenster +60%'),
  S('defense', 4, 'Zähigkeit', '+20% max. Leben', 2),
  S('defense', 5, 'Bollwerk', 'Paraden werfen den vollen Schaden zurück', 3, true),
  S('stamina', 1, 'Lange Lunge', '+20 max. Ausdauer'),
  S('stamina', 2, 'Schneller Atem', '+25% Ausdauerregeneration'),
  S('stamina', 3, 'Leichtfüßig', 'Ausweichen kostet 30% weniger'),
  S('stamina', 4, 'Läufer', 'Sprinten -40% Kosten, +8% Tempo', 2),
  S('stamina', 5, 'Zweiter Atem', 'Bei 0 Ausdauer sofort voll (alle 30 s)', 3, true),
  S('magic', 1, 'Arkanes Gespür', '+15% Magieschaden'),
  S('magic', 2, 'Fokus', 'Stäbe kosten 25% weniger Ausdauer'),
  S('magic', 3, 'Seelenzehrer', 'Magietreffer heilen 6% des Schadens'),
  S('magic', 4, 'Durchschlag', 'Arkanbolzen durchdringen Gegner', 2),
  S('magic', 5, 'Arkane Nova', 'Nova doppelt so groß, Bolzen suchen Ziele', 3, true),
  S('survival', 1, 'Genügsam', 'Hunger sinkt 25% langsamer'),
  S('survival', 2, 'Sammler', '+30% Ertrag beim Abbauen'),
  S('survival', 3, 'Feinschmecker', 'Nahrung heilt 50% mehr'),
  S('survival', 4, 'Selbstheilung', 'Lebensregeneration verdoppelt', 2),
  S('survival', 5, 'Phönix', 'Einmal pro Tag den Tod abwenden. Wiederbeleben doppelt so schnell', 3, true),
];
export const SKILL_MAP: Record<string, SkillNode> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

export interface Stats {
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  armor: number;
  meleeMul: number;
  rangedMul: number;
  magicMul: number;
  crit: number;
  critMul: number;
  rangedCrit: number;
  attackSpeed: number;
  poiseMul: number;
  heavyMul: number;
  blockCost: number;
  parryWindow: number;
  dodgeCost: number;
  sprintCost: number;
  speedMul: number;
  staffCost: number;
  lifesteal: number;
  pierce: boolean;
  hungerMul: number;
  yieldMul: number;
  foodHeal: number;
  regenMul: number;
  arrowSave: number;
  drawSpeed: number;
  warm: boolean;
  whirlwind: boolean;
  triple: boolean;
  bulwark: boolean;
  secondWind: boolean;
  nova: boolean;
  phoenix: boolean;
  // Power-ups
  dmgBonus: number;
  jumpMul: number;
  gatherMul: number;
  leech: number;
  thorns: number;
  coinMul: number;
  lightning: number;
  explode: number;
  killHeal: number;
  fourth: number;
}

export function xpForLevel(level: number): number {
  return Math.round(60 * Math.pow(level, 1.45));
}

export function computeStats(skills: Iterable<string>, equip: Record<string, string | null>, buffs: Iterable<string>, pu?: Record<string, number>): Stats {
  const has = new Set(skills);
  const b = new Set(buffs);
  const s: Stats = {
    maxHp: 100,
    maxStamina: 100,
    staminaRegen: 28,
    armor: 0,
    meleeMul: 1,
    rangedMul: 1,
    magicMul: 1,
    crit: 0,
    critMul: 1.75,
    rangedCrit: 0,
    attackSpeed: 1,
    poiseMul: 1,
    heavyMul: 1,
    blockCost: 1,
    parryWindow: 0.2,
    dodgeCost: 22,
    sprintCost: 12,
    speedMul: 1,
    staffCost: 1,
    lifesteal: 0,
    pierce: false,
    hungerMul: 1,
    yieldMul: 1,
    foodHeal: 1,
    regenMul: 1,
    arrowSave: 0,
    drawSpeed: 1,
    warm: false,
    whirlwind: false,
    triple: false,
    bulwark: false,
    secondWind: false,
    nova: false,
    phoenix: false,
    dmgBonus: 0,
    jumpMul: 1,
    gatherMul: 1,
    leech: 0,
    thorns: 0,
    coinMul: 1,
    lightning: 0,
    explode: 0,
    killHeal: 0,
    fourth: 0,
  };
  if (has.has('melee1')) s.meleeMul += 0.12;
  if (has.has('melee2')) s.attackSpeed += 0.15;
  if (has.has('melee3')) {
    s.poiseMul += 0.3;
    s.heavyMul += 0.2;
  }
  if (has.has('melee4')) {
    s.crit += 0.08;
    s.critMul += 0.3;
  }
  if (has.has('melee5')) {
    s.whirlwind = true;
    s.meleeMul += 0.15;
  }
  if (has.has('ranged1')) s.rangedMul += 0.15;
  if (has.has('ranged2')) s.drawSpeed += 0.3;
  if (has.has('ranged3')) s.arrowSave = 0.35;
  if (has.has('ranged4')) s.rangedCrit += 0.12;
  if (has.has('ranged5')) s.triple = true;
  if (has.has('defense1')) s.armor += 10;
  if (has.has('defense2')) s.blockCost *= 0.7;
  if (has.has('defense3')) s.parryWindow *= 1.6;
  if (has.has('defense4')) s.maxHp *= 1.2;
  if (has.has('defense5')) s.bulwark = true;
  if (has.has('stamina1')) s.maxStamina += 20;
  if (has.has('stamina2')) s.staminaRegen *= 1.25;
  if (has.has('stamina3')) s.dodgeCost *= 0.7;
  if (has.has('stamina4')) {
    s.sprintCost *= 0.6;
    s.speedMul += 0.08;
  }
  if (has.has('stamina5')) s.secondWind = true;
  if (has.has('magic1')) s.magicMul += 0.15;
  if (has.has('magic2')) s.staffCost *= 0.75;
  if (has.has('magic3')) s.lifesteal = 0.06;
  if (has.has('magic4')) s.pierce = true;
  if (has.has('magic5')) s.nova = true;
  if (has.has('survival1')) s.hungerMul *= 0.75;
  if (has.has('survival2')) s.yieldMul += 0.3;
  if (has.has('survival3')) s.foodHeal += 0.5;
  if (has.has('survival4')) s.regenMul *= 2;
  if (has.has('survival5')) s.phoenix = true;

  let all = 0;
  for (const slot of ['head', 'chest', 'legs', 'trinket']) {
    const id = equip[slot];
    if (!id) continue;
    const d = ITEMS[id];
    if (!d) continue;
    if (d.armor) {
      s.armor += d.armor.armor;
      if (d.armor.warm) s.warm = true;
    }
    if (d.trinket) {
      const t = d.trinket as Partial<Record<StatKey, number>>;
      if (t.maxHp) s.maxHp += t.maxHp;
      if (t.maxStamina) s.maxStamina += t.maxStamina;
      if (t.crit) {
        s.crit += t.crit;
        s.rangedCrit += t.crit;
      }
      if (t.critDmg) s.critMul += t.critDmg;
      if (t.magicDmg) s.magicMul += t.magicDmg;
      if (t.allDmg) all += t.allDmg;
      if (t.armor) s.armor += t.armor;
      if (t.warm) s.warm = true;
      if (t.speed) s.speedMul += t.speed;
    }
  }
  applyPowerups(s, pu);
  all += s.dmgBonus;
  if (b.has('str') || b.has('warmstr')) all += 0.2;
  if (b.has('warmstr')) s.warm = true;
  if (b.has('stam')) s.staminaRegen *= 1.6;
  if (b.has('weak')) all -= 0.25;
  s.meleeMul += all;
  s.rangedMul += all;
  s.magicMul += all;
  s.maxHp = Math.round(s.maxHp);
  return s;
}

/** Schadensreduktion durch Rüstung. */
export function armorReduction(armor: number): number {
  return armor / (armor + 60);
}
