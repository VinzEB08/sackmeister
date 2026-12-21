// Autoritative Spielsimulation. Läuft im Browser (Singleplayer) und auf dem Node-Server (Koop).
import { Rng, angleDiff, clamp } from './rng';
import { World, NODE_TYPES, BIOMES, BIOME, ARENA, DUNGEON_DEFS, type WNode, type BossSpot, type Chest, type Box } from './world';
import { PROCESS, FUEL, NEEDS_FUEL, ITEMS, RECIPES, INV_SIZE, HOTBAR, EQUIP_INDEX, EQUIP_SLOTS, STATION_BUILDING, TIER_DAMAGE, type Stack, type EquipSlot } from './items';
import { computeStats, armorReduction, xpForLevel, SKILL_MAP, type Stats } from './skills';
import { ENEMIES, MINIBOSSES, type EnemyDef } from './enemies';
import { BOSSES, type BossDef, type Attack, type HzSpec, type Step } from './bosses';
import { LORE } from './lore';
import { chestPrice, rollPowerup } from './powerups';
import { cleanLook, type Look } from './look';
import {
  DAY_LEN,
  NIGHT_START,
  NIGHT_END,
  F_IFRAME,
  F_BLOCK,
  F_PARRY,
  type Action,
  type ClientMsg,
  type GameEvent,
  type Snap,
  type YouMsg,
  type Welcome,
  type HazardEnt,
  type DropEnt,
  type BuildingEnt,
} from './protocol';

/** Gültiger Rucksackplatz? (Werte kommen im Koop von fremden Clients) */
const invIdx = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < INV_SIZE;

export interface PState {
  id: string;
  name: string;
  color: number;
  x: number;
  y: number;
  z: number;
  r: number;
  anim: string;
  flags: number;
  stamina: number;
  lastIframe: number;
  lastParry: number;
  hp: number;
  hunger: number;
  inv: (Stack | null)[];
  eq: Record<EquipSlot, string | null>;
  sel: number;
  xp: number;
  lvl: number;
  sp: number;
  skills: Set<string>;
  buffs: Map<string, number>;
  state: 0 | 1 | 2;
  downedUntil: number;
  respawnAt: number;
  spawnPoint: { x: number; y: number; z: number } | null;
  phoenixDay: number;
  dirty: boolean;
  youT: number;
  kills: number;
  deaths: number;
  dmgDealt: number;
  lore: Set<number>;
  cold: boolean;
  tpGrace: number;
  dots: { poison: number; burn: number };
  envT: number;
  connected: boolean;
  lastAtk?: number;
  god?: boolean;
  coins: number;
  pu: Record<string, number>;
  hitCount: number;
  look: Look;
}

export interface BossRT {
  def: BossDef;
  spot: BossSpot;
  phase: number;
  attack: Attack | null;
  at: number;
  stepIdx: number;
  idleT: number;
  cds: Record<string, number>;
  mark: { x: number; z: number };
  dash: { vx: number; vz: number; until: number } | null;
  leap: { fx: number; fz: number; tx: number; tz: number; t0: number; dur: number } | null;
  trackUntil: number;
  invuln: boolean;
  shield: boolean;
  hitLog: number[];
  introUntil: number;
  grab: { pid: string; until: number; hits: number; tick: number } | null;
  knotRespawnAt: number;
  knotsSpawned: boolean;
  posture: number;
  brokenUntil: number;
  leashT: number;
  targetSwitch: number;
  dead: boolean;
}

export interface Enemy {
  id: number;
  def: EnemyDef;
  dkey: string;
  x: number;
  y: number;
  z: number;
  r: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  state: 'idle' | 'chase' | 'windup' | 'recover' | 'stagger' | 'dead' | 'flee' | 'retreat' | 'strafe';
  timer: number;
  cd: number;
  target: string | null;
  poise: number;
  elite: boolean;
  home: { x: number; z: number };
  dungeon: number;
  guardian: boolean;
  deadAt: number;
  scale: number;
  anim: string;
  boss: BossRT | null;
  owner: number; // Beschwörer
  xpMul: number;
  atkKind: number;
  strafeDir: number;
  slowUntil: number;
  wander: { x: number; z: number } | null;
  hurtBy: Map<string, number>;
  arena: boolean;
}

interface Hazard extends HazardEnt {
  dmg: number;
  kb: number;
  ub: boolean;
  parry: boolean;
  eff: string;
  src: number;
  done: boolean;
}
interface Proj {
  id: number;
  kind: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  team: 'player' | 'enemy';
  owner: string;
  src: number;
  life: number;
  homing: number;
  pierce: boolean;
  hit: Set<number>;
  grav: number;
  crit: boolean;
}
interface Drop extends DropEnt {
  born: number;
  owner: string | null;
}
interface Building extends BuildingEnt {
  cd: number;
}

const COLORS = [0x4a90e2, 0xe2574a, 0x5ac85a, 0xe2c84a, 0xb04ae2, 0x4ae2d0, 0xe28a4a, 0xe24aa0];
const SIGN_LINES = [
  'Ich sehe dich, Fundstück.',
  'Wie lange willst du noch Holz sammeln?',
  'Mein Sack. Meine Regeln.',
  'Ich hab schon Spannenderes gesehen. Gestern. Und vorgestern.',
  'Bring mir meine Knoten zurück, und wir reden.',
  'Gääähn.',
];

export interface SimOptions {
  hardcore?: boolean;
  mp?: boolean;
}

export class Sim {
  world: World;
  seed: number;
  hardcore: boolean;
  mp: boolean;
  time = 30; // Start am Vormittag
  players = new Map<string, PState>();
  enemies = new Map<number, Enemy>();
  hazards = new Map<number, Hazard>();
  projs = new Map<number, Proj>();
  drops = new Map<number, Drop>();
  buildings = new Map<number, Building>();
  nodeHp = new Map<number, number>();
  nodeRespawn = new Map<number, number>();
  chestsOpened = new Set<number>();
  bossesDefeated = new Set<string>();
  knots = new Set<string>();
  arenaState = new Set<string>();
  dungeonSpawned = new Set<number>();
  vaultTriggered = new Set<number>();
  trapNext = new Map<number, number>();
  bossCooldown = new Map<string, number>();
  events: GameEvent[] = [];
  worldEvent = '';
  worldEventDay = -1;
  lastNight = false;
  victory = false;
  gameOver = false;
  private nextId = 1;
  private rng: Rng;
  private spawnT = 0;
  private slowT = 0;
  private riftT = 0;
  private colorIdx = 0;
  stats = { startTime: 30, enemiesKilled: 0, bossesKilled: 0 };

  constructor(seed: number, opts: SimOptions = {}) {
    this.seed = seed;
    this.world = new World(seed);
    this.hardcore = !!opts.hardcore;
    this.mp = !!opts.mp;
    this.rng = new Rng(seed ^ 0x5eed);
  }

  // ======================= Zeit =======================
  get day(): number {
    return Math.floor(this.time / DAY_LEN) + 1;
  }
  get dayT(): number {
    return (this.time % DAY_LEN) / DAY_LEN;
  }
  get night(): boolean {
    const t = this.dayT;
    return t > NIGHT_START && t < NIGHT_END;
  }

  emit(e: GameEvent) {
    this.events.push(e);
  }
  msg(text: string, kind = 'info', to?: string) {
    this.emit({ e: 'msg', text, kind, to });
  }
  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ======================= Spieler =======================
  addPlayer(id: string, name: string, look?: unknown): PState {
    const w = this.world;
    const p: PState = {
      id,
      name: name.slice(0, 18) || 'Fundstück',
      color: COLORS[this.colorIdx++ % COLORS.length],
      x: w.spawn.x + (this.players.size % 3) * 2 - 2,
      y: w.rawHeight(w.spawn.x, w.spawn.z) + 1,
      z: w.spawn.z + Math.floor(this.players.size / 3) * 2,
      r: 0,
      anim: 'idle',
      flags: 0,
      stamina: 100,
      lastIframe: -10,
      lastParry: -10,
      hp: 100,
      hunger: 100,
      inv: new Array(INV_SIZE).fill(null),
      eq: { head: null, chest: null, legs: null, trinket: null },
      sel: 0,
      xp: 0,
      lvl: 1,
      sp: 0,
      skills: new Set(),
      buffs: new Map(),
      state: 0,
      downedUntil: 0,
      respawnAt: 0,
      spawnPoint: null,
      phoenixDay: -1,
      dirty: true,
      youT: 0,
      kills: 0,
      deaths: 0,
      dmgDealt: 0,
      lore: new Set(),
      cold: false,
      tpGrace: this.time + 2,
      dots: { poison: 0, burn: 0 },
      envT: 0,
      connected: true,
      coins: 0,
      pu: {},
      hitCount: 0,
      look: cleanLook(look),
    };
    p.inv[0] = { id: 'berries', n: 3 };
    this.players.set(id, p);
    this.msg(`${p.name} ist auf der Insel erwacht.`, 'info');
    return p;
  }
  removePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.msg(`${p.name} hat die Insel verlassen.`, 'info');
    for (const e of this.enemies.values()) if (e.boss?.grab?.pid === id) e.boss.grab = null;
  }

  statsOf(p: PState): Stats {
    const buffs: string[] = [];
    for (const [b, until] of p.buffs) if (until > this.time) buffs.push(b);
    return computeStats(p.skills, p.eq, buffs, p.pu);
  }
  held(p: PState) {
    const s = p.inv[p.sel];
    if (!s) return null;
    const d = ITEMS[s.id];
    return d && d.weapon ? d : null;
  }

  // ---------- Inventar ----------
  countItem(p: PState, id: string): number {
    let n = 0;
    for (const s of p.inv) if (s && s.id === id) n += s.n;
    return n;
  }
  giveItem(p: PState, id: string, n: number, toast = true): number {
    const d = ITEMS[id];
    if (!d) return n;
    let left = n;
    for (let i = 0; i < INV_SIZE && left > 0; i++) {
      const s = p.inv[i];
      if (s && s.id === id && s.n < d.stack) {
        const add = Math.min(left, d.stack - s.n);
        s.n += add;
        left -= add;
      }
    }
    for (let i = 0; i < INV_SIZE && left > 0; i++) {
      if (!p.inv[i]) {
        const add = Math.min(left, d.stack);
        p.inv[i] = { id, n: add };
        left -= add;
      }
    }
    p.dirty = true;
    if (toast && n - left > 0) this.emit({ e: 'gain', to: p.id, id, n: n - left });
    if (left > 0) {
      this.spawnDrop(id, left, p.x, p.y + 1, p.z, p.id);
      this.msg('Inventar voll!', 'warn', p.id);
    }
    return left;
  }
  takeItem(p: PState, id: string, n: number): boolean {
    if (this.countItem(p, id) < n) return false;
    let left = n;
    for (let i = INV_SIZE - 1; i >= 0 && left > 0; i--) {
      const s = p.inv[i];
      if (s && s.id === id) {
        const t = Math.min(left, s.n);
        s.n -= t;
        left -= t;
        if (s.n <= 0) p.inv[i] = null;
      }
    }
    p.dirty = true;
    return true;
  }

  // ======================= Eingaben =======================
  handle(pid: string, m: ClientMsg) {
    const p = this.players.get(pid);
    if (!p) return;
    if (m.t === 'state') {
      if (p.state === 2) return;
      const [x, y, z] = m.p;
      if (![x, y, z, m.r].every(Number.isFinite)) return;
      const jump = Math.hypot(x - p.x, z - p.z);
      if (jump > 40 && this.time > p.tpGrace) {
        // Unplausibler Sprung – Korrektur schicken
        this.emit({ e: 'tp', to: p.id, x: p.x, y: p.y, z: p.z });
        p.tpGrace = this.time + 1;
        return;
      }
      if (p.state === 1 && jump > 1.5) return; // Niedergestreckte kriechen nur langsam
      if (this.isGrabbed(p.id)) return;
      p.x = x;
      p.y = y;
      p.z = z;
      p.r = m.r;
      p.anim = String(m.a).slice(0, 16);
      p.flags = m.f | 0;
      p.stamina = clamp(+m.s || 0, 0, 999);
      if (p.flags & F_IFRAME) p.lastIframe = this.time;
      if (p.flags & F_PARRY) p.lastParry = this.time;
      return;
    }
    if (m.t === 'act') this.action(p, m.a);
  }

  private action(p: PState, a: Action) {
    switch (a.k) {
      case 'select':
        if (a.slot >= 0 && a.slot < HOTBAR) {
          p.sel = a.slot;
          p.dirty = true;
        }
        return;
      case 'move':
        return this.moveItem(p, a.from, a.to);
      case 'drop': {
        if (!invIdx(a.slot)) return;
        const s = p.inv[a.slot];
        if (!s) return;
        const n = a.all ? s.n : 1;
        s.n -= n;
        if (s.n <= 0) p.inv[a.slot] = null;
        p.dirty = true;
        const fx = Math.sin(p.r) * 1.5;
        const fz = Math.cos(p.r) * 1.5;
        this.spawnDrop(s.id, n, p.x + fx, p.y + 0.5, p.z + fz, null);
        return;
      }
      case 'use':
        if (!invIdx(a.slot)) return;
        return this.useItem(p, a.slot);
      case 'craft':
        return this.craft(p, a.recipe, clamp(a.times | 0, 1, 50));
      case 'skill': {
        const s = SKILL_MAP[a.id];
        if (!s || p.skills.has(s.id) || p.sp < s.cost) return;
        if (s.req && !p.skills.has(s.req)) return;
        p.sp -= s.cost;
        p.skills.add(s.id);
        p.dirty = true;
        this.msg(`Fähigkeit erlernt: ${s.name}`, 'good', p.id);
        return;
      }
      case 'place':
        return this.place(p, a.slot, a.x, a.z, a.rot);
      case 'demolish': {
        const b = this.buildings.get(a.id);
        if (!b || Math.hypot(b.x - p.x, b.z - p.z) > 6) return;
        this.buildings.delete(b.id);
        this.world.removeDynBox(b.id);
        this.emit({ e: 'build-', id: b.id });
        this.giveItem(p, b.type, 1);
        if (b.pz) for (const st of [b.pz.in, b.pz.fuel, b.pz.out]) if (st) this.giveItem(p, st.id, st.n);
        return;
      }
      case 'bput': {
        if ((a.slot !== 'in' && a.slot !== 'fuel') || !invIdx(a.from)) return;
        const b = this.buildings.get(a.id);
        const s = p.inv[a.from];
        if (!b?.pz || !s || p.state !== 0 || Math.hypot(b.x - p.x, b.z - p.z) > 6) return;
        const ok = a.slot === 'in' ? !!PROCESS[b.type]?.[s.id] : NEEDS_FUEL[b.type] && FUEL[s.id] !== undefined;
        if (!ok) return this.msg(a.slot === 'in' ? 'Das lässt sich hier nicht verarbeiten.' : 'Das brennt nicht.', 'warn', p.id);
        const cur = b.pz[a.slot];
        if (cur && cur.id !== s.id) return this.msg('Der Platz ist belegt.', 'warn', p.id);
        const room = 99 - (cur?.n ?? 0);
        const n = Math.min(room, s.n);
        if (n <= 0) return;
        b.pz[a.slot] = { id: s.id, n: (cur?.n ?? 0) + n };
        s.n -= n;
        if (s.n <= 0) p.inv[a.from] = null;
        p.dirty = true;
        this.emitPz(b);
        return;
      }
      case 'btake': {
        if (a.slot !== 'in' && a.slot !== 'fuel' && a.slot !== 'out') return;
        const b = this.buildings.get(a.id);
        if (!b?.pz || p.state !== 0 || Math.hypot(b.x - p.x, b.z - p.z) > 6) return;
        const st = b.pz[a.slot];
        if (!st) return;
        this.giveItem(p, st.id, st.n); // was nicht passt, landet als Drop am Boden
        b.pz[a.slot] = null;
        this.emitPz(b);
        return;
      }
      case 'interact':
        return this.interact(p, a.type, a.id);
      case 'attack':
        if (p.state !== 0) return;
        // Serverseitige Mindestpause zwischen Schlägen (gegen manipulierte Clients)
        if (this.time - (p.lastAtk ?? -9) < 0.16) return;
        p.lastAtk = this.time;
        return this.meleeAttack(p, a.kind, a.combo | 0, a.x, a.z, a.yaw);
      case 'shoot':
        if (p.state !== 0) return;
        return this.shoot(p, a);
      case 'cast':
        if (p.state !== 0) return;
        return this.cast(p, a);
      case 'void': {
        if (p.state !== 0) return;
        const zone = this.world.zoneAt(p.x, p.z);
        this.hurtPlayer(p, 25, { ub: true, src: -1, sx: p.x, sz: p.z, kb: 0, parry: false, eff: '' }, true);
        let tx = this.world.spawn.x;
        let tz = this.world.spawn.z;
        let ty = this.world.rawHeight(tx, tz) + 1;
        if (zone.kind === 'arena') {
          tx = ARENA.x;
          tz = ARENA.z + 6;
          ty = ARENA.y + 1;
        } else if (zone.kind === 'dungeon') {
          const d = this.world.dungeons[zone.id];
          tx = d.rooms[0].cx;
          tz = d.rooms[0].cz;
          ty = d.y + 1;
        }
        this.teleport(p, tx, ty, tz);
        return;
      }
      case 'respawn':
        return this.respawn(p);
      case 'revive': {
        const t = this.players.get(a.target);
        if (!t || t.state !== 1 || p.state !== 0) return;
        if (Math.hypot(t.x - p.x, t.z - p.z) > 4) return;
        t.state = 0;
        t.hp = Math.round(this.statsOf(t).maxHp * 0.35);
        t.dirty = true;
        this.emit({ e: 'revived', id: t.id, by: p.id });
        this.msg(`${p.name} hat ${t.name} wiederbelebt!`, 'good');
        return;
      }
      case 'chat': {
        const text = String(a.text).slice(0, 160).trim();
        if (text) this.emit({ e: 'msg', text: `${p.name}: ${text}`, kind: 'chat' });
        return;
      }
      case 'cheat':
        if (this.mp) return; // Debugbefehle nur im Singleplayer
        return this.cheat(p, a.cmd, a.arg);
    }
  }

  private moveItem(p: PState, from: number, to: number) {
    const get = (i: number): Stack | null => {
      if (i >= 100) {
        const slot = EQUIP_SLOTS[i - 100];
        return slot && p.eq[slot] ? { id: p.eq[slot]!, n: 1 } : null;
      }
      return p.inv[i] ?? null;
    };
    const validEq = (i: number, s: Stack | null) => {
      if (i < 100 || !s) return true;
      const slot = EQUIP_SLOTS[i - 100];
      const d = ITEMS[s.id];
      if (slot === 'trinket') return d.kind === 'trinket';
      return d.kind === 'armor' && d.armor!.slot === slot;
    };
    const set = (i: number, s: Stack | null) => {
      if (i >= 100) p.eq[EQUIP_SLOTS[i - 100]] = s ? s.id : null;
      else p.inv[i] = s;
    };
    const okIdx = (i: number) => (i >= 0 && i < INV_SIZE) || (i >= 100 && i <= 103);
    if (!okIdx(from) || !okIdx(to) || from === to) return;
    const a = get(from);
    const b = get(to);
    if (!a) return;
    if (!validEq(to, a) || !validEq(from, b)) return;
    if (b && a.id === b.id && to < 100 && from < 100) {
      const max = ITEMS[a.id].stack;
      const add = Math.min(max - b.n, a.n);
      b.n += add;
      a.n -= add;
      set(from, a.n > 0 ? a : null);
    } else {
      if (to >= 100 && a.n > 1) {
        // Nur ein Stück ausrüsten
        if (b) return;
        set(to, { id: a.id, n: 1 });
        a.n -= 1;
        return void (p.dirty = true);
      }
      set(from, b);
      set(to, a);
    }
    const st = this.statsOf(p);
    if (p.hp > st.maxHp) p.hp = st.maxHp;
    p.dirty = true;
  }

  private useItem(p: PState, slot: number) {
    const s = p.inv[slot];
    if (!s || p.state !== 0) return;
    const d = ITEMS[s.id];
    if (d.kind === 'food' && d.food) {
      const st = this.statsOf(p);
      p.hunger = clamp(p.hunger + d.food.hunger, 0, 100);
      if (d.food.heal >= 0) p.hp = Math.min(st.maxHp, p.hp + d.food.heal * st.foodHeal);
      else p.hp = Math.max(1, p.hp + d.food.heal);
      if (d.food.buff) p.buffs.set(d.food.buff, this.time + (d.food.buffTime || 60));
      if (d.food.stamina) this.emit({ e: 'stam', to: p.id, fill: true });
      s.n -= 1;
      if (s.n <= 0) p.inv[slot] = null;
      p.dirty = true;
      this.emit({ e: 'snd', s: 'eat', x: p.x, y: p.y, z: p.z });
    } else if (d.kind === 'armor' || d.kind === 'trinket') {
      const target = d.kind === 'trinket' ? 103 : EQUIP_INDEX[d.armor!.slot];
      this.moveItem(p, slot, target);
    }
  }

  nearStation(p: PState, type: string, r = 7): boolean {
    for (const b of this.buildings.values()) if (b.type === type && Math.hypot(b.x - p.x, b.z - p.z) < r && Math.abs(b.y - p.y) < 6) return true;
    return false;
  }

  private craft(p: PState, rid: string, times: number) {
    const r = RECIPES.find((x) => x.id === rid);
    if (!r || p.state !== 0) return;
    const st = STATION_BUILDING[r.station];
    if (st && !this.nearStation(p, st)) {
      this.msg(`Benötigt: ${ITEMS[st].name} in der Nähe`, 'warn', p.id);
      return;
    }
    let made = 0;
    for (let t = 0; t < times; t++) {
      if (!Object.entries(r.inputs).every(([id, n]) => this.countItem(p, id) >= n)) break;
      for (const [id, n] of Object.entries(r.inputs)) this.takeItem(p, id, n);
      this.giveItem(p, r.out, r.count, false);
      made++;
    }
    if (made > 0) {
      this.emit({ e: 'gain', to: p.id, id: r.out, n: r.count * made });
      this.emit({ e: 'snd', s: 'craft', x: p.x, y: p.y, z: p.z, to: p.id });
      this.addXp(p, 2 * made + ITEMS[r.out].tier * 3);
    } else this.msg('Nicht genug Materialien.', 'warn', p.id);
  }

  private place(p: PState, slot: number, x: number, z: number, rot: number) {
    const s = p.inv[slot];
    if (!s || p.state !== 0) return;
    const d = ITEMS[s.id];
    if (!d.place) return;
    if (Math.hypot(x - p.x, z - p.z) > 9) return;
    const zone = this.world.zoneAt(x, z);
    if (zone.kind === 'arena') return this.msg('Hier kann nichts gebaut werden.', 'warn', p.id);
    const y = this.world.groundAt(x, z);
    if (y < 0.2 && zone.kind === 'island') return this.msg('Nicht im Wasser bauen.', 'warn', p.id);
    for (const b of this.buildings.values()) if (Math.hypot(b.x - x, b.z - z) < 1.2) return;
    s.n -= 1;
    if (s.n <= 0) p.inv[slot] = null;
    p.dirty = true;
    const b: Building = { id: this.nextId++, type: d.place, x, y, z, rot: Math.round(rot / (Math.PI / 4)) * (Math.PI / 4), owner: p.id, cd: 0 };
    if (PROCESS[b.type]) b.pz = { in: null, fuel: null, out: null, burn: 0, prog: 0 };
    this.buildings.set(b.id, b);
    this.registerBuildingCollider(b);
    if (b.type === 'bed') {
      p.spawnPoint = { x, y: y + 1, z };
      this.msg('Wiederbelebungspunkt gesetzt.', 'good', p.id);
    }
    this.emit({ e: 'build+', b: this.buildingEnt(b) });
    this.emit({ e: 'snd', s: 'build', x, y, z });
  }
  registerBuildingCollider(b: BuildingEnt) {
    const wall = b.type === 'wood_wall' || b.type === 'stone_wall';
    if (wall) {
      const along = Math.abs(Math.cos(b.rot)) > 0.5;
      const w = along ? 4 : 0.6;
      const d = along ? 0.6 : 4;
      this.world.addDynBox(b.id, { minX: b.x - w / 2, maxX: b.x + w / 2, minZ: b.z - d / 2, maxZ: b.z + d / 2 });
    } else if (['workbench', 'furnace', 'anvil', 'arcane_table', 'ballista', 'bed'].includes(b.type)) {
      this.world.addDynBox(b.id, { minX: b.x - 0.8, maxX: b.x + 0.8, minZ: b.z - 0.8, maxZ: b.z + 0.8 });
    }
  }
  private buildingEnt(b: Building): BuildingEnt {
    return { id: b.id, type: b.type, x: b.x, y: b.y, z: b.z, rot: b.rot, owner: b.owner, pz: b.pz && { ...b.pz } };
  }

  private interact(p: PState, type: string, id: number) {
    if (p.state !== 0) return;
    const w = this.world;
    if (type === 'node') {
      const n = w.nodes[id];
      if (!n || w.nodeDead.has(id)) return;
      const nt = NODE_TYPES[n.t];
      if (!nt.interact || Math.hypot(n.x - p.x, n.z - p.z) > 4.5) return;
      this.destroyNode(n, p);
    } else if (type === 'chest') {
      const c = w.chests.find((c) => c.id === id);
      if (!c || this.chestsOpened.has(id) || Math.hypot(c.x - p.x, c.z - p.z) > 4.5) return;
      this.openChest(c, p);
    } else if (type === 'lore') {
      const l = w.lores.find((l) => l.id === id);
      if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 5) return;
      if (!p.lore.has(l.page)) {
        p.lore.add(l.page);
        this.addXp(p, 25);
        p.dirty = true;
      }
      this.emit({ e: 'lore', to: p.id, page: l.page });
    } else if (type === 'portal') {
      const po = w.portals.find((x) => x.id === id);
      if (!po || Math.hypot(po.x - p.x, po.z - p.z) > 5) return;
      if (po.kind === 'gate' && this.knots.size < 4) {
        this.msg(`Das Sacktor ist verschnürt. Knoten: ${this.knots.size}/4`, 'warn', p.id);
        return;
      }
      if (po.kind === 'arenaExit') {
        const boss = [...this.enemies.values()].find((e) => e.boss?.def.id === 'sackmeister' && e.state !== 'dead');
        if (boss) {
          this.msg('Der Sack ist zugeschnürt. Kein Entkommen!', 'warn', p.id);
          return;
        }
        this.teleport(p, w.gate.x, w.gate.y + 1, w.gate.z + 12);
        return;
      }
      if (po.kind === 'dungeon') this.msg(`Du betrittst: ${DUNGEON_DEFS[po.dungeon!].name}`, 'event', p.id);
      this.teleport(p, po.tx, po.ty, po.tz);
    } else if (type === 'gate') {
      if (Math.hypot(w.gate.x - p.x, w.gate.z - p.z) > 16) return;
      let placed = 0;
      for (const k of ['knot_bark', 'knot_bog', 'knot_frost', 'knot_sand']) {
        if (!this.knots.has(k) && this.takeItem(p, k, 1)) {
          this.knots.add(k);
          placed++;
        }
      }
      if (placed > 0) {
        this.emit({ e: 'knots', list: [...this.knots] });
        this.msg(`${p.name} setzt ${placed} Knoten ein. (${this.knots.size}/4)`, 'event');
        if (this.knots.size === 4) {
          this.msg('Das Sacktor öffnet sich. Der SACKMEISTER erwartet dich.', 'boss');
          this.emit({ e: 'snd', s: 'roar', x: w.gate.x, y: w.gate.y, z: w.gate.z });
        }
      } else this.msg(`Du hast keine fehlenden Knoten. (${this.knots.size}/4 eingesetzt)`, 'warn', p.id);
    }
  }

  teleport(p: PState, x: number, y: number, z: number) {
    p.x = x;
    p.y = y;
    p.z = z;
    p.tpGrace = this.time + 1.5;
    this.emit({ e: 'tp', to: p.id, x, y, z });
  }

  private respawn(p: PState) {
    if (p.state !== 2 || this.time < p.respawnAt) return;
    if (this.hardcore) return;
    const sp = p.spawnPoint ?? { x: this.world.spawn.x, y: this.world.rawHeight(this.world.spawn.x, this.world.spawn.z) + 1, z: this.world.spawn.z };
    p.state = 0;
    const st = this.statsOf(p);
    p.hp = Math.round(st.maxHp * 0.6);
    p.hunger = Math.max(p.hunger, 60);
    p.buffs.set('weak', this.time + 60);
    p.dirty = true;
    this.teleport(p, sp.x, sp.y, sp.z);
    this.emit({ e: 'respawned', id: p.id });
  }

  // ======================= XP =======================
  addXp(p: PState, n: number) {
    p.xp += Math.round(n);
    while (p.xp >= xpForLevel(p.lvl)) {
      p.xp -= xpForLevel(p.lvl);
      p.lvl++;
      p.sp++;
      p.hp = this.statsOf(p).maxHp;
      this.emit({ e: 'level', to: p.id, lvl: p.lvl });
      this.emit({ e: 'fx', k: 'level', x: p.x, y: p.y, z: p.z });
      this.msg(`${p.name} erreicht Stufe ${p.lvl}!`, 'good');
    }
    p.dirty = true;
  }

  // ======================= Kampf: Spieler =======================
  private meleeAttack(p: PState, kind: 'light' | 'heavy', combo: number, x: number, z: number, yaw: number) {
    if (Math.hypot(x - p.x, z - p.z) > 6) {
      x = p.x;
      z = p.z;
    }
    const w = this.held(p);
    const ws = w?.weapon ?? { type: 'sword', damage: 4, speed: 1.2, range: 2.3, arc: 1.6, stamina: 6, poise: 4, crit: 0.05, combo: 2 };
    if (ws.type === 'bow' || ws.type === 'staff') return;
    const st = this.statsOf(p);
    const heavy = kind === 'heavy';
    let range = ws.range;
    let arc = ws.arc;
    if (heavy && (st.whirlwind || ws.type === 'greatsword')) arc = Math.PI * 2;
    if (heavy && ws.type === 'spear') range *= 1.35;
    if (heavy && ws.type === 'dagger') range *= 1.4;
    const comboMul = [1, 1.05, 1.15, 1.3][clamp(combo, 0, 3)];
    let dmg = ws.damage * st.meleeMul * (heavy ? 1.85 * st.heavyMul : comboMul);
    const poise = ws.poise * st.poiseMul * (heavy ? 2 : 1);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let hitAny = false;
    for (const e of this.enemies.values()) {
      if (e.state === 'dead') continue;
      const dx = e.x - x;
      const dz = e.z - z;
      const d = Math.hypot(dx, dz);
      const reach = range + e.def.size * e.scale * 0.6 + (e.boss ? e.boss.def.size * 0.5 : 0);
      if (d > reach || Math.abs(e.y - p.y) > 4 + (e.boss ? e.boss.def.size : 0)) continue;
      if (arc < 6 && d > 0.8) {
        const ang = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1));
        if (ang > arc / 2 + 0.25) continue;
      }
      let crit = this.rng.chance(st.crit + ws.crit);
      let mul = 1;
      if (e.state === 'stagger' || (e.boss && e.boss.brokenUntil > this.time)) {
        crit = true;
        mul = e.boss ? 1.5 : 2.2;
      }
      p.hitCount = (p.hitCount + 1) % 4;
      if (st.fourth > 0 && p.hitCount === 0) mul *= 1 + st.fourth;
      const final = dmg * mul * (crit ? st.critMul : 1) * this.rng.range(0.92, 1.08);
      this.damageEnemy(e, final, poise, p, crit, 'melee');
      hitAny = true;
    }
    // Ressourcen: nur der nächstgelegene Knoten im Schlagbereich
    let best: WNode | null = null;
    let bd = 1e9;
    for (const n of this.nodesNear(x, z, range + 2)) {
      const nt = NODE_TYPES[n.t];
      if (this.world.nodeDead.has(n.id)) continue;
      const dx = n.x - x;
      const dz = n.z - z;
      let d = Math.hypot(dx, dz);
      if (nt.wall && n.box) {
        const qx = clamp(x, n.box.minX, n.box.maxX);
        const qz = clamp(z, n.box.minZ, n.box.maxZ);
        d = Math.hypot(x - qx, z - qz);
      } else if (d > 0.5) {
        const ang = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1));
        if (ang > 1.1) continue;
      }
      const reach = range + nt.radius * n.s + (nt.wall ? 0.6 : 0.3);
      if (d < reach && d < bd && Math.abs(n.y - p.y) < 5) {
        bd = d;
        best = n;
      }
    }
    if (best) {
      this.hitNode(best, p, w, dmg);
      hitAny = true;
    }
    if (hitAny) this.emit({ e: 'snd', s: 'hit', x, y: p.y, z });
  }

  private nodeBuckets: Map<number, WNode[]> | null = null;
  nodesNear(x: number, z: number, r: number): WNode[] {
    if (!this.nodeBuckets) {
      this.nodeBuckets = new Map();
      for (const n of this.world.nodes) {
        const k = Math.floor(n.x / 20) * 10000 + Math.floor(n.z / 20);
        let b = this.nodeBuckets.get(k);
        if (!b) this.nodeBuckets.set(k, (b = []));
        b.push(n);
      }
    }
    const out: WNode[] = [];
    for (let cx = Math.floor((x - r) / 20); cx <= Math.floor((x + r) / 20); cx++)
      for (let cz = Math.floor((z - r) / 20); cz <= Math.floor((z + r) / 20); cz++) {
        const b = this.nodeBuckets.get(cx * 10000 + cz);
        if (b) for (const n of b) if (Math.abs(n.x - x) < r && Math.abs(n.z - z) < r) out.push(n);
      }
    return out;
  }

  private hitNode(n: WNode, p: PState, w: ReturnType<Sim['held']>, baseDmg: number) {
    const nt = NODE_TYPES[n.t];
    let dmg = 0;
    // Ein Stein (oder Feuerstein) in der Hand ist eine schwache Axt; mit leeren Händen oder Waffe fällt man keine Bäume
    const sel = p.inv[p.sel]?.id;
    const tool = w?.tool ?? (!w && (sel === 'stone' || sel === 'flint') ? { type: 'axe' as const, power: 1, tier: 0 } : null);
    if (nt.tool === 'any') dmg = Math.max(baseDmg, 10);
    else if (tool && tool.type === nt.tool) {
      if (tool.tier < nt.tier) {
        this.msg(`Benötigt ${nt.tool === 'axe' ? 'Axt' : 'Spitzhacke'} der Stufe ${nt.tier + 1}+`, 'warn', p.id);
        this.emit({ e: 'hitN', id: n.id, hp: this.nodeHp.get(n.id) ?? nt.hp, max: nt.hp, fail: true });
        return;
      }
      dmg = (w ? TIER_DAMAGE[tool.tier] : 6) * 1.6 * tool.power;
    } else if (nt.tool === 'axe' && tool) dmg = baseDmg * 0.3;
    else {
      this.msg(nt.tool === 'axe' ? 'Nimm eine Axt, ein Werkzeug oder einen Stein in die Hand.' : 'Benötigt eine Spitzhacke.', 'warn', p.id);
      this.emit({ e: 'hitN', id: n.id, hp: this.nodeHp.get(n.id) ?? nt.hp, max: nt.hp, fail: true });
      return;
    }
    // Abbauen soll flott gehen: Erze ~2,2x, Bäume ~1,6x schneller als der reine Werkzeugschaden
    dmg *= this.statsOf(p).gatherMul * (nt.tool === 'pickaxe' ? 2.2 : nt.tool === 'axe' ? 1.6 : 1);
    const hp = (this.nodeHp.get(n.id) ?? nt.hp) - dmg;
    if (hp <= 0) this.destroyNode(n, p);
    else {
      this.nodeHp.set(n.id, hp);
      this.emit({ e: 'hitN', id: n.id, hp, max: nt.hp });
    }
  }

  private destroyNode(n: WNode, p: PState) {
    const nt = NODE_TYPES[n.t];
    const st = this.statsOf(p);
    this.world.nodeDead.add(n.id);
    this.nodeHp.delete(n.id);
    this.nodeRespawn.set(n.id, this.time + nt.respawn);
    const yieldMul = st.yieldMul * (this.worldEvent === 'goldrausch' ? 2 : 1);
    for (const d of nt.drops) {
      if (d.chance !== undefined && !this.rng.chance(d.chance)) continue;
      const c = Math.round(this.rng.int(d.min, d.max) * yieldMul);
      if (c > 0) this.giveItem(p, d.id, c);
    }
    this.addXp(p, nt.xp);
    this.emit({ e: 'nodeDead', id: n.id, by: p.id, px: p.x, pz: p.z });
    if (nt.wall) this.msg('Eine verborgene Kammer!', 'event', p.id);
  }

  private shoot(p: PState, a: Extract<Action, { k: 'shoot' }>) {
    const w = this.held(p);
    if (!w || w.weapon!.type !== 'bow') return;
    const st = this.statsOf(p);
    if (this.countItem(p, 'arrow') <= 0) {
      this.msg('Keine Pfeile!', 'warn', p.id);
      return;
    }
    if (!(this.rng.chance(st.arrowSave))) this.takeItem(p, 'arrow', 1);
    const charge = clamp(a.charge, 0.1, 1);
    const dmg = w.weapon!.damage * st.rangedMul * (0.3 + 0.7 * charge);
    const speed = 30 + 45 * charge;
    const len = Math.hypot(a.dx, a.dy, a.dz) || 1;
    const dirs: [number, number, number][] = [[a.dx / len, a.dy / len, a.dz / len]];
    if (st.triple && charge > 0.95) {
      for (const off of [-0.1, 0.1]) {
        const c = Math.cos(off);
        const s = Math.sin(off);
        const dx = a.dx / len;
        const dz = a.dz / len;
        dirs.push([dx * c - dz * s, a.dy / len, dx * s + dz * c]);
      }
    }
    for (const [dx, dy, dz] of dirs) {
      const crit = this.rng.chance(st.rangedCrit + w.weapon!.crit) || charge > 0.98;
      this.spawnProj({ kind: 'arrow', x: p.x, y: p.y + 1.5, z: p.z, vx: dx * speed, vy: dy * speed, vz: dz * speed, dmg: dmg * (crit ? st.critMul : 1), team: 'player', owner: p.id, src: -1, life: 4, homing: 0, pierce: false, grav: 9, crit });
    }
    this.emit({ e: 'snd', s: 'bow', x: p.x, y: p.y, z: p.z });
  }

  private cast(p: PState, a: Extract<Action, { k: 'cast' }>) {
    const w = this.held(p);
    if (!w || w.weapon!.type !== 'staff') return;
    const st = this.statsOf(p);
    const dmg = w.weapon!.damage * st.magicMul;
    if (a.heavy) {
      const r = st.nova ? 11 : 6.5;
      this.emit({ e: 'fx', k: 'nova', x: p.x, y: p.y, z: p.z, r });
      this.emit({ e: 'snd', s: 'nova', x: p.x, y: p.y, z: p.z });
      for (const e of this.enemies.values()) {
        if (e.state === 'dead') continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < r + e.def.size + (e.boss ? e.boss.def.size * 0.5 : 0)) {
          const crit = this.rng.chance(st.crit + w.weapon!.crit);
          this.damageEnemy(e, dmg * 1.7 * (crit ? st.critMul : 1), w.weapon!.poise * 3, p, crit, 'magic');
        }
      }
      return;
    }
    const len = Math.hypot(a.dx, a.dy, a.dz) || 1;
    const sp = 34;
    const crit = this.rng.chance(st.crit + w.weapon!.crit);
    this.spawnProj({ kind: 'bolt', x: p.x, y: p.y + 1.5, z: p.z, vx: (a.dx / len) * sp, vy: (a.dy / len) * sp, vz: (a.dz / len) * sp, dmg: dmg * (crit ? st.critMul : 1), team: 'player', owner: p.id, src: -1, life: 2.2, homing: st.nova ? 4 : 0, pierce: st.pierce, grav: 0, crit });
    this.emit({ e: 'snd', s: 'cast', x: p.x, y: p.y, z: p.z });
  }

  damageEnemy(e: Enemy, dmg: number, poise: number, p: PState | null, crit: boolean, kind: string) {
    if (e.state === 'dead') return;
    const br = e.boss;
    if (br) {
      if (br.invuln || br.introUntil > this.time) {
        this.emit({ e: 'hitE', id: e.id, dmg: 0, crit: false, x: e.x, y: e.y + br.def.size, z: e.z, imm: true });
        return;
      }
      if (br.shield) dmg *= 0.1;
      br.hitLog.push(this.time);
      if (br.grab) br.grab.hits++;
      br.posture += poise * (br.shield ? 0.2 : 1);
      if (br.posture >= br.def.posture && br.brokenUntil < this.time) {
        br.posture = 0;
        br.brokenUntil = this.time + 4;
        br.attack = null;
        br.dash = null;
        e.anim = 'stagger';
        this.emit({ e: 'msg', text: `${br.def.name} ist aus dem Gleichgewicht! Kritisches Fenster!`, kind: 'good' });
        this.emit({ e: 'snd', s: 'stagger', x: e.x, y: e.y, z: e.z });
      }
    } else if (e.def.arch !== 'knot') {
      e.poise -= poise;
      if (e.poise <= 0 && e.state !== 'stagger') {
        e.state = 'stagger';
        e.timer = e.elite || e.def.miniboss ? 0.9 : 1.3;
        e.poise = e.def.poise * (e.elite ? 2 : 1);
      }
      if (e.def.arch === 'animal') {
        e.state = 'flee';
        e.timer = 5;
      }
    }
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg;
    if (p) {
      p.dmgDealt += dmg;
      e.hurtBy.set(p.id, (e.hurtBy.get(p.id) || 0) + dmg);
      if (!e.target || this.rng.chance(0.3)) e.target = p.id;
      const st = this.statsOf(p);
      const heal = dmg * ((kind === 'magic' ? st.lifesteal : 0) + st.leech);
      if (heal > 0) {
        p.hp = Math.min(st.maxHp, p.hp + heal);
        p.dirty = true;
      }
      // Kettenblitz (Power-up); 'chain'/'thorns'/'boom' lösen keine weiteren Effekte aus
      if (st.lightning > 0 && kind !== 'chain' && kind !== 'thorns' && kind !== 'boom' && this.rng.chance(st.lightning)) {
        const near = [...this.enemies.values()].filter((o) => o !== e && o.state !== 'dead' && Math.hypot(o.x - e.x, o.z - e.z) < 9).slice(0, 3);
        this.emit({ e: 'fx', k: 'chain', x: e.x, y: e.y + 1, z: e.z, pts: near.map((o) => [o.x, o.y + 1, o.z]) });
        this.emit({ e: 'snd', s: 'zap', x: e.x, y: e.y, z: e.z });
        for (const o of near) this.damageEnemy(o, dmg * 0.6, 0, p, false, 'chain');
      }
    }
    const top = br ? br.def.size * 1.4 : e.def.size * e.scale * 1.6;
    this.emit({ e: 'hitE', id: e.id, dmg, crit, x: e.x, y: e.y + top, z: e.z });
    if (e.hp <= 0) this.killEnemy(e, p);
  }

  private killEnemy(e: Enemy, killer: PState | null) {
    e.hp = 0;
    e.state = 'dead';
    e.deadAt = this.time;
    e.anim = 'death';
    this.stats.enemiesKilled++;
    if (killer) killer.kills++;
    const lvlXp = e.def.xp * e.xpMul;
    // Belohnung für alle Spieler in der Nähe
    for (const p of this.players.values()) {
      if (p.state === 2) continue;
      if (Math.hypot(p.x - e.x, p.z - e.z) > 60) continue;
      if (e.boss) continue;
      this.addXp(p, lvlXp);
      if (e.def.arch !== 'knot' && e.def.arch !== 'animal') this.giveCoins(p, Math.round((2 + e.def.xp * 0.12) * (e.elite || e.def.miniboss ? 4 : 1)));
    }
    if (killer && !e.boss) {
      const st = this.statsOf(killer);
      if (st.killHeal > 0) {
        killer.hp = Math.min(st.maxHp, killer.hp + st.killHeal);
        killer.dirty = true;
      }
      if (st.explode > 0) {
        this.emit({ e: 'fx', k: 'boom', x: e.x, y: e.y + 1, z: e.z, r: 5 });
        this.emit({ e: 'snd', s: 'boom', x: e.x, y: e.y, z: e.z });
        for (const o of this.enemies.values()) if (o !== e && o.state !== 'dead' && Math.hypot(o.x - e.x, o.z - e.z) < 5) this.damageEnemy(o, st.explode, 10, killer, false, 'boom');
      }
    }
    if (e.boss) return this.bossDefeated(e);
    if (e.def.arch === 'knot') {
      this.emit({ e: 'fx', k: 'knot', x: e.x, y: e.y, z: e.z });
      this.emit({ e: 'snd', s: 'knot', x: e.x, y: e.y, z: e.z });
      return;
    }
    // Loot
    const owner = killer?.id ?? null;
    for (const d of e.def.drops) {
      if (d.chance !== undefined && !this.rng.chance(d.chance * (e.elite ? 2 : 1))) continue;
      const n = this.rng.int(d.min, d.max) * (e.elite ? 2 : 1);
      if (n > 0) this.spawnDrop(d.id, n, e.x + this.rng.range(-1, 1), e.y + 0.6, e.z + this.rng.range(-1, 1), owner);
    }
    if (e.elite || e.def.miniboss) {
      const tier = clamp(Math.round(BIOMES[clamp(e.def.biome, 0, 5)].difficulty * 1.4), 0, 6);
      for (const it of this.lootTable(tier, true, 2)) this.spawnDrop(it.id, it.n, e.x + this.rng.range(-1, 1), e.y + 0.6, e.z + this.rng.range(-1, 1), owner);
    }
    if (e.guardian) {
      const d = this.world.dungeons[e.dungeon];
      this.world.dynOpen.add(d.door);
      this.emit({ e: 'dyn', key: d.door, open: true });
      this.msg('Das Siegel ist gebrochen – der Weg zum Wächter ist frei.', 'event');
      this.emit({ e: 'snd', s: 'door', x: e.x, y: e.y, z: e.z });
    }
  }

  // ======================= Kampf: Gegner → Spieler =======================
  hurtPlayer(p: PState, dmg: number, o: { ub: boolean; parry: boolean; src: number; sx: number; sz: number; kb: number; eff: string }, ignoreArmor = false) {
    if (p.state !== 0 || dmg <= 0 || p.god) return;
    const now = this.time;
    if (now - p.lastIframe < 0.16) {
      this.emit({ e: 'dodged', to: p.id });
      return;
    }
    const st = this.statsOf(p);
    const dx = o.sx - p.x;
    const dz = o.sz - p.z;
    const toSrc = Math.atan2(dx, dz);
    const facing = Math.abs(angleDiff(p.r, toSrc)) < 1.25 || Math.hypot(dx, dz) < 0.5;
    const src = o.src >= 0 ? this.enemies.get(o.src) : undefined;
    if (o.parry && facing && now - p.lastParry < 0.16) {
      this.emit({ e: 'parried', id: p.id, x: p.x, y: p.y, z: p.z });
      if (src) {
        if (src.boss) {
          src.boss.posture += src.boss.def.posture * 0.34;
          if (src.boss.posture >= src.boss.def.posture) {
            src.boss.posture = 0;
            src.boss.brokenUntil = now + 4;
            src.boss.attack = null;
            src.anim = 'stagger';
            this.msg(`${src.boss.def.name} taumelt!`, 'good');
          }
        } else {
          src.state = 'stagger';
          src.timer = 2;
        }
        if (st.bulwark) this.damageEnemy(src, dmg, 50, p, true, 'melee');
      }
      return;
    }
    let blocked = false;
    let guardBreak = false;
    if (!o.ub && facing && p.flags & F_BLOCK) {
      const cost = dmg * 1.1 * st.blockCost;
      if (p.stamina >= cost) {
        dmg *= 0.15;
        blocked = true;
        p.stamina -= cost;
        this.emit({ e: 'stam', to: p.id, cost });
      } else {
        dmg *= 0.65;
        guardBreak = true;
        this.emit({ e: 'stam', to: p.id, cost: 999 });
      }
    }
    if (!ignoreArmor) dmg *= 1 - armorReduction(st.armor);
    dmg = Math.max(1, Math.round(dmg));
    if (src && st.thorns > 0 && !blocked && Math.hypot(dx, dz) < 6) this.damageEnemy(src, dmg * st.thorns, 0, p, false, 'thorns');
    p.hp -= dmg;
    p.dirty = true;
    const kl = Math.hypot(dx, dz) || 1;
    const kb = blocked ? o.kb * 0.3 : o.kb;
    if (o.eff === 'poison') p.dots.poison = now + 5;
    if (o.eff === 'burn') p.dots.burn = now + 4;
    this.emit({ e: 'hitP', id: p.id, dmg, kbx: (-dx / kl) * kb, kbz: (-dz / kl) * kb, blocked, guardBreak, eff: blocked ? '' : o.eff });
    if (p.hp <= 0) this.playerDown(p);
  }

  private playerDown(p: PState) {
    const st = this.statsOf(p);
    if (st.phoenix && p.phoenixDay !== this.day) {
      p.phoenixDay = this.day;
      p.hp = Math.round(st.maxHp * 0.4);
      this.msg(`${p.name} erhebt sich wie ein Phönix!`, 'good');
      this.emit({ e: 'fx', k: 'phoenix', x: p.x, y: p.y, z: p.z });
      return;
    }
    p.hp = 0;
    p.deaths++;
    for (const e of this.enemies.values()) if (e.boss?.grab?.pid === p.id) e.boss.grab = null;
    const others = [...this.players.values()].filter((o) => o !== p && o.state === 0);
    if (this.players.size > 1 && others.length > 0) {
      p.state = 1;
      p.downedUntil = this.time + 30;
      this.emit({ e: 'down', id: p.id });
      this.msg(`${p.name} ist niedergestreckt! Zum Wiederbeleben E gedrückt halten.`, 'warn');
    } else {
      this.killPlayer(p);
    }
    p.dirty = true;
  }
  private killPlayer(p: PState) {
    p.state = 2;
    p.hp = 0;
    p.respawnAt = this.time + (this.players.size > 1 ? 10 : 2);
    this.emit({ e: 'died', id: p.id });
    this.msg(`${p.name} ist gestorben.`, 'warn');
    p.dirty = true;
    // Alle anderen Niedergestreckten sterben, wenn niemand mehr steht
    const alive = [...this.players.values()].filter((o) => o.state === 0);
    if (alive.length === 0) {
      for (const o of this.players.values()) if (o.state === 1) this.killPlayer(o);
      if (this.hardcore) {
        this.gameOver = true;
        this.emit({ e: 'gameover', day: this.day, time: this.time - this.stats.startTime });
      }
    }
  }
  isGrabbed(pid: string): boolean {
    for (const e of this.enemies.values()) if (e.boss?.grab?.pid === pid) return true;
    return false;
  }

  // ======================= Spawns =======================
  spawnEnemy(dkey: string, x: number, z: number, opts: { elite?: boolean; dungeon?: number; guardian?: boolean; owner?: number; lvl?: number; boss?: BossDef; spot?: BossSpot } = {}): Enemy {
    const def = opts.boss ? ENEMIES['0_brute'] : ENEMIES[dkey];
    const y = this.world.groundAt(x, z);
    const biome = def.biome >= 0 ? def.biome : this.world.biomeAt(x, z);
    let lvl = opts.lvl ?? BIOMES[clamp(biome, 0, 5)].difficulty * (1 + 0.12 * (this.day - 1));
    if (opts.dungeon !== undefined && opts.dungeon >= 0) lvl *= 1.3;
    const n = Math.max(1, [...this.players.values()].filter((p) => p.connected).length);
    const mpHp = 1 + 0.4 * (n - 1);
    const elite = !!opts.elite;
    let hp = def.hp * Math.pow(lvl, 1.15) * (elite ? 3 : 1) * mpHp;
    let dmg = def.dmg * Math.pow(lvl, 0.85) * (elite ? 1.5 : 1);
    if (opts.guardian) {
      hp *= 2;
      dmg *= 1.1;
    }
    const e: Enemy = {
      id: this.nextId++,
      def,
      dkey,
      x,
      y,
      z,
      r: this.rng.next() * 6,
      hp,
      maxHp: hp,
      dmg,
      speed: def.speed * (elite ? 1.1 : 1),
      state: 'idle',
      timer: 0,
      cd: 1,
      target: null,
      poise: def.poise * (elite ? 2 : 1),
      elite,
      home: { x, z },
      dungeon: opts.dungeon ?? -1,
      guardian: !!opts.guardian,
      deadAt: 0,
      scale: (elite ? 1.3 : 1) * (opts.guardian ? 1.5 : 1),
      anim: '',
      boss: null,
      owner: opts.owner ?? -1,
      xpMul: lvl * (elite ? 3 : 1) * (opts.guardian ? 4 : 1),
      atkKind: 0,
      strafeDir: this.rng.chance(0.5) ? 1 : -1,
      slowUntil: 0,
      wander: null,
      hurtBy: new Map(),
      arena: false,
    };
    if (opts.boss) {
      const bd = opts.boss;
      const bhp = bd.hp * (1 + 0.75 * (n - 1));
      e.def = { ...def, id: bd.id, name: bd.name, arch: 'boss', size: bd.size, speed: bd.speed, poise: 9999, drops: [], xp: bd.xp };
      e.dkey = bd.id;
      e.hp = e.maxHp = bhp;
      e.dmg = 1;
      e.speed = bd.speed;
      e.scale = 1;
      e.y = opts.spot ? opts.spot.y : y;
      e.boss = {
        def: bd,
        spot: opts.spot!,
        phase: 0,
        attack: null,
        at: 0,
        stepIdx: 0,
        idleT: bd.intro + 0.5,
        cds: {},
        mark: { x, z },
        dash: null,
        leap: null,
        trackUntil: 0,
        invuln: false,
        shield: false,
        hitLog: [],
        introUntil: this.time + bd.intro,
        grab: null,
        knotRespawnAt: 0,
        knotsSpawned: false,
        posture: 0,
        brokenUntil: 0,
        leashT: 0,
        targetSwitch: 0,
        dead: false,
      };
      e.arena = bd.id === 'sackmeister';
      e.anim = 'intro';
    }
    this.enemies.set(e.id, e);
    return e;
  }

  private tickSpawning() {
    const players = [...this.players.values()].filter((p) => p.state === 0);
    const night = this.night;
    const blood = this.worldEvent === 'blutmond';
    for (const p of players) {
      const zone = this.world.zoneAt(p.x, p.z);
      if (zone.kind === 'dungeon') {
        if (!this.dungeonSpawned.has(zone.id)) this.spawnDungeon(zone.id);
        continue;
      }
      if (zone.kind !== 'island') continue;
      let hostile = 0;
      let animals = 0;
      for (const e of this.enemies.values()) {
        if (e.dungeon >= 0 || e.boss || e.state === 'dead') continue;
        if (Math.abs(e.x - p.x) > 75 || Math.abs(e.z - p.z) > 75) continue;
        if (e.def.arch === 'animal') animals++;
        else hostile++;
      }
      let target = night ? Math.min(4 + this.day * 1.3, 15) : Math.min(2 + this.day * 0.6, 8);
      if (this.day === 1 && !night) target = 2;
      if (blood) target *= 1.8;
      if (Math.hypot(p.x - this.world.spawn.x, p.z - this.world.spawn.z) < 40 && this.day === 1) target = Math.min(target, 2);
      if (hostile < target) {
        const pt = this.world.randomLandPoint(this.rng, p.x, p.z, 42, 64);
        if (pt && !this.nearFire(pt.x, pt.z, 18)) {
          const b = this.world.biomeAt(pt.x, pt.z);
          let key: string;
          if (night && this.rng.chance(blood ? 0.5 : 0.33)) key = 'ghost';
          else {
            const arch = this.rng.weighted([
              { w: 30, v: 'swarm' },
              { w: 12 + this.day, v: 'brute' },
              { w: 15, v: 'archer' },
              { w: this.day >= 2 ? 12 : 3, v: 'assassin' },
              { w: this.day >= 2 ? 10 : 3, v: 'caster' },
            ]);
            key = `${b}_${arch}`;
          }
          const elite = this.rng.chance(0.03 + this.day * 0.015 + (blood ? 0.25 : 0));
          const count = key.endsWith('swarm') ? this.rng.int(2, 3) : 1;
          for (let i = 0; i < count; i++) this.spawnEnemy(key, pt.x + i * 1.5, pt.z + i, { elite });
          if (night && this.day >= 3 && this.rng.chance(0.012)) {
            const mb = MINIBOSSES[b];
            this.spawnEnemy(mb.id, pt.x, pt.z, {});
            this.msg(`${mb.name} streift durch die Nacht!`, 'boss');
          }
        }
      }
      if (!night && animals < 3) {
        const pt = this.world.randomLandPoint(this.rng, p.x, p.z, 30, 60);
        if (pt) this.spawnEnemy(`${this.world.biomeAt(pt.x, pt.z)}_animal`, pt.x, pt.z);
      }
    }
    // Entfernte Gegner verschwinden
    for (const e of this.enemies.values()) {
      if (e.dungeon >= 0 || e.boss || e.def.miniboss || e.arena || e.owner >= 0) continue;
      let near = false;
      for (const p of this.players.values()) if (Math.abs(e.x - p.x) < 110 && Math.abs(e.z - p.z) < 110) near = true;
      if (!near || (e.def.arch === 'ghost' && !this.night && this.rng.chance(0.1))) this.enemies.delete(e.id);
    }
  }

  nearFire(x: number, z: number, r: number): boolean {
    for (const b of this.buildings.values()) if ((b.type === 'campfire' || b.type === 'torch') && Math.hypot(b.x - x, b.z - z) < r) return true;
    return false;
  }

  private spawnDungeon(k: number) {
    this.dungeonSpawned.add(k);
    const d = this.world.dungeons[k];
    for (const s of d.spawns) {
      const arch = s.kind === 'guardian' ? 'brute' : this.rng.pick(['swarm', 'brute', 'archer', 'assassin', 'caster', 'swarm']);
      this.spawnEnemy(`${d.biome}_${arch}`, s.x, s.z, { elite: s.kind !== 'normal', dungeon: k, guardian: s.kind === 'guardian' });
    }
  }

  // ======================= Bosse =======================
  private tickBossTriggers() {
    const w = this.world;
    for (const spot of w.bossSpots) {
      if (this.bossesDefeated.has(spot.boss) && spot.boss !== 'glutkoloss') continue;
      if ((this.bossCooldown.get(spot.boss) ?? 0) > this.time) continue;
      const alive = [...this.enemies.values()].some((e) => e.boss?.def.id === spot.boss);
      if (alive) continue;
      if (spot.boss === 'glutkoloss' && this.bossesDefeated.has('glutkoloss')) continue;
      let trigger = false;
      for (const p of this.players.values()) {
        if (p.state !== 0) continue;
        if (spot.boss === 'sackmeister') {
          if (w.zoneAt(p.x, p.z).kind === 'arena') trigger = true;
        } else if (spot.dungeon >= 0) {
          const room = w.dungeons[spot.dungeon].bossRoom;
          if (Math.abs(p.x - room.cx) < room.half - 1 && Math.abs(p.z - room.cz) < room.half - 1) trigger = true;
        } else if (Math.hypot(p.x - spot.x, p.z - spot.z) < spot.r && p.y > spot.y - 3) trigger = true;
      }
      if (!trigger) continue;
      const def = BOSSES[spot.boss];
      const e = this.spawnEnemy(spot.boss, spot.x, spot.z, { boss: def, spot });
      e.r = spot.boss === 'sackmeister' ? 0 : e.r;
      this.emit({ e: 'boss', k: 'start', id: e.id, boss: def.id, name: def.name, title: def.title });
      if (spot.boss === 'sackmeister') {
        this.arenaState.clear();
        this.emit({ e: 'arena', ev: 'reset' });
      }
    }
  }

  private bossTarget(e: Enemy): PState | null {
    const br = e.boss!;
    const inArea = [...this.players.values()].filter((p) => p.state === 0 && this.inBossArea(br, p));
    if (inArea.length === 0) return null;
    let t = e.target ? this.players.get(e.target) : undefined;
    if (!t || t.state !== 0 || !this.inBossArea(br, t) || this.time > br.targetSwitch) {
      inArea.sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
      t = this.rng.chance(0.7) ? inArea[0] : this.rng.pick(inArea);
      e.target = t.id;
      br.targetSwitch = this.time + this.rng.range(5, 9);
    }
    return t;
  }
  private inBossArea(br: BossRT, p: PState): boolean {
    const s = br.spot;
    if (s.boss === 'sackmeister') return this.world.zoneAt(p.x, p.z).kind === 'arena';
    if (s.dungeon >= 0) {
      const room = this.world.dungeons[s.dungeon].bossRoom;
      return Math.abs(p.x - room.cx) < room.half + 2 && Math.abs(p.z - room.cz) < room.half + 2;
    }
    return Math.hypot(p.x - s.x, p.z - s.z) < s.r + 10 && p.y > s.y - 6;
  }

  private resetBoss(e: Enemy) {
    const br = e.boss!;
    this.enemies.delete(e.id);
    for (const o of this.enemies.values()) if (o.owner === e.id || (br.def.id === 'sackmeister' && o.def.arch === 'knot')) this.enemies.delete(o.id);
    this.emit({ e: 'boss', k: 'reset', id: e.id, boss: br.def.id });
    this.bossCooldown.set(br.def.id, this.time + 5);
    if (br.def.id === 'sackmeister') {
      this.world.tileGone.clear();
      for (let k = 0; k < 8; k++) this.world.dynOpen.delete(`pillar_${k}`);
      this.arenaState.clear();
      this.emit({ e: 'arena', ev: 'reset' });
    }
    for (const p of this.players.values()) if (this.inBossArea(br, p) && p.state === 0) this.msg(`${br.def.name} hat sich erholt.`, 'warn', p.id);
  }

  private tickBoss(e: Enemy, dt: number) {
    const br = e.boss!;
    const def = br.def;
    // Haltung erholt sich langsam – nur Druck ohne Pause bricht die Deckung
    br.posture = Math.max(0, br.posture - def.posture * 0.035 * dt);
    if (br.introUntil > this.time) {
      e.anim = 'intro';
      return;
    }
    const t = this.bossTarget(e);
    if (!t) {
      br.leashT += dt;
      if (br.leashT > 8) this.resetBoss(e);
      return;
    }
    br.leashT = 0;
    // Phasenwechsel
    const frac = e.hp / e.maxHp;
    if (br.phase < def.phases.length && frac <= def.phases[br.phase]) {
      br.phase++;
      this.startTransition(e);
      return;
    }
    // Greifen
    if (br.grab) {
      const gp = this.players.get(br.grab.pid);
      if (!gp || gp.state !== 0 || this.time > br.grab.until || br.grab.hits >= 4) {
        if (gp) {
          this.emit({ e: 'grabEnd', id: br.grab.pid, kbx: Math.sin(e.r) * 18, kbz: Math.cos(e.r) * 18 });
          if (br.grab.hits >= 4) this.msg('Befreit!', 'good');
        }
        br.grab = null;
      } else if (this.time > br.grab.tick) {
        br.grab.tick = this.time + 0.5;
        this.hurtPlayer(gp, 9, { ub: true, parry: false, src: e.id, sx: e.x, sz: e.z, kb: 0, eff: '' }, true);
      }
    }
    // Knoten-Mechanik (nur Sackmeister, Phase 3)
    if (def.id === 'sackmeister' && br.phase >= 2) {
      const knots = [...this.enemies.values()].filter((k) => k.def.arch === 'knot' && k.state !== 'dead' && k.owner === e.id);
      if (br.knotsSpawned && knots.length === 0 && br.shield) {
        br.shield = false;
        br.brokenUntil = this.time + 7;
        br.attack = null;
        br.dash = null;
        br.leap = null;
        br.knotRespawnAt = this.time + 42;
        e.anim = 'stagger';
        this.msg('ENTKNOTET! Der Sackmeister ist verwundbar!', 'boss');
        this.emit({ e: 'say', name: def.name, text: 'Meine... Knoten!' });
        this.emit({ e: 'snd', s: 'stagger', x: e.x, y: e.y, z: e.z });
      }
      if (!br.shield && br.knotRespawnAt > 0 && this.time > br.knotRespawnAt) this.spawnKnots(e);
    }
    if (br.brokenUntil > this.time) {
      e.anim = 'stagger';
      return;
    }
    // Leap / Dash
    if (br.leap) {
      const k = clamp((this.time - br.leap.t0) / br.leap.dur, 0, 1);
      e.x = br.leap.fx + (br.leap.tx - br.leap.fx) * k;
      e.z = br.leap.fz + (br.leap.tz - br.leap.fz) * k;
      e.y = this.bossGround(e) + Math.sin(k * Math.PI) * (def.size * 2.5);
      if (k >= 1) {
        br.leap = null;
        e.y = this.bossGround(e);
        this.emit({ e: 'fx', k: 'slam', x: e.x, y: e.y, z: e.z, r: def.size * 2 });
        this.emit({ e: 'snd', s: 'slam', x: e.x, y: e.y, z: e.z });
      }
    } else if (br.dash) {
      if (this.time < br.dash.until) {
        e.x += br.dash.vx * dt;
        e.z += br.dash.vz * dt;
        this.world.collide(e, def.size * 0.5);
        this.clampToBossArea(e);
        e.y = this.bossGround(e);
      } else br.dash = null;
    }
    if (br.trackUntil > this.time) e.r = Math.atan2(t.x - e.x, t.z - e.z);

    // Konter gegen Dauerangriffe
    br.hitLog = br.hitLog.filter((h) => this.time - h < 2.6);
    if (def.id === 'sackmeister' && !br.attack && br.hitLog.length >= 6) {
      br.hitLog = [];
      this.startAttack(e, def.attacks.find((a) => a.id === 'pfeife')!);
    }

    if (br.attack) {
      this.runAttack(e, t, dt);
      return;
    }
    // Annähern
    const dx = t.x - e.x;
    const dz = t.z - e.z;
    const d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    e.r += clamp(angleDiff(e.r, want), -dt * 4, dt * 4);
    const speedMul = 1 + br.phase * 0.18;
    if (d > def.size * 1.6 + 2) {
      e.x += (dx / d) * e.speed * speedMul * dt;
      e.z += (dz / d) * e.speed * speedMul * dt;
      this.world.collide(e, def.size * 0.5);
      this.clampToBossArea(e);
      e.anim = 'walk';
    } else e.anim = 'idle';
    e.y = this.bossGround(e);
    br.idleT -= dt;
    if (br.idleT <= 0) {
      const cands = def.attacks.filter((a) => a.ph.includes(br.phase) && d >= a.min && d <= a.max + def.size && (br.cds[a.id] ?? 0) <= this.time);
      if (cands.length) {
        const pick = this.rng.weighted(cands.map((a) => ({ w: a.w, v: a })));
        this.startAttack(e, pick);
      } else br.idleT = 0.2;
    }
  }
  private bossGround(e: Enemy): number {
    const g = this.world.groundAt(e.x, e.z);
    return g < -500 ? e.boss!.spot.y : g;
  }
  private clampToBossArea(e: Enemy) {
    const s = e.boss!.spot;
    if (s.dungeon >= 0) {
      const room = this.world.dungeons[s.dungeon].bossRoom;
      e.x = clamp(e.x, room.cx - room.half + 2, room.cx + room.half - 2);
      e.z = clamp(e.z, room.cz - room.half + 2, room.cz + room.half - 2);
    } else {
      const cx = s.boss === 'sackmeister' ? ARENA.x : s.x;
      const cz = s.boss === 'sackmeister' ? ARENA.z : s.z;
      const R = s.boss === 'sackmeister' ? ARENA.r - 6 : s.r - 1;
      const d = Math.hypot(e.x - cx, e.z - cz);
      if (d > R) {
        e.x = cx + ((e.x - cx) / d) * R;
        e.z = cz + ((e.z - cz) / d) * R;
      }
    }
  }

  private startTransition(e: Enemy) {
    const br = e.boss!;
    const def = br.def;
    br.attack = null;
    br.dash = null;
    br.leap = null;
    br.posture = 0;
    const steps: Step[] = [
      { t: 0, k: 'anim', name: 'roar' },
      { t: 0, k: 'invuln', on: true },
      { t: 0, k: 'snd', s: 'roar' },
      { t: 2.6, k: 'invuln', on: false },
    ];
    if (def.id === 'sackmeister') {
      if (br.phase === 1) {
        steps.push({ t: 0.2, k: 'say', text: 'Jetzt reicht es mir aber.' });
        steps.push({ t: 1.0, k: 'arena', ev: 'tear' });
        steps.push({ t: 1.2, k: 'arena', ev: 'crumble' });
        steps.push({ t: 1.4, k: 'hz', shape: 'ring', at: 'self', r2: 0, r: 14, delay: 1.0, dmg: 30, kb: 18, ub: true, fx: 'shock' });
        this.msg('PHASE II – DIE ENTFESSELUNG', 'boss');
      } else {
        steps.push({ t: 0.2, k: 'say', text: 'Gut. Dann eben in den SACK.' });
        steps.push({ t: 1.0, k: 'arena', ev: 'close' });
        steps.push({ t: 1.6, k: 'arena', ev: 'collapse' });
        steps.push({ t: 2.0, k: 'knots' });
        steps.push({ t: 1.4, k: 'hz', shape: 'ring', at: 'self', r2: 0, r: 16, delay: 1.0, dmg: 35, kb: 20, ub: true, fx: 'shock' });
        this.msg('PHASE III – DIE ABSOLUTE ESKALATION', 'boss');
      }
    } else this.msg(`${def.name} wird wütend!`, 'boss');
    this.emit({ e: 'boss', k: 'phase', id: e.id, boss: def.id, phase: br.phase });
    this.startAttack(e, { id: 'transition', name: 'Phasenwechsel', ph: [], min: 0, max: 99, w: 0, cd: 0, dur: 3.2, steps });
  }

  private startAttack(e: Enemy, a: Attack) {
    const br = e.boss!;
    br.attack = a;
    br.at = 0;
    br.stepIdx = 0;
    br.cds[a.id] = this.time + a.cd;
    const sorted = [...a.steps].sort((x, y) => x.t - y.t);
    (br as any).steps = sorted;
    this.emit({ e: 'bossAtk', id: e.id, name: a.name });
  }

  private runAttack(e: Enemy, t: PState, dt: number) {
    const br = e.boss!;
    const a = br.attack!;
    const speed = br.phase >= 2 && br.def.id === 'sackmeister' ? 1.15 : 1;
    br.at += dt * speed;
    const steps: Step[] = (br as any).steps;
    while (br.stepIdx < steps.length && steps[br.stepIdx].t <= br.at) {
      this.applyStep(e, t, steps[br.stepIdx]);
      br.stepIdx++;
    }
    if (br.at >= a.dur) {
      br.attack = null;
      br.idleT = br.def.idle[Math.min(br.phase, br.def.idle.length - 1)] * this.rng.range(0.8, 1.3);
      br.invuln = false;
    }
  }

  private applyStep(e: Enemy, t: PState, s: Step) {
    const br = e.boss!;
    const def = br.def;
    switch (s.k) {
      case 'anim':
        e.anim = s.name;
        break;
      case 'face':
        e.r = Math.atan2(t.x - e.x, t.z - e.z);
        break;
      case 'track':
        br.trackUntil = this.time + (s.dur || 0);
        break;
      case 'dash':
        br.dash = { vx: Math.sin(e.r) * s.speed, vz: Math.cos(e.r) * s.speed, until: this.time + s.dur };
        break;
      case 'mark':
        br.mark = { x: t.x, z: t.z };
        break;
      case 'leap':
        br.leap = { fx: e.x, fz: e.z, tx: br.mark.x, tz: br.mark.z, t0: this.time, dur: s.dur };
        e.r = Math.atan2(br.mark.x - e.x, br.mark.z - e.z);
        break;
      case 'hz':
        this.spawnBossHazard(e, t, s as unknown as HzSpec);
        break;
      case 'proj': {
        const base = Math.atan2(t.x - e.x, t.z - e.z) + (s.rot || 0);
        const n = s.n || 1;
        for (let i = 0; i < n; i++) {
          let ang = base;
          if (s.radial) ang = base + (i / n) * Math.PI * 2;
          else if (n > 1) ang = base - s.spread / 2 + (s.spread * i) / (n - 1);
          this.spawnProj({ kind: s.kind || 'bog', x: e.x, y: e.y + def.size * 0.8, z: e.z, vx: Math.sin(ang) * s.speed, vy: 0, vz: Math.cos(ang) * s.speed, dmg: s.dmg * def.dmgMul, team: 'enemy', owner: '', src: e.id, life: 4, homing: s.homing || 0, pierce: false, grav: 0, crit: false });
        }
        break;
      }
      case 'summon':
        for (let i = 0; i < s.n; i++) {
          const a = this.rng.next() * Math.PI * 2;
          const m = this.spawnEnemy(s.enemy, e.x + Math.cos(a) * 4, e.z + Math.sin(a) * 4, { owner: e.id, dungeon: br.spot.dungeon, lvl: 1.4 + br.spot.dungeon * 0.5 });
          m.target = t.id;
          m.state = 'chase';
          this.emit({ e: 'fx', k: 'summon', x: m.x, y: m.y, z: m.z });
        }
        break;
      case 'tp': {
        let tx = e.x;
        let tz = e.z;
        if (s.to === 'mark') {
          tx = br.mark.x;
          tz = br.mark.z;
        } else if (s.to === 'away') {
          const a = this.rng.next() * Math.PI * 2;
          tx = t.x + Math.cos(a) * 11;
          tz = t.z + Math.sin(a) * 11;
        }
        this.emit({ e: 'fx', k: 'tp', x: e.x, y: e.y, z: e.z });
        e.x = tx;
        e.z = tz;
        this.clampToBossArea(e);
        e.y = this.bossGround(e);
        this.emit({ e: 'fx', k: 'tp', x: e.x, y: e.y, z: e.z });
        break;
      }
      case 'pull':
        this.emit({ e: 'pull', x: e.x, z: e.z, s: s.s, until: this.time + s.dur, dur: s.dur, zone: 'arena' });
        break;
      case 'arena':
        this.arenaEvent(s.ev, e);
        break;
      case 'grab': {
        if (br.grab) break;
        for (const p of this.players.values()) {
          if (p.state !== 0 || !this.inBossArea(br, p)) continue;
          const dx = p.x - e.x;
          const dz = p.z - e.z;
          const d = Math.hypot(dx, dz);
          // gleiche Reichweite wie die angezeigte Bodenmarkierung (fair lesbar)
          if (d > s.range + 0.4) continue;
          if (d > 1 && Math.abs(angleDiff(e.r, Math.atan2(dx, dz))) > s.arc + 0.05) continue;
          if (this.time - p.lastIframe < 0.16) continue;
          br.grab = { pid: p.id, until: this.time + s.dur, hits: 0, tick: this.time + 0.3 };
          this.emit({ e: 'grab', id: p.id, eid: e.id, dur: s.dur });
          this.emit({ e: 'say', name: def.name, text: 'Hab dich.' });
          this.msg(`${p.name} wurde gepackt! Verbündete: Schlagt den Sackmeister!`, 'warn');
          break;
        }
        break;
      }
      case 'say':
        this.emit({ e: 'say', name: def.name, text: s.text });
        break;
      case 'knots':
        this.spawnKnots(e);
        break;
      case 'invuln':
        br.invuln = !!s.on;
        break;
      case 'snd':
        this.emit({ e: 'snd', s: s.s, x: e.x, y: e.y, z: e.z });
        break;
    }
  }

  private spawnKnots(e: Enemy) {
    const br = e.boss!;
    br.shield = true;
    br.knotsSpawned = true;
    br.knotRespawnAt = 0;
    for (const o of this.enemies.values()) if (o.def.arch === 'knot') this.enemies.delete(o.id);
    const base = this.rng.next() * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = base + (i / 3) * Math.PI * 2;
      const k = this.spawnEnemy('knot', ARENA.x + Math.cos(a) * 26, ARENA.z + Math.sin(a) * 26, { owner: e.id, lvl: 1 });
      const n = Math.max(1, this.players.size);
      k.hp = k.maxHp = 420 * (1 + 0.5 * (n - 1));
      k.arena = true;
    }
    this.msg('Der Sackmeister schnürt sich mit drei KNOTEN zu! Zerstört sie!', 'boss');
    this.emit({ e: 'say', name: br.def.name, text: 'Zugeschnürt. Viel Glück.' });
  }

  private arenaEvent(ev: string, e: Enemy) {
    const w = this.world;
    this.arenaState.add(ev);
    if (ev === 'crumble') {
      for (let k = 0; k < 8; k += 2) w.dynOpen.add(`pillar_${k}`);
      this.emit({ e: 'dyn', key: 'pillars', open: true });
    }
    if (ev === 'collapse') {
      const gone: number[] = [];
      w.arenaTiles.forEach((t, i) => {
        if (t.ring === 2 && this.rng.chance(0.55)) {
          w.tileGone.add(i);
          gone.push(i);
        }
      });
      for (let k = 1; k < 8; k += 2) w.dynOpen.add(`pillar_${k}`);
      this.emit({ e: 'tiles', ids: gone });
    }
    this.emit({ e: 'arena', ev, boss: e.boss?.def.id });
  }

  private spawnBossHazard(e: Enemy, t: PState, s: HzSpec) {
    const br = e.boss!;
    const base = {
      shape: s.shape,
      r: s.r ?? 3,
      r2: s.r2 ?? 0,
      a: s.a ?? 0.6,
      w: s.w ?? 2,
      dmg: s.dmg * br.def.dmgMul,
      kb: s.kb ?? 0,
      ub: !!s.ub,
      parry: !!s.parry,
      fx: s.fx ?? '',
      eff: s.eff ?? '',
      src: e.id,
    };
    const rot = e.r + (s.rot ?? 0);
    const mk = (x: number, z: number, delay: number, r = rot) => {
      let cx = x;
      let cz = z;
      if (s.shape === 'line' || s.off) {
        cx += Math.sin(r) * (s.off ?? 0);
        cz += Math.cos(r) * (s.off ?? 0);
      }
      this.spawnHazard({ ...base, x: cx, z: cz, y: this.hazardY(cx, cz, e.y), rot: r, delay });
    };
    switch (s.at) {
      case 'self':
      case 'front':
        mk(e.x, e.z, s.delay);
        break;
      case 'target':
        mk(t.x, t.z, s.delay);
        break;
      case 'mark':
        mk(br.mark.x, br.mark.z, s.delay);
        break;
      case 'all':
        for (const p of this.players.values()) if (p.state === 0 && this.inBossArea(br, p)) mk(p.x, p.z, s.delay);
        break;
      case 'rand':
      case 'around': {
        const n = s.n ?? 5;
        const cx = s.at === 'rand' ? e.x : t.x;
        const cz = s.at === 'rand' ? e.z : t.z;
        for (let i = 0; i < n; i++) {
          let x = cx;
          let z = cz;
          if (i > 0 || s.at === 'rand') {
            const a = this.rng.next() * Math.PI * 2;
            const r = Math.sqrt(this.rng.next()) * (s.spread ?? 8);
            x += Math.cos(a) * r;
            z += Math.sin(a) * r;
          }
          mk(x, z, s.delay + i * (s.gap ?? 0));
        }
        break;
      }
    }
  }
  private hazardY(x: number, z: number, fallback: number): number {
    const g = this.world.groundAt(x, z);
    return g < -500 ? fallback : g;
  }

  spawnHazard(h: { shape: HazardEnt['shape']; x: number; z: number; y: number; rot: number; r: number; r2: number; a: number; w: number; delay: number; dmg: number; kb: number; ub: boolean; parry: boolean; fx: string; eff: string; src: number }, team = 'enemy') {
    const hz: Hazard = { id: this.nextId++, shape: h.shape, x: h.x, y: h.y, z: h.z, rot: h.rot, r: h.r, r2: h.r2, a: h.a, w: h.w, born: this.time, fire: this.time + h.delay, fx: h.fx, team, dmg: h.dmg, kb: h.kb, ub: h.ub, parry: h.parry, eff: h.eff, src: h.src, done: false };
    this.hazards.set(hz.id, hz);
    this.emit({ e: 'hz', h: this.hazardEnt(hz) });
    return hz;
  }
  private hazardEnt(h: Hazard): HazardEnt {
    return { id: h.id, shape: h.shape, x: h.x, y: h.y, z: h.z, rot: h.rot, r: h.r, r2: h.r2, a: h.a, w: h.w, born: h.born, fire: h.fire, fx: h.fx, team: h.team };
  }
  hazardContains(h: Hazard | HazardEnt, x: number, z: number, pad = 0.4): boolean {
    const dx = x - h.x;
    const dz = z - h.z;
    const d = Math.hypot(dx, dz);
    switch (h.shape) {
      case 'circle':
        return d < h.r + pad;
      case 'ring':
        return d < h.r + pad && d > h.r2 - pad;
      case 'cone': {
        if (d > h.r + pad) return false;
        if (d < 1) return true;
        return Math.abs(angleDiff(h.rot, Math.atan2(dx, dz))) < h.a + 0.05;
      }
      case 'line': {
        const fx = Math.sin(h.rot);
        const fz = Math.cos(h.rot);
        const along = dx * fx + dz * fz;
        const side = dx * fz - dz * fx;
        return Math.abs(along) < h.r / 2 + pad && Math.abs(side) < h.w / 2 + pad;
      }
    }
    return false;
  }

  private tickHazards() {
    for (const h of this.hazards.values()) {
      if (this.time < h.fire) continue;
      if (!h.done) {
        h.done = true;
        this.emit({ e: 'hzFire', id: h.id, fx: h.fx, x: h.x, y: h.y, z: h.z, r: h.r });
        const src = h.src >= 0 ? this.enemies.get(h.src) : undefined;
        for (const p of this.players.values()) {
          if (p.state !== 0) continue;
          if (Math.abs(p.y - h.y) > 4.5) continue;
          if (!this.hazardContains(h, p.x, p.z)) continue;
          const sx = h.shape === 'circle' || h.shape === 'ring' ? h.x : src ? src.x : h.x;
          const sz = h.shape === 'circle' || h.shape === 'ring' ? h.z : src ? src.z : h.z;
          this.hurtPlayer(p, h.dmg, { ub: h.ub, parry: h.parry, src: h.src, sx, sz, kb: h.kb, eff: h.eff });
        }
      }
      if (this.time > h.fire + 0.5) this.hazards.delete(h.id);
    }
  }

  // ======================= Projektile =======================
  spawnProj(p: Omit<Proj, 'id' | 'hit'>) {
    const pr: Proj = { ...p, id: this.nextId++, hit: new Set() };
    this.projs.set(pr.id, pr);
    return pr;
  }
  private tickProjs(dt: number) {
    for (const pr of this.projs.values()) {
      pr.life -= dt;
      if (pr.homing > 0) {
        let tx = 0;
        let tz = 0;
        let best = 1e9;
        if (pr.team === 'player') {
          for (const e of this.enemies.values()) {
            if (e.state === 'dead' || pr.hit.has(e.id)) continue;
            const d = Math.hypot(e.x - pr.x, e.z - pr.z);
            if (d < 25 && d < best) {
              best = d;
              tx = e.x;
              tz = e.z;
            }
          }
        } else {
          for (const p of this.players.values()) {
            if (p.state !== 0) continue;
            const d = Math.hypot(p.x - pr.x, p.z - pr.z);
            if (d < best) {
              best = d;
              tx = p.x;
              tz = p.z;
            }
          }
        }
        if (best < 1e8) {
          const sp = Math.hypot(pr.vx, pr.vz);
          const cur = Math.atan2(pr.vx, pr.vz);
          const want = Math.atan2(tx - pr.x, tz - pr.z);
          const na = cur + clamp(angleDiff(cur, want), -pr.homing * dt, pr.homing * dt);
          pr.vx = Math.sin(na) * sp;
          pr.vz = Math.cos(na) * sp;
        }
      }
      pr.vy -= pr.grav * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      const g = this.world.groundAt(pr.x, pr.z);
      let dead = pr.life <= 0 || (g > -500 && pr.y < g);
      if (!dead) {
        const q = { x: pr.x, z: pr.z };
        if (this.world.collide(q, 0.1)) dead = true;
      }
      if (!dead && pr.team === 'player') {
        for (const e of this.enemies.values()) {
          if (e.state === 'dead' || pr.hit.has(e.id)) continue;
          const size = e.boss ? e.boss.def.size * 0.7 : e.def.size * e.scale * 0.7;
          const h = e.boss ? e.boss.def.size * 1.8 : e.def.size * e.scale * 1.8;
          if (Math.hypot(e.x - pr.x, e.z - pr.z) < size + 0.5 && pr.y > e.y - 0.5 && pr.y < e.y + h + 0.5) {
            pr.hit.add(e.id);
            const p = this.players.get(pr.owner) ?? null;
            this.damageEnemy(e, pr.dmg, 10, p, pr.crit, pr.kind === 'bolt' ? 'magic' : 'ranged');
            if (!pr.pierce) {
              dead = true;
              break;
            }
          }
        }
      } else if (!dead) {
        for (const p of this.players.values()) {
          if (p.state !== 0) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) < 0.9 && pr.y > p.y - 0.3 && pr.y < p.y + 2.3) {
            this.hurtPlayer(p, pr.dmg, { ub: false, parry: false, src: pr.src, sx: pr.x - pr.vx, sz: pr.z - pr.vz, kb: 3, eff: pr.kind === 'poison' ? 'poison' : '' });
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        this.projs.delete(pr.id);
        this.emit({ e: 'projEnd', id: pr.id, k: pr.kind, x: pr.x, y: pr.y, z: pr.z });
      }
    }
  }

  // ======================= Gegner-KI =======================
  private tickEnemies(dt: number) {
    const list = [...this.enemies.values()];
    for (const e of list) {
      if (e.state === 'dead') {
        if (this.time - e.deadAt > (e.boss ? 9 : 1.6)) this.enemies.delete(e.id);
        continue;
      }
      if (e.boss) {
        this.tickBoss(e, dt);
        continue;
      }
      if (e.def.arch === 'knot') continue;
      this.tickEnemy(e, dt);
    }
    // Abstand zwischen Gegnern
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.state === 'dead' || a.def.arch === 'knot') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.state === 'dead' || b.def.arch === 'knot') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = (a.boss ? a.boss.def.size * 0.5 : a.def.size * a.scale * 0.5) + (b.boss ? b.boss.def.size * 0.5 : b.def.size * b.scale * 0.5);
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-4) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          if (!a.boss) {
            a.x -= (dx / d) * push;
            a.z -= (dz / d) * push;
          }
          if (!b.boss) {
            b.x += (dx / d) * push;
            b.z += (dz / d) * push;
          }
        }
      }
    }
  }

  private nearestPlayer(e: Enemy, maxD: number): PState | null {
    let best: PState | null = null;
    let bd = maxD;
    for (const p of this.players.values()) {
      if (p.state !== 0) continue;
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d < bd && Math.abs(p.y - e.y) < 12) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  private moveEnemy(e: Enemy, dirX: number, dirZ: number, speed: number, dt: number) {
    const l = Math.hypot(dirX, dirZ);
    if (l < 1e-4) return;
    const slow = e.slowUntil > this.time ? 0.5 : 1;
    const nx = e.x + (dirX / l) * speed * slow * dt;
    const nz = e.z + (dirZ / l) * speed * slow * dt;
    const g = this.world.groundAt(nx, nz);
    if (e.dungeon < 0 && !e.arena && (g < -0.5 || (e.def.arch !== 'animal' && this.world.isLava(nx, nz) && e.def.biome !== BIOME.VOLCANO))) return;
    if (g < -500) return;
    e.x = nx;
    e.z = nz;
    this.world.collide(e, e.def.size * e.scale * 0.45);
    e.y = this.world.groundAt(e.x, e.z);
    e.r += clamp(angleDiff(e.r, Math.atan2(dirX, dirZ)), -dt * 8, dt * 8);
  }

  private tickEnemy(e: Enemy, dt: number) {
    const def = e.def;
    e.cd -= dt;
    e.timer -= dt;
    // Fallen der Spieler
    for (const b of this.buildings.values()) {
      if (b.type !== 'spikes') continue;
      if (Math.hypot(b.x - e.x, b.z - e.z) < 1.3 + def.size * 0.3) {
        e.slowUntil = this.time + 0.5;
        if (b.cd <= this.time) {
          b.cd = this.time + 0.5;
          this.damageEnemy(e, 12 + this.day * 2, 5, null, false, 'trap');
          if (e.state === 'dead') return;
        }
      }
    }
    if (def.arch === 'animal') {
      const p = this.nearestPlayer(e, 10);
      if (e.state === 'flee' && e.timer > 0) {
        const t = p ?? this.nearestPlayer(e, 40);
        if (t) this.moveEnemy(e, e.x - t.x, e.z - t.z, def.speed, dt);
        e.anim = 'run';
        return;
      }
      if (p && Math.hypot(p.x - e.x, p.z - e.z) < 6) {
        e.state = 'flee';
        e.timer = 3;
        return;
      }
      this.wander(e, dt);
      return;
    }
    const t = e.target ? this.players.get(e.target) : null;
    let target: PState | null = t && t.state === 0 && Math.hypot(t.x - e.x, t.z - e.z) < def.detect * 1.8 ? t : null;
    if (!target) {
      target = this.nearestPlayer(e, def.detect * (this.night ? 1.3 : 1));
      e.target = target?.id ?? null;
    }
    if (def.arch === 'ghost' && this.nearFire(e.x, e.z, 13)) {
      const away = this.buildingsNearestFire(e);
      if (away) this.moveEnemy(e, e.x - away.x, e.z - away.z, def.speed, dt);
      e.state = 'chase';
      return;
    }
    if (e.dungeon >= 0 && target && this.world.zoneAt(target.x, target.z).kind !== 'dungeon') target = null;

    switch (e.state) {
      case 'stagger':
        e.anim = 'stagger';
        if (e.timer <= 0) e.state = 'chase';
        return;
      case 'windup': {
        e.anim = 'windup';
        if (target) e.r += clamp(angleDiff(e.r, Math.atan2(target.x - e.x, target.z - e.z)), -dt * 2.2, dt * 2.2);
        if (e.timer <= 0) {
          this.enemyStrike(e, target);
          e.state = 'recover';
          e.timer = def.recover;
          e.cd = def.cooldown * this.rng.range(0.8, 1.3);
        }
        return;
      }
      case 'recover':
        e.anim = 'recover';
        if (e.timer <= 0) {
          e.state = def.arch === 'assassin' ? 'retreat' : 'chase';
          e.timer = 1.0;
        }
        return;
      case 'retreat':
        e.anim = 'run';
        if (target) this.moveEnemy(e, e.x - target.x, e.z - target.z, e.speed, dt);
        if (e.timer <= 0) {
          e.state = 'strafe';
          e.timer = this.rng.range(0.6, 1.4);
        }
        return;
      case 'strafe':
        e.anim = 'run';
        if (target) {
          const dx = target.x - e.x;
          const dz = target.z - e.z;
          this.moveEnemy(e, dz * e.strafeDir, -dx * e.strafeDir, e.speed * 0.7, dt);
          e.r = Math.atan2(dx, dz);
        }
        if (e.timer <= 0) e.state = 'chase';
        return;
    }
    if (!target) {
      e.state = 'idle';
      // Zurück nach Hause in Dungeons
      if (e.dungeon >= 0 && Math.hypot(e.home.x - e.x, e.home.z - e.z) > 3) {
        this.moveEnemy(e, e.home.x - e.x, e.home.z - e.z, e.speed * 0.6, dt);
        e.anim = 'walk';
      } else this.wander(e, dt);
      return;
    }
    e.state = 'chase';
    const dx = target.x - e.x;
    const dz = target.z - e.z;
    const d = Math.hypot(dx, dz);
    const ranged = def.arch === 'archer' || def.arch === 'caster';
    if (ranged) {
      if (d < 7) {
        this.moveEnemy(e, -dx, -dz, e.speed * 0.9, dt);
        e.anim = 'run';
      } else if (d > def.range * 0.85) {
        this.moveEnemy(e, dx, dz, e.speed, dt);
        e.anim = 'run';
      } else {
        e.r += clamp(angleDiff(e.r, Math.atan2(dx, dz)), -dt * 6, dt * 6);
        e.anim = 'idle';
        if (e.cd <= 0 && !(e.dungeon >= 0 && this.world.lineBlocked(e.x, e.z, target.x, target.z))) this.beginWindup(e, target);
      }
      return;
    }
    const reach = def.range + def.size * e.scale * 0.3;
    if (d > reach * 0.9) {
      this.moveEnemy(e, dx, dz, e.speed * (def.arch === 'brute' ? 1 : 1), dt);
      e.anim = 'run';
    } else {
      e.r += clamp(angleDiff(e.r, Math.atan2(dx, dz)), -dt * 6, dt * 6);
      e.anim = 'idle';
      if (e.cd <= 0) this.beginWindup(e, target);
    }
  }
  private buildingsNearestFire(e: Enemy) {
    let best: Building | null = null;
    let bd = 1e9;
    for (const b of this.buildings.values()) {
      if (b.type !== 'campfire' && b.type !== 'torch') continue;
      const d = Math.hypot(b.x - e.x, b.z - e.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private wander(e: Enemy, dt: number) {
    if (!e.wander || Math.hypot(e.wander.x - e.x, e.wander.z - e.z) < 1.5 || this.rng.chance(dt * 0.1)) {
      if (this.rng.chance(0.5)) {
        e.wander = null;
        e.anim = 'idle';
        return;
      }
      const a = this.rng.next() * Math.PI * 2;
      e.wander = { x: e.home.x + Math.cos(a) * 10, z: e.home.z + Math.sin(a) * 10 };
    }
    if (e.wander) {
      this.moveEnemy(e, e.wander.x - e.x, e.wander.z - e.z, e.speed * 0.35, dt);
      e.anim = 'walk';
    }
  }

  private beginWindup(e: Enemy, t: PState) {
    const def = e.def;
    e.state = 'windup';
    e.timer = def.windup * (e.elite ? 0.85 : 1);
    e.atkKind = 0;
    e.r = Math.atan2(t.x - e.x, t.z - e.z);
    const hzBase = { rot: 0, r2: 0, a: 0, w: 0, kb: 6, parry: false, fx: '', eff: '', src: e.id };
    if (def.arch === 'brute' && this.rng.chance(0.4)) {
      e.atkKind = 1;
      this.spawnHazard({ ...hzBase, shape: 'circle', x: e.x, z: e.z, y: e.y, r: 3.6 * e.scale, delay: e.timer, dmg: e.dmg * 1.2, kb: 10, ub: true, fx: 'dust' });
    } else if (def.arch === 'caster') {
      e.atkKind = 1;
      const eff = def.biome === BIOME.SNOW ? 'freeze' : def.biome === BIOME.SWAMP ? 'poison' : def.biome === BIOME.VOLCANO ? 'burn' : '';
      this.spawnHazard({ ...hzBase, shape: 'circle', x: t.x, z: t.z, y: t.y, r: 2.8, delay: e.timer + 0.5, dmg: e.dmg, ub: true, fx: def.biome === BIOME.VOLCANO ? 'fire' : 'magic', eff });
      if (def.miniboss) {
        for (let i = 0; i < 3; i++) {
          const a = this.rng.next() * Math.PI * 2;
          this.spawnHazard({ ...hzBase, shape: 'circle', x: t.x + Math.cos(a) * 5, z: t.z + Math.sin(a) * 5, y: t.y, r: 2.5, delay: e.timer + 0.9, dmg: e.dmg, ub: true, fx: 'magic', eff });
        }
      }
    } else if (def.miniboss && this.rng.chance(0.35)) {
      e.atkKind = 1;
      this.spawnHazard({ ...hzBase, shape: 'ring', x: e.x, z: e.z, y: e.y, r: 9, r2: 3, delay: e.timer + 0.3, dmg: e.dmg, ub: true, fx: 'shock' });
    }
  }

  private enemyStrike(e: Enemy, t: PState | null) {
    const def = e.def;
    if (e.atkKind === 1) return; // Gefahrenzone erledigt den Rest
    if (def.arch === 'archer') {
      if (!t) return;
      const dx = t.x - e.x;
      const dz = t.z - e.z;
      const d = Math.hypot(dx, dz);
      const sp = def.projSpeed ?? 24;
      const tt = d / sp;
      const ty = t.y + 1.2 - (e.y + 1.4);
      const vy = ty / tt + 0.5 * 4 * tt;
      this.spawnProj({ kind: 'enemyArrow', x: e.x, y: e.y + 1.4, z: e.z, vx: (dx / d) * sp, vy, vz: (dz / d) * sp, dmg: e.dmg, team: 'enemy', owner: '', src: e.id, life: 3, homing: 0, pierce: false, grav: 4, crit: false });
      this.emit({ e: 'snd', s: 'bow', x: e.x, y: e.y, z: e.z });
      return;
    }
    // Nahkampf
    const reach = def.range + def.size * e.scale * 0.3 + 0.6;
    if (def.arch === 'assassin' || def.arch === 'ghost') {
      // Ausfallschritt nach vorne
      e.x += Math.sin(e.r) * 1.6;
      e.z += Math.cos(e.r) * 1.6;
      this.world.collide(e, def.size * 0.45);
    }
    this.emit({ e: 'snd', s: 'swing', x: e.x, y: e.y, z: e.z });
    for (const p of this.players.values()) {
      if (p.state !== 0) continue;
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(p.y - e.y) > 3) continue;
      if (Math.abs(angleDiff(e.r, Math.atan2(dx, dz))) > 0.95) continue;
      this.hurtPlayer(p, e.dmg, { ub: false, parry: true, src: e.id, sx: e.x, sz: e.z, kb: def.arch === 'brute' ? 9 : 4, eff: '' });
    }
  }

  // ======================= Loot =======================
  spawnDrop(item: string, n: number, x: number, y: number, z: number, owner: string | null) {
    const d: Drop = { id: this.nextId++, item, n, x, y, z, born: this.time, owner };
    this.drops.set(d.id, d);
    this.emit({ e: 'drop+', d: { id: d.id, item, n, x, y, z } });
  }
  private tickDrops() {
    for (const d of this.drops.values()) {
      if (this.time - d.born > 300) {
        this.drops.delete(d.id);
        this.emit({ e: 'drop-', id: d.id });
        continue;
      }
      if (this.time - d.born < 0.6) continue;
      for (const p of this.players.values()) {
        if (p.state !== 0) continue;
        if (d.owner && d.owner !== p.id && this.time - d.born < 8) continue;
        if (Math.hypot(p.x - d.x, p.z - d.z) < 2.4 && Math.abs(p.y - d.y) < 3) {
          this.drops.delete(d.id);
          this.giveItem(p, d.item, d.n);
          this.emit({ e: 'drop-', id: d.id, by: p.id });
          this.emit({ e: 'snd', s: 'pickup', x: d.x, y: d.y, z: d.z, to: p.id });
          break;
        }
      }
    }
  }

  lootTable(tier: number, rich: boolean, rolls: number): Stack[] {
    const out: Stack[] = [];
    const mats: string[][] = [
      ['wood', 'stone', 'flint', 'fiber'],
      ['stone', 'coal', 'iron_ore', 'hide'],
      ['iron_bar', 'coal', 'hide', 'iron_ore'],
      ['steel_bar', 'iron_bar', 'frost_crystal', 'amber'],
      ['frost_crystal', 'amber', 'steel_bar', 'bog_resin'],
      ['arcanite', 'bog_resin', 'star_shard', 'obsidian'],
      ['obsidian', 'ember_core', 'arcanite', 'fold_ore'],
      ['fold_steel', 'soul_thread', 'ember_core', 'fold_ore'],
    ];
    const t = clamp(tier, 0, 7);
    for (let i = 0; i < rolls + (rich ? 2 : 0); i++) out.push({ id: this.rng.pick(mats[t]), n: this.rng.int(2, 5 + t) });
    out.push({ id: this.rng.pick(['cooked_meat', 'berries', 'stew', 'potion_heal']), n: this.rng.int(1, 3) });
    if (this.rng.chance(0.5)) out.push({ id: 'arrow', n: this.rng.int(6, 15) });
    if (rich || this.rng.chance(0.3)) {
      const et = clamp(t - (rich ? 0 : 1), 0, 6);
      const kinds = ['sword', 'axe', 'greatsword', 'spear', 'dagger', 'bow', 'staff', 'pickaxe', 'head', 'chest', 'legs'];
      out.push({ id: `${this.rng.pick(kinds)}_${et}`, n: 1 });
    }
    return out;
  }
  giveCoins(p: PState, n: number) {
    const add = Math.round(n * this.statsOf(p).coinMul);
    p.coins += add;
    p.dirty = true;
    this.emit({ e: 'coins', to: p.id, n: add });
  }

  private openChest(c: Chest, p: PState) {
    const price = chestPrice(c.rich, this.day);
    if (p.coins < price) {
      this.msg(`Diese Truhe kostet ${price} Gold (du hast ${p.coins}).`, 'warn', p.id);
      return;
    }
    p.coins -= price;
    const pu = rollPowerup(() => this.rng.next(), c.rich);
    p.pu[pu.id] = (p.pu[pu.id] || 0) + 1;
    p.dirty = true;
    this.emit({ e: 'pu', to: p.id, id: pu.id, n: p.pu[pu.id] });
    this.chestsOpened.add(c.id);
    for (const it of this.lootTable(c.tier, c.rich, c.rich ? 3 : 2)) this.giveItem(p, it.id, it.n);
    this.addXp(p, 10 + c.tier * 6);
    this.emit({ e: 'chest', id: c.id });
    this.emit({ e: 'snd', s: 'chest', x: c.x, y: c.y, z: c.z });
  }

  // ======================= Boss besiegt =======================
  private bossDefeated(e: Enemy) {
    const br = e.boss!;
    const def = br.def;
    br.dead = true;
    br.grab = null;
    this.bossesDefeated.add(def.id);
    this.stats.bossesKilled++;
    for (const o of this.enemies.values()) if (o.owner === e.id && o.state !== 'dead') this.killEnemy(o, null);
    this.emit({ e: 'boss', k: 'dead', id: e.id, boss: def.id, name: def.name });
    this.msg(`${def.name} wurde besiegt!`, 'boss');
    for (const p of this.players.values()) {
      if (!this.inBossArea(br, p) && Math.hypot(p.x - e.x, p.z - e.z) > 80) continue;
      this.addXp(p, def.xp);
      this.giveCoins(p, def.id === 'sackmeister' ? 500 : 150);
      for (const d of def.drops) this.giveItem(p, d.id, this.rng.int(d.min, d.max));
      if (def.trophy) this.giveItem(p, def.trophy, 1);
    }
    if (def.trophy) this.msg(`Ein Knoten des Urbeutels löst sich: ${ITEMS[def.trophy].name}. Bringt ihn zum Sacktor im Faltenland.`, 'event');
    if (def.id === 'sackmeister') {
      this.victory = true;
      this.emit({ e: 'victory', day: this.day, time: this.time - this.stats.startTime, kills: this.stats.enemiesKilled, players: [...this.players.values()].map((p) => ({ name: p.name, kills: p.kills, deaths: p.deaths, dmg: Math.round(p.dmgDealt) })) });
    }
  }

  // ======================= Welt-Events =======================
  private tickWorldEvents() {
    const night = this.night;
    if (night && !this.lastNight) {
      // Beginn der Nacht
      const roll = this.rng.next();
      const day = this.day;
      if (day >= 2 && roll < 0.2) this.setEvent('blutmond', 'BLUTMOND', 'Die Nacht färbt sich rot. Doppelt so viele Gegner, mehr Elite.');
      else if (roll < 0.42) this.setEvent('sternschnuppe', 'Sternschnuppennacht', 'Sterne fallen. Wo sie einschlagen, liegt Sternmetall.');
      else if (roll < 0.6) this.setEvent('nebel', 'Nebelnacht', 'Dichter Nebel verschluckt die Insel.');
      else if (roll < 0.85 || day % 2 === 0) {
        this.setEvent('fluestern', 'Sackflüstern', 'Ein riesiges Gesicht erscheint am Himmel...');
        this.emit({ e: 'whisper', text: this.rng.pick(SIGN_LINES) });
      } else this.setEvent('', 'Eine ruhige Nacht', 'Die Nachtmahre kommen trotzdem.');
      this.msg('Die Nacht bricht herein. Nachtmahre erwachen.', 'warn');
    } else if (!night && this.lastNight) {
      const roll = this.rng.next();
      if (roll < 0.25) this.setEvent('goldrausch', 'Goldrausch', 'Heute liefern alle Ressourcen doppelten Ertrag!');
      else if (roll < 0.5 && this.day >= 2) {
        this.setEvent('wanderelite', 'Wandernde Elite', 'Ein mächtiger Gegner streift über die Insel.');
        const ps = [...this.players.values()].filter((p) => p.state === 0 && this.world.zoneAt(p.x, p.z).kind === 'island');
        if (ps.length) {
          const p = this.rng.pick(ps);
          const pt = this.world.randomLandPoint(this.rng, p.x, p.z, 50, 70);
          if (pt) {
            const mb = MINIBOSSES[this.world.biomeAt(pt.x, pt.z)];
            this.spawnEnemy(mb.id, pt.x, pt.z);
            this.msg(`${mb.name} ist erschienen!`, 'boss');
          }
        }
      } else this.setEvent('', `Tag ${this.day}`, 'Die Sonne geht auf. Die Gegner werden stärker.');
    }
    this.lastNight = night;
    // Sternschnuppen
    if (this.worldEvent === 'sternschnuppe' && night && this.rng.chance(0.012)) {
      const ps = [...this.players.values()].filter((p) => p.state === 0 && this.world.zoneAt(p.x, p.z).kind === 'island');
      if (ps.length) {
        const p = this.rng.pick(ps);
        const pt = this.world.randomLandPoint(this.rng, p.x, p.z, 10, 40);
        if (pt) {
          this.spawnHazard({ shape: 'circle', x: pt.x, z: pt.z, y: pt.y, rot: 0, r: 5, r2: 0, a: 0, w: 0, delay: 3, dmg: 45, kb: 14, ub: true, parry: false, fx: 'meteor', eff: 'burn', src: -1 });
          (this as any).pendingMeteors = [...((this as any).pendingMeteors ?? []), { x: pt.x, y: pt.y, z: pt.z, t: this.time + 3 }];
        }
      }
    }
    const pm: { x: number; y: number; z: number; t: number }[] = (this as any).pendingMeteors ?? [];
    if (pm.length) {
      const keep = [];
      for (const m of pm) {
        if (this.time >= m.t) {
          this.spawnDrop('star_shard', this.rng.int(2, 4), m.x, m.y + 0.5, m.z, null);
          if (this.rng.chance(0.6)) this.spawnDrop('arcanite', this.rng.int(1, 3), m.x + 1, m.y + 0.5, m.z, null);
        } else keep.push(m);
      }
      (this as any).pendingMeteors = keep;
    }
  }
  private setEvent(id: string, name: string, desc: string) {
    this.worldEvent = id;
    this.emit({ e: 'world', id, name, desc });
  }

  // ======================= Umwelt & Überleben =======================
  private tickSurvival(dt: number) {
    for (const p of this.players.values()) {
      if (p.state === 1) {
        if (this.time > p.downedUntil) this.killPlayer(p);
        continue;
      }
      if (p.state !== 0) continue;
      const st = this.statsOf(p);
      const zone = this.world.zoneAt(p.x, p.z);
      const biome = zone.kind === 'island' ? this.world.biomeAt(p.x, p.z) : -1;
      const nearFire = this.nearFire(p.x, p.z, 8);
      p.cold = biome === BIOME.SNOW && !st.warm && !nearFire && p.y > 6;
      p.hunger = Math.max(0, p.hunger - dt * 0.19 * st.hungerMul * (p.cold ? 2 : 1));
      let regen = 0;
      if (p.hunger > 25) regen += 0.55 * st.regenMul;
      if ((p.buffs.get('regen') ?? 0) > this.time) regen += 2.2;
      if (nearFire) regen += 0.6;
      if (regen > 0 && p.hp < st.maxHp) p.hp = Math.min(st.maxHp, p.hp + regen * dt);
      p.envT -= dt;
      if (p.envT <= 0) {
        p.envT = 1;
        let env = 0;
        let eff = '';
        if (p.hunger <= 0) env += 1.5;
        if (p.cold && this.night) env += 1.5;
        if (biome === BIOME.SWAMP && p.y < 0.35) {
          env += 3;
          eff = 'poison';
        }
        if (biome === BIOME.VOLCANO && this.world.isLava(p.x, p.z) && p.y < this.world.rawHeight(p.x, p.z) + 1.2) {
          env += 16;
          eff = 'burn';
          p.dots.burn = this.time + 3;
        }
        if (zone.kind === 'dungeon') {
          for (const z of this.world.dungeons[zone.id].zones) if (z.kind === 'poison' && Math.hypot(p.x - z.x, p.z - z.z) < z.r) {
            env += 5;
            eff = 'poison';
          }
        }
        if (p.dots.poison > this.time) env += 3;
        if (p.dots.burn > this.time) env += 4;
        if (env > 0) {
          p.hp -= env;
          this.emit({ e: 'hitP', id: p.id, dmg: Math.round(env), kbx: 0, kbz: 0, env: true, eff });
          if (p.hp <= 0) this.playerDown(p);
        }
      }
      // Buffs aufräumen
      for (const [b, u] of p.buffs) if (u < this.time) {
        p.buffs.delete(b);
        p.dirty = true;
      }
      if (p.hp > st.maxHp) p.hp = st.maxHp;
    }
  }

  private tickRifts(dt: number) {
    this.riftT -= dt;
    if (this.riftT > 0) return;
    this.riftT = 5;
    for (const p of this.players.values()) {
      if (p.state !== 0) continue;
      if (this.world.zoneAt(p.x, p.z).kind !== 'island' || this.world.biomeAt(p.x, p.z) !== BIOME.FOLD) continue;
      if (!this.rng.chance(0.55)) continue;
      const a = this.rng.next() * Math.PI * 2;
      const r = this.rng.range(0, 9);
      const x = p.x + Math.cos(a) * r;
      const z = p.z + Math.sin(a) * r;
      this.spawnHazard({ shape: this.rng.chance(0.5) ? 'circle' : 'line', x, z, y: this.world.rawHeight(x, z), rot: this.rng.next() * 6, r: this.rng.range(3, 12), r2: 0, a: 0, w: 2.5, delay: 1.6, dmg: 26 + this.day * 2, kb: 6, ub: true, parry: false, fx: 'rift', eff: '', src: -1 });
    }
  }

  private tickTraps() {
    for (const k of this.dungeonSpawned) {
      const d = this.world.dungeons[k];
      const occupied = [...this.players.values()].some((p) => this.world.zoneAt(p.x, p.z).kind === 'dungeon' && Math.abs(p.x - (d.minX + d.maxX) / 2) < (d.maxX - d.minX) / 2 + 20);
      if (!occupied) continue;
      for (const tr of d.traps) {
        const next = this.trapNext.get(tr.id) ?? this.time + tr.offset;
        if (this.time < next) {
          if (!this.trapNext.has(tr.id)) this.trapNext.set(tr.id, next);
          continue;
        }
        this.trapNext.set(tr.id, this.time + tr.period);
        const base = { rot: tr.dir, r2: 0, a: 0, w: 0, kb: 4, ub: true, parry: false, eff: '', src: -1, y: tr.y };
        const dmg = 16 * BIOMES[d.biome].difficulty;
        if (tr.kind === 'spikes') this.spawnHazard({ ...base, shape: 'circle', x: tr.x, z: tr.z, r: 1.7, delay: 0.8, dmg, fx: 'spikes' });
        else if (tr.kind === 'flame') this.spawnHazard({ ...base, shape: 'line', x: tr.x + Math.sin(tr.dir + Math.PI / 2) * 11, z: tr.z + Math.cos(tr.dir + Math.PI / 2) * 11, rot: tr.dir + Math.PI / 2, r: 22, w: 2.4, delay: 0.9, dmg: dmg * 1.2, fx: 'fire', eff: 'burn' });
        else if (tr.kind === 'roots') this.spawnHazard({ ...base, shape: 'circle', x: tr.x, z: tr.z, r: 3, delay: 1.0, dmg: dmg * 0.8, fx: 'roots', eff: 'root' });
        else if (tr.kind === 'arrows') {
          for (const off of [-4, 0, 4]) {
            const sx = tr.x + Math.cos(tr.dir) * off;
            const sz = tr.z - Math.sin(tr.dir) * off;
            this.spawnProj({ kind: 'enemyArrow', x: sx, y: tr.y + 1.3, z: sz, vx: Math.sin(tr.dir) * 20, vy: 0, vz: Math.cos(tr.dir) * 20, dmg: dmg * 0.8, team: 'enemy', owner: '', src: -1, life: 1.6, homing: 0, pierce: false, grav: 0, crit: false });
          }
        }
      }
    }
  }

  private pzT = 0;
  private emitPz(b: Building) {
    this.emit({ e: 'pz', id: b.id, pz: { ...b.pz! } });
  }
  /** Öfen und Lagerfeuer verarbeiten ihren Eingang Stück für Stück. */
  private tickProcessing(dt: number) {
    this.pzT = (this.pzT + 1) % 10;
    for (const b of this.buildings.values()) {
      const z = b.pz;
      if (!z) continue;
      const rule = z.in ? PROCESS[b.type]?.[z.in.id] : undefined;
      const outFree = rule && (!z.out || (z.out.id === rule.out && z.out.n < 99));
      const running = !!rule && !!outFree && z.in!.n >= rule.n;
      let changed = false;
      if (running && NEEDS_FUEL[b.type] && z.burn <= 0) {
        if (z.fuel) {
          z.burn += FUEL[z.fuel.id] ?? 0;
          z.fuel = z.fuel.n > 1 ? { id: z.fuel.id, n: z.fuel.n - 1 } : null;
          changed = true;
        }
      }
      if (NEEDS_FUEL[b.type] && z.burn > 0) z.burn = Math.max(0, z.burn - dt);
      const lit = !NEEDS_FUEL[b.type] || z.burn > 0;
      if (running && lit) {
        z.prog += dt / rule!.t;
        if (z.prog >= 1) {
          z.prog = 0;
          z.in = z.in!.n > rule!.n ? { id: z.in!.id, n: z.in!.n - rule!.n } : null;
          z.out = { id: rule!.out, n: (z.out?.n ?? 0) + 1 };
          changed = true;
        }
      } else if (!running && z.prog > 0) {
        z.prog = 0;
        changed = true;
      }
      // Fortschritt grob alle 0,5 s nachreichen, Zustandswechsel sofort
      if (changed || (running && lit && this.pzT === 0)) this.emitPz(b);
    }
  }

  private tickBuildings() {
    for (const b of this.buildings.values()) {
      if (b.type !== 'ballista' || b.cd > this.time) continue;
      let best: Enemy | null = null;
      let bd = 28;
      for (const e of this.enemies.values()) {
        if (e.state === 'dead' || e.def.arch === 'animal' || e.def.arch === 'knot') continue;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) continue;
      b.cd = this.time + 1.8;
      const dx = best.x - b.x;
      const dz = best.z - b.z;
      const d = Math.hypot(dx, dz);
      const dy = best.y + 1 - (b.y + 1.5);
      this.spawnProj({ kind: 'arrow', x: b.x, y: b.y + 1.5, z: b.z, vx: (dx / d) * 45, vy: dy / (d / 45), vz: (dz / d) * 45, dmg: 18 + this.day * 4, team: 'player', owner: b.owner, src: -1, life: 2, homing: 0, pierce: false, grav: 0, crit: false });
      this.emit({ e: 'snd', s: 'bow', x: b.x, y: b.y, z: b.z });
    }
  }

  private tickVaults() {
    for (const s of this.world.structures) {
      if (s.kind !== 'vault' || this.vaultTriggered.has(s.id)) continue;
      for (const p of this.players.values()) {
        if (p.state === 0 && Math.hypot(p.x - s.x, p.z - s.z) < 16) {
          this.vaultTriggered.add(s.id);
          for (let i = 0; i < 2; i++) this.spawnEnemy(`${s.biome}_${i === 0 ? 'brute' : 'assassin'}`, s.x + 6 - i * 12, s.z + 6, { elite: true });
          this.msg('Die Schatzkammer wird bewacht!', 'warn', p.id);
          break;
        }
      }
    }
  }

  private tickNodesRespawn() {
    for (const [id, t] of this.nodeRespawn) {
      if (this.time < t) continue;
      const n = this.world.nodes[id];
      let near = false;
      for (const p of this.players.values()) if (Math.hypot(p.x - n.x, p.z - n.z) < 25) near = true;
      if (near) continue;
      this.nodeRespawn.delete(id);
      this.world.nodeDead.delete(id);
      this.emit({ e: 'nodeBack', id });
    }
  }

  // ======================= Haupt-Tick =======================
  tick(dt: number) {
    if (this.players.size === 0) return;
    this.time += dt;
    this.tickSurvival(dt);
    this.tickEnemies(dt);
    this.tickProjs(dt);
    this.tickHazards();
    this.tickDrops();
    this.tickBuildings();
    this.tickProcessing(dt);
    this.tickTraps();
    this.tickRifts(dt);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 1;
      this.tickSpawning();
      this.tickBossTriggers();
      this.tickVaults();
      this.tickWorldEvents();
    }
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 5;
      this.tickNodesRespawn();
    }
  }

  // ======================= Ausgabe =======================
  snapshot(forId: string): Snap {
    const me = this.players.get(forId);
    const R = 140;
    const pl = [...this.players.values()].map((p) => ({
      id: p.id,
      n: p.name,
      c: p.color,
      lk: p.look,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
      r: +p.r.toFixed(2),
      a: p.anim,
      hp: Math.round(p.hp),
      mhp: this.statsOf(p).maxHp,
      st: p.state,
      w: p.inv[p.sel]?.id ?? '',
      eq: [p.eq.head ?? '', p.eq.chest ?? '', p.eq.legs ?? ''],
      dt: p.state === 1 ? Math.max(0, Math.round(p.downedUntil - this.time)) : 0,
    }));
    const en = [];
    for (const e of this.enemies.values()) {
      if (me && !e.boss && (Math.abs(e.x - me.x) > R || Math.abs(e.z - me.z) > R)) continue;
      en.push({
        id: e.id,
        d: e.dkey,
        x: +e.x.toFixed(2),
        y: +e.y.toFixed(2),
        z: +e.z.toFixed(2),
        r: +e.r.toFixed(2),
        s: ['idle', 'chase', 'windup', 'recover', 'stagger', 'dead', 'flee', 'retreat', 'strafe'].indexOf(e.state),
        a: e.anim,
        hp: +(e.hp / e.maxHp).toFixed(3),
        el: e.elite ? 1 : 0,
        sc: e.scale,
        ph: e.boss?.phase ?? 0,
        sh: e.boss?.shield ? 1 : e.boss && e.boss.brokenUntil > this.time ? 2 : 0,
      });
    }
    const pr = [...this.projs.values()].map((p) => ({ id: p.id, k: p.kind, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), vx: +p.vx.toFixed(2), vy: +p.vy.toFixed(2), vz: +p.vz.toFixed(2) }));
    return { t: 'snap', time: +this.time.toFixed(3), dayT: this.dayT, day: this.day, ev: this.worldEvent, pl, en, pr };
  }

  you(forId: string, force = false): YouMsg | null {
    const p = this.players.get(forId);
    if (!p) return null;
    p.youT -= 1;
    if (!p.dirty && !force && p.youT > 0) return null;
    p.dirty = false;
    p.youT = 20;
    const buffs: Record<string, number> = {};
    for (const [b, u] of p.buffs) if (u > this.time) buffs[b] = Math.round(u - this.time);
    return {
      t: 'you',
      hp: Math.round(p.hp),
      mhp: this.statsOf(p).maxHp,
      hunger: Math.round(p.hunger * 10) / 10,
      inv: p.inv.map((s) => (s ? { id: s.id, n: s.n } : null)),
      eq: { ...p.eq },
      sel: p.sel,
      xp: p.xp,
      lvl: p.lvl,
      sp: p.sp,
      skills: [...p.skills],
      buffs,
      st: p.state,
      respawnIn: Math.max(0, p.respawnAt - this.time),
      cold: p.cold,
      lore: [...p.lore],
      kills: p.kills,
      deaths: p.deaths,
      coins: p.coins,
      pu: { ...p.pu },
    };
  }

  welcome(forId: string): Welcome {
    const p = this.players.get(forId)!;
    return {
      t: 'welcome',
      id: forId,
      seed: this.seed,
      hardcore: this.hardcore,
      mp: this.mp,
      nodeDead: [...this.world.nodeDead],
      dyn: [...this.world.dynOpen],
      tiles: [...this.world.tileGone],
      drops: [...this.drops.values()].map((d) => ({ id: d.id, item: d.item, n: d.n, x: d.x, y: d.y, z: d.z })),
      buildings: [...this.buildings.values()].map((b) => this.buildingEnt(b)),
      chests: [...this.chestsOpened],
      hazards: [...this.hazards.values()].map((h) => this.hazardEnt(h)),
      time: this.time,
      bosses: [...this.bossesDefeated],
      knots: [...this.knots],
      arena: [...this.arenaState],
      x: p.x,
      y: p.y,
      z: p.z,
    };
  }

  // ======================= Speichern =======================
  serialize() {
    return {
      v: 1,
      seed: this.seed,
      hardcore: this.hardcore,
      time: this.time,
      players: [...this.players.values()].map((p) => ({
        name: p.name,
        x: p.x,
        y: p.y,
        z: p.z,
        hp: p.hp,
        hunger: p.hunger,
        inv: p.inv,
        eq: p.eq,
        sel: p.sel,
        xp: p.xp,
        lvl: p.lvl,
        sp: p.sp,
        skills: [...p.skills],
        spawnPoint: p.spawnPoint,
        lore: [...p.lore],
        kills: p.kills,
        deaths: p.deaths,
        state: p.state,
        coins: p.coins,
        pu: p.pu,
        look: p.look,
      })),
      nodeRespawn: [...this.nodeRespawn],
      chests: [...this.chestsOpened],
      buildings: [...this.buildings.values()].map((b) => this.buildingEnt(b)),
      bosses: [...this.bossesDefeated],
      knots: [...this.knots],
      dungeons: [...this.dungeonSpawned],
      dyn: [...this.world.dynOpen].filter((k) => k.startsWith('door_')),
      vaults: [...this.vaultTriggered],
      victory: this.victory,
      stats: this.stats,
    };
  }

  static load(data: ReturnType<Sim['serialize']>, playerId: string): Sim {
    const sim = new Sim(data.seed, { hardcore: data.hardcore });
    sim.time = data.time;
    sim.lastNight = sim.night;
    for (const [id, t] of data.nodeRespawn) {
      sim.nodeRespawn.set(id, t);
      sim.world.nodeDead.add(id);
    }
    data.chests.forEach((c) => sim.chestsOpened.add(c));
    for (const b of data.buildings) {
      const bb = { ...b, cd: 0 };
      if (PROCESS[bb.type] && !bb.pz) bb.pz = { in: null, fuel: null, out: null, burn: 0, prog: 0 };
      sim.buildings.set(b.id, bb);
      sim.registerBuildingCollider(bb);
      sim.nextId = Math.max(sim.nextId, b.id + 1);
    }
    data.bosses.forEach((b) => sim.bossesDefeated.add(b));
    data.knots.forEach((k) => sim.knots.add(k));
    data.dyn.forEach((k) => sim.world.dynOpen.add(k));
    data.vaults.forEach((v) => sim.vaultTriggered.add(v));
    sim.victory = data.victory;
    sim.stats = data.stats;
    // Dungeons, deren Wächter fiel, gelten als gespawnt (keine erneute Gegnerwelle)
    data.dungeons.forEach((d) => {
      if (sim.world.dynOpen.has(`door_${d}`)) sim.dungeonSpawned.add(d);
    });
    const sp = data.players[0];
    if (sp) {
      const p = sim.addPlayer(playerId, sp.name, sp.look);
      Object.assign(p, {
        x: sp.x,
        y: sp.y + 0.5,
        z: sp.z,
        hp: Math.max(1, sp.hp),
        hunger: sp.hunger,
        inv: sp.inv,
        eq: sp.eq,
        sel: sp.sel,
        xp: sp.xp,
        lvl: sp.lvl,
        sp: sp.sp,
        skills: new Set(sp.skills),
        spawnPoint: sp.spawnPoint,
        lore: new Set(sp.lore),
        kills: sp.kills,
        deaths: sp.deaths,
        coins: sp.coins ?? 0,
        pu: sp.pu ?? {},
      });
      if (sp.state !== 0) {
        p.state = 2;
        p.respawnAt = 0;
      }
      // Bei Laden in einer Arena/einem Bosskampf: zurück zum Spawn bzw. Dungeoneingang
      if (sim.world.zoneAt(p.x, p.z).kind === 'arena') {
        p.x = sim.world.gate.x;
        p.z = sim.world.gate.z + 12;
        p.y = sim.world.gate.y + 1;
      }
    }
    sim.events = [];
    return sim;
  }

  // ======================= Debug (nur Singleplayer) =======================
  private cheat(p: PState, cmd: string, arg?: string) {
    switch (cmd) {
      case 'give': {
        const [id, n] = (arg ?? '').split(' ');
        if (ITEMS[id]) this.giveItem(p, id, Number(n) || 1);
        break;
      }
      case 'gear': {
        const t = clamp(Number(arg) || 7, 0, 7);
        for (const s of ['head', 'chest', 'legs'] as const) p.eq[s] = `${s}_${t}`;
        p.eq.trinket = t >= 7 ? 'tr_emberheart' : null;
        this.giveItem(p, `sword_${t}`, 1);
        this.giveItem(p, `greatsword_${t}`, 1);
        this.giveItem(p, `bow_${t}`, 1);
        this.giveItem(p, `staff_${t}`, 1);
        this.giveItem(p, 'arrow', 99);
        this.giveItem(p, 'potion_heal', 10);
        p.dirty = true;
        break;
      }
      case 'knots':
        for (const k of ['knot_bark', 'knot_bog', 'knot_frost', 'knot_sand']) this.giveItem(p, k, 1);
        break;
      case 'tp': {
        const w = this.world;
        if (arg === 'arena') this.teleport(p, ARENA.x, ARENA.y + 1, ARENA.z + ARENA.r - 8);
        else if (arg === 'gate') this.teleport(p, w.gate.x, w.gate.y + 2, w.gate.z + 12);
        else if (arg === 'volcano') this.teleport(p, w.volcano.x + 8, w.groundAt(w.volcano.x + 8, w.volcano.z) + 1, w.volcano.z);
        else if (arg?.startsWith('dungeon')) {
          const d = w.dungeons[Number(arg.slice(7)) || 0];
          this.teleport(p, d.rooms[0].cx, d.y + 1, d.rooms[0].cz);
        } else if (arg?.startsWith('boss')) {
          const d = w.dungeons[Number(arg.slice(4)) || 0];
          w.dynOpen.add(d.door);
          this.emit({ e: 'dyn', key: d.door, open: true });
          this.teleport(p, d.bossRoom.cx, d.y + 1, d.bossRoom.cz + d.bossRoom.half - 3);
        }
        break;
      }
      case 'level':
        for (let i = 0; i < (Number(arg) || 10); i++) this.addXp(p, xpForLevel(p.lvl));
        break;
      case 'time':
        this.time += Number(arg) || DAY_LEN / 2;
        break;
      case 'god':
        p.god = !p.god;
        p.hp = this.statsOf(p).maxHp;
        p.dirty = true;
        break;
      case 'heal':
        p.hp = this.statsOf(p).maxHp;
        p.hunger = 100;
        p.dirty = true;
        break;
    }
    this.msg(`[Debug] ${cmd} ${arg ?? ''}`, 'info', p.id);
  }
}

export { LORE };
