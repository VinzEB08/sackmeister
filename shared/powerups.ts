// Stapelbare Power-ups: werden in Truhen für Gold gekauft und wirken passiv für den Rest des Laufs.
// Seltenheit: 0 gewöhnlich (weiß), 1 selten (blau), 2 legendär (orange).
import type { Stats } from './skills';

export interface PowerUp {
  id: string;
  name: string;
  rarity: 0 | 1 | 2;
  color: number;
  desc: string;
  apply: (s: Stats, n: number) => void;
}

export const RARITY_NAMES = ['Gewöhnlich', 'Selten', 'Legendär'];
export const RARITY_COLORS = [0xf2f2f2, 0x4aa8ff, 0xffa020];

export const POWERUPS: PowerUp[] = [
  // ---- Grundwerte (gewöhnlich) ----
  { id: 'herz', name: 'Herzknolle', rarity: 0, color: 0xff5a6a, desc: '+12 max. Leben', apply: (s, n) => (s.maxHp += 12 * n) },
  { id: 'tempo', name: 'Flinkfeder', rarity: 0, color: 0x8af0ff, desc: '+5% Lauftempo', apply: (s, n) => (s.speedMul += 0.05 * n) },
  { id: 'kraft', name: 'Kraftwurzel', rarity: 0, color: 0xff8a3a, desc: '+8% Schaden', apply: (s, n) => (s.dmgBonus += 0.08 * n) },
  { id: 'luft', name: 'Luftbeutel', rarity: 0, color: 0x7affb0, desc: '+15 Ausdauer, +8% Ausdauerregeneration', apply: (s, n) => ((s.maxStamina += 15 * n), (s.staminaRegen *= 1 + 0.08 * n)) },
  { id: 'sprung', name: 'Sprungpilz', rarity: 0, color: 0xd070ff, desc: '+12% Sprunghöhe', apply: (s, n) => (s.jumpMul += 0.12 * n) },
  { id: 'glueck', name: 'Glückskiesel', rarity: 0, color: 0x9aff4a, desc: '+4% kritische Trefferchance', apply: (s, n) => ((s.crit += 0.04 * n), (s.rangedCrit += 0.04 * n)) },
  { id: 'schuppe', name: 'Borkenschuppe', rarity: 0, color: 0xa07a4a, desc: '+5 Rüstung', apply: (s, n) => (s.armor += 5 * n) },
  { id: 'fleiss', name: 'Fleißhandschuh', rarity: 0, color: 0xe8c060, desc: '+25% Abbautempo, +15% Ertrag', apply: (s, n) => ((s.gatherMul += 0.25 * n), (s.yieldMul += 0.15 * n)) },
  { id: 'moos', name: 'Moosbeere', rarity: 0, color: 0x5ac85a, desc: '+30% Lebensregeneration', apply: (s, n) => (s.regenMul *= 1 + 0.3 * n) },
  // ---- Selten ----
  { id: 'zappel', name: 'Zappelsporn', rarity: 1, color: 0xffe04a, desc: '+8% Angriffstempo', apply: (s, n) => (s.attackSpeed += 0.08 * n) },
  { id: 'zahn', name: 'Spitzer Zahn', rarity: 1, color: 0xffffff, desc: '+20% kritischer Schaden', apply: (s, n) => (s.critMul += 0.2 * n) },
  { id: 'egel', name: 'Blutegel', rarity: 1, color: 0xc02040, desc: '3% des Schadens heilt dich', apply: (s, n) => (s.leech += 0.03 * n) },
  { id: 'dorn', name: 'Stachelweste', rarity: 1, color: 0x6a8a3a, desc: 'Nahkämpfer erleiden 30% des Schadens, den sie dir zufügen', apply: (s, n) => (s.thorns += 0.3 * n) },
  { id: 'gold', name: 'Goldkrümel', rarity: 1, color: 0xffd030, desc: '+25% Gold von Gegnern', apply: (s, n) => (s.coinMul += 0.25 * n) },
  { id: 'feder', name: 'Federleicht', rarity: 1, color: 0xe0f0ff, desc: '−12% Ausdauerkosten fürs Ausweichen', apply: (s, n) => (s.dodgeCost *= Math.pow(0.88, n)) },
  // ---- Legendär ----
  { id: 'donner', name: 'Donnerknopf', rarity: 2, color: 0x7ad0ff, desc: '12% Chance pro Treffer: Blitz springt auf bis zu 3 Gegner (60% Schaden)', apply: (s, n) => (s.lightning += 0.12 * n) },
  { id: 'platz', name: 'Platzbeule', rarity: 2, color: 0xff6030, desc: 'Gegner explodieren beim Tod (25 Schaden je Stapel)', apply: (s, n) => (s.explode += 25 * n) },
  { id: 'seele', name: 'Seelenschluck', rarity: 2, color: 0xb0ffe0, desc: '+6 Leben pro besiegtem Gegner', apply: (s, n) => (s.killHeal += 6 * n) },
  { id: 'wucht', name: 'Wuchtfaust', rarity: 2, color: 0xff3a3a, desc: 'Jeder 4. Nahkampftreffer macht +100% Schaden', apply: (s, n) => (s.fourth += 1 * n) },
];
export const POWERUP_MAP: Record<string, PowerUp> = Object.fromEntries(POWERUPS.map((p) => [p.id, p]));

export function applyPowerups(s: Stats, pu: Record<string, number> | undefined) {
  if (!pu) return;
  for (const id in pu) if (pu[id] > 0 && POWERUP_MAP[id]) POWERUP_MAP[id].apply(s, pu[id]);
}

/** Zufälliges Power-up; reiche Truhen sind großzügiger. */
export function rollPowerup(rand: () => number, rich: boolean): PowerUp {
  const r = rand();
  const rarity = rich ? (r < 0.15 ? 2 : r < 0.55 ? 1 : 0) : r < 0.05 ? 2 : r < 0.27 ? 1 : 0;
  const pool = POWERUPS.filter((p) => p.rarity === rarity);
  return pool[Math.floor(rand() * pool.length)];
}

/** Truhenpreis steigt mit den Tagen (wie die Gegner). */
export function chestPrice(rich: boolean, day: number): number {
  return Math.round((rich ? 60 : 25) * (1 + 0.2 * Math.max(0, day - 1)));
}
