// Prozedurale Weltgenerierung: Insel, Biome, Ressourcen, Strukturen, Dungeons und Bossarenen.
// Deterministisch aus dem Seed – Client und Server erzeugen exakt dieselbe Welt.
import { Rng, Noise2D, clamp, lerp, smoothstep } from './rng';
import { LORE } from './lore';

export const WORLD_HALF = 560;
export const ISLAND_R = 470;
export const CELL = 5;
export const GRID = (WORLD_HALF * 2) / CELL; // 224
export const WATER = 0;
export const DUNGEON_Y = -200;
export const ARENA = { x: -3000, z: 0, y: 0, r: 44 };
export const ARENA_TILE = 5.5;

export const BIOME = { FOREST: 0, SNOW: 1, DESERT: 2, SWAMP: 3, VOLCANO: 4, FOLD: 5 } as const;
export interface BiomeInfo {
  id: number;
  name: string;
  ground: number;
  ground2: number;
  difficulty: number;
  fog: number;
  desc: string;
}
export const BIOMES: BiomeInfo[] = [
  { id: 0, name: 'Grünwald', ground: 0x6cc24a, ground2: 0x8fd65a, difficulty: 1.0, fog: 0xbfd8e8, desc: 'Sanfte Hügel, Eichen und Beeren. Hier beginnt jeder Lauf.' },
  { id: 1, name: 'Frostgipfel', ground: 0xf4f8ff, ground2: 0xd6e4f6, difficulty: 2.0, fog: 0xdfe8f2, desc: 'Eisige Berge. Ohne Wärme frierst du.' },
  { id: 2, name: 'Sonnenöde', ground: 0xf2d68a, ground2: 0xe8c272, difficulty: 2.4, fog: 0xf0dcb0, desc: 'Brennende Dünen. Die Hitze raubt Ausdauer.' },
  { id: 3, name: 'Schattenmoor', ground: 0x5c7a3c, ground2: 0x4a6a3a, difficulty: 1.6, fog: 0x8a9a7a, desc: 'Giftiges Wasser und leuchtende Pilze.' },
  { id: 4, name: 'Aschenschlund', ground: 0x4a3c38, ground2: 0x5a4436, difficulty: 3.2, fog: 0x6a4a3a, desc: 'Lava, Asche und Obsidian.' },
  { id: 5, name: 'Faltenland', ground: 0x8a74c0, ground2: 0x5cb0a0, difficulty: 4.2, fog: 0x8a7aa8, desc: 'Der Stoff der Welt wirft hier Falten.' },
];

// ---------------- Ressourcen-Knoten ----------------
export interface DropDef {
  id: string;
  min: number;
  max: number;
  chance?: number;
}
export interface NodeType {
  id: string;
  name: string;
  hp: number;
  tool: 'axe' | 'pickaxe' | 'any';
  tier: number;
  drops: DropDef[];
  radius: number;
  xp: number;
  interact?: boolean;
  respawn: number;
  wall?: boolean;
}
export const NODE_TYPES: NodeType[] = [
  { id: 'tree_oak', name: 'Eiche', hp: 60, tool: 'axe', tier: 0, drops: [{ id: 'wood', min: 3, max: 5 }], radius: 0.8, xp: 2, respawn: 600 },
  { id: 'tree_birch', name: 'Birke', hp: 50, tool: 'axe', tier: 0, drops: [{ id: 'wood', min: 3, max: 4 }, { id: 'fiber', min: 0, max: 1 }], radius: 0.6, xp: 2, respawn: 600 },
  { id: 'tree_pine', name: 'Kiefer', hp: 70, tool: 'axe', tier: 0, drops: [{ id: 'wood', min: 4, max: 6 }], radius: 0.7, xp: 2, respawn: 600 },
  { id: 'cactus', name: 'Kaktus', hp: 35, tool: 'any', tier: 0, drops: [{ id: 'fiber', min: 1, max: 2 }, { id: 'cactus_fruit', min: 1, max: 1, chance: 0.6 }], radius: 0.6, xp: 1, respawn: 400 },
  { id: 'palm', name: 'Palme', hp: 50, tool: 'axe', tier: 0, drops: [{ id: 'wood', min: 3, max: 4 }, { id: 'fiber', min: 1, max: 2 }], radius: 0.6, xp: 2, respawn: 600 },
  { id: 'tree_dead', name: 'Moorbaum', hp: 55, tool: 'axe', tier: 0, drops: [{ id: 'wood', min: 2, max: 4 }, { id: 'bog_resin', min: 1, max: 2, chance: 0.4 }], radius: 0.7, xp: 3, respawn: 600 },
  { id: 'tree_ash', name: 'Aschebaum', hp: 80, tool: 'axe', tier: 1, drops: [{ id: 'wood', min: 2, max: 3 }, { id: 'coal', min: 1, max: 2 }], radius: 0.7, xp: 4, respawn: 600 },
  { id: 'tree_crystal', name: 'Kristallbaum', hp: 160, tool: 'axe', tier: 4, drops: [{ id: 'crystal_wood', min: 2, max: 3 }, { id: 'wood', min: 1, max: 2 }], radius: 0.8, xp: 10, respawn: 900 },
  { id: 'rock', name: 'Fels', hp: 80, tool: 'pickaxe', tier: 0, drops: [{ id: 'stone', min: 3, max: 5 }, { id: 'flint', min: 1, max: 1, chance: 0.4 }], radius: 1.3, xp: 2, respawn: 900 },
  { id: 'ore_coal', name: 'Kohleader', hp: 100, tool: 'pickaxe', tier: 1, drops: [{ id: 'coal', min: 2, max: 3 }, { id: 'stone', min: 1, max: 2 }], radius: 1.2, xp: 4, respawn: 1200 },
  { id: 'ore_iron', name: 'Eisenader', hp: 120, tool: 'pickaxe', tier: 1, drops: [{ id: 'iron_ore', min: 2, max: 3 }, { id: 'stone', min: 1, max: 2 }], radius: 1.2, xp: 5, respawn: 1200 },
  { id: 'ore_frost', name: 'Frostkristall', hp: 160, tool: 'pickaxe', tier: 2, drops: [{ id: 'frost_crystal', min: 2, max: 3 }], radius: 1.2, xp: 8, respawn: 1200 },
  { id: 'ore_amber', name: 'Bernsteinader', hp: 160, tool: 'pickaxe', tier: 2, drops: [{ id: 'amber', min: 2, max: 3 }], radius: 1.2, xp: 8, respawn: 1200 },
  { id: 'ore_arcanite', name: 'Arkanitader', hp: 200, tool: 'pickaxe', tier: 3, drops: [{ id: 'arcanite', min: 2, max: 3 }], radius: 1.2, xp: 10, respawn: 1200 },
  { id: 'ore_obsidian', name: 'Obsidianbrocken', hp: 240, tool: 'pickaxe', tier: 4, drops: [{ id: 'obsidian', min: 2, max: 3 }, { id: 'ember_core', min: 1, max: 1, chance: 0.35 }], radius: 1.3, xp: 12, respawn: 1200 },
  { id: 'ore_fold', name: 'Faltenerz', hp: 300, tool: 'pickaxe', tier: 5, drops: [{ id: 'fold_ore', min: 2, max: 3 }], radius: 1.3, xp: 15, respawn: 1200 },
  { id: 'bush_berry', name: 'Beerenstrauch', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'berries', min: 2, max: 4 }, { id: 'fiber', min: 0, max: 1 }], radius: 0, xp: 1, interact: true, respawn: 300 },
  { id: 'mushroom', name: 'Pilze', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'mushroom', min: 1, max: 2 }], radius: 0, xp: 1, interact: true, respawn: 300 },
  { id: 'glow_mushroom', name: 'Leuchtpilze', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'glow_mushroom', min: 1, max: 2 }], radius: 0, xp: 2, interact: true, respawn: 400 },
  { id: 'grass', name: 'Hohes Gras', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'fiber', min: 1, max: 3 }], radius: 0, xp: 1, interact: true, respawn: 240 },
  { id: 'pepper', name: 'Glutpfefferstrauch', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'ember_pepper', min: 1, max: 2 }], radius: 0, xp: 2, interact: true, respawn: 400 },
  { id: 'flint_pile', name: 'Geröll', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'flint', min: 1, max: 2 }, { id: 'stone', min: 1, max: 2 }], radius: 0, xp: 1, interact: true, respawn: 400 },
  { id: 'bones', name: 'Gebeine', hp: 1, tool: 'any', tier: 0, drops: [{ id: 'bone', min: 2, max: 3 }], radius: 0, xp: 1, interact: true, respawn: 600 },
  { id: 'cracked_wall', name: 'Rissige Wand', hp: 120, tool: 'any', tier: 0, drops: [{ id: 'stone', min: 2, max: 4 }], radius: 0, xp: 20, respawn: 999999, wall: true },
];
export const NODE_INDEX: Record<string, number> = Object.fromEntries(NODE_TYPES.map((n, i) => [n.id, i]));

const BIOME_NODES: { density: number; w: [string, number][] }[] = [
  { density: 0.55, w: [['tree_oak', 30], ['tree_birch', 18], ['tree_pine', 5], ['rock', 9], ['ore_coal', 2], ['ore_iron', 2.5], ['bush_berry', 9], ['mushroom', 6], ['grass', 14], ['flint_pile', 6]] },
  { density: 0.42, w: [['tree_pine', 30], ['rock', 18], ['ore_iron', 6], ['ore_coal', 5], ['ore_frost', 8], ['grass', 3], ['flint_pile', 4]] },
  { density: 0.3, w: [['cactus', 24], ['palm', 7], ['rock', 12], ['ore_amber', 8], ['ore_iron', 4], ['bones', 8], ['flint_pile', 6], ['grass', 3]] },
  { density: 0.5, w: [['tree_dead', 28], ['mushroom', 10], ['glow_mushroom', 10], ['bush_berry', 6], ['ore_arcanite', 4], ['rock', 6], ['grass', 18], ['ore_coal', 3]] },
  { density: 0.32, w: [['tree_ash', 14], ['rock', 16], ['ore_obsidian', 10], ['ore_coal', 9], ['pepper', 10], ['ore_iron', 5]] },
  { density: 0.36, w: [['tree_crystal', 24], ['ore_fold', 10], ['ore_arcanite', 7], ['glow_mushroom', 8], ['rock', 10], ['bones', 3]] },
];

export interface WNode {
  id: number;
  t: number;
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  biome: number;
  box?: Box;
}

// ---------------- Geometrie-Bausteine (für den Client) ----------------
export interface Part {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  c: number;
  ry?: number;
  rx?: number;
  rz?: number;
  shape?: 'box' | 'cyl' | 'cone' | 'sphere';
  emissive?: boolean;
  dyn?: string; // dynamisches Teil (Tür etc.)
  /** Optisch durch ein Kenney-Modell ersetzen (z. B. 'castle/wall'); die Box bleibt Kollision und Platzhalter */
  model?: string;
  fit?: 'uniform' | 'stretch' | 'tile';
}
export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  dyn?: string;
  nodeId?: number;
}
export interface Circle {
  x: number;
  z: number;
  r: number;
  nodeId?: number;
  dyn?: string;
}

export interface Chest {
  id: number;
  x: number;
  y: number;
  z: number;
  tier: number;
  rich: boolean;
  biome: number;
}
export interface LoreStone {
  id: number;
  x: number;
  y: number;
  z: number;
  page: number;
}
export interface Portal {
  id: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  label: string;
  kind: 'dungeon' | 'exit' | 'gate' | 'arenaExit';
  dungeon?: number;
}
export interface Structure {
  id: number;
  kind: 'ruin' | 'hut' | 'camp' | 'vault' | 'shrine' | 'entrance' | 'gate' | 'caldera';
  x: number;
  y: number;
  z: number;
  biome: number;
  name: string;
  /** Drehung des Baus (Vielfache von 90°); Hütte und Schrein baut der Client danach als eigenes Modell */
  rot?: number;
}
export interface Trap {
  id: number;
  kind: 'spikes' | 'flame' | 'arrows' | 'roots';
  x: number;
  z: number;
  y: number;
  dir: number;
  period: number;
  offset: number;
  dungeon: number;
}
export interface Zone {
  kind: 'ice' | 'sand' | 'poison';
  x: number;
  z: number;
  r: number;
}
export interface EnemySpawn {
  x: number;
  z: number;
  y: number;
  kind: 'normal' | 'elite' | 'guardian';
  room: number;
}
export interface Room {
  cx: number;
  cz: number;
  half: number;
  type: 'start' | 'combat' | 'trap' | 'treasure' | 'guardian' | 'boss' | 'secret';
}
export interface Dungeon {
  id: number;
  biome: number;
  boss: string;
  name: string;
  ox: number;
  oz: number;
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  rooms: Room[];
  parts: Part[];
  spawns: EnemySpawn[];
  traps: Trap[];
  zones: Zone[];
  bossX: number;
  bossZ: number;
  bossRoom: Room;
  door: string;
  entrance: Portal;
  exit: Portal;
}
export interface BossSpot {
  boss: string;
  x: number;
  y: number;
  z: number;
  r: number; // Leinenradius / Arena
  dungeon: number; // -1 = Oberwelt / Arena
}

export const DUNGEON_DEFS = [
  { biome: 0, boss: 'borkenvater', name: 'Wurzelgruft', wall: 0x4a3a28, floor: 0x3a4a2a, accent: 0x6b8f3a },
  { biome: 3, boss: 'moorhexe', name: 'Versunkener Zirkel', wall: 0x2a3a2a, floor: 0x24301e, accent: 0x7fff7a },
  { biome: 1, boss: 'frostkiefer', name: 'Eisrachen', wall: 0x8aa8c8, floor: 0xc8d8ea, accent: 0x9fe8ff },
  { biome: 2, boss: 'sandkoenigin', name: 'Grab der Königin', wall: 0xb08a50, floor: 0xd0b070, accent: 0xf0a830 },
];

export type ZoneInfo = { kind: 'island' } | { kind: 'dungeon'; id: number } | { kind: 'arena' };

// ---------------- Welt ----------------
export class World {
  seed: number;
  heights: Float32Array;
  biomeGrid: Uint8Array;
  lavaGrid: Uint8Array;
  blend: Float32Array; // 6 Gewichte je Vertex
  centers: { biome: number; x: number; z: number }[] = [];
  nodes: WNode[] = [];
  parts: Part[] = [];
  structures: Structure[] = [];
  chests: Chest[] = [];
  lores: LoreStone[] = [];
  portals: Portal[] = [];
  dungeons: Dungeon[] = [];
  bossSpots: BossSpot[] = [];
  boxes: Box[] = [];
  circles: Circle[] = [];
  spawn = { x: 0, z: 0 };
  volcano = { x: 0, z: 0, lava: 34, floor: 36 };
  gate = { x: 0, z: 0, y: 0 };
  arenaTiles: { x: number; z: number; ring: number }[] = [];
  // dynamischer Zustand (Client & Server spiegeln ihn)
  nodeDead = new Set<number>();
  dynOpen = new Set<string>(); // offene Türen / entfernte Kollider
  tileGone = new Set<number>();
  private hash = new Map<number, { b: number[]; c: number[] }>();
  private noise: Noise2D;
  private noise2: Noise2D;
  private noise3: Noise2D;
  private nextId = 1;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.noise = new Noise2D(seed);
    this.noise2 = new Noise2D(seed ^ 0x5bd1e995);
    this.noise3 = new Noise2D(seed ^ 0x27d4eb2d);
    const n = (GRID + 1) * (GRID + 1);
    this.heights = new Float32Array(n);
    this.biomeGrid = new Uint8Array(n);
    this.lavaGrid = new Uint8Array(n);
    this.blend = new Float32Array(n * 6);
    const rng = new Rng(seed);
    this.placeCenters(rng);
    this.buildHeights();
    this.placeStructures(new Rng(seed ^ 0xabc));
    this.placeNodes(new Rng(seed ^ 0x1234));
    this.buildDungeons(new Rng(seed ^ 0x777));
    this.buildArena();
    this.buildHash();
  }

  // ---------- Biome ----------
  private placeCenters(rng: Rng) {
    const a0 = rng.next() * Math.PI * 2;
    const order = [BIOME.FOREST, BIOME.SWAMP, BIOME.DESERT, BIOME.FOLD, BIOME.VOLCANO, BIOME.SNOW];
    for (let i = 0; i < 6; i++) {
      const a = a0 + (i * Math.PI) / 3 + rng.range(-0.15, 0.15);
      const r = order[i] === BIOME.FOLD ? 300 : rng.range(250, 290);
      this.centers.push({ biome: order[i], x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    const v = this.centers.find((c) => c.biome === BIOME.VOLCANO)!;
    this.volcano.x = v.x;
    this.volcano.z = v.z;
  }

  biomeWeights(x: number, z: number, out: Float32Array, off = 0): number {
    const wx = x + this.noise2.fbm(x * 0.004, z * 0.004, 3) * 70;
    const wz = z + this.noise2.fbm(x * 0.004 + 31, z * 0.004 - 17, 3) * 70;
    let best = 0;
    let bd = 1e9;
    const ds = [0, 0, 0, 0, 0, 0];
    for (const c of this.centers) {
      const d = Math.hypot(wx - c.x, wz - c.z);
      ds[c.biome] = d;
      if (d < bd) {
        bd = d;
        best = c.biome;
      }
    }
    let sum = 0;
    for (let b = 0; b < 6; b++) {
      const w = Math.exp(-(ds[b] - bd) / 22);
      out[off + b] = w;
      sum += w;
    }
    for (let b = 0; b < 6; b++) out[off + b] /= sum;
    return best;
  }

  private biomeHeight(b: number, x: number, z: number): number {
    const n = this.noise;
    switch (b) {
      case BIOME.FOREST:
        return 4 + 7 * (n.fbm(x * 0.012, z * 0.012, 3) + 0.5);
      case BIOME.SNOW: {
        const c = this.centers.find((c) => c.biome === BIOME.SNOW)!;
        const m = clamp(1 - Math.hypot(x - c.x, z - c.z) / 230, 0, 1);
        return 8 + 75 * Math.pow(n.ridged(x * 0.006, z * 0.006, 4), 1.6) * m + 10 * m;
      }
      case BIOME.DESERT: {
        const d = Math.abs(Math.sin(x * 0.045 + n.fbm(x * 0.01, z * 0.01, 2) * 3 + z * 0.02));
        return 3 + d * 4 + n.fbm(x * 0.008, z * 0.008, 2) * 3;
      }
      case BIOME.SWAMP:
        return 0.9 + 2.2 * n.fbm(x * 0.03, z * 0.03, 3);
      case BIOME.VOLCANO: {
        const r = Math.hypot(x - this.volcano.x, z - this.volcano.z);
        const cone = clamp(1 - r / 160, 0, 1);
        let h = 5 + 70 * Math.pow(cone, 1.4) + n.fbm(x * 0.02, z * 0.02, 3) * 3;
        h -= smoothstep(24, 12, r) * 32;
        return h;
      }
      case BIOME.FOLD: {
        const t = n.fbm(x * 0.007, z * 0.007, 3) * 28 + 22;
        const step = Math.floor(t / 5) * 5 + (t % 5) * 0.25;
        return step + Math.abs(this.noise3.noise(x * 0.05, z * 0.05)) * 2;
      }
    }
    return 0;
  }

  private buildHeights() {
    const w = new Float32Array(6);
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        const x = -WORLD_HALF + i * CELL;
        const z = -WORLD_HALF + j * CELL;
        const idx = j * (GRID + 1) + i;
        const best = this.biomeWeights(x, z, w);
        for (let b = 0; b < 6; b++) this.blend[idx * 6 + b] = w[b];
        this.biomeGrid[idx] = best;
        const dc = Math.hypot(x, z);
        const coast = dc / ISLAND_R + this.noise3.fbm(x * 0.006, z * 0.006, 3) * 0.22;
        const land = smoothstep(1.03, 0.8, coast);
        let H = 0;
        for (let b = 0; b < 6; b++) if (w[b] > 0.01) H += w[b] * this.biomeHeight(b, x, z);
        let h = lerp(-16, H, land);
        // Strand
        if (land < 1 && h > 0) h = lerp(Math.min(h, 1.2), h, smoothstep(0.55, 0.95, land));
        // Lava-Pools im Vulkan
        if (w[BIOME.VOLCANO] > 0.6 && land > 0.9) {
          const r = Math.hypot(x - this.volcano.x, z - this.volcano.z);
          const onPath = x - this.volcano.x > 0 && Math.abs(z - this.volcano.z) < 7 && r < 70;
          if (onPath && r >= 11) {
            h = Math.min(h, lerp(this.volcano.floor, h, smoothstep(13, 70, r)));
          } else if (r < 13) {
            h = this.volcano.floor; // Arena-Plateau
          } else if (r < 24) {
            h = this.volcano.lava - 1.5;
            this.lavaGrid[idx] = 1;
          } else if (this.noise2.noise(x * 0.025, z * 0.025) > 0.55 && r > 40) {
            h -= 1.2;
            this.lavaGrid[idx] = 1;
          }
        }
        this.heights[idx] = h;
      }
    }
  }

  // ---------- Höhe & Abfrage ----------
  rawHeight(x: number, z: number): number {
    const gx = (x + WORLD_HALF) / CELL;
    const gz = (z + WORLD_HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= GRID || gz >= GRID) return -16;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const W = GRID + 1;
    const a = this.heights[j * W + i];
    const b = this.heights[j * W + i + 1];
    const c = this.heights[(j + 1) * W + i];
    const d = this.heights[(j + 1) * W + i + 1];
    if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  zoneAt(x: number, z: number): ZoneInfo {
    if (Math.abs(x) <= WORLD_HALF + 50 && Math.abs(z) <= WORLD_HALF + 50) return { kind: 'island' };
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 200) return { kind: 'arena' };
    for (const d of this.dungeons) if (x >= d.minX - 20 && x <= d.maxX + 20 && z >= d.minZ - 20 && z <= d.maxZ + 20) return { kind: 'dungeon', id: d.id };
    return { kind: 'island' };
  }

  /** Bodenhöhe inkl. Dungeons und Arena. -1000 = Abgrund. */
  groundAt(x: number, z: number): number {
    if (Math.abs(x) <= WORLD_HALF + 50 && Math.abs(z) <= WORLD_HALF + 50) return this.rawHeight(x, z);
    const ar = Math.hypot(x - ARENA.x, z - ARENA.z);
    if (ar < 200) {
      if (ar > ARENA.r + 4) return -1000;
      const ti = this.arenaTileAt(x, z);
      if (ti < 0) return ar < ARENA.r ? ARENA.y : -1000;
      return this.tileGone.has(ti) ? -1000 : ARENA.y;
    }
    for (const d of this.dungeons) if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return d.y;
    return -16;
  }

  arenaTileAt(x: number, z: number): number {
    const lx = x - ARENA.x;
    const lz = z - ARENA.z;
    const half = Math.ceil(ARENA.r / ARENA_TILE);
    const i = Math.floor(lx / ARENA_TILE + half);
    const j = Math.floor(lz / ARENA_TILE + half);
    const n = half * 2;
    if (i < 0 || j < 0 || i >= n || j >= n) return -1;
    const idx = j * n + i;
    return this.arenaTileIndex.get(idx) ?? -1;
  }
  arenaTileIndex = new Map<number, number>();

  biomeAt(x: number, z: number): number {
    const gx = Math.round((x + WORLD_HALF) / CELL);
    const gz = Math.round((z + WORLD_HALF) / CELL);
    if (gx < 0 || gz < 0 || gx > GRID || gz > GRID) return BIOME.FOREST;
    return this.biomeGrid[gz * (GRID + 1) + gx];
  }
  isLava(x: number, z: number): boolean {
    const gx = Math.round((x + WORLD_HALF) / CELL);
    const gz = Math.round((z + WORLD_HALF) / CELL);
    if (gx < 0 || gz < 0 || gx > GRID || gz > GRID) return false;
    return this.lavaGrid[gz * (GRID + 1) + gx] === 1;
  }
  slopeAt(x: number, z: number): number {
    const h = this.rawHeight(x, z);
    return Math.max(Math.abs(this.rawHeight(x + 3, z) - h), Math.abs(this.rawHeight(x, z + 3) - h)) / 3;
  }

  private flatten(x: number, z: number, r: number, h: number) {
    const W = GRID + 1;
    const i0 = Math.max(0, Math.floor((x - r + WORLD_HALF) / CELL) - 1);
    const i1 = Math.min(GRID, Math.ceil((x + r + WORLD_HALF) / CELL) + 1);
    const j0 = Math.max(0, Math.floor((z - r + WORLD_HALF) / CELL) - 1);
    const j1 = Math.min(GRID, Math.ceil((z + r + WORLD_HALF) / CELL) + 1);
    for (let j = j0; j <= j1; j++) {
      const zz = -WORLD_HALF + j * CELL;
      for (let i = i0; i <= i1; i++) {
        const xx = -WORLD_HALF + i * CELL;
        const d = Math.hypot(xx - x, zz - z);
        if (d > r) continue;
        const t = smoothstep(r, r * 0.55, d);
        this.heights[j * W + i] = lerp(this.heights[j * W + i], h, t);
        this.lavaGrid[j * W + i] = 0;
      }
    }
  }

  // ---------- Strukturen ----------
  private findSpot(rng: Rng, biome: number, minDist: number, maxSlope = 0.35): { x: number; z: number; h: number } | null {
    const c = this.centers.find((c) => c.biome === biome)!;
    for (let tries = 0; tries < 400; tries++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(10, 170);
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      if (Math.hypot(x, z) > ISLAND_R - 40) continue;
      if (this.biomeAt(x, z) !== biome) continue;
      const h = this.rawHeight(x, z);
      if (h < 1.6 || h > 70) continue;
      if (this.slopeAt(x, z) > maxSlope) continue;
      if (this.isLava(x, z)) continue;
      if (Math.hypot(x - this.volcano.x, z - this.volcano.z) < 40) continue;
      if (this.structures.some((s) => Math.hypot(s.x - x, s.z - z) < minDist)) continue;
      if (Math.hypot(x - this.spawn.x, z - this.spawn.z) < 35) continue;
      return { x, z, h };
    }
    return null;
  }

  private addBox(p: Part, solid = true, visual = true) {
    if (visual) this.parts.push(p);
    if (solid) {
      const rot = Math.round(((p.ry || 0) / (Math.PI / 2)) % 2) !== 0;
      const hw = (rot ? p.d : p.w) / 2;
      const hd = (rot ? p.w : p.d) / 2;
      this.boxes.push({ minX: p.x - hw, maxX: p.x + hw, minZ: p.z - hd, maxZ: p.z + hd, dyn: p.dyn });
    }
  }

  private placeStructures(rng: Rng) {
    // Spawn
    const f = this.centers.find((c) => c.biome === BIOME.FOREST)!;
    let sx = f.x * 0.75;
    let sz = f.z * 0.75;
    for (let i = 0; i < 60; i++) {
      const h = this.rawHeight(sx, sz);
      if (h > 2 && this.slopeAt(sx, sz) < 0.3) break;
      sx = f.x * 0.75 + rng.range(-40, 40);
      sz = f.z * 0.75 + rng.range(-40, 40);
    }
    this.spawn = { x: sx, z: sz };
    this.flatten(sx, sz, 14, Math.max(2.5, this.rawHeight(sx, sz)));

    // Vulkan-Caldera mit Glutkoloss
    this.structures.push({ id: this.nextId++, kind: 'caldera', x: this.volcano.x, z: this.volcano.z, y: this.volcano.floor, biome: BIOME.VOLCANO, name: 'Caldera des Glutkoloss' });
    this.bossSpots.push({ boss: 'glutkoloss', x: this.volcano.x, z: this.volcano.z, y: this.volcano.floor, r: 13, dungeon: -1 });

    let pageMain = 0;
    let pageFrag = 7;
    const nextLore = (main: boolean) => {
      if (main && pageMain < 7) return pageMain++;
      if (pageFrag < LORE.length) return pageFrag++;
      return pageMain < 7 ? pageMain++ : rng.int(0, LORE.length - 1);
    };

    for (let b = 0; b < 6; b++) {
      const plan: Structure['kind'][] = ['shrine', 'ruin', 'ruin', b === BIOME.FOREST || b === BIOME.SNOW ? 'hut' : 'camp', 'camp', 'vault'];
      const di = DUNGEON_DEFS.findIndex((d) => d.biome === b);
      if (di >= 0) plan.unshift('entrance');
      if (b === BIOME.FOLD) plan.unshift('gate');
      for (const kind of plan) {
        const spot = this.findSpot(rng, b, kind === 'gate' ? 60 : 45, kind === 'gate' ? 0.6 : 0.35);
        if (!spot) continue;
        const h = Math.max(spot.h, 1.8);
        const R = kind === 'gate' ? 22 : kind === 'vault' ? 12 : 10;
        this.flatten(spot.x, spot.z, R, h);
        const s: Structure = { id: this.nextId++, kind, x: spot.x, y: h, z: spot.z, biome: b, name: '' };
        this.structures.push(s);
        this.buildStructure(s, rng, di, nextLore);
      }
    }
  }

  private buildStructure(s: Structure, rng: Rng, dungeonIdx: number, nextLore: (main: boolean) => number) {
    const { x, y, z, biome } = s;
    const stone = biome === BIOME.SNOW ? 0x9aa6b8 : biome === BIOME.DESERT ? 0xc8a870 : biome === BIOME.VOLCANO ? 0x3a3236 : biome === BIOME.FOLD ? 0x7a6a9a : biome === BIOME.SWAMP ? 0x5a6a5a : 0x8a8a82;
    const wood = biome === BIOME.SWAMP ? 0x4a3a28 : 0x7a5530;
    const rot = rng.int(0, 3) * (Math.PI / 2);
    s.rot = rot;
    const R = (lx: number, lz: number) => {
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      return { x: x + lx * c - lz * sn, z: z + lx * sn + lz * c };
    };
    const chest = (lx: number, lz: number, rich: boolean) => {
      const p = R(lx, lz);
      this.chests.push({ id: this.nextId++, x: p.x, y, z: p.z, tier: Math.min(7, Math.round(BIOMES[biome].difficulty * 1.4) + (rich ? 1 : 0)), rich, biome });
    };
    const lore = (lx: number, lz: number, main: boolean) => {
      const p = R(lx, lz);
      this.lores.push({ id: this.nextId++, x: p.x, y, z: p.z, page: nextLore(main) });
      this.parts.push({ x: p.x, y: y + 0.9, z: p.z, w: 1.2, h: 1.8, d: 0.4, c: 0x5a5a6a, ry: rot });
      this.parts.push({ x: p.x, y: y + 1.2, z: p.z, w: 0.7, h: 0.5, d: 0.45, c: 0x7fe0ff, ry: rot, emissive: true });
    };
    const wall = (lx: number, lz: number, w: number, d: number, h: number, c: number, solid = true, visual = true, model?: string, fit?: Part['fit']) => {
      const p = R(lx, lz);
      this.addBox({ x: p.x, y: y + h / 2, z: p.z, w, h, d, c, ry: rot, model, fit }, solid, visual);
    };
    switch (s.kind) {
      case 'ruin': {
        s.name = 'Ruine';
        this.parts.push({ x, y: y + 0.15, z, w: 12, h: 0.3, d: 12, c: stone, ry: rot });
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const p = { x: x + Math.cos(a) * 5.5, z: z + Math.sin(a) * 5.5 };
          const h = rng.range(1.5, 5.5);
          this.addBox({ x: p.x, y: y + h / 2, z: p.z, w: 1.2, h, d: 1.2, c: stone, ry: a });
          if (rng.chance(0.4)) this.parts.push({ x: p.x + 1.2, y: y + 0.3, z: p.z + 0.7, w: 1, h: 0.6, d: 1.4, c: stone, ry: a + 0.6, model: 'graveyard/debris', fit: 'stretch' });
        }
        chest(0, 1.5, false);
        lore(0, -1.5, false);
        break;
      }
      case 'hut': {
        s.name = 'Verlassene Hütte';
        // nur Kollision – das Blockhaus-Modell baut der Client (worldView.buildStructureModels)
        wall(0, -3, 7, 0.4, 3, wood, true, false);
        wall(-3.3, 0, 0.4, 6, 3, wood, true, false);
        wall(3.3, 0, 0.4, 6, 3, wood, true, false);
        wall(-2.2, 3, 2.6, 0.4, 3, wood, true, false);
        wall(2.2, 3, 2.6, 0.4, 3, wood, true, false);
        chest(-1.8, -1.6, false);
        if (rng.chance(0.6)) lore(1.8, -1.6, false);
        break;
      }
      case 'camp': {
        s.name = 'Verlassenes Lager';
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + 0.4;
          const p = { x: x + Math.cos(a) * 5, z: z + Math.sin(a) * 5 };
          // Zelt steht auf dem tiefsten Punkt seiner Grundfläche (Lagerrand liegt schon in der Hang-Überblendung)
          let gy = this.groundAt(p.x, p.z);
          for (let q = 0; q < 8; q++) gy = Math.min(gy, this.groundAt(p.x + Math.cos(q * 0.785) * 1.6, p.z + Math.sin(q * 0.785) * 1.6));
          this.parts.push({ x: p.x, y: gy + 1.3, z: p.z, w: 3.2, h: 2.8, d: 3.2, c: biome === BIOME.DESERT ? 0xd8c090 : 0x8a7a5a, shape: 'cone', ry: a, model: 'survival/tent-canvas', fit: 'uniform' });
          this.circles.push({ x: p.x, z: p.z, r: 1.4 });
        }
        this.parts.push({ x, y: y + 0.2, z, w: 1.6, h: 0.4, d: 1.6, c: 0x333333, shape: 'cyl', model: 'survival/campfire-pit', fit: 'uniform' });
        wall(2, 2, 1, 1, 1, wood, true, true, 'survival/box', 'uniform');
        wall(2.8, 1.6, 0.8, 0.8, 0.8, wood, true, true, 'survival/barrel', 'uniform');
        chest(-1.5, 2, false);
        break;
      }
      case 'vault': {
        s.name = 'Schatzkammer';
        // Burgmauer-Teile aneinandergereiht, Ecktürme nur optisch (stehen auf den Mauerenden)
        wall(0, -4.5, 10, 1, 5, stone, true, true, 'castle/wall', 'tile');
        wall(-4.5, 0, 1, 8, 5, stone, true, true, 'castle/wall', 'tile');
        wall(4.5, 0, 1, 8, 5, stone, true, true, 'castle/wall', 'tile');
        wall(-3, 4.5, 4, 1, 5, stone, true, true, 'castle/wall', 'tile');
        wall(3, 4.5, 4, 1, 5, stone, true, true, 'castle/wall', 'tile');
        for (const [cx, cz] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) wall(cx, cz, 1.8, 1.8, 6.6, stone, false, true, 'castle/tower-square', 'stretch');
        const c = R(0, 0);
        this.parts.push({ x: c.x, y: y + 5.4, z: c.z, w: 10.5, h: 0.8, d: 10.5, c: stone, ry: rot });
        this.parts.push({ x: c.x, y: y + 6.2, z: c.z, w: 4, h: 1.2, d: 4, c: 0xd8b040, ry: rot + Math.PI / 4, shape: 'cone', emissive: true });
        chest(0, -2, true);
        chest(-2.5, -2.5, false);
        break;
      }
      case 'shrine': {
        s.name = 'Sackschrein';
        // Sockel, Säulen und Feuerschalen baut der Client (worldView.buildStructureModels); hier nur Kollision
        // Statue wird clientseitig als Sackmeister-Büste gebaut (Struktur-Typ shrine)
        this.circles.push({ x, z, r: 2.6 });
        for (const [lx, lz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
          const p = R(lx, lz);
          this.addBox({ x: p.x, y: y + 1.6, z: p.z, w: 0.7, h: 3.2, d: 0.7, c: stone }, true, false);
        }
        lore(0, 4.2, true);
        break;
      }
      case 'entrance': {
        const dd = DUNGEON_DEFS[dungeonIdx];
        s.name = dd.name;
        wall(-3, 0, 1.6, 3, 7, stone, true, true, 'castle/tower-square', 'stretch');
        wall(3, 0, 1.6, 3, 7, stone, true, true, 'castle/tower-square', 'stretch');
        const c = R(0, 0);
        this.parts.push({ x: c.x, y: y + 7.6, z: c.z, w: 8, h: 1.4, d: 3.2, c: stone, ry: rot, model: 'castle/wall', fit: 'tile' });
        this.parts.push({ x: c.x, y: y + 9, z: c.z, w: 3, h: 1.4, d: 2, c: dd.accent, ry: rot, emissive: true });
        // Felsen drumherum = Höhleneingang
        for (let k = 0; k < 6; k++) {
          const p = R(rng.range(-7, 7), rng.range(-6, -2));
          const rw = rng.range(2, 4);
          const rh = rng.range(2, 5);
          const rd = rng.range(2, 4);
          // Fels steckt zu gut einem Drittel im Boden, gemessen an der Stelle selbst (Rand der Ebnung fällt ab)
          this.parts.push({ x: p.x, y: Math.min(y, this.groundAt(p.x, p.z)) + rh * 0.3, z: p.z, w: rw, h: rh, d: rd, c: 0x5a5a5a, ry: rng.next() * 3, shape: 'sphere' });
        }
        const pp = R(0, 0.3);
        this.portals.push({ id: this.nextId++, x: pp.x, y: y + 1, z: pp.z, tx: 0, ty: 0, tz: 0, label: `${dd.name} betreten`, kind: 'dungeon', dungeon: dungeonIdx });
        break;
      }
      case 'gate': {
        s.name = 'Das Sacktor';
        this.gate = { x, y, z };
        this.parts.push({ x, y: y + 0.4, z, w: 26, h: 0.8, d: 26, c: 0x4a3a5a, shape: 'cyl' });
        wall(-6, 0, 3, 3, 16, 0x2a2030, true, true, 'castle/tower-square', 'stretch');
        wall(6, 0, 3, 3, 16, 0x2a2030, true, true, 'castle/tower-square', 'stretch');
        const c = R(0, 0);
        this.parts.push({ x: c.x, y: y + 17, z: c.z, w: 16, h: 3, d: 3.4, c: 0x2a2030, ry: rot, model: 'castle/wall', fit: 'tile' });
        // genähte Naht über dem Tor
        for (let k = -6; k <= 6; k += 2) {
          const p = R(k, 0);
          this.parts.push({ x: p.x, y: y + 18.8, z: p.z, w: 0.3, h: 1.4, d: 3.6, c: 0xd6f5ff, ry: rot + 0.5, emissive: true });
        }
        // vier Sockel
        for (let k = 0; k < 4; k++) {
          const p = R(-6 + k * 4, 6);
          this.addBox({ x: p.x, y: y + 0.9, z: p.z, w: 1.4, h: 1.8, d: 1.4, c: 0x5a4a6a });
        }
        const pp = R(0, 0);
        this.portals.push({ id: this.nextId++, x: pp.x, y: y + 1, z: pp.z, tx: ARENA.x, ty: ARENA.y + 1, tz: ARENA.z + ARENA.r - 8, label: 'Das Sacktor durchschreiten', kind: 'gate' });
        lore(0, 10, true);
        break;
      }
    }
  }

  // ---------- Ressourcen ----------
  private placeNodes(rng: Rng) {
    const step = 6.5;
    const tables = BIOME_NODES.map((b) => b.w.map(([v, w]) => ({ v, w })));
    for (let z = -WORLD_HALF + 4; z < WORLD_HALF - 4; z += step) {
      for (let x = -WORLD_HALF + 4; x < WORLD_HALF - 4; x += step) {
        const px = x + rng.range(-2.6, 2.6);
        const pz = z + rng.range(-2.6, 2.6);
        const h = this.rawHeight(px, pz);
        const roll = rng.next();
        const tsel = rng.next();
        const sc = rng.range(0.8, 1.3);
        const rr = rng.next() * Math.PI * 2;
        if (h < 0.7) continue;
        const b = this.biomeAt(px, pz);
        if (roll > BIOME_NODES[b].density) continue;
        if (this.isLava(px, pz)) continue;
        if (this.slopeAt(px, pz) > 1.1) continue;
        const ds = Math.hypot(px - this.spawn.x, pz - this.spawn.z);
        if (ds < 7) continue;
        if (Math.hypot(px - this.volcano.x, pz - this.volcano.z) < 26) continue;
        if (this.structures.some((s) => Math.hypot(s.x - px, s.z - pz) < (s.kind === 'gate' ? 18 : 10))) continue;
        let type = tables[b][Math.min(tables[b].length - 1, Math.floor(tsel * 1000) % tables[b].length)].v;
        // gewichtete Auswahl
        {
          let total = 0;
          for (const t of tables[b]) total += t.w;
          let r = tsel * total;
          for (const t of tables[b]) {
            r -= t.w;
            if (r <= 0) {
              type = t.v;
              break;
            }
          }
        }
        if (ds < 30 && (type.startsWith('ore_') || type === 'tree_pine')) type = 'bush_berry';
        const t = NODE_INDEX[type];
        const nt = NODE_TYPES[t];
        const node: WNode = { id: this.nodes.length, t, x: px, y: h, z: pz, s: sc, r: rr, biome: b };
        this.nodes.push(node);
        if (nt.radius > 0) this.circles.push({ x: px, z: pz, r: nt.radius * sc, nodeId: node.id });
      }
    }
  }

  // ---------- Dungeons ----------
  private buildDungeons(rng: Rng) {
    DUNGEON_DEFS.forEach((def, k) => {
      const ox = 3000 + k * 700;
      const oz = 0;
      const y = DUNGEON_Y;
      const SP = 34;
      const cells: { gx: number; gz: number }[] = [{ gx: 0, gz: 0 }];
      const used = new Set(['0,0']);
      while (cells.length < 6) {
        const last = cells[cells.length - 1];
        const dirs = rng.chance(0.55) ? [[1, 0]] : rng.chance(0.5) ? [[0, 1], [0, -1], [1, 0]] : [[0, -1], [0, 1], [1, 0]];
        let placed = false;
        for (const [dx, dz] of dirs) {
          const key = `${last.gx + dx},${last.gz + dz}`;
          if (!used.has(key) && Math.abs(last.gz + dz) <= 2) {
            used.add(key);
            cells.push({ gx: last.gx + dx, gz: last.gz + dz });
            placed = true;
            break;
          }
        }
        if (!placed) {
          const key = `${last.gx + 1},${last.gz}`;
          used.add(key);
          cells.push({ gx: last.gx + 1, gz: last.gz });
        }
      }
      const types: Room['type'][] = ['start', 'combat', 'trap', 'combat', 'guardian', 'boss'];
      const rooms: Room[] = cells.map((c, i) => ({ cx: ox + c.gx * SP, cz: oz + c.gz * SP, half: types[i] === 'boss' ? 16 : 12, type: types[i] }));
      // Boss-Raum etwas weiter weg für mehr Platz
      const lastC = cells[5];
      const prevC = cells[4];
      rooms[5].cx = ox + (prevC.gx + (lastC.gx - prevC.gx) * 1.12) * SP;
      rooms[5].cz = oz + (prevC.gz + (lastC.gz - prevC.gz) * 1.12) * SP;
      // Geheimraum seitlich vom 2. Raum
      let secretFrom = -1;
      for (const i of [1, 2, 3]) {
        for (const [dx, dz] of [[0, 1], [0, -1]]) {
          const key = `${cells[i].gx + dx},${cells[i].gz + dz}`;
          if (!used.has(key) && secretFrom < 0) {
            used.add(key);
            rooms.push({ cx: ox + (cells[i].gx + dx) * SP, cz: oz + (cells[i].gz + dz) * SP, half: 9, type: 'secret' });
            secretFrom = i;
          }
        }
      }
      const parts: Part[] = [];
      const spawns: EnemySpawn[] = [];
      const traps: Trap[] = [];
      const zones: Zone[] = [];
      const WH = 9;
      const T = 1.2;
      const door = `door_${k}`;
      const box = (p: Part, solid = true) => {
        parts.push(p);
        if (solid) this.boxes.push({ minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2, dyn: p.dyn });
      };
      const connections: [number, number][] = [];
      for (let i = 0; i < 5; i++) connections.push([i, i + 1]);
      if (secretFrom >= 0) connections.push([secretFrom, rooms.length - 1]);
      const openings = rooms.map(() => [] as { side: 'n' | 's' | 'e' | 'w'; to: number }[]);
      for (const [a, b] of connections) {
        const A = rooms[a];
        const B = rooms[b];
        const dx = B.cx - A.cx;
        const dz = B.cz - A.cz;
        if (Math.abs(dx) > Math.abs(dz)) {
          openings[a].push({ side: dx > 0 ? 'e' : 'w', to: b });
          openings[b].push({ side: dx > 0 ? 'w' : 'e', to: a });
        } else {
          openings[a].push({ side: dz > 0 ? 's' : 'n', to: b });
          openings[b].push({ side: dz > 0 ? 'n' : 's', to: a });
        }
      }
      let minX = 1e9;
      let maxX = -1e9;
      let minZ = 1e9;
      let maxZ = -1e9;
      rooms.forEach((r, ri) => {
        minX = Math.min(minX, r.cx - r.half - 6);
        maxX = Math.max(maxX, r.cx + r.half + 6);
        minZ = Math.min(minZ, r.cz - r.half - 6);
        maxZ = Math.max(maxZ, r.cz + r.half + 6);
        const floorC = def.floor;
        parts.push({ x: r.cx, y: y - 0.5, z: r.cz, w: r.half * 2 + 2, h: 1, d: r.half * 2 + 2, c: floorC });
        // Decke (nur optisch)
        parts.push({ x: r.cx, y: y + WH + 0.5, z: r.cz, w: r.half * 2 + 2, h: 1, d: r.half * 2 + 2, c: 0x141414 });
        const sides: ('n' | 's' | 'e' | 'w')[] = ['n', 's', 'e', 'w'];
        for (const side of sides) {
          const op = openings[ri].find((o) => o.side === side);
          const horiz = side === 'n' || side === 's';
          const wx = side === 'e' ? r.cx + r.half : side === 'w' ? r.cx - r.half : r.cx;
          const wz = side === 's' ? r.cz + r.half : side === 'n' ? r.cz - r.half : r.cz;
          const len = r.half * 2 + T;
          if (!op) {
            box({ x: wx, y: y + WH / 2, z: wz, w: horiz ? len : T, h: WH, d: horiz ? T : len, c: def.wall });
          } else {
            const gap = 3.2;
            const seg = (len - gap * 2) / 2;
            const off = gap + seg / 2;
            if (horiz) {
              box({ x: wx - off, y: y + WH / 2, z: wz, w: seg, h: WH, d: T, c: def.wall });
              box({ x: wx + off, y: y + WH / 2, z: wz, w: seg, h: WH, d: T, c: def.wall });
            } else {
              box({ x: wx, y: y + WH / 2, z: wz - off, w: T, h: WH, d: seg, c: def.wall });
              box({ x: wx, y: y + WH / 2, z: wz + off, w: T, h: WH, d: seg, c: def.wall });
            }
            // Korridor zum Nachbarn (nur einmal je Paar)
            const other = rooms[op.to];
            if (op.to > ri || (rooms[op.to].type === 'secret' && ri !== op.to)) {
              const ax = side === 'e' ? r.cx + r.half : side === 'w' ? r.cx - r.half : r.cx;
              const az = side === 's' ? r.cz + r.half : side === 'n' ? r.cz - r.half : r.cz;
              const bx = side === 'e' ? other.cx - other.half : side === 'w' ? other.cx + other.half : other.cx;
              const bz = side === 's' ? other.cz - other.half : side === 'n' ? other.cz + other.half : other.cz;
              const cx = (ax + bx) / 2;
              const cz = (az + bz) / 2;
              const clen = horiz ? Math.abs(bz - az) : Math.abs(bx - ax);
              parts.push({ x: cx, y: y - 0.5, z: cz, w: horiz ? 6.6 : clen + 1, h: 1, d: horiz ? clen + 1 : 6.6, c: def.floor });
              parts.push({ x: cx, y: y + WH + 0.5, z: cz, w: horiz ? 8 : clen + 1, h: 1, d: horiz ? clen + 1 : 8, c: 0x141414 });
              if (horiz) {
                box({ x: cx - 3.8, y: y + WH / 2, z: cz, w: T, h: WH, d: clen + T, c: def.wall });
                box({ x: cx + 3.8, y: y + WH / 2, z: cz, w: T, h: WH, d: clen + T, c: def.wall });
              } else {
                box({ x: cx, y: y + WH / 2, z: cz - 3.8, w: clen + T, h: WH, d: T, c: def.wall });
                box({ x: cx, y: y + WH / 2, z: cz + 3.8, w: clen + T, h: WH, d: T, c: def.wall });
              }
              // Tür zum Bossraum
              if (other.type === 'boss') {
                box({ x: cx, y: y + WH / 2, z: cz, w: horiz ? 6.4 : 1, h: WH, d: horiz ? 1 : 6.4, c: def.accent, emissive: true, dyn: door });
              }
              // Rissige Wand vor dem Geheimraum
              if (other.type === 'secret') {
                const node: WNode = { id: this.nodes.length, t: NODE_INDEX['cracked_wall'], x: cx, y, z: cz, s: 1, r: horiz ? 0 : Math.PI / 2, biome: def.biome };
                node.box = { minX: cx - (horiz ? 3.2 : 0.6), maxX: cx + (horiz ? 3.2 : 0.6), minZ: cz - (horiz ? 0.6 : 3.2), maxZ: cz + (horiz ? 0.6 : 3.2), nodeId: node.id };
                this.nodes.push(node);
                this.boxes.push(node.box);
              }
            }
          }
        }
        // Säulen und Fackeln
        if (r.type !== 'secret') {
          for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const px = r.cx + sx * (r.half - 2.5);
            const pz = r.cz + sz * (r.half - 2.5);
            box({ x: px, y: y + WH / 2, z: pz, w: 1.4, h: WH, d: 1.4, c: def.wall });
            // die Fackel daran baut der Client mit Halter (dungeonDecor)
          }
        }
        // Inhalte
        const rr = () => rng.range(-r.half + 3, r.half - 3);
        if (r.type === 'combat') {
          const n = rng.int(3, 5);
          for (let i = 0; i < n; i++) spawns.push({ x: r.cx + rr(), z: r.cz + rr(), y, kind: i === 0 && rng.chance(0.4) ? 'elite' : 'normal', room: ri });
        } else if (r.type === 'trap') {
          for (let i = -2; i <= 2; i++)
            for (let j = -2; j <= 2; j++) {
              if ((i + j) % 2 === 0) traps.push({ id: this.nextId++, kind: 'spikes', x: r.cx + i * 4, z: r.cz + j * 4, y, dir: 0, period: 2.6, offset: ((i + 2) * 0.35) % 2.6, dungeon: k });
            }
          traps.push({ id: this.nextId++, kind: 'flame', x: r.cx - r.half + 1, z: r.cz - 4, y, dir: 0, period: 3.2, offset: 0, dungeon: k });
          traps.push({ id: this.nextId++, kind: 'flame', x: r.cx + r.half - 1, z: r.cz + 4, y, dir: Math.PI, period: 3.2, offset: 1.6, dungeon: k });
          traps.push({ id: this.nextId++, kind: 'arrows', x: r.cx, z: r.cz - r.half + 1, y, dir: Math.PI / 2, period: 2.2, offset: 0.5, dungeon: k });
          spawns.push({ x: r.cx + rr(), z: r.cz + rr(), y, kind: 'normal', room: ri });
          this.chests.push({ id: this.nextId++, x: r.cx + r.half - 3, y, z: r.cz - r.half + 3, tier: Math.min(7, Math.round(BIOMES[def.biome].difficulty * 1.4)), rich: false, biome: def.biome });
        } else if (r.type === 'guardian') {
          spawns.push({ x: r.cx, z: r.cz, y, kind: 'guardian', room: ri });
          spawns.push({ x: r.cx + 4, z: r.cz + 3, y, kind: 'normal', room: ri });
          spawns.push({ x: r.cx - 4, z: r.cz - 3, y, kind: 'normal', room: ri });
        } else if (r.type === 'secret') {
          this.chests.push({ id: this.nextId++, x: r.cx, y, z: r.cz, tier: Math.min(7, Math.round(BIOMES[def.biome].difficulty * 1.4) + 1), rich: true, biome: def.biome });
          this.lores.push({ id: this.nextId++, x: r.cx + 3, y, z: r.cz, page: (k + 2) % LORE.length });
          parts.push({ x: r.cx + 3, y: y + 0.9, z: r.cz, w: 1.2, h: 1.8, d: 0.4, c: 0x5a5a6a });
          parts.push({ x: r.cx + 3, y: y + 1.2, z: r.cz, w: 0.7, h: 0.5, d: 0.45, c: 0x7fe0ff, emissive: true });
        }
        // Biom-Spezialmechanik
        if (r.type === 'combat' || r.type === 'trap') {
          if (def.biome === BIOME.SNOW) zones.push({ kind: 'ice', x: r.cx, z: r.cz, r: r.half });
          if (def.biome === BIOME.DESERT) zones.push({ kind: 'sand', x: r.cx + rr() * 0.5, z: r.cz + rr() * 0.5, r: 4.5 });
          if (def.biome === BIOME.SWAMP) zones.push({ kind: 'poison', x: r.cx + rr() * 0.5, z: r.cz + rr() * 0.5, r: 4 });
          if (def.biome === BIOME.FOREST) traps.push({ id: this.nextId++, kind: 'roots', x: r.cx + rr() * 0.6, z: r.cz + rr() * 0.6, y, dir: 0, period: 4, offset: rng.range(0, 4), dungeon: k });
        }
      });
      const start = rooms[0];
      const boss = rooms[5];
      const entrancePortal = this.portals.find((p) => p.kind === 'dungeon' && p.dungeon === k);
      const exit: Portal = { id: this.nextId++, x: start.cx - start.half + 3, y: y + 1, z: start.cz, tx: entrancePortal ? entrancePortal.x : this.spawn.x, ty: 0, tz: entrancePortal ? entrancePortal.z + 4 : this.spawn.z, label: 'Zur Oberfläche', kind: 'exit', dungeon: k };
      this.portals.push(exit);
      if (entrancePortal) {
        entrancePortal.tx = start.cx;
        entrancePortal.ty = y + 1;
        entrancePortal.tz = start.cz;
      }
      const dg: Dungeon = {
        id: k,
        biome: def.biome,
        boss: def.boss,
        name: def.name,
        ox,
        oz,
        y,
        minX,
        maxX,
        minZ,
        maxZ,
        rooms,
        parts,
        spawns,
        traps,
        zones,
        bossX: boss.cx,
        bossZ: boss.cz,
        bossRoom: boss,
        door,
        entrance: entrancePortal ?? exit,
        exit,
      };
      this.dungeons.push(dg);
      this.bossSpots.push({ boss: def.boss, x: boss.cx, y, z: boss.cz, r: boss.half, dungeon: k });
    });
  }

  // ---------- Arena des Sackmeisters ----------
  private buildArena() {
    const half = Math.ceil(ARENA.r / ARENA_TILE);
    const n = half * 2;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const lx = (i - half + 0.5) * ARENA_TILE;
        const lz = (j - half + 0.5) * ARENA_TILE;
        const d = Math.hypot(lx, lz);
        if (d > ARENA.r) continue;
        const idx = this.arenaTiles.length;
        this.arenaTiles.push({ x: ARENA.x + lx, z: ARENA.z + lz, ring: d < 16 ? 0 : d < 28 ? 1 : 2 });
        this.arenaTileIndex.set(j * n + i, idx);
      }
    }
    // 8 Nahtpfeiler
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      this.circles.push({ x: ARENA.x + Math.cos(a) * 33, z: ARENA.z + Math.sin(a) * 33, r: 1.8, dyn: `pillar_${k}` });
    }
    this.bossSpots.push({ boss: 'sackmeister', x: ARENA.x, y: ARENA.y, z: ARENA.z - 14, r: ARENA.r, dungeon: -1 });
    this.portals.push({ id: this.nextId++, x: ARENA.x, y: ARENA.y + 1, z: ARENA.z + ARENA.r - 3, tx: 0, ty: 0, tz: 0, label: 'Den Sack verlassen', kind: 'arenaExit' });
  }

  // ---------- Kollision ----------
  private hkey(cx: number, cz: number) {
    return (cx + 2048) * 4096 + (cz + 2048);
  }
  private buildHash() {
    const C = 16;
    const put = (minX: number, maxX: number, minZ: number, maxZ: number, fn: (e: { b: number[]; c: number[] }) => void) => {
      for (let cx = Math.floor(minX / C); cx <= Math.floor(maxX / C); cx++)
        for (let cz = Math.floor(minZ / C); cz <= Math.floor(maxZ / C); cz++) {
          const k = this.hkey(cx, cz);
          let e = this.hash.get(k);
          if (!e) this.hash.set(k, (e = { b: [], c: [] }));
          fn(e);
        }
    };
    this.boxes.forEach((b, i) => put(b.minX, b.maxX, b.minZ, b.maxZ, (e) => e.b.push(i)));
    this.circles.forEach((c, i) => put(c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r, (e) => e.c.push(i)));
  }

  dynBoxes = new Map<number, Box>();
  addDynBox(id: number, b: Box) {
    this.dynBoxes.set(id, b);
  }
  removeDynBox(id: number) {
    this.dynBoxes.delete(id);
  }
  private pushBox(p: { x: number; z: number }, r: number, b: Box): boolean {
    const qx = clamp(p.x, b.minX, b.maxX);
    const qz = clamp(p.z, b.minZ, b.maxZ);
    const dx = p.x - qx;
    const dz = p.z - qz;
    const d = Math.hypot(dx, dz);
    if (d >= r) return false;
    if (d > 1e-4) {
      p.x = qx + (dx / d) * r;
      p.z = qz + (dz / d) * r;
    } else {
      const l = p.x - b.minX;
      const rr = b.maxX - p.x;
      const t = p.z - b.minZ;
      const bt = b.maxZ - p.z;
      const m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.minX - r;
      else if (m === rr) p.x = b.maxX + r;
      else if (m === t) p.z = b.minZ - r;
      else p.z = b.maxZ + r;
    }
    return true;
  }

  /** Schiebt einen Kreis (Spieler/Gegner) aus Hindernissen heraus. */
  /** Liegt der Punkt (mit Abstand pad) in einer festen Wand? – für die Kamerakollision. */
  pointBlocked(x: number, z: number, pad = 0.35): boolean {
    const C = 16;
    const e = this.hash.get(this.hkey(Math.floor(x / C), Math.floor(z / C)));
    if (e)
      for (const bi of e.b) {
        const b = this.boxes[bi];
        if (b.nodeId !== undefined && this.nodeDead.has(b.nodeId)) continue;
        if (b.dyn && this.dynOpen.has(b.dyn)) continue;
        if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) return true;
      }
    return false;
  }
  collide(p: { x: number; z: number }, r: number): boolean {
    const C = 16;
    let hit = false;
    const seenB = new Set<number>();
    const seenC = new Set<number>();
    for (let cx = Math.floor((p.x - r) / C); cx <= Math.floor((p.x + r) / C); cx++)
      for (let cz = Math.floor((p.z - r) / C); cz <= Math.floor((p.z + r) / C); cz++) {
        const e = this.hash.get(this.hkey(cx, cz));
        if (!e) continue;
        for (const ci of e.c) {
          if (seenC.has(ci)) continue;
          seenC.add(ci);
          const c = this.circles[ci];
          if (c.nodeId !== undefined && this.nodeDead.has(c.nodeId)) continue;
          if (c.dyn && this.dynOpen.has(c.dyn)) continue;
          const dx = p.x - c.x;
          const dz = p.z - c.z;
          const d = Math.hypot(dx, dz);
          const min = c.r + r;
          if (d < min && d > 1e-4) {
            p.x = c.x + (dx / d) * min;
            p.z = c.z + (dz / d) * min;
            hit = true;
          }
        }
        for (const bi of e.b) {
          if (seenB.has(bi)) continue;
          seenB.add(bi);
          const b = this.boxes[bi];
          if (b.nodeId !== undefined && this.nodeDead.has(b.nodeId)) continue;
          if (b.dyn && this.dynOpen.has(b.dyn)) continue;
          if (this.pushBox(p, r, b)) hit = true;
        }
      }
    for (const b of this.dynBoxes.values()) {
      if (p.x < b.minX - r - 1 || p.x > b.maxX + r + 1 || p.z < b.minZ - r - 1 || p.z > b.maxZ + r + 1) continue;
      if (this.pushBox(p, r, b)) hit = true;
    }
    return hit;
  }

  /** Sichtlinie (nur Boxen) – für Fernkampf-KI in Dungeons. */
  lineBlocked(ax: number, az: number, bx: number, bz: number): boolean {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const p = { x: lerp(ax, bx, t), z: lerp(az, bz, t) };
      const q = { x: p.x, z: p.z };
      if (this.collideBoxesOnly(q, 0.1)) return true;
    }
    return false;
  }
  private collideBoxesOnly(p: { x: number; z: number }, r: number): boolean {
    const C = 16;
    const e = this.hash.get(this.hkey(Math.floor(p.x / C), Math.floor(p.z / C)));
    if (!e) return false;
    for (const bi of e.b) {
      const b = this.boxes[bi];
      if (b.dyn && this.dynOpen.has(b.dyn)) continue;
      if (b.nodeId !== undefined && this.nodeDead.has(b.nodeId)) continue;
      if (p.x > b.minX - r && p.x < b.maxX + r && p.z > b.minZ - r && p.z < b.maxZ + r) return true;
    }
    return false;
  }

  /** Zufälliger begehbarer Punkt in einem Ring um (x,z) auf der Insel. */
  randomLandPoint(rng: Rng, x: number, z: number, rMin: number, rMax: number): { x: number; z: number; y: number } | null {
    for (let i = 0; i < 12; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(rMin, rMax);
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (Math.abs(px) > WORLD_HALF - 10 || Math.abs(pz) > WORLD_HALF - 10) continue;
      const h = this.rawHeight(px, pz);
      if (h < 0.8 || this.isLava(px, pz)) continue;
      return { x: px, z: pz, y: h };
    }
    return null;
  }
}
