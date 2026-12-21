// Lokaler Spieler: Bewegung, Kamera, Soulslike-Kampfsteuerung.
import * as THREE from 'three';
import { ITEMS, type WeaponStats } from '../../shared/items';
import { type Stats } from '../../shared/skills';
import { WATER, type World } from '../../shared/world';
import { F_BLOCK, F_IFRAME, F_PARRY, F_SPRINT, type Action, type ClientMsg, type YouMsg } from '../../shared/protocol';
import { clamp, angleDiff } from '../../shared/rng';
import type { Input } from './input';
import { audio } from '../audio';

export interface PlayerCtx {
  world: World;
  input: Input;
  you: YouMsg | null;
  stats: Stats;
  send(m: ClientMsg): void;
  act(a: Action): void;
  camera: THREE.PerspectiveCamera;
  lockables(): { id: number; x: number; y: number; z: number; h: number }[];
  toast(text: string, kind?: string): void;
  uiOpen: boolean;
  placing: boolean;
  boss: boolean;
}

type Busy = '' | 'light' | 'heavy' | 'dodge' | 'draw' | 'cast' | 'nova' | 'eat' | 'hurt' | 'stagger' | 'harvest';

const FISTS: WeaponStats = { type: 'sword', damage: 4, speed: 1.2, range: 2.3, arc: 1.6, stamina: 6, poise: 4, crit: 0.05, combo: 2 };

export class Player {
  pos = new THREE.Vector3();
  vy = 0;
  yaw = 0; // Blickrichtung des Charakters
  camYaw = 0;
  camPitch = 0;
  onGround = true;
  swimming = false;
  stamina = 100;
  staminaDelay = 0;
  anim = 'idle';
  animT = 0;
  walkPhase = 0;
  busy: Busy = '';
  busyT = 0;
  busyDur = 0;
  hitSent = false;
  combo = 0;
  comboWindow = 0;
  heavyQueued = false;
  dodgeDir = new THREE.Vector2();
  iframeT = 0;
  blockT = -1; // Zeit seit Blockbeginn (-1 = kein Block)
  kb = new THREE.Vector2();
  slip = new THREE.Vector2();
  pull: { x: number; z: number; s: number; until: number } | null = null;
  slowT = 0;
  rootT = 0;
  freezeT = 0;
  grabbed = false;
  lockId = -1;
  sendT = 0;
  drawT = 0;
  st = 0; // 0 lebend, 1 niedergestreckt, 2 tot
  interactHold = 0;
  voidSent = 0;
  simTime = 0;
  shake = 0;

  constructor(x: number, y: number, z: number) {
    this.pos.set(x, y, z);
  }

  held(ctx: PlayerCtx): string {
    return ctx.you?.inv[ctx.you.sel]?.id ?? '';
  }
  weapon(ctx: PlayerCtx): WeaponStats {
    const id = this.held(ctx);
    return (id && ITEMS[id]?.weapon) || FISTS;
  }

  teleport(x: number, y: number, z: number) {
    this.pos.set(x, y, z);
    this.vy = 0;
    this.kb.set(0, 0);
    this.slip.set(0, 0);
    this.pull = null;
  }

  onHit(e: { dmg: number; kbx: number; kbz: number; blocked: boolean; guardBreak: boolean; eff: string }) {
    this.kb.x += e.kbx;
    this.kb.y += e.kbz;
    this.shake = Math.min(1, this.shake + (e.blocked ? 0.2 : 0.5));
    if (e.guardBreak) {
      this.setBusy('stagger', 0.9);
      this.blockT = -1;
    } else if (!e.blocked && e.dmg > 0 && (this.busy === '' || this.busy === 'light' || this.busy === 'draw' || this.busy === 'eat' || this.busy === 'harvest')) {
      if (e.dmg > 6) this.setBusy('hurt', 0.32);
    }
    if (e.eff === 'slow' || e.eff === 'chill') this.slowT = 3;
    if (e.eff === 'root') this.rootT = 1.6;
    if (e.eff === 'freeze') this.freezeT = 1.2;
  }

  setBusy(b: Busy, dur: number) {
    this.busy = b;
    this.busyT = 0;
    this.busyDur = dur;
    this.hitSent = false;
  }

  /** Haupt-Update, liefert true wenn ein Interagieren-Tastendruck konsumiert werden soll. */
  update(dt: number, ctx: PlayerCtx) {
    const { input, world } = ctx;
    const st = ctx.stats;
    this.st = ctx.you?.st ?? 0;
    const alive = this.st === 0;
    // ---- Kamera-Eingabe ----
    if (input.locked) {
      const sens = 0.0024 * input.sensitivity;
      this.camYaw -= input.mouse.dx * sens;
      this.camPitch -= input.mouse.dy * sens * (input.invertY ? -1 : 1);
      this.camPitch = clamp(this.camPitch, -1.5, 1.5);
    }
    // ---- Timer ----
    this.slowT = Math.max(0, this.slowT - dt);
    this.rootT = Math.max(0, this.rootT - dt);
    this.freezeT = Math.max(0, this.freezeT - dt);
    this.iframeT = Math.max(0, this.iframeT - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.comboWindow <= 0 && this.busy !== 'light') this.combo = 0;
    const controllable = alive && !this.grabbed && this.freezeT <= 0 && !ctx.uiOpen;
    const ws = this.weapon(ctx);
    const heldId = this.held(ctx);
    const heldDef = heldId ? ITEMS[heldId] : undefined;
    // ---- Lock-On ----
    if (controllable && (input.hit('KeyT') || input.hit('KeyZ') || input.mouse.mP)) {
      if (this.lockId >= 0) this.lockId = -1;
      else {
        let best = -1;
        let bs = 1e9;
        const fwd = new THREE.Vector2(Math.sin(this.camYaw + Math.PI), Math.cos(this.camYaw + Math.PI));
        for (const e of ctx.lockables()) {
          const dx = e.x - this.pos.x;
          const dz = e.z - this.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 35) continue;
          const dot = (dx * fwd.x + dz * fwd.y) / (d || 1);
          const score = d * (1.6 - dot);
          if (score < bs) {
            bs = score;
            best = e.id;
          }
        }
        this.lockId = best;
      }
    }
    const lockT = this.lockId >= 0 ? ctx.lockables().find((e) => e.id === this.lockId) : undefined;
    if (this.lockId >= 0 && (!lockT || Math.hypot(lockT.x - this.pos.x, lockT.z - this.pos.z) > 45)) this.lockId = -1;
    if (lockT) {
      // Kamera schaut zum Ziel
      const want = Math.atan2(lockT.x - this.pos.x, lockT.z - this.pos.z) + Math.PI;
      this.camYaw += angleDiff(this.camYaw, want) * Math.min(1, dt * 6);
    }
    // ---- Bewegungseingabe ----
    let mx = 0;
    let mz = 0;
    if (controllable) {
      if (input.down('KeyW')) mz += 1;
      if (input.down('KeyS')) mz -= 1;
      if (input.down('KeyA')) mx += 1;
      if (input.down('KeyD')) mx -= 1;
    }
    const camF = new THREE.Vector2(-Math.sin(this.camYaw), -Math.cos(this.camYaw));
    const camR = new THREE.Vector2(-camF.y, camF.x);
    const move = new THREE.Vector2(camF.x * mz + camR.x * -mx, camF.y * mz + camR.y * -mx);
    if (move.lengthSq() > 0) move.normalize();
    // ---- Umgebung ----
    const ground = world.groundAt(this.pos.x, this.pos.z);
    const zone = world.zoneAt(this.pos.x, this.pos.z);
    this.swimming = zone.kind === 'island' && ground < WATER - 1.3 && this.pos.y < WATER - 0.4;
    let zoneEff = '';
    if (zone.kind === 'dungeon') {
      const d = world.dungeons[zone.id];
      for (const z of d.zones) if (Math.hypot(z.x - this.pos.x, z.z - this.pos.z) < z.r) zoneEff = z.kind;
    }
    // ---- Aktionen ----
    const busyMove = this.busy === '' || this.busy === 'draw' || this.busy === 'eat' || this.busy === 'cast';
    let sprint = controllable && input.down('ShiftLeft') && move.lengthSq() > 0 && this.stamina > 1 && this.blockT < 0 && this.busy === '' && !this.swimming;
    if (sprint) {
      this.stamina -= st.sprintCost * dt;
      this.staminaDelay = 0.5;
    }
    const canAct = controllable && !this.swimming && this.st === 0 && this.rootT <= 0;
    // Ausweichen
    if (canAct && (input.hit('KeyQ') || input.hit('ControlLeft') || input.hit('AltLeft')) && (this.busy === '' || this.busy === 'light' && this.busyT > this.busyDur * 0.55 || this.busy === 'draw' || this.busy === 'hurt') && this.stamina >= st.dodgeCost * 0.5) {
      this.stamina -= st.dodgeCost;
      this.staminaDelay = 0.7;
      const d = move.lengthSq() > 0 ? move.clone() : new THREE.Vector2(-Math.sin(this.yaw), -Math.cos(this.yaw));
      this.dodgeDir.copy(d);
      this.yaw = Math.atan2(d.x, d.y);
      this.setBusy('dodge', 0.5);
      this.iframeT = 0.36;
      this.blockT = -1;
      audio.play('dodge');
    }
    // Blocken / Parieren (rechte Maustaste) – nicht mit Bogen/Stab
    const canBlock = ws.type !== 'bow' && ws.type !== 'staff';
    if (canAct && input.mouse.r && canBlock && (this.busy === '' || this.busy === 'light' && this.busyT > this.busyDur * 0.6)) {
      if (this.blockT < 0) {
        this.blockT = 0;
        if (this.busy === 'light') this.busy = '';
      } else this.blockT += dt;
    } else if (!input.mouse.r || !canAct) this.blockT = -1;
    // Platzieren übernimmt die linke Maustaste
    const lmbFree = !ctx.placing;
    if (canAct && lmbFree && this.blockT < 0) {
      const kind = heldDef?.kind;
      if (heldDef?.food && input.mouse.lP && this.busy === '') {
        this.setBusy('eat', 0.9);
      } else if (ws.type === 'bow' && heldDef?.weapon) {
        if (input.mouse.l && (this.busy === '' || this.busy === 'draw')) {
          if (this.busy === '') {
            this.setBusy('draw', 99);
            this.drawT = 0;
          }
          this.drawT += dt * st.drawSpeed;
        }
        if (input.mouse.lR && this.busy === 'draw') {
          const charge = Math.min(1, this.drawT / 1.0);
          if (this.stamina >= 4) {
            this.stamina -= 4 + charge * 4;
            this.staminaDelay = 0.6;
            const dir = this.aimDir(ctx);
            ctx.act({ k: 'shoot', x: this.pos.x, y: this.pos.y, z: this.pos.z, dx: dir.x, dy: dir.y, dz: dir.z, charge });
            audio.play('bow', this.pos);
          }
          this.setBusy('', 0);
          this.busy = '';
          this.drawT = 0;
        }
      } else if (ws.type === 'staff' && heldDef?.weapon) {
        if (input.mouse.lP && this.busy === '' && this.stamina >= 8 * st.staffCost) {
          this.stamina -= 10 * st.staffCost;
          this.staminaDelay = 0.6;
          this.setBusy('cast', 0.45 / ws.speed);
        }
        if (input.hit('KeyF') && this.busy === '' && this.stamina >= 30 * st.staffCost) {
          this.stamina -= 32 * st.staffCost;
          this.staminaDelay = 0.9;
          this.setBusy('nova', 0.9);
        }
      } else if (kind !== 'placeable') {
        // Nahkampf / Werkzeuge / Fäuste
        const lightDur = 0.62 / (ws.speed * st.attackSpeed);
        const wantLight = input.mouse.lP;
        const wantHeavy = input.hit('KeyF');
        if (wantLight && this.stamina > 1) {
          if (this.busy === '') this.startLight(ws, lightDur, st);
          else if (this.busy === 'light' && this.busyT > this.busyDur * 0.2) this.comboWindowQueued = true;
        }
        if (wantHeavy && this.busy === '' && this.stamina > 1) {
          this.stamina -= ws.stamina * 2.2;
          this.staminaDelay = 0.9;
          this.setBusy('heavy', 1.05 / (ws.speed * Math.sqrt(st.attackSpeed)));
          audio.play('heavy', this.pos);
        }
      }
    }
    // ---- Busy-Ablauf ----
    if (this.busy) {
      this.busyT += dt;
      const k = this.busyT / this.busyDur;
      if (this.busy === 'light' && !this.hitSent && k > 0.42) {
        this.hitSent = true;
        ctx.act({ k: 'attack', kind: 'light', combo: this.combo, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw });
      }
      if (this.busy === 'heavy' && !this.hitSent && k > 0.58) {
        this.hitSent = true;
        ctx.act({ k: 'attack', kind: 'heavy', combo: 0, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw });
        this.shake = Math.max(this.shake, 0.25);
      }
      if (this.busy === 'cast' && !this.hitSent && k > 0.5) {
        this.hitSent = true;
        const dir = this.aimDir(ctx);
        ctx.act({ k: 'cast', x: this.pos.x, y: this.pos.y, z: this.pos.z, dx: dir.x, dy: dir.y, dz: dir.z, heavy: false });
      }
      if (this.busy === 'nova' && !this.hitSent && k > 0.55) {
        this.hitSent = true;
        ctx.act({ k: 'cast', x: this.pos.x, y: this.pos.y, z: this.pos.z, dx: 0, dy: 0, dz: 1, heavy: true });
      }
      if (this.busy === 'eat' && !this.hitSent && k > 0.7) {
        this.hitSent = true;
        if (ctx.you) ctx.act({ k: 'use', slot: ctx.you.sel });
      }
      if (k >= 1) {
        const was = this.busy;
        this.busy = '';
        if (was === 'light') {
          if (this.comboWindowQueued && this.stamina > 1 && canAct) {
            this.combo = (this.combo + 1) % Math.max(1, ws.combo);
            this.comboWindowQueued = false;
            this.startLight(ws, 0.62 / (ws.speed * st.attackSpeed), st, true);
          } else {
            this.comboWindow = 0.45;
            this.combo = (this.combo + 1) % Math.max(1, ws.combo);
          }
        }
      }
    }
    // ---- Bewegung ----
    let speed = sprint ? 8.6 : 5.6;
    speed *= st.speedMul;
    if (this.swimming) speed = 3.6;
    if (this.slowT > 0) speed *= 0.5;
    if (zoneEff === 'sand') speed *= 0.55;
    if (this.blockT >= 0) speed *= 0.45;
    if (this.busy === 'draw' || this.busy === 'cast' || this.busy === 'eat') speed *= 0.45;
    if (this.st === 1) speed = 1.1;
    let vx = 0;
    let vz = 0;
    if (this.busy === 'dodge') {
      const k = this.busyT / this.busyDur;
      const sp = k < 0.7 ? 13.5 : 4;
      vx = this.dodgeDir.x * sp;
      vz = this.dodgeDir.y * sp;
    } else if (this.busy === 'light' || this.busy === 'heavy') {
      // kleiner Vorwärtsschritt beim Schlag
      const k = this.busyT / this.busyDur;
      const step = this.busy === 'heavy' ? (k > 0.4 && k < 0.65 ? 5 : 0) : k > 0.25 && k < 0.5 ? 3 : 0;
      vx = Math.sin(this.yaw) * step;
      vz = Math.cos(this.yaw) * step;
      // weiterlaufen beim Schlagen (wie in Muck): leicht fast volle, schwer halbe Geschwindigkeit
      if (controllable && this.rootT <= 0) {
        const f = this.busy === 'heavy' ? 0.5 : 0.85;
        vx += move.x * speed * f;
        vz += move.y * speed * f;
      }
    } else if ((busyMove || this.st === 1) && this.rootT <= 0 && controllable) {
      vx = move.x * speed;
      vz = move.y * speed;
    }
    if (this.busy === 'hurt' || this.busy === 'stagger') {
      vx *= 0;
      vz *= 0;
    }
    // Eis: Rutschen
    if (zoneEff === 'ice') {
      this.slip.x += (vx - this.slip.x) * Math.min(1, dt * 1.5);
      this.slip.y += (vz - this.slip.y) * Math.min(1, dt * 1.5);
      vx = this.slip.x;
      vz = this.slip.y;
    } else this.slip.set(vx, vz);
    // Rückstoß
    vx += this.kb.x;
    vz += this.kb.y;
    this.kb.multiplyScalar(Math.exp(-dt * 6));
    if (this.kb.lengthSq() < 0.01) this.kb.set(0, 0);
    // Sog (Einsacken)
    if (this.pull && this.simTime < this.pull.until && alive) {
      const dx = this.pull.x - this.pos.x;
      const dz = this.pull.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      vx += (dx / d) * this.pull.s;
      vz += (dz / d) * this.pull.s;
    } else this.pull = null;
    // Ausrichtung
    if (lockT && this.busy !== 'dodge' && alive) {
      this.yaw = Math.atan2(lockT.x - this.pos.x, lockT.z - this.pos.z);
    } else if (this.busy !== 'dodge' && alive) {
      // Ich-Perspektive: Körper und Angriffe zeigen immer in Blickrichtung
      this.yaw = this.camYaw + Math.PI;
    }
    // Integration + Kollision (Hangbegrenzung)
    if (!this.grabbed && this.st !== 2) {
      const nx = this.pos.x + vx * dt;
      const nz = this.pos.z + vz * dt;
      const ng = world.groundAt(nx, nz);
      const tooSteep = this.onGround && ng > this.pos.y + 0.9 && ng > WATER;
      if (!tooSteep) {
        this.pos.x = nx;
        this.pos.z = nz;
      } else {
        // entlang gleiten
        const gx = world.groundAt(nx, this.pos.z);
        if (gx <= this.pos.y + 0.9) this.pos.x = nx;
        else {
          const gz = world.groundAt(this.pos.x, nz);
          if (gz <= this.pos.y + 0.9) this.pos.z = nz;
        }
      }
      const p = { x: this.pos.x, z: this.pos.z };
      world.collide(p, 0.45);
      this.pos.x = p.x;
      this.pos.z = p.z;
    }
    // Springen / Schwerkraft
    const g2 = world.groundAt(this.pos.x, this.pos.z);
    if (this.swimming) {
      this.vy = 0;
      this.pos.y += (WATER - 1.1 - this.pos.y) * Math.min(1, dt * 5);
      if (g2 > this.pos.y) this.pos.y = g2;
      this.onGround = false;
    } else {
      if (controllable && input.hit('Space') && this.onGround && this.busy === '' && this.st === 0 && this.rootT <= 0) {
        this.vy = 8.2 * Math.sqrt(st.jumpMul); // Höhe ~ v², daher Wurzel
        this.onGround = false;
      }
      this.vy -= 24 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= g2) {
        if (this.vy < -22 && g2 > -500) {
          // Fallschaden wird serverseitig nicht modelliert – nur Kamerawackeln
          this.shake = 0.5;
        }
        this.pos.y = g2;
        this.vy = 0;
        this.onGround = true;
      } else if (this.pos.y > g2 + 0.25) this.onGround = false;
      // Wasser von oben
      if (zone.kind === 'island' && g2 < WATER - 1.3 && this.pos.y < WATER - 1.0) this.swimming = true;
    }
    // Sturz ins Nichts
    if (this.pos.y < -60 && zone.kind !== 'dungeon' && alive) {
      if (this.simTime > this.voidSent) {
        ctx.act({ k: 'void' });
        this.voidSent = this.simTime + 1.5;
      }
      this.pos.y = Math.max(this.pos.y, -80);
      this.vy = Math.max(this.vy, -5);
    }
    if (zone.kind === 'dungeon' && this.pos.y < -260 && alive && this.simTime > this.voidSent) {
      ctx.act({ k: 'void' });
      this.voidSent = this.simTime + 1.5;
    }
    // ---- Ausdauer ----
    this.staminaDelay -= dt;
    if (this.staminaDelay <= 0 && this.busy !== 'dodge' && !sprint) {
      const regen = st.staminaRegen * (this.blockT >= 0 ? 0.35 : 1) * (this.swimming ? 0.5 : 1);
      this.stamina = Math.min(st.maxStamina, this.stamina + regen * dt);
    }
    this.stamina = clamp(this.stamina, -20, st.maxStamina);
    // ---- Animation ----
    let anim = 'idle';
    const hspeed = Math.hypot(vx, vz);
    if (this.st === 2) anim = 'dead';
    else if (this.st === 1) anim = 'downed';
    else if (this.grabbed) anim = 'grabbed';
    else if (this.busy === 'light') anim = 'atk' + (this.combo % 3);
    else if (this.busy === 'heavy') anim = 'heavy';
    else if (this.busy === 'dodge') anim = 'dodge';
    else if (this.busy === 'draw') anim = 'draw' + Math.min(9, Math.floor(this.drawT * 9));
    else if (this.busy === 'cast') anim = 'cast';
    else if (this.busy === 'nova') anim = 'nova';
    else if (this.busy === 'eat') anim = 'eat';
    else if (this.busy === 'hurt' || this.busy === 'stagger') anim = 'hurt';
    else if (this.blockT >= 0) anim = 'block';
    else if (this.swimming) anim = 'swim';
    else if (!this.onGround) anim = 'jump';
    else if (hspeed > 6.5) anim = 'run';
    else if (hspeed > 0.5) anim = 'walk';
    if (anim !== this.anim) {
      this.anim = anim;
      this.animT = 0;
    }
    this.animT += dt;
    this.walkPhase += dt * (anim === 'run' ? 11 : anim === 'swim' ? 5 : 8) * (hspeed > 0.3 ? 1 : 0);
    // ---- Status an Server ----
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 0.05;
      let f = 0;
      if (this.iframeT > 0) f |= F_IFRAME;
      if (this.blockT >= 0) f |= F_BLOCK;
      if (this.blockT >= 0 && this.blockT < st.parryWindow) f |= F_PARRY;
      if (sprint) f |= F_SPRINT;
      ctx.send({ t: 'state', p: [+this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2)], r: +this.yaw.toFixed(2), a: this.anim, f, s: Math.round(this.stamina) });
    }
  }
  private comboWindowQueued = false;
  private startLight(ws: WeaponStats, dur: number, st: Stats, chained = false) {
    if (!chained && this.comboWindow <= 0) this.combo = 0;
    this.stamina -= ws.stamina;
    this.staminaDelay = 0.7;
    this.setBusy('light', dur);
    this.comboWindowQueued = false;
    audio.play('swing', this.pos);
    void st;
  }
  aimDir(ctx: PlayerCtx): THREE.Vector3 {
    const lockT = this.lockId >= 0 ? ctx.lockables().find((e) => e.id === this.lockId) : undefined;
    if (lockT) {
      return new THREE.Vector3(lockT.x - this.pos.x, lockT.y + lockT.h * 0.5 - (this.pos.y + 1.5), lockT.z - this.pos.z).normalize();
    }
    const d = new THREE.Vector3();
    ctx.camera.getWorldDirection(d);
    // Zielpunkt etwas vor der Kamera -> vom Spieler aus anvisieren
    const target = ctx.camera.position.clone().addScaledVector(d, 40);
    return target.sub(new THREE.Vector3(this.pos.x, this.pos.y + 1.5, this.pos.z)).normalize();
  }

  /** Ich-Perspektive: Kamera auf Augenhöhe, Blick aus camYaw/camPitch. */
  updateCamera(cam: THREE.PerspectiveCamera) {
    const eye = this.st === 2 ? 0.35 : this.st === 1 || this.grabbed ? 0.6 : this.busy === 'dodge' ? 0.95 : this.swimming ? 1.25 : 1.6;
    this.eyeY += (eye - this.eyeY) * 0.25;
    cam.position.set(this.pos.x, this.pos.y + this.eyeY + (this.anim === 'walk' || this.anim === 'run' ? Math.abs(Math.cos(this.walkPhase)) * 0.05 : 0), this.pos.z);
    if (this.shake > 0) {
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.25;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.25;
    }
    const cp = Math.cos(this.camPitch);
    cam.lookAt(cam.position.x - Math.sin(this.camYaw) * cp, cam.position.y + Math.sin(this.camPitch), cam.position.z - Math.cos(this.camYaw) * cp);
  }
  private eyeY = 1.6;
}
