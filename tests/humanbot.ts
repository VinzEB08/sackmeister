// Menschenähnlicher Kampf-Bot: echte Laufgeschwindigkeit, Reaktionszeit, Fehler, Ausweichrolle mit
// Unverwundbarkeit, Ausdauer, Heiltränke – kein Gott-Modus, keine Teleports im Kampf.
// Wird von tests/balance.test.ts benutzt, um Kampfdauer und Fairness zu messen.
import { Sim } from '../shared/sim';
import { ARENA } from '../shared/world';
import { ITEMS } from '../shared/items';
import { SKILLS } from '../shared/skills';
import { TICK_DT, F_IFRAME, F_SPRINT, F_BLOCK, type GameEvent } from '../shared/protocol';
import { Rng } from '../shared/rng';

export interface BotProfile {
  name: string;
  reaction: number; // Sekunden, bis eine Bodenmarkierung bemerkt wird
  reactionJitter: number;
  miss: number; // Wahrscheinlichkeit, eine Markierung zu übersehen
  greed: number; // 0..1: wie oft trotz drohender Gefahr noch zugeschlagen wird
  potions: number;
}
export const SKILLED: BotProfile = { name: 'geübt', reaction: 0.3, reactionJitter: 0.12, miss: 0.08, greed: 0.15, potions: 10 };
export const AVERAGE: BotProfile = { name: 'durchschnittlich', reaction: 0.42, reactionJitter: 0.2, miss: 0.2, greed: 0.3, potions: 10 };

export interface Attempt {
  won: boolean;
  seconds: number;
  bossHpLeft: number;
  phase: number;
  potionsUsed: number;
  dodges: number;
  hitsTaken: number;
  dmgTaken: number;
  killedBy: string;
  topDamage: [string, number][];
}

/** Rüstet einen Spieler aus, wie er am Ende einer normalen Partie etwa dasteht. */
export function equipEndgame(sim: Sim, pid: string, weapon: string, tier: number, level: number) {
  const p = sim.players.get(pid)!;
  sim.handle(pid, { t: 'act', a: { k: 'cheat', cmd: 'level', arg: String(level - 1) } });
  for (const s of ['head', 'chest', 'legs'] as const) p.eq[s] = `${s}_${tier}`;
  p.eq.trinket = tier >= 6 ? 'tr_emberheart' : null;
  p.inv = p.inv.map(() => null);
  p.inv[0] = { id: `${weapon}_${tier}`, n: 1 };
  p.sel = 0;
  // Fähigkeitspunkte gierig in Nahkampf, Verteidigung, Ausdauer, Überleben
  const order = ['melee', 'defense', 'stamina', 'survival'];
  for (let pass = 0; pass < 6; pass++)
    for (const br of order)
      for (const s of SKILLS.filter((x) => x.branch === br)) sim.handle(pid, { t: 'act', a: { k: 'skill', id: s.id } });
  p.hp = sim.statsOf(p).maxHp;
  p.dirty = true;
  sim.drainEvents();
}

export function fightSackmeister(sim: Sim, pid: string, prof: BotProfile, seed: number, maxSeconds = 1200): Attempt {
  const rng = new Rng(seed);
  const p = sim.players.get(pid)!;
  const st = () => sim.statsOf(p);
  const w = sim.world;
  const wid = p.inv[0]!.id;
  const ws = ITEMS[wid].weapon!;
  p.inv[1] = { id: 'potion_heal', n: prof.potions };
  // Eingang der Arena
  let x = ARENA.x;
  let z = ARENA.z + ARENA.r - 8;
  sim.handle(pid, { t: 'act', a: { k: 'cheat', cmd: 'tp', arg: 'arena' } });
  let yaw = Math.PI;
  let stamina = st().maxStamina;
  let staminaDelay = 0;
  let busy = '';
  let busyT = 0;
  let busyDur = 0;
  let sentHit = false;
  let iframeT = 0;
  let kbx = 0;
  let kbz = 0;
  let pull: { x: number; z: number; s: number; until: number } | null = null;
  let grabbed = false;
  let combo = 0;
  let comboWindow = 0;
  const noticed = new Map<number, boolean>();
  const res: Attempt = { won: false, seconds: 0, bossHpLeft: 1, phase: 0, potionsUsed: 0, dodges: 0, hitsTaken: 0, dmgTaken: 0, killedBy: '', topDamage: [] };
  const dmgBy = new Map<string, number>();
  let lastAtk = '?';
  let t0 = -1;
  const ground = (ax: number, az: number) => w.groundAt(ax, az);
  const okPos = (ax: number, az: number) => Math.hypot(ax - ARENA.x, az - ARENA.z) < ARENA.r - 1.5 && ground(ax, az) > -500;

  const steps = Math.round(maxSeconds / TICK_DT);
  for (let i = 0; i < steps; i++) {
    const now = sim.time;
    const boss = [...sim.enemies.values()].find((e) => e.boss?.def.id === 'sackmeister' && e.state !== 'dead');
    if (boss && t0 < 0) t0 = now;
    const knots = [...sim.enemies.values()].filter((e) => e.def.arch === 'knot' && e.state !== 'dead');
    const target = knots.length ? knots.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b)) : boss;
    const S = st();
    // ---------- Wahrnehmung ----------
    const threats: { fire: number; h: any }[] = [];
    for (const h of sim.hazards.values()) {
      if (h.team === 'player' || h.done) continue;
      if (!noticed.has(h.id)) {
        const react = prof.reaction + rng.next() * prof.reactionJitter;
        if (now - h.born < react) continue;
        noticed.set(h.id, rng.next() >= prof.miss);
      }
      if (!noticed.get(h.id)) continue;
      threats.push({ fire: h.fire, h });
    }
    const inThreat = (ax: number, az: number, within: number) => threats.filter((t) => t.fire - now < within && sim.hazardContains(t.h, ax, az, 0.7));
    // ---------- Entscheidung ----------
    let mvx = 0;
    let mvz = 0;
    let sprint = false;
    let block = false;
    const alive = p.state === 0;
    if (busy) busyT += TICK_DT;
    if (busy && busyT >= busyDur) busy = '';
    comboWindow -= TICK_DT;
    if (alive && !grabbed) {
      const danger = inThreat(x, z, 2.2);
      if (danger.length) {
        const soon = Math.min(...danger.map((d) => d.fire)) - now;
        // Ausweg suchen: Richtung, in der man rechtzeitig aus allen Markierungen ist
        let best: { dx: number; dz: number; score: number } | null = null;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const dx = Math.sin(a);
          const dz = Math.cos(a);
          const reach = Math.max(0, soon - 0.1) * 8.2;
          const ex = x + dx * reach;
          const ez = z + dz * reach;
          if (!okPos(ex, ez)) continue;
          if (inThreat(ex, ez, 3).length) continue;
          const tg = target ? Math.hypot(target.x - ex, target.z - ez) : 0;
          const score = reach - tg * 0.05;
          if (!best || score > best.score) best = { dx, dz, score };
        }
        const canDodge = (busy === '' || (busy === 'light' && busyT > busyDur * 0.55)) && stamina >= S.dodgeCost * 0.5;
        if (soon < 0.28 && canDodge) {
          // Rolle so, dass die Unverwundbarkeit den Treffer abdeckt
          const d = best ?? { dx: -Math.sin(yaw), dz: -Math.cos(yaw) };
          stamina -= S.dodgeCost;
          staminaDelay = 0.7;
          busy = 'dodge';
          busyT = 0;
          busyDur = 0.5;
          iframeT = 0.36;
          yaw = Math.atan2(d.dx, d.dz);
          res.dodges++;
        } else if (soon < 0.3 && !canDodge && danger.every((d) => !d.h.ub) && busy !== 'dodge' && boss) {
          // keine Ausdauer zum Rollen: Deckung hoch
          block = true;
          yaw = Math.atan2(boss.x - x, boss.z - z);
        } else if (best && (busy === '' || busy === 'dodge')) {
          mvx = best.dx;
          mvz = best.dz;
          sprint = stamina > 15;
        }
      } else if (S.maxHp > 0 && p.hp < S.maxHp * 0.42 && busy === '' && (p.inv[1]?.n ?? 0) > 0 && inThreat(x, z, 1.4).length === 0) {
        // Abstand gewinnen und trinken
        sim.handle(pid, { t: 'act', a: { k: 'use', slot: 1 } });
        res.potionsUsed++;
        busy = 'eat';
        busyT = 0;
        busyDur = 1.0;
      } else if (target && busy === '') {
        const reach = ws.range + target.def.size * target.scale * 0.6 + (target.boss ? target.boss.def.size * 0.5 : 0);
        const d = Math.hypot(target.x - x, target.z - z);
        const want = reach - 0.8;
        if (d > want) {
          mvx = (target.x - x) / d;
          mvz = (target.z - z) / d;
          sprint = d > 10 && stamina > 40;
        } else {
          const risky = inThreat(x, z, 1.3).length > 0 || threats.some((t) => t.fire - now < 1.2 && sim.hazardContains(t.h, x, z, 2));
          const cost = ws.stamina;
          if (stamina >= cost && (!risky || rng.next() < prof.greed)) {
            if (comboWindow <= 0) combo = 0;
            stamina -= cost;
            staminaDelay = 0.7;
            busy = 'light';
            busyT = 0;
            busyDur = 0.62 / (ws.speed * S.attackSpeed);
            sentHit = false;
            yaw = Math.atan2(target.x - x, target.z - z);
          } else if (d < want - 2) {
            mvx = -(target.x - x) / d;
            mvz = -(target.z - z) / d;
          }
        }
      }
      if (busy === 'light' && !sentHit && busyT >= busyDur * 0.42) {
        sentHit = true;
        sim.handle(pid, { t: 'act', a: { k: 'attack', kind: 'light', combo, x, y: ground(x, z), z, yaw } });
        combo = (combo + 1) % ws.combo;
        comboWindow = 0.9;
      }
    }
    // ---------- Bewegung ----------
    let speed = sprint ? 8.6 : 5.6;
    speed *= S.speedMul ?? 1;
    if (busy === 'eat') speed *= 0.45;
    let vx = 0;
    let vz = 0;
    if (busy === 'dodge') {
      const k = busyT / busyDur;
      const sp = k < 0.7 ? 13.5 : 4;
      vx = Math.sin(yaw) * sp;
      vz = Math.cos(yaw) * sp;
    } else if (busy === 'light') {
      const k = busyT / busyDur;
      const step = k > 0.25 && k < 0.5 ? 3 : 0;
      vx = Math.sin(yaw) * step;
      vz = Math.cos(yaw) * step;
    } else if (busy === '' || busy === 'eat') {
      vx = mvx * speed;
      vz = mvz * speed;
      if (mvx || mvz) yaw = Math.atan2(mvx, mvz);
      if (busy === '' && target && !(mvx || mvz)) yaw = Math.atan2(target.x - x, target.z - z);
    }
    if (busy === 'hurt') {
      vx = 0;
      vz = 0;
    }
    vx += kbx;
    vz += kbz;
    kbx *= Math.exp(-TICK_DT * 6);
    kbz *= Math.exp(-TICK_DT * 6);
    if (pull && now < pull.until && alive) {
      const dx = pull.x - x;
      const dz = pull.z - z;
      const d = Math.hypot(dx, dz) || 1;
      vx += (dx / d) * pull.s;
      vz += (dz / d) * pull.s;
    } else pull = null;
    if (alive && !grabbed) {
      const nx = x + vx * TICK_DT;
      const nz = z + vz * TICK_DT;
      // Ein Mensch läuft nicht freiwillig in ein Loch – Rückstoß und Sog können ihn aber hineinwerfen
      const voluntary = Math.hypot(kbx, kbz) < 1 && !pull;
      if (!voluntary || okPos(nx, nz)) {
        x = nx;
        z = nz;
      }
      const pos = { x, y: 0, z };
      w.collide(pos as any, 0.45);
      x = pos.x;
      z = pos.z;
    }
    if (staminaDelay > 0) staminaDelay -= TICK_DT;
    else if (busy !== 'light' && busy !== 'dodge') stamina = Math.min(S.maxStamina, stamina + S.staminaRegen * TICK_DT * (sprint ? 0 : 1));
    if (sprint) stamina = Math.max(0, stamina - 14 * TICK_DT);
    iframeT -= TICK_DT;
    let y = ground(x, z);
    if (alive && y < -500) {
      sim.handle(pid, { t: 'act', a: { k: 'void' } });
      x = p.x;
      z = p.z;
      y = p.y;
    }
    if (alive && !grabbed) {
      let f = 0;
      if (iframeT > 0) f |= F_IFRAME;
      if (sprint) f |= F_SPRINT;
      if (block) f |= F_BLOCK;
      sim.handle(pid, { t: 'state', p: [x, y, z], r: yaw, a: 'idle', f, s: Math.round(stamina) });
    }
    // ---------- Simulation ----------
    const hpBefore = p.hp;
    sim.tick(TICK_DT);
    const evs: GameEvent[] = sim.drainEvents();
    for (const e of evs) {
      if (e.to && e.to !== pid) continue;
      if (e.e === 'bossAtk') lastAtk = e.name;
      if (e.e === 'hitP' && e.id === pid) {
        res.hitsTaken++;
        res.dmgTaken += e.dmg;
        dmgBy.set(lastAtk, (dmgBy.get(lastAtk) ?? 0) + e.dmg);
        kbx += e.kbx;
        kbz += e.kbz;
        if (!e.blocked && e.dmg > 0 && (busy === '' || busy === 'light' || busy === 'eat')) {
          busy = 'hurt';
          busyT = 0;
          busyDur = 0.35;
        }
      }
      if (e.e === 'stam' && e.cost) stamina = Math.max(0, stamina - e.cost);
      if (e.e === 'pull') pull = { x: e.x, z: e.z, s: e.s, until: e.until };
      if (e.e === 'grab' && e.id === pid) grabbed = true;
      if (e.e === 'grabEnd' && e.id === pid) {
        grabbed = false;
        kbx += e.kbx;
        kbz += e.kbz;
      }
      if (e.e === 'tp' && (!e.to || e.to === pid)) {
        x = e.x;
        z = e.z;
      }
      if (e.e === 'boss' && e.k === 'phase') res.phase = e.phase;
      if (e.e === 'boss' && e.k === 'dead' && e.boss === 'sackmeister') res.won = true;
    }
    if (hpBefore > 0 && p.hp <= 0 && !res.killedBy) res.killedBy = lastAtk;
    if (boss) res.bossHpLeft = Math.max(0, boss.hp) / boss.maxHp;
    if (res.won) {
      res.bossHpLeft = 0;
      break;
    }
    if (p.state !== 0 && p.state !== undefined && p.hp <= 0) break; // tot
  }
  res.seconds = sim.time - (t0 < 0 ? sim.time : t0);
  res.topDamage = [...dmgBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => [k, Math.round(v)]);
  return res;
}
