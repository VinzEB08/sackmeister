const STATION_TYPES = new Set(['workbench', 'furnace', 'anvil', 'arcane_table', 'campfire']);
import { POWERUP_MAP, RARITY_COLORS, RARITY_NAMES, chestPrice } from '../../shared/powerups';
// Spiel-Client: Szene, Netzwerk-Nachrichten, Darstellung aller Entitäten, Ereignisse, Boss-Inszenierung.
import * as THREE from 'three';
import { World, ARENA, BIOMES, BIOME, NODE_TYPES, DUNGEON_DEFS } from '../../shared/world';
import { ITEMS } from '../../shared/items';
import { ENEMIES } from '../../shared/enemies';
import { BOSSES } from '../../shared/bosses';
import { computeStats, xpForLevel, type Stats } from '../../shared/skills';
import type { Action, ClientMsg, GameEvent, ServerMsg, Snap, SnapEnemy, SnapPlayer, Welcome, YouMsg, BuildingEnt } from '../../shared/protocol';
import { WorldView, Sky } from '../render/worldView';
import { ArenaView } from '../render/arenaView';
import { Particles, Telegraphs, DamageNumbers } from '../render/effects';
import { ViewModel } from '../render/viewmodel';
import { buildHumanoid, setRigWeapon, setRigArmor, poseRig, buildingModel, type Rig } from '../render/models';
import { buildEnemy, poseEnemy, type EnemyView } from '../render/enemyModels';
import { buildBoss, type BossView } from '../render/bossModels';
import { buildSackmeisterBust } from '../render/sackmeister';
import { Player, type PlayerCtx } from './player';
import { Input } from './input';
import { type Transport, LocalTransport } from './net';
import { audio, type MusicKind } from '../audio';
import type { UI } from '../ui/ui';
import type { Settings } from '../settings';
import { CelOutline } from '../render/cel';

interface Remote {
  rig: Rig;
  label: THREE.Sprite;
  tx: number;
  ty: number;
  tz: number;
  tr: number;
  anim: string;
  animT: number;
  walk: number;
  snap: SnapPlayer;
}
interface EnemyEnt {
  id: number;
  d: string;
  boss: BossView | null;
  view: EnemyView | null;
  root: THREE.Group;
  tx: number;
  ty: number;
  tz: number;
  tr: number;
  s: number;
  a: string;
  t: number;
  /** Zeit im aktuellen Zustand (für Ausholen, Schlag, Taumeln) */
  st: number;
  /** Sekunden seit dem Auftauchen (Einblenden statt Aufploppen) */
  age: number;
  walk: number;
  hp: number;
  flash: number;
  dying: number;
  snap: SnapEnemy;
  moving: boolean;
}

const PROJ_COLORS: Record<string, number> = { arrow: 0xd8c8a0, enemyArrow: 0xa06040, bolt: 0x9fd8ff, bog: 0x7fff4a, poison: 0x9aff3a };
/** Bodenstaub je Biom (Wald, Schnee, Wüste, Sumpf, Vulkan, Faltenland) */
const DUST_COL = [0x9a8a60, 0xf4f8ff, 0xe0c890, 0x6a7040, 0x5a5050, 0xb0a0c0];
const LEAF_COL: Record<string, number> = { tree_oak: 0x5a9a30, tree_birch: 0x9ac040, tree_pine: 0x2f6a3a, palm: 0x6aa040, tree_ash: 0x6a6060, tree_crystal: 0xc6a8ff };
const ORE_SPARK: Record<string, number> = { ore_frost: 0x9fe8ff, ore_amber: 0xffb040, ore_arcanite: 0xc070ff };
const tmpV = new THREE.Vector3();

export function makeLabel(text: string, color = '#ffffff'): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.strokeText(text, 128, 42);
  g.fillStyle = color;
  g.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  // direkt vor der Kamera wäre das Schild riesig und verdeckt den Kampf: unter 7 m ausblenden
  const wp = new THREE.Vector3();
  s.onBeforeRender = (_r, _s, cam) => {
    s.getWorldPosition(wp);
    s.material.opacity = THREE.MathUtils.clamp((wp.distanceTo(cam.position) - 4) / 3, 0, 1);
  };
  return s;
}

export class Game {
  scene = new THREE.Scene();
  private cel!: CelOutline;
  camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 2200);
  world!: World;
  wv!: WorldView;
  sky!: Sky;
  arena!: ArenaView;
  particles!: Particles;
  /** deckende Pixel: Staub, Rauch, Splitter, Blätter */
  dust!: Particles;
  private wasGround = true;
  private wasSwim = false;
  private wasDodge = false;
  private lastVy = 0;
  tele!: Telegraphs;
  dmg = new DamageNumbers();
  player!: Player;
  myRig!: Rig;
  myLook = '';
  you: YouMsg | null = null;
  stats: Stats = computeStats([], {}, []);
  welcome: Welcome | null = null;
  remotes = new Map<string, Remote>();
  enemies = new Map<number, EnemyEnt>();
  projs = new Map<number, { m: THREE.Mesh; k: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; seen: number }>();
  projGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.9, 4).rotateX(Math.PI / 2);
  orbGeo = new THREE.IcosahedronGeometry(0.32, 0);
  simTime = 0;
  dayT = 0.1;
  day = 1;
  worldEv = '';
  input: Input;
  ready = false;
  running = true;
  boss: { id: number; def: string; name: string; title: string; phase: number; hp: number; sh: number } | null = null;
  intro = -1;
  introBoss = '';
  victory = -1;
  victoryData: any = null;
  placeGhost: THREE.Object3D | null = null;
  placeType = '';
  placeRot = 0;
  placeOk = false;
  knots: string[] = [];
  bossesDone = new Set<string>();
  explored = new Uint8Array(96 * 96);
  torch: THREE.PointLight;
  skyFace: THREE.Object3D | null = null;
  skyFaceT = -1;
  blizzardUntil = 0;
  hurtFlash = 0;
  autosaveT = 60;
  biome = 0;
  zoneKind = 'island';
  dungeonId = -1;
  music: MusicKind = 'none';
  pz = new Map<number, NonNullable<BuildingEnt['pz']>>();
  interactTarget: { type: string; id: number; label: string; x: number; z: number; key?: string } | null = null;
  /** Bauwerk, das X gerade abbauen würde (-1: keins) */
  demolishTarget = -1;
  /** kurzes Einfrieren der Gegner bei eigenen Nahkampftreffern (Trefferwucht) */
  private hitStop = 0;
  reviveHold = 0;
  lastSnapAt = 0;
  vm = new ViewModel();
  private clock = new THREE.Clock();
  private raf = 0;
  private gfx: Settings['graphics'] = 'high';

  constructor(
    public renderer: THREE.WebGLRenderer,
    public transport: Transport,
    public ui: UI,
    public settings: Settings,
    public onExit: (msg?: string) => void,
  ) {
    this.input = new Input(renderer.domElement);
    this.cel = new CelOutline(renderer);
    this.input.sensitivity = settings.sensitivity;
    this.input.invertY = settings.invertY;
    this.input.onUnlock = () => {
      if (this.ready && this.running && !this.ui.anyOpen() && this.victory < 0 && this.intro < 0 && (this.you?.st ?? 0) !== 2) this.ui.openPause();
    };
    this.scene.fog = new THREE.Fog(0xbfd8e8, 60, 380);
    this.torch = new THREE.PointLight(0xffb070, 0, 26, 1.4);
    this.scene.add(this.torch);
    transport.onMsg = (m) => this.onMsg(m);
    this.applySettings(settings);
    addEventListener('resize', this.onResize);
  }

  applySettings(s: Settings) {
    this.settings = s;
    this.gfx = s.graphics;
    this.cel.retro = s.style !== 'cel';
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    const pr = s.graphics === 'low' ? 0.75 : Math.min(devicePixelRatio, s.graphics === 'high' ? 1.5 : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = s.graphics !== 'low';
    this.sky?.setShadowQuality(s.graphics === 'low' ? 'off' : s.graphics === 'medium' ? 'low' : 'high');
    audio.volumes.master = s.master;
    audio.volumes.music = s.music;
    audio.volumes.sfx = s.sfx;
    audio.applyVolumes();
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  };

  start() {
    this.clock.start();
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
    if (this.transport instanceof LocalTransport) this.transport.start();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onResize);
    this.input.unlock();
    this.transport.close();
    this.dmg.clear();
    document.querySelectorAll('.dmg-layer').forEach((e) => e.remove());
    this.ui.reset();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }

  // ======================= Nachrichten =======================
  onMsg(m: ServerMsg) {
    switch (m.t) {
      case 'welcome':
        this.onWelcome(m);
        break;
      case 'snap':
        if (this.ready) this.onSnap(m);
        break;
      case 'you':
        this.onYou(m);
        break;
      case 'ev':
        if (this.ready) for (const e of m.list) this.onEvent(e);
        break;
    }
  }

  private onWelcome(w: Welcome) {
    const first = !this.ready;
    this.welcome = w;
    if (first) {
      const sim = this.transport.local ? (this.transport as LocalTransport).sim : null;
      this.world = sim ? sim.world : new World(w.seed);
      this.wv = new WorldView(this.world, this.scene);
      this.sky = new Sky(this.scene);
      this.arena = new ArenaView(this.world, this.scene);
      this.particles = new Particles(this.scene);
      this.dust = new Particles(this.scene, false);
      this.tele = new Telegraphs(this.scene);
      this.player = new Player(w.x, w.y, w.z);
      this.player.camYaw = Math.atan2(w.x - this.world.spawn.x, w.z - this.world.spawn.z) || 0;
      this.myRig = buildHumanoid(this.settings.look);
      this.myRig.root.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : 0));
      this.scene.add(this.myRig.root);
      this.applySettings(this.settings);
    }
    this.player.teleport(w.x, w.y, w.z);
    for (const id of w.nodeDead) {
      this.world.nodeDead.add(id);
      this.wv.nodeDead(id);
    }
    for (const k of w.dyn) {
      this.world.dynOpen.add(k);
      this.wv.setDyn(k, true);
    }
    for (const t of w.tiles) this.world.tileGone.add(t);
    this.arena.applyState();
    for (const a of w.arena) this.arena.event(a);
    for (const d of w.drops) this.wv.addDrop(d);
    for (const b of w.buildings) this.addBuilding(b);
    for (const c of w.chests) this.wv.openChest(c);
    for (const h of w.hazards) this.tele.add(h);
    w.bosses.forEach((b) => this.bossesDone.add(b));
    this.knots = w.knots;
    this.wv.setGateKnots(this.knots);
    this.simTime = w.time;
    this.ready = true;
    this.ui.onGameReady(this);
    if (first) this.ui.toast(w.mp ? 'Koop-Welt betreten. Viel Glück!' : 'Willkommen im Urbeutel. Sammle, baue, überlebe – und finde die vier Knoten.', 'event');
  }

  private onYou(y: YouMsg) {
    const prevLvl = this.you?.lvl ?? y.lvl;
    const prevSt = this.you?.st ?? 0;
    this.you = y;
    this.stats = computeStats(y.skills, y.eq, Object.keys(y.buffs), y.pu);
    if (this.player && this.player.stamina > this.stats.maxStamina) this.player.stamina = this.stats.maxStamina;
    this.ui.onYou(y, this.stats);
    if (y.lvl > prevLvl) audio.play('level');
    if (y.st === 2 && prevSt !== 2) {
      this.ui.showDeath(y.respawnIn, !!this.welcome?.hardcore);
      this.input.unlock();
    }
    if (y.st !== 2 && prevSt === 2) this.ui.hideDeath();
    if (y.st === 2) this.ui.updateDeath(y.respawnIn);
  }

  private onSnap(s: Snap) {
    this.simTime = s.time;
    this.dayT = s.dayT;
    this.day = s.day;
    this.worldEv = s.ev;
    this.lastSnapAt = performance.now();
    // Spieler
    const seen = new Set<string>();
    for (const p of s.pl) {
      seen.add(p.id);
      if (p.id === this.transport.myId) {
        if (p.lk.join() !== this.myLook) {
          this.myLook = p.lk.join();
          this.scene.remove(this.myRig.root);
          this.myRig = buildHumanoid(p.lk);
          this.myRig.root.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : 0));
          this.scene.add(this.myRig.root);
        }
        continue;
      }
      let r = this.remotes.get(p.id);
      if (!r) {
        const rig = buildHumanoid(p.lk);
        rig.root.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : 0));
        const label = makeLabel(p.n);
        label.position.y = 2.5;
        rig.root.add(label);
        rig.root.position.set(p.x, p.y, p.z);
        this.scene.add(rig.root);
        r = { rig, label, tx: p.x, ty: p.y, tz: p.z, tr: p.r, anim: p.a, animT: 0, walk: 0, snap: p };
        this.remotes.set(p.id, r);
        this.ui.toast(`${p.n} ist in der Nähe.`, 'info');
      }
      r.tx = p.x;
      r.ty = p.y;
      r.tz = p.z;
      r.tr = p.r;
      const anim = p.st === 2 ? 'dead' : p.st === 1 ? 'downed' : p.a;
      if (anim !== r.anim) {
        r.anim = anim;
        r.animT = 0;
      }
      r.snap = p;
      setRigWeapon(r.rig, p.w && ITEMS[p.w]?.weapon ? p.w : p.w && ITEMS[p.w]?.tool ? p.w : '');
      setRigArmor(r.rig, p.eq[0], p.eq[1], p.eq[2]);
    }
    for (const [id, r] of this.remotes) {
      if (!seen.has(id)) {
        this.scene.remove(r.rig.root);
        this.remotes.delete(id);
      }
    }
    // Gegner
    const seenE = new Set<number>();
    let bossSnap: SnapEnemy | null = null;
    for (const e of s.en) {
      seenE.add(e.id);
      let ent = this.enemies.get(e.id);
      if (!ent) ent = this.addEnemy(e);
      ent.tx = e.x;
      ent.ty = e.y;
      ent.tz = e.z;
      ent.tr = e.r;
      if (ent.s !== e.s) {
        ent.st = 0;
        if (e.s === 5 && !ent.boss) this.deathFx(ent);
      }
      ent.s = e.s;
      ent.a = e.a;
      ent.hp = e.hp;
      ent.snap = e;
      if (BOSSES[e.d] && e.s !== 5) bossSnap = e;
    }
    for (const [id, ent] of this.enemies) {
      if (seenE.has(id) || ent.dying >= 0) continue;
      if (ent.s === 5) ent.dying = 0;
      else this.removeEnemy(id);
    }
    // Boss-Leiste
    if (bossSnap) {
      const def = BOSSES[bossSnap.d];
      if (!this.boss || this.boss.id !== bossSnap.id) this.boss = { id: bossSnap.id, def: def.id, name: def.name, title: def.title, phase: bossSnap.ph, hp: bossSnap.hp, sh: bossSnap.sh };
      this.boss.hp = bossSnap.hp;
      this.boss.phase = bossSnap.ph;
      this.boss.sh = bossSnap.sh;
      const near = Math.hypot(bossSnap.x - this.player.pos.x, bossSnap.z - this.player.pos.z) < 90;
      this.ui.bossBar(near ? this.boss : null);
    } else if (this.boss) {
      this.boss = null;
      this.ui.bossBar(null);
    }
    // Projektile
    for (const p of s.pr) {
      let pr = this.projs.get(p.id);
      if (!pr) {
        const kind = p.k;
        const orb = kind === 'bolt' || kind === 'bog' || kind === 'poison';
        const m = new THREE.Mesh(orb ? this.orbGeo : this.projGeo, new THREE.MeshBasicMaterial({ color: PROJ_COLORS[kind] ?? 0xffffff }));
        if (orb) m.scale.setScalar(kind === 'bolt' ? 0.8 : 1.2);
        this.scene.add(m);
        pr = { m, k: kind, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, seen: 0 };
        this.projs.set(p.id, pr);
      }
      pr.x = p.x;
      pr.y = p.y;
      pr.z = p.z;
      pr.vx = p.vx;
      pr.vy = p.vy;
      pr.vz = p.vz;
      pr.seen = performance.now();
      pr.m.position.set(p.x, p.y, p.z);
      pr.m.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
    }
    const now = performance.now();
    for (const [id, pr] of this.projs) {
      if (now - pr.seen > 120) {
        this.scene.remove(pr.m);
        (pr.m.material as THREE.Material).dispose();
        this.projs.delete(id);
      }
    }
  }

  private addEnemy(e: SnapEnemy): EnemyEnt {
    const root = new THREE.Group();
    let boss: BossView | null = null;
    let view: EnemyView | null = null;
    if (BOSSES[e.d]) {
      boss = buildBoss(e.d);
      root.add(boss.root);
    } else {
      const def = ENEMIES[e.d] ?? ENEMIES['0_swarm'];
      view = buildEnemy(def, !!e.el);
      view.root.scale.setScalar(e.sc);
      for (const m of view.flashMats) m.userData.baseE = m.emissive.clone();
      root.add(view.root);
      if (def.miniboss || e.el) {
        const label = makeLabel(def.miniboss ? def.name : `Elite: ${def.name}`, def.miniboss ? '#ffb040' : '#ffe080');
        label.position.y = view.height * e.sc + 0.9;
        root.add(label);
      }
    }
    root.position.set(e.x, e.y, e.z);
    root.rotation.y = e.r;
    this.scene.add(root);
    const ent: EnemyEnt = { id: e.id, d: e.d, boss, view, root, tx: e.x, ty: e.y, tz: e.z, tr: e.r, s: e.s, a: e.a, t: Math.random() * 10, st: 0, age: 0, walk: Math.random() * 6, hp: e.hp, flash: 0, dying: -1, snap: e, moving: false };
    this.enemies.set(e.id, ent);
    return ent;
  }
  private removeEnemy(id: number) {
    const ent = this.enemies.get(id);
    if (!ent) return;
    this.scene.remove(ent.root);
    ent.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material && !(m.material as any).isShared) (m.material as THREE.Material).dispose?.();
    });
    this.enemies.delete(id);
    if (this.player?.lockId === id) this.player.lockId = -1;
  }

  addBuilding(b: BuildingEnt) {
    this.wv.addBuilding(b);
    if (b.pz) this.pz.set(b.id, b.pz);
    if (!this.transport.local) {
      // Kollision lokal nachbilden (Server hat sie bereits)
      if (b.type === 'wood_wall' || b.type === 'stone_wall') {
        const along = Math.abs(Math.cos(b.rot)) > 0.5;
        const w = along ? 4 : 0.6;
        const d = along ? 0.6 : 4;
        this.world.addDynBox(b.id, { minX: b.x - w / 2, maxX: b.x + w / 2, minZ: b.z - d / 2, maxZ: b.z + d / 2 });
      } else {
        const r = b.type === 'torch' ? 0.2 : b.type === 'campfire' ? 0.7 : 0.9;
        this.world.addDynBox(b.id, { minX: b.x - r, maxX: b.x + r, minZ: b.z - r, maxZ: b.z + r });
      }
    }
  }

  private me(id: string) {
    return id === this.transport.myId;
  }
  private entPos(id: number) {
    const e = this.enemies.get(id);
    return e ? { x: e.root.position.x, y: e.root.position.y, z: e.root.position.z } : null;
  }

  onEvent(e: GameEvent) {
    const P = this.player.pos;
    const near = (x: number, z: number, r = 60) => Math.hypot(x - P.x, z - P.z) < r;
    switch (e.e) {
      case 'msg':
        this.ui.toast(e.text, e.kind);
        if (e.kind === 'chat') this.ui.chatLine(e.text);
        break;
      case 'world':
        this.ui.banner(e.name, e.desc);
        break;
      case 'gain':
        this.ui.gain(e.id, e.n);
        audio.play('pickup');
        break;
      case 'hitN': {
        const n = this.world.nodes[e.id];
        if (!n) break;
        this.wv.shakeNode(e.id);
        const t = NODE_TYPES[n.t];
        const wood = t.tool === 'axe';
        if (!e.fail) this.nodeFx(n, t.id, false);
        audio.play(e.fail ? 'fail' : wood ? 'wood' : 'stone', n);
        if (!e.fail) this.ui.nodeHp(t.name, e.hp, e.max);
        break;
      }
      case 'nodeDead': {
        this.world.nodeDead.add(e.id);
        const n = this.world.nodes[e.id];
        if (!n) break;
        const wood = NODE_TYPES[n.t].tool === 'axe';
        this.wv.nodeDead(e.id, e.px, e.pz, () => {
          this.puff(n.x, n.y + 0.3, n.z, 30, DUST_COL[this.biome] ?? 0xa09070, 2.5);
          const leaf = LEAF_COL[NODE_TYPES[n.t].id];
          if (leaf) this.dust.emit(n.x, n.y + 1.5, n.z, 40, { color: leaf, color2: 0xd0e080, speed: 4, up: 3, size: 0.16, life: 3, grav: 1.2, drag: 2, spread: 4 });
          audio.play('slam', n);
          if (near(n.x, n.z, 15)) this.player.shake = Math.max(this.player.shake, 0.25);
        });
        this.nodeFx(n, NODE_TYPES[n.t].id, true);
        if (e.by && this.me(e.by)) for (let k = 0; k < 4; k++) this.wv.flyChunk(n.x, n.y + 1.2, n.z, wood ? 0x9a7040 : 0x9a9aa0);
        break;
      }
      case 'nodeBack':
        this.world.nodeDead.delete(e.id);
        this.wv.nodeBack(e.id);
        break;
      case 'hitE': {
        const ent = this.enemies.get(e.id);
        if (ent) ent.flash = 0.15;
        if (e.imm) this.dmg.spawn(e.x, e.y, e.z, 'IMMUN', 'imm');
        else {
          this.dmg.spawn(e.x, e.y, e.z, String(Math.round(e.dmg)), e.crit ? 'crit' : 'hit');
          this.particles.emit(e.x, e.y - 0.5, e.z, e.crit ? 22 : 12, { color: e.crit ? 0xffe060 : 0xffb070, color2: 0xffffff, speed: e.crit ? 13 : 9, up: 2, size: 0.14, life: 0.35, grav: 6, drag: 4 });
          this.dust.emit(e.x, e.y - 0.5, e.z, e.crit ? 12 : 6, { color: 0x7a1010, color2: 0xb02a20, speed: 5, up: 3, size: 0.12, life: 0.7, grav: 16 });
          if (e.crit) this.particles.ring(e.x, e.y - 0.5, e.z, 0.7, 14, 0xffe060, 0.4);
          audio.play(e.crit ? 'crit' : 'hit', e as any);
          if (e.crit && near(e.x, e.z, 8)) this.player.shake = Math.max(this.player.shake, 0.2);
          if ((this.player.busy === 'light' || this.player.busy === 'heavy') && near(e.x, e.z, 7)) this.hitStop = e.crit || this.player.busy === 'heavy' ? 0.1 : 0.06;
        }
        break;
      }
      case 'hitP': {
        if (this.me(e.id)) {
          this.player.onHit(e as any);
          audio.play(e.blocked ? 'block' : 'hurt');
          if (!e.blocked) this.hurtFlash = Math.min(1, 0.4 + e.dmg / 40);
          if (e.guardBreak) this.ui.toast('Deckung durchbrochen!', 'warn');
          this.dmg.spawn(P.x, P.y + 2, P.z, String(Math.round(e.dmg)), e.blocked ? 'blocked' : 'phit');
          if (e.eff === 'freeze') this.ui.toast('Eingefroren!', 'warn');
          if (e.eff === 'root') this.ui.toast('Verwurzelt!', 'warn');
        } else {
          const r = this.remotes.get(e.id);
          if (r) this.particles.emit(r.rig.root.position.x, r.rig.root.position.y + 1.2, r.rig.root.position.z, 6, { color: 0xff4040, speed: 3, size: 0.2 });
        }
        break;
      }
      case 'parried':
        this.particles.emit(e.x, e.y + 1.3, e.z, 30, { color: 0xfff0a0, color2: 0xffffff, speed: 12, up: 2, size: 0.15, life: 0.45, grav: 6, drag: 3 });
        this.particles.ring(e.x, e.y + 1.1, e.z, 0.6, 16, 0xfff0a0, 0);
        audio.play('parry', e as any);
        if (this.me(e.id)) {
          this.ui.toast('PARIERT!', 'good');
          this.player.shake = 0.3;
        }
        break;
      case 'dodged':
        this.dmg.spawn(P.x, P.y + 2, P.z, 'Ausgewichen', 'dodge');
        break;
      case 'stam':
        if (e.fill) this.player.stamina = this.stats.maxStamina;
        else if (e.cost >= 999) this.player.stamina = 0;
        else this.player.stamina -= e.cost;
        break;
      case 'hz':
        this.tele.add(e.h);
        break;
      case 'hzFire': {
        this.tele.remove(e.id);
        const col: Record<string, number> = { fire: 0xff6a10, meteor: 0xff4a10, frost: 0x9fe8ff, poison: 0x7aff3a, roots: 0x7a5a2a, magic: 0xc070ff, rift: 0x8fffd0, sack: 0xd6a050, yawn: 0xffe070, shock: 0xff6040, spikes: 0xaaaaaa, dust: 0xc08050 };
        const c = col[e.fx] ?? 0xd0a060;
        const n = Math.min(40, 8 + Math.round(e.r * 3));
        this.particles.emit(e.x, e.y + 0.4, e.z, n, { color: c, color2: 0xffffff, speed: Math.min(14, 3 + e.r), up: 4, size: 0.45, life: 0.8, grav: 8, spread: Math.min(e.r, 8) });
        if (e.r > 2) this.puff(e.x, e.y + 0.3, e.z, Math.min(30, 6 + Math.round(e.r * 2)), e.fx === 'fire' || e.fx === 'meteor' ? 0x4a4440 : DUST_COL[this.biome] ?? 0xa09070, Math.min(3, e.r / 2));
        if (near(e.x, e.z, 50)) {
          const d = Math.hypot(e.x - P.x, e.z - P.z);
          if (e.r > 3) this.player.shake = Math.max(this.player.shake, Math.min(0.8, e.r / Math.max(4, d)));
          audio.play(e.fx === 'fire' || e.fx === 'meteor' ? 'explode' : 'slam', e as any);
        }
        break;
      }
      case 'projEnd':
        this.particles.emit(e.x, e.y, e.z, 6, { color: PROJ_COLORS[e.k] ?? 0xffffff, speed: 3, size: 0.25, life: 0.4 });
        break;
      case 'boss':
        this.onBossEvent(e);
        break;
      case 'bossAtk':
        this.ui.bossAttack(e.name);
        break;
      case 'say':
        this.ui.subtitle(e.name, e.text);
        break;
      case 'arena':
        this.arena.event(e.ev);
        if (e.ev === 'blizzard') this.blizzardUntil = this.simTime + 10;
        if (e.ev === 'tear' || e.ev === 'close') this.player.shake = 1;
        if (e.ev === 'crumble') this.arena.pillarsFall();
        break;
      case 'tiles':
        for (const i of e.ids) this.world.tileGone.add(i);
        this.arena.dropTiles(e.ids);
        this.arena.pillarsFall();
        this.player.shake = 1;
        audio.play('explode');
        break;
      case 'dyn':
        if (e.key === 'pillars') {
          for (let k = 0; k < 8; k += 2) this.world.dynOpen.add(`pillar_${k}`);
          this.arena.pillarsFall();
        } else {
          this.world.dynOpen.add(e.key);
          this.wv.setDyn(e.key, true);
          audio.play('door');
        }
        break;
      case 'knots':
        this.knots = e.list;
        this.wv.setGateKnots(this.knots);
        audio.play('knot');
        break;
      case 'grab':
        if (this.me(e.id)) {
          this.player.grabbed = true;
          this.ui.toast('GEPACKT! Verbündete müssen den Sackmeister 4× treffen!', 'boss');
        }
        break;
      case 'grabEnd':
        if (this.me(e.id)) {
          this.player.grabbed = false;
          this.player.kb.set(e.kbx, e.kbz);
          this.player.vy = 6;
        }
        break;
      case 'pull':
        if (this.world.zoneAt(P.x, P.z).kind === 'arena') this.player.pull = { x: e.x, z: e.z, s: e.s, until: e.until };
        break;
      case 'tp':
        if (this.me(e.to ?? '')) this.player.teleport(e.x, e.y, e.z);
        // nicht in die eigene Kamera sprühen, sonst ist das Bild kurz weiß
        if (!this.me(e.to ?? '')) this.particles.emit(e.x, e.y + 1, e.z, 20, { color: 0x9fe8ff, speed: 3, up: 3, size: 0.3 });
        audio.play('portal');
        break;
      case 'chest':
        this.wv.openChest(e.id);
        audio.play('chest');
        {
          const c = this.wv.chests.get(e.id)?.root.position;
          if (c) this.particles.emit(c.x, c.y + 0.8, c.z, 40, { color: 0xffd040, color2: 0xffffff, speed: 4, up: 5, size: 0.2, life: 1.3, grav: 4, drag: 1 });
        }
        break;
      case 'coins':
        audio.play('coin');
        break;
      case 'pu': {
        const d = POWERUP_MAP[e.id];
        if (d) {
          this.ui.banner(`${d.name}${e.n > 1 ? ' ×' + e.n : ''}`, `${RARITY_NAMES[d.rarity]} · ${d.desc}`);
          this.particles.emit(P.x, P.y + 1.5, P.z, 40, { color: d.color, color2: RARITY_COLORS[d.rarity], speed: 5, up: 6, size: 0.35, life: 1.2, grav: 3 });
        }
        audio.play('level');
        break;
      }
      case 'lore':
        this.ui.showLore(e.page);
        break;
      case 'level':
        this.ui.banner(`Stufe ${e.lvl}!`, '+1 Fähigkeitspunkt (K öffnet den Fähigkeitsbaum)');
        break;
      case 'fx':
        this.onFx(e);
        break;
      case 'snd':
        audio.play(e.s, e as any);
        break;
      case 'down':
        if (this.me(e.id)) this.ui.toast('Du bist niedergestreckt! Ein Verbündeter kann dich wiederbeleben (E halten).', 'warn');
        break;
      case 'died':
        audio.play('death');
        break;
      case 'respawned':
        if (this.me(e.id)) this.ui.hideDeath();
        break;
      case 'revived':
        audio.play('level');
        break;
      case 'gameover':
        this.input.unlock();
        this.ui.showGameOver(e);
        audio.setMusic('none');
        break;
      case 'victory':
        this.victory = 0;
        this.victoryData = e;
        audio.setMusic('victory');
        break;
      case 'whisper':
        this.ui.subtitle('???', e.text);
        this.showSkyFace();
        audio.play('whisper');
        break;
      case 'build+':
        this.addBuilding(e.b);
        if (near(e.b.x, e.b.z, 30)) this.puff(e.b.x, e.b.y + 0.2, e.b.z, 14, DUST_COL[this.biome] ?? 0xa09070, 1.2);
        break;
      case 'pz':
        this.pz.set(e.id, e.pz);
        if (this.ui.panel === 'station' && this.ui.stationId === e.id) this.ui.render();
        break;
      case 'build-':
        this.pz.delete(e.id);
        if (this.ui.panel === 'station' && this.ui.stationId === e.id) this.ui.close();
        {
          const bm = this.wv.buildings.get(e.id)?.position;
          if (bm && near(bm.x, bm.z, 40)) {
            this.puff(bm.x, bm.y + 0.3, bm.z, 14, DUST_COL[this.biome] ?? 0xa09070, 0.9);
            this.dust.emit(bm.x, bm.y + 0.8, bm.z, 16, { color: 0x8a6a40, color2: 0xb0b0b0, speed: 5, up: 4, size: 0.14, life: 0.9, grav: 16, spread: 0.8 });
            audio.play('wood', bm);
          }
        }
        this.wv.removeBuilding(e.id);
        this.world.removeDynBox(e.id);
        break;
      case 'drop+':
        this.wv.addDrop(e.d);
        break;
      case 'drop-':
        if (e.by && this.me(e.by)) this.wv.flyDrop(e.id);
        else this.wv.removeDrop(e.id);
        break;
    }
  }

  private onFx(e: GameEvent) {
    switch (e.k) {
      case 'level':
        this.particles.emit(e.x, e.y + 1, e.z, 30, { color: 0xffe080, speed: 3, up: 6, size: 0.3, life: 1.2, grav: 2, spread: 1 });
        break;
      case 'nova':
        this.particles.ring(e.x, e.y, e.z, e.r, 40, 0xb080ff, 2);
        this.particles.emit(e.x, e.y + 1, e.z, 30, { color: 0xc0a0ff, speed: 10, up: 1, size: 0.4, life: 0.6, grav: 0 });
        break;
      case 'chain':
        // Blitz als Funkenspur zu jedem getroffenen Gegner
        for (const pt of e.pts ?? []) for (let k = 0; k <= 8; k++) this.particles.emit(e.x + (pt[0] - e.x) * k / 8, e.y + (pt[1] - e.y) * k / 8, e.z + (pt[2] - e.z) * k / 8, 2, { color: 0xbfeaff, speed: 1, up: 0, size: 0.3, life: 0.35, grav: 0 });
        break;
      case 'boom':
        this.particles.emit(e.x, e.y, e.z, 40, { color: 0xff8030, color2: 0xffe060, speed: 9, up: 3, size: 0.5, life: 0.6, grav: 4 });
        this.particles.ring(e.x, e.y - 0.8, e.z, e.r ?? 5, 30, 0xff6020, 2);
        this.puff(e.x, e.y, e.z, 24, 0x4a4440, 2);
        break;
      case 'phoenix':
        this.particles.emit(e.x, e.y + 1, e.z, 60, { color: 0xff8020, color2: 0xffe060, speed: 6, up: 7, size: 0.45, life: 1.4, grav: 2, spread: 1 });
        this.ui.toast('PHÖNIX! Du erhebst dich aus der Asche.', 'good');
        break;
      case 'slam':
        this.particles.ring(e.x, e.y, e.z, e.r ?? 4, 30, 0xc0a070, 2);
        this.puff(e.x, e.y + 0.2, e.z, 24, DUST_COL[this.biome] ?? 0xa09070, 2);
        this.player.shake = Math.max(this.player.shake, 0.5);
        break;
      case 'summon':
      case 'tp':
        this.particles.emit(e.x, e.y + 1, e.z, 24, { color: 0xb070ff, speed: 4, up: 3, size: 0.35, life: 0.8, grav: 0, spread: 1.5 });
        break;
      case 'knot':
        this.particles.emit(e.x, e.y + 1.5, e.z, 40, { color: 0xd6c08a, color2: 0xd6f5ff, speed: 9, up: 5, size: 0.4, life: 1, grav: 6 });
        audio.play('knot', e as any);
        break;
    }
  }

  private onBossEvent(e: GameEvent) {
    const def = BOSSES[e.boss];
    if (!def) return;
    if (e.k === 'start') {
      this.ui.bossTitle(def.name, def.title);
      if (def.id === 'sackmeister') {
        this.intro = 0;
        this.introBoss = def.id;
        this.input.unlock();
        audio.setMusic('sackmeister');
        this.music = 'sackmeister';
      } else {
        audio.play('roar');
      }
    } else if (e.k === 'phase') {
      if (def.id === 'sackmeister') {
        const m: MusicKind = e.phase >= 2 ? 'sackmeister3' : 'sackmeister2';
        audio.setMusic(m);
        this.music = m;
        this.ui.banner(e.phase >= 2 ? 'PHASE III' : 'PHASE II', e.phase >= 2 ? 'Die absolute Eskalation' : 'Die Entfesselung');
      } else this.ui.banner(`${def.name} wird wütend!`, 'Neue Angriffe');
      audio.play('roar');
      this.player.shake = 0.8;
    } else if (e.k === 'dead') {
      this.bossesDone.add(def.id);
      this.ui.bossBar(null);
      this.boss = null;
      if (def.id !== 'sackmeister') {
        this.ui.banner(`${def.name} BESIEGT`, def.trophy ? `Trophäe: ${ITEMS[def.trophy]?.name ?? ''}` : 'Ein großer Sieg');
        audio.play('level');
      }
      this.music = 'none';
    } else if (e.k === 'reset') {
      this.ui.bossBar(null);
      this.boss = null;
      this.intro = -1;
      this.ui.toast(`${def.name} kehrt zu seiner Ruhestätte zurück.`, 'warn');
    }
  }

  private showSkyFace() {
    if (!this.skyFace) {
      const bust = buildSackmeisterBust(false);
      bust.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = new THREE.MeshBasicMaterial({ color: 0x9fffd0, transparent: true, opacity: 0, fog: false, depthWrite: false, wireframe: true });
          m.castShadow = false;
        }
      });
      bust.scale.setScalar(45);
      this.skyFace = bust;
      this.scene.add(bust);
    }
    this.skyFaceT = 0;
  }

  // ======================= Hauptschleife =======================
  private frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.renderer.info.autoReset = false; // zwei Durchgänge (Welt + Arm) zusammen zählen
    this.renderer.info.reset();
    const time = this.clock.elapsedTime;
    this.transport.update(dt);
    if (!this.ready) {
      this.cel.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }
    const P = this.player;
    P.simTime = this.simTime;
    const uiOpen = this.ui.anyOpen() || this.intro >= 0 || this.victory >= 0;
    this.input.enabled = !this.ui.blocking();
    // Hotbar / Tasten
    if (!uiOpen && this.you) this.handleKeys();
    // Spieler
    const ctx: PlayerCtx = {
      world: this.world,
      input: this.input,
      you: this.you,
      stats: this.stats,
      send: (m: ClientMsg) => this.transport.send(m),
      act: (a: Action) => this.transport.send({ t: 'act', a }),
      camera: this.camera,
      lockables: () => this.lockables(),
      toast: (t, k) => this.ui.toast(t, k),
      uiOpen,
      placing: !!this.placeGhost,
      boss: !!this.boss,
    };
    P.update(dt, ctx);
    // Zone / Biom
    const zone = this.world.zoneAt(P.pos.x, P.pos.z);
    this.zoneKind = zone.kind;
    this.dungeonId = zone.kind === 'dungeon' ? zone.id : -1;
    this.biome = zone.kind === 'island' ? this.world.biomeAt(P.pos.x, P.pos.z) : -1;
    if (zone.kind === 'island') {
      const ex = Math.floor(((P.pos.x + 560) / 1120) * 96);
      const ez = Math.floor(((P.pos.z + 560) / 1120) * 96);
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 10 && ex + i >= 0 && ex + i < 96 && ez + j >= 0 && ez + j < 96) this.explored[(ez + j) * 96 + ex + i] = 1;
    }
    // Lokales Rig
    const rig = this.myRig;
    rig.root.position.copy(P.pos);
    rig.root.rotation.y = P.yaw;
    const held = this.you?.inv[this.you.sel]?.id ?? '';
    const hd = held ? ITEMS[held] : undefined;
    setRigWeapon(rig, hd && (hd.weapon || hd.tool) ? held : '');
    if (this.you) setRigArmor(rig, this.you.eq.head ?? '', this.you.eq.chest ?? '', this.you.eq.legs ?? '');
    poseRig(rig, P.anim, P.animT, P.walkPhase, hd?.weapon?.type ?? hd?.tool?.type ?? '');
    rig.root.visible = this.intro >= 9.5 || this.victory >= 0; // eigener Körper nur in Zwischensequenzen
    this.updateRemotes(dt);
    this.updateEnemies(this.hitStop > 0 ? dt * 0.08 : dt);
    this.hitStop -= dt;
    this.updateProjs(dt);
    this.updatePlacement();
    this.updateInteract(dt);
    // Kamera
    if (this.intro >= 0) this.updateIntro(dt);
    else if (this.victory >= 0) this.updateVictory(dt);
    else P.updateCamera(this.camera);
    audio.listener.x = P.pos.x;
    audio.listener.y = P.pos.y;
    audio.listener.z = P.pos.z;
    // Umgebung
    this.updateEnvironment(dt, time);
    this.particles.update(dt);
    this.dust.update(dt);
    this.moveFx();
    this.fireFx(dt);
    this.tele.update(this.simTime);
    this.dmg.update(dt, this.camera);
    this.wv.update(dt, time, this.camera.position, this.biome, zone.kind === 'island');
    const bossEnt = this.boss ? this.enemies.get(this.boss.id) : undefined;
    this.arena.update(dt, time, this.boss?.def === 'sackmeister' ? this.boss.phase : 0, !!bossEnt);
    this.updateMusic();
    // HUD
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.5);
    this.ui.frame(dt, this);
    // Autosave
    if (this.transport instanceof LocalTransport && this.settings.autosave) {
      this.autosaveT -= dt;
      if (this.autosaveT <= 0) {
        this.autosaveT = 60;
        if (this.you && this.you.st === 0 && !this.boss) this.transport.save();
      }
    }
    // Werkzeug in eigenem Durchgang darüber; beides zusammen bekommt Cel-Umrisse
    this.vm.syncLights(this.sky.hemi, this.sky.sun);
    this.vm.update(dt, this.camera, { item: held === 'stone' || held === 'flint' ? held : rig.weaponId, type: hd?.weapon?.type ?? hd?.tool?.type ?? '', anim: P.anim, t: P.animT, phase: P.walkPhase, moving: P.anim === 'walk' || P.anim === 'run', visible: this.intro < 0 && this.victory < 0 && !this.ui.anyOpen() });
    this.cel.render(this.scene, this.camera, this.vm.scene);
    this.input.endFrame();
  }

  lockables() {
    const out: { id: number; x: number; y: number; z: number; h: number }[] = [];
    for (const e of this.enemies.values()) {
      if (e.s === 5 || e.dying >= 0) continue;
      const h = e.boss ? e.boss.height : (e.view?.height ?? 1.5) * (e.snap.sc || 1);
      out.push({ id: e.id, x: e.root.position.x, y: e.root.position.y, z: e.root.position.z, h });
    }
    return out;
  }

  private handleKeys() {
    const I = this.input;
    const y = this.you!;
    for (let i = 0; i < 8; i++) if (I.hit('Digit' + (i + 1))) this.select(i);
    if (I.mouse.wheel && !this.placeGhost) this.select((y.sel + (I.mouse.wheel > 0 ? 1 : 7)) % 8);
    if (I.hit('KeyR') && this.placeGhost) this.placeRot = (this.placeRot + Math.PI / 4) % (Math.PI * 2);
    if (I.mouse.wheel && this.placeGhost) this.placeRot = (this.placeRot + (I.mouse.wheel > 0 ? 1 : -1) * (Math.PI / 4) + Math.PI * 2) % (Math.PI * 2);
    if (I.hit('KeyG')) this.transport.send({ t: 'act', a: { k: 'drop', slot: y.sel, all: I.down('ShiftLeft') } });
    if (I.hit('KeyX')) {
      if (this.demolishTarget >= 0) this.transport.send({ t: 'act', a: { k: 'demolish', id: this.demolishTarget } });
      else this.ui.toast('Schau ein Bauwerk aus der Nähe an, um es mit X abzubauen.', 'info');
    }
    if (I.hit('KeyE')) this.interact();
    if (y.st === 2 && I.hit('Space')) this.transport.send({ t: 'act', a: { k: 'respawn' } });
  }

  select(i: number) {
    if (!this.you || this.you.sel === i) return;
    this.you.sel = i;
    this.transport.send({ t: 'act', a: { k: 'select', slot: i } });
    this.ui.onYou(this.you, this.stats);
    audio.play('ui');
  }

  private updatePlacement() {
    const held = this.you?.inv[this.you.sel]?.id ?? '';
    const d = held ? ITEMS[held] : undefined;
    const want = d?.place && this.you?.st === 0 && !this.ui.anyOpen() ? d.place : '';
    if (want !== this.placeType) {
      if (this.placeGhost) this.scene.remove(this.placeGhost);
      this.placeGhost = null;
      this.placeType = want;
      if (want) {
        const g = buildingModel(want);
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.material = new THREE.MeshBasicMaterial({ color: 0x80ff80, transparent: true, opacity: 0.45, depthWrite: false });
        });
        this.placeGhost = g;
        this.scene.add(g);
      }
    }
    if (!this.placeGhost) return;
    const P = this.player;
    const fx = -Math.sin(P.camYaw);
    const fz = -Math.cos(P.camYaw);
    let x = P.pos.x + fx * 3.5;
    let z = P.pos.z + fz * 3.5;
    x = Math.round(x * 2) / 2;
    z = Math.round(z * 2) / 2;
    const y = this.world.groundAt(x, z);
    this.placeGhost.position.set(x, y, z);
    this.placeGhost.rotation.y = this.placeRot;
    const zone = this.world.zoneAt(x, z);
    let ok = zone.kind !== 'arena' && !(zone.kind === 'island' && y < 0.2) && y > -500;
    for (const b of this.wv.buildings.values()) if (Math.hypot(b.position.x - x, b.position.z - z) < 1.2) ok = false;
    this.placeOk = ok;
    this.placeGhost.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (m.material as THREE.MeshBasicMaterial).color.set(ok ? 0x80ff80 : 0xff6060);
    });
    if (this.input.mouse.lP && this.input.locked && ok && this.you) {
      this.transport.send({ t: 'act', a: { k: 'place', slot: this.you.sel, x, z, rot: this.placeRot } });
    }
  }

  private updateInteract(dt: number) {
    const P = this.player.pos;
    const w = this.world;
    let best: Game['interactTarget'] = null;
    let bd = 1e9;
    const consider = (type: string, id: number, label: string, x: number, z: number, r: number, key?: string) => {
      const d = Math.hypot(x - P.x, z - P.z);
      if (d < r && d < bd) {
        bd = d;
        best = { type, id, label, x, z, key };
      }
    };
    if (this.zoneKind === 'island' || this.zoneKind === 'dungeon') {
      for (let i = 0; i < w.nodes.length; i++) {
        const n = w.nodes[i];
        if (Math.abs(n.x - P.x) > 4 || Math.abs(n.z - P.z) > 4) continue;
        const t = NODE_TYPES[n.t];
        if (!t.interact || w.nodeDead.has(i)) continue;
        consider('node', i, `${t.name} sammeln`, n.x, n.z, 3.2);
      }
      for (const c of w.chests) if (!this.wv.chests.get(c.id)?.open) consider('chest', c.id, `${c.rich ? 'Prunktruhe' : 'Truhe'} öffnen · ${chestPrice(c.rich, this.day)} Gold`, c.x, c.z, 3.2);
      for (const l of w.lores) consider('lore', l.id, 'Runenstein lesen', l.x, l.z, 3.5);
      if (Math.hypot(w.gate.x - P.x, w.gate.z - P.z) < 14 && this.knots.length < 4) consider('gate', 0, `Knoten einsetzen (${this.knots.length}/4)`, w.gate.x, w.gate.z, 14);
    }
    for (const [id, b] of this.wv.buildings) {
      const t: string = b.userData.type;
      if (!STATION_TYPES.has(t) || Math.abs(b.position.y - P.y) > 4) continue;
      consider('station', id, `${ITEMS[t]?.name ?? t} benutzen`, b.position.x, b.position.z, 3.4);
    }
    for (const p of w.portals) {
      const r = p.kind === 'gate' ? 7 : 3.8;
      if (p.kind === 'gate' && this.knots.length < 4) continue;
      consider('portal', p.id, p.label, p.x, p.z, r);
    }
    // Abbauen: das Bauwerk, auf das man schaut (oder in dem man fast steht)
    const fx = -Math.sin(this.player.camYaw), fz = -Math.cos(this.player.camYaw);
    let dd = 1e9;
    this.demolishTarget = -1;
    for (const [id, b] of this.wv.buildings) {
      const dx = b.position.x - P.x, dz = b.position.z - P.z, d = Math.hypot(dx, dz);
      if (d > 4 || Math.abs(b.position.y - P.y) > 4) continue;
      if ((d < 1.2 || (dx * fx + dz * fz) / d > 0.55) && d < dd) {
        dd = d;
        this.demolishTarget = id;
      }
    }
    // Wiederbeleben
    for (const [id, r] of this.remotes) {
      if (r.snap.st !== 1) continue;
      consider('revive', 0, `${r.snap.n} wiederbeleben (E halten)`, r.rig.root.position.x, r.rig.root.position.z, 2.8, id);
    }
    this.interactTarget = best;
    const t = this.interactTarget as Game['interactTarget'];
    if (t?.type === 'revive' && this.input.down('KeyE') && this.you?.st === 0) {
      this.reviveHold += dt;
      if (this.reviveHold >= 1.6) {
        this.transport.send({ t: 'act', a: { k: 'revive', target: t.key! } });
        this.reviveHold = 0;
      }
    } else this.reviveHold = 0;
  }

  private interact() {
    const t = this.interactTarget;
    if (!t || t.type === 'revive') return;
    if (t.type === 'station') return this.ui.openStation(t.id);
    this.transport.send({ t: 'act', a: { k: 'interact', type: t.type as any, id: t.id } });
    if (t.type === 'node') this.player.setBusy('harvest', 0.4);
  }

  private updateRemotes(dt: number) {
    const a = 1 - Math.exp(-dt * 12);
    for (const r of this.remotes.values()) {
      const root = r.rig.root;
      const ox = root.position.x;
      const oz = root.position.z;
      root.position.x += (r.tx - root.position.x) * a;
      root.position.y += (r.ty - root.position.y) * a;
      root.position.z += (r.tz - root.position.z) * a;
      root.rotation.y += Math.atan2(Math.sin(r.tr - root.rotation.y), Math.cos(r.tr - root.rotation.y)) * a;
      const sp = Math.hypot(root.position.x - ox, root.position.z - oz) / Math.max(dt, 1e-4);
      r.walk += dt * Math.min(12, sp * 1.4);
      r.animT += dt;
      const w = r.snap.w ? ITEMS[r.snap.w] : undefined;
      poseRig(r.rig, r.anim, r.animT, r.walk, w?.weapon?.type ?? w?.tool?.type ?? '');
    }
  }

  private updateEnemies(dt: number) {
    const a = 1 - Math.exp(-dt * 10);
    for (const [id, e] of this.enemies) {
      const root = e.root;
      const ox = root.position.x;
      const oz = root.position.z;
      if (e.dying < 0) {
        root.position.x += (e.tx - root.position.x) * a;
        root.position.y += (e.ty - root.position.y) * a;
        root.position.z += (e.tz - root.position.z) * a;
        root.rotation.y += Math.atan2(Math.sin(e.tr - root.rotation.y), Math.cos(e.tr - root.rotation.y)) * a;
      }
      const sp = Math.hypot(root.position.x - ox, root.position.z - oz) / Math.max(dt, 1e-4);
      e.moving = sp > 0.6;
      e.walk += dt * Math.min(14, sp * 1.6);
      e.t += dt;
      e.st += dt;
      if (e.view && e.age < 0.35) {
        e.age += dt;
        const k = Math.min(1, e.age / 0.35);
        e.view.root.scale.setScalar(e.snap.sc * (1 - (1 - k) * (1 - k)));
      }
      e.flash = Math.max(0, e.flash - dt);
      if (e.boss) {
        const anim = e.dying >= 0 || e.s === 5 ? 'death' : e.s === 4 ? 'stagger' : e.a || 'idle';
        e.boss.update(anim, dt, e.moving, e.snap.ph);
        for (const m of e.boss.mats) {
          if (e.flash > 0) m.emissive.setRGB(0.6, 0.6, 0.6);
          else if (!m.userData.phaseGlow) m.emissive.setRGB(e.snap.sh === 2 ? 0.35 : 0, e.snap.sh === 2 ? 0.3 : 0, 0);
        }
        if (e.snap.sh === 1 && Math.random() < 0.3) this.particles.emit(root.position.x + (Math.random() - 0.5) * 6, root.position.y + Math.random() * e.boss.height, root.position.z + (Math.random() - 0.5) * 6, 1, { color: 0xd6f5ff, speed: 1, up: 1, size: 0.5, life: 0.6, grav: 0 });
      } else if (e.view) {
        poseEnemy(e.view, e.dying >= 0 ? 5 : e.s, e.dying >= 0 ? e.dying : e.st, e.t, e.walk, dt, e.flash / 0.15);
        for (const m of e.view.flashMats) m.emissive.setRGB(e.flash > 0 ? 0.8 : m.userData.baseE?.r ?? 0, e.flash > 0 ? 0.8 : m.userData.baseE?.g ?? 0, e.flash > 0 ? 0.8 : m.userData.baseE?.b ?? 0);
      }
      if (e.view && e.dying < 0 && e.moving && (e.view.kind === 'brute' || e.view.kind === 'animal') && Math.random() < dt * 6 && root.position.distanceToSquared(this.camera.position) < 1600)
        this.dust.emit(root.position.x, root.position.y + 0.1, root.position.z, 2, { color: DUST_COL[this.biome] ?? 0xa09070, speed: 1.5, up: 0.8, size: 0.3, life: 0.8, grav: 0, drag: 3, grow: 1 });
      if (e.dying >= 0) {
        e.dying += dt;
        if (!e.boss && e.dying >= 0.55 && e.dying - dt < 0.55) this.puff(root.position.x, root.position.y + 0.2, root.position.z, 12, DUST_COL[this.biome] ?? 0xa09070, 1);
        const limit = e.boss ? (e.d === 'sackmeister' ? 11 : 4) : 1.8;
        if (!e.boss) {
          // erst umfallen (Pose), kurz liegen bleiben, dann versinken und verblassen
          if (e.dying > 1.0) root.position.y -= dt * 1.1;
          root.scale.setScalar(Math.max(0.01, Math.min(1, (limit - e.dying) / 0.45)));
        }
        if (e.dying > limit) {
          if (e.boss) this.particles.emit(root.position.x, root.position.y + 2, root.position.z, 60, { color: 0xffe0a0, speed: 8, up: 6, size: 0.5, life: 1.5, grav: 3, spread: 3 });
          this.removeEnemy(id);
        }
      }
    }
  }

  private updateProjs(dt: number) {
    for (const p of this.projs.values()) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.m.position.set(p.x, p.y, p.z);
      if (p.k === 'arrow' || p.k === 'enemyArrow') this.dust.emit(p.x, p.y, p.z, 1, { color: 0xe8e0d0, speed: 0, up: 0, size: 0.07, life: 0.25, grav: 0, spread: 0 });
      else this.particles.emit(p.x, p.y, p.z, 2, { color: PROJ_COLORS[p.k] ?? 0xffffff, color2: 0xffffff, speed: 0.6, up: 0, size: 0.28, life: 0.4, grav: 0, spread: 0.15 });
    }
  }

  /** Staubwolke aus deckenden Pixeln, wächst und verblasst */
  private puff(x: number, y: number, z: number, n: number, color: number, r = 1) {
    this.dust.emit(x, y, z, n, { color, color2: 0xffffff, speed: 3 * r, up: 0.6, size: 0.28 * r, life: 1.1, grav: -0.4, drag: 3, grow: 1.5, spread: r });
  }

  /** Treffer an Baum, Fels oder Erz: Splitter, Funken, Blätter */
  private nodeFx(n: { x: number; y: number; z: number }, id: string, big: boolean) {
    const k = big ? 3 : 1;
    const wood = NODE_TYPES.find((t) => t.id === id)?.tool !== 'pickaxe';
    this.dust.emit(n.x, n.y + 1.2, n.z, 10 * k, { color: wood ? 0x8a6a40 : 0x8a8a90, color2: wood ? 0xd0a870 : 0x5a5a60, speed: 6, up: 3.5, size: 0.14, life: 0.9, grav: 16, spread: 0.6 });
    const leaf = LEAF_COL[id];
    if (leaf) this.dust.emit(n.x, n.y + 4, n.z, 6 * k, { color: leaf, color2: 0xd0e080, speed: 2, up: 0.5, size: 0.16, life: 2.5, grav: 1.2, drag: 2, spread: 3 });
    if (!wood) this.particles.emit(n.x, n.y + 1.2, n.z, 8 * k, { color: ORE_SPARK[id] ?? 0xffc060, color2: 0xffffff, speed: 9, up: 3, size: 0.12, life: 0.35, grav: 14 });
  }

  private deathFx(ent: EnemyEnt) {
    const p = ent.root.position;
    const h = ent.view?.height ?? 1.6;
    this.puff(p.x, p.y + 0.4, p.z, 18, 0xd8d0c0, 1.2);
    this.particles.emit(p.x, p.y + h * 0.6, p.z, 26, { color: 0xffd080, color2: 0xffffff, speed: 2.5, up: 3, size: 0.2, life: 1.6, grav: -1, drag: 1.5, spread: 0.8 });
  }

  /** Landen, Sprinten, Ausweichen, ins Wasser springen */
  private moveFx() {
    const P = this.player;
    const p = P.pos;
    const col = this.zoneKind === 'island' ? DUST_COL[this.biome] ?? 0xa09070 : 0x8a8070;
    if (P.onGround && !this.wasGround && this.lastVy < -6) this.puff(p.x, p.y + 0.1, p.z, 6 + Math.min(16, Math.round(-this.lastVy)), col, 0.8);
    const dodge = P.busy === 'dodge';
    if (dodge && !this.wasDodge) this.puff(p.x, p.y + 0.1, p.z, 10, col, 0.7);
    if (P.onGround && (P.anim === 'run' || dodge) && Math.random() < 0.25) this.dust.emit(p.x, p.y + 0.05, p.z, 1, { color: col, speed: 1, up: 0.6, size: 0.3, life: 0.6, grav: 0, drag: 3, grow: 1 });
    if (P.swimming && !this.wasSwim) this.dust.emit(p.x, p.y + 0.3, p.z, 30, { color: 0xd0f0ff, color2: 0x80c0e0, speed: 4, up: 6, size: 0.15, life: 0.9, grav: 16 });
    this.wasGround = P.onGround;
    this.wasDodge = dodge;
    this.wasSwim = P.swimming;
    this.lastVy = P.vy;
  }

  /** Glut und Rauch über Lagerfeuern, Fackeln, Öfen, Schreinschalen, Kaminen und Verliesfackeln */
  private fireFx(dt: number) {
    const cam = this.camera.position;
    const ember = (x: number, y: number, z: number, rate: number) => {
      if (Math.random() < dt * rate) this.particles.emit(x, y, z, 1, { color: 0xff8a30, color2: 0xffe070, speed: 0.6, up: 1.8, size: 0.1, life: 1.4, grav: -0.5, drag: 0.5, spread: 0.3 });
    };
    const smoke = (x: number, y: number, z: number, rate: number) => {
      if (Math.random() < dt * rate) this.dust.emit(x, y, z, 1, { color: 0x6a6560, color2: 0x9a9590, speed: 0.3, up: 1.2, size: 0.4, life: 2.6, grav: -0.2, drag: 0.3, grow: 3, spread: 0.2 });
    };
    if (cam.y < -100) {
      for (const t of this.wv.dungeonDecor.torches) if (Math.abs(t.x - cam.x) + Math.abs(t.z - cam.z) < 30) ember(t.x, t.y + 0.2, t.z, 3);
      return;
    }
    for (const b of this.wv.buildings.values()) {
      const t = b.userData.type;
      if ((t !== 'campfire' && t !== 'torch' && t !== 'furnace') || b.position.distanceToSquared(cam) > 45 * 45) continue;
      const f = b.getObjectByName('flame');
      if (!f) continue;
      f.getWorldPosition(tmpV);
      const big = t === 'campfire';
      ember(tmpV.x, tmpV.y + 0.2, tmpV.z, big ? 14 : 5);
      smoke(tmpV.x, tmpV.y + 0.7, tmpV.z, big ? 5 : 2);
    }
    for (const s of this.world.structures) {
      if ((s.kind !== 'shrine' && s.kind !== 'hut') || Math.abs(s.x - cam.x) + Math.abs(s.z - cam.z) > 70) continue;
      const c = Math.cos(s.rot ?? 0), sn = Math.sin(s.rot ?? 0);
      // gleiche Drehung wie in buildShrines (-rot um die y-Achse)
      const at = (lx: number, lz: number) => [s.x + lx * c - lz * sn, s.z + lx * sn + lz * c];
      if (s.kind === 'hut') {
        const [x, z] = at(2.1, -1.4);
        smoke(x, s.y + 6.3, z, 3);
      } else for (const [lx, lz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
        const [x, z] = at(lx, lz);
        ember(x, s.y + 4.7, z, 4);
      }
    }
  }

  private updateIntro(dt: number) {
    const t0 = this.intro;
    this.intro += dt;
    const bossEnt = [...this.enemies.values()].find((e) => e.d === this.introBoss);
    const t = this.intro;
    const crossed = (x: number) => t0 < x && t >= x;
    const S = 1.35; // Größenfaktor des Modells
    this.ui.letterbox(true);
    if (bossEnt) {
      const b = bossEnt.root.position;
      const yaw = bossEnt.root.rotation.y;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      let cam: THREE.Vector3;
      let look: THREE.Vector3;
      if (t < 4) {
        // langsame Fahrt von weit auf den gelangweilten Riesen auf dem Thron
        const k = t / 4;
        cam = new THREE.Vector3(b.x + fx * (40 - k * 18) * S + fz * 10, b.y + (14 - k * 4) * S, b.z + fz * (40 - k * 18) * S - fx * 10);
        look = new THREE.Vector3(b.x, b.y + 5 * S, b.z);
      } else if (t < 7.5) {
        // Großaufnahme Gesicht: Aufstehen, Nacken knacken
        const k = (t - 4) / 3.5;
        cam = new THREE.Vector3(b.x + fx * 11 * S - fz * (4 - k * 6) * S, b.y + (7 + k * 2.5) * S, b.z + fz * 11 * S + fx * (4 - k * 6) * S);
        look = new THREE.Vector3(b.x, b.y + (7.6 + k * 2.6) * S, b.z);
      } else {
        // Brüllen: Kamera unten, wackelt
        cam = new THREE.Vector3(b.x + fx * 17 * S, b.y + 3 * S, b.z + fz * 17 * S);
        look = new THREE.Vector3(b.x, b.y + 9 * S, b.z);
        this.player.shake = 0.7;
      }
      this.camera.position.lerp(cam, 1 - Math.exp(-dt * 3));
      if (t < 0.05) this.camera.position.copy(cam);
      if (this.player.shake > 0) this.camera.position.x += (Math.random() - 0.5) * this.player.shake * 0.6;
      this.camera.lookAt(look);
      if (crossed(7.6)) audio.play('roar');
      if (crossed(2.2)) audio.play('yawn');
    }
    if (crossed(3)) this.ui.bossTitle('SACKMEISTER', 'Hüter des Urbeutels · Der, der alles einsackt');
    if (t > 10 || this.input.hit('Escape') && t > 1.5) {
      this.intro = -1;
      this.ui.letterbox(false);
      this.input.lock();
    }
  }

  private updateVictory(dt: number) {
    const t0 = this.victory;
    this.victory += dt;
    const t = this.victory;
    const crossed = (x: number) => t0 < x && t >= x;
    this.ui.letterbox(true);
    const bossEnt = [...this.enemies.values()].find((e) => e.d === 'sackmeister');
    const target = bossEnt ? bossEnt.root.position.clone() : new THREE.Vector3(ARENA.x, ARENA.y, ARENA.z - 14);
    const ang = t * 0.25;
    const cam = new THREE.Vector3(target.x + Math.sin(ang) * 26, target.y + 9 + t * 0.6, target.z + Math.cos(ang) * 26);
    this.camera.position.lerp(cam, 1 - Math.exp(-dt * 2));
    this.camera.lookAt(target.x, target.y + 5, target.z);
    if (crossed(3.5)) this.ui.subtitle('Sackmeister', 'Na gut... dann... eben... zu.');
    if (t > 5 && Math.random() < 0.5) this.particles.emit(target.x + (Math.random() - 0.5) * 30, target.y + 25, target.z + (Math.random() - 0.5) * 30, 2, { color: 0xffe080, color2: 0xffffff, speed: 1, up: -2, size: 0.4, life: 3, grav: 1 });
    if (crossed(11)) {
      this.ui.letterbox(false);
      this.input.unlock();
      this.ui.showVictory(this.victoryData);
    }
  }

  private updateEnvironment(dt: number, time: number) {
    const P = this.player.pos;
    const fogFarBase = this.gfx === 'low' ? 240 : this.gfx === 'medium' ? 330 : 420;
    const fog = this.scene.fog as THREE.Fog;
    this.sky.sun.shadow.camera.updateProjectionMatrix();
    if (this.zoneKind === 'island') {
      this.sky.mesh.visible = this.sky.stars.visible = true;
      const bfog = BIOMES[this.biome]?.fog ?? 0xbfd8e8;
      this.sky.update(this.dayT, new THREE.Vector3(P.x, 0, P.z), this.worldEv, bfog, this.scene, fogFarBase * (this.biome === BIOME.SWAMP ? 0.55 : 1));
      const night = this.dayT > 0.62 && this.dayT < 0.97;
      this.torch.distance = 26;
      this.torch.intensity = night ? 6 : 0;
      this.torch.position.set(P.x, P.y + 2.4, P.z);
      // Wetter
      const ambient = this.gfx === 'low' ? 1 : 3;
      for (let i = 0; i < ambient; i++) {
        const x = P.x + (Math.random() - 0.5) * 50;
        const z = P.z + (Math.random() - 0.5) * 50;
        if (this.biome === BIOME.SNOW) this.particles.emit(x, P.y + 14, z, 1, { color: 0xffffff, speed: 0.5, up: -3, size: 0.18, life: 5, grav: 0, spread: 0 });
        else if (this.biome === BIOME.VOLCANO) this.particles.emit(x, P.y + Math.random() * 10, z, 1, { color: Math.random() < 0.2 ? 0xff6a20 : 0x6a5a5a, speed: 0.4, up: 0.6, size: 0.15, life: 4, grav: 0, spread: 0 });
        else if (this.biome === BIOME.SWAMP && night) this.particles.emit(x, P.y + 1 + Math.random() * 3, z, 1, { color: 0x9aff6a, speed: 0.6, up: 0.2, size: 0.2, life: 3, grav: 0, spread: 0 });
        else if (this.biome === BIOME.FOLD) this.particles.emit(x, P.y + Math.random() * 8, z, 1, { color: 0xc6a8ff, speed: 0.5, up: 0.8, size: 0.2, life: 3, grav: 0, spread: 0 });
        else if (this.biome === BIOME.FOREST && night) this.particles.emit(x, P.y + 0.6 + Math.random() * 2.5, z, 1, { color: 0xd8ff70, speed: 0.6, up: 0.1, size: 0.16, life: 3, grav: 0, spread: 0 });
        else if (this.biome === BIOME.DESERT) this.dust.emit(x, P.y + Math.random() * 2, z, 1, { color: 0xe8d0a0, speed: 0.3, up: 0, size: 0.08, life: 3, grav: 0, spread: 0, vel: [3, 0.2, 1] });
        else if (this.biome === BIOME.FOREST && !night && Math.random() < 0.3) this.particles.emit(x, P.y + 6, z, 1, { color: 0x9ac040, speed: 0.8, up: -0.6, size: 0.15, life: 6, grav: 0.1, spread: 0 });
      }
      if (this.worldEv === 'sternschnuppe' && night && Math.random() < 0.05) this.particles.emit(P.x + (Math.random() - 0.5) * 200, 120, P.z - 150, 10, { color: 0xffffff, speed: 20, up: -10, size: 1.5, life: 1.2, grav: 0, spread: 2 });
    } else if (this.zoneKind === 'dungeon') {
      this.sky.mesh.visible = this.sky.stars.visible = false;
      this.sky.sunDisk.visible = this.sky.moonDisk.visible = false;
      const def = DUNGEON_DEFS[this.dungeonId] ?? DUNGEON_DEFS[0];
      const bg = new THREE.Color(def.wall).multiplyScalar(0.25);
      this.scene.background = bg;
      fog.color.copy(bg);
      fog.near = 8;
      fog.far = 62;
      this.sky.sun.intensity = 0.55;
      this.sky.sun.color.set(0xffe0b0);
      this.sky.sun.position.set(P.x + 20, P.y + 60, P.z + 10);
      this.sky.sun.target.position.copy(P);
      // Grundhelligkeit: Räume müssen lesbar bleiben, Atmosphäre kommt über Nebel und Akzentfarbe
      // Toon-Materialien reagieren stärker auf Licht als die alten PBR-Materialien: Tönung und Fackel daher sparsamer
      this.sky.hemi.intensity = 1.25;
      this.sky.hemi.color.set(0xffffff).lerp(new THREE.Color(def.accent), 0.15);
      this.sky.hemi.groundColor.set(def.wall);
      this.torch.distance = 36;
      this.torch.intensity = 20 + Math.sin(time * 13) * 1.5;
      this.torch.position.set(P.x, P.y + 2.6, P.z);
      if (this.simTime < this.blizzardUntil) for (let i = 0; i < 6; i++) this.particles.emit(P.x + (Math.random() - 0.5) * 30, P.y + 4, P.z + (Math.random() - 0.5) * 30, 1, { color: 0xffffff, speed: 2, up: -1, size: 0.25, life: 2, grav: 0, spread: 0 });
    } else {
      // Arena
      this.sky.mesh.visible = this.sky.stars.visible = false;
      this.sky.sunDisk.visible = this.sky.moonDisk.visible = false;
      const dark = this.arena.darkness;
      const bg = new THREE.Color(0x2a1a10).lerp(new THREE.Color(0x120404), dark);
      this.scene.background = bg;
      fog.color.copy(bg);
      fog.near = 40 - dark * 25;
      fog.far = 190 - dark * 90;
      this.sky.sun.intensity = 0.6 - dark * 0.4;
      this.sky.sun.color.set(0xffd8a0);
      this.sky.sun.position.set(P.x + 30, P.y + 80, P.z + 20);
      this.sky.sun.target.position.copy(P);
      this.sky.hemi.intensity = 0.7 - dark * 0.35;
      this.sky.hemi.color.set(0xffd8a0).lerp(new THREE.Color(0xff6040), dark);
      this.sky.hemi.groundColor.set(0x4a3020);
      this.torch.distance = 26;
      this.torch.intensity = 4 + dark * 8;
      this.torch.position.set(P.x, P.y + 2.6, P.z);
    }
    this.wv.cullDist = fog.far;
    // Himmelsgesicht
    if (this.skyFace && this.skyFaceT >= 0) {
      this.skyFaceT += dt;
      const o = this.skyFaceT < 2 ? this.skyFaceT / 2 : this.skyFaceT > 7 ? Math.max(0, 1 - (this.skyFaceT - 7) / 2) : 1;
      this.skyFace.position.set(P.x - 300, 160, P.z - 420);
      this.skyFace.lookAt(P.x, 40, P.z);
      this.skyFace.visible = this.zoneKind === 'island';
      this.skyFace.traverse((m) => ((m as THREE.Mesh).isMesh ? (((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = o * 0.35) : 0));
      if (this.skyFaceT > 9) this.skyFaceT = -1;
    }
  }

  private updateMusic() {
    let want: MusicKind;
    if (this.victory >= 0) want = 'victory';
    else if (this.boss) {
      if (this.boss.def === 'sackmeister') want = this.boss.phase >= 2 ? 'sackmeister3' : this.boss.phase >= 1 ? 'sackmeister2' : 'sackmeister';
      else want = this.boss.def === 'glutkoloss' ? 'boss2' : 'boss1';
    } else if (this.zoneKind === 'dungeon') want = 'dungeon';
    else if (this.zoneKind === 'arena') want = 'dungeon';
    else want = this.dayT > 0.62 && this.dayT < 0.97 ? 'night' : 'day';
    if (want !== this.music) {
      this.music = want;
      audio.setMusic(want);
    }
  }

  // ======================= Hilfen für die UI =======================
  stations(): Set<string> {
    const s = new Set<string>(['hand']);
    const P = this.player.pos;
    for (const b of this.wv.buildings.values()) {
      if (Math.hypot(b.position.x - P.x, b.position.z - P.z) < 6.5 && Math.abs(b.position.y - P.y) < 6) s.add(b.userData.type);
    }
    return s;
  }
  act(a: Action) {
    this.transport.send({ t: 'act', a });
  }
  xpProgress() {
    if (!this.you) return 0;
    return Math.min(1, this.you.xp / xpForLevel(this.you.lvl));
  }
  save(): boolean {
    return this.transport instanceof LocalTransport ? this.transport.save() : false;
  }
  setPaused(p: boolean) {
    if (this.transport.local) this.transport.paused = p;
  }
}
