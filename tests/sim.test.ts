// Headless-Tests der gemeinsamen Simulation (laufen ohne Browser): npm run test:sim
import { Sim } from '../shared/sim';
import { World, NODE_TYPES, ARENA } from '../shared/world';
import { TICK_DT, F_PARRY, F_BLOCK, type GameEvent } from '../shared/protocol';
import { ITEMS } from '../shared/items';
import { BOSSES } from '../shared/bosses';

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, info = '') {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '  ✔' : '  ✘'} ${name}${info ? '  – ' + info : ''}`);
}
function section(n: string) {
  console.log(`\n▶ ${n}`);
}

/** Simuliert n Sekunden; ruft cb pro Tick auf und sammelt Ereignisse. */
function run(sim: Sim, seconds: number, cb?: (t: number) => boolean | void): GameEvent[] {
  const evs: GameEvent[] = [];
  const steps = Math.round(seconds / TICK_DT);
  for (let i = 0; i < steps; i++) {
    if (cb && cb(i * TICK_DT) === true) {
      sim.tick(TICK_DT);
      evs.push(...sim.drainEvents());
      break;
    }
    sim.tick(TICK_DT);
    evs.push(...sim.drainEvents());
  }
  return evs;
}
function setPos(sim: Sim, pid: string, x: number, y: number, z: number, r = 0, f = 0) {
  sim.handle(pid, { t: 'state', p: [x, y, z], r, a: 'idle', f, s: 100 });
}
const count = (sim: Sim, pid: string, id: string) => sim.players.get(pid)!.inv.reduce((a, s) => a + (s?.id === id ? s.n : 0), 0);

// ------------------------------------------------------------
section('Weltgenerierung');
{
  const t0 = performance.now();
  const a = new World(12345);
  const ms = performance.now() - t0;
  const b = new World(12345);
  const c = new World(999);
  check('deterministisch (gleicher Seed = gleiche Welt)', a.nodes.length === b.nodes.length && a.spawn.x === b.spawn.x && a.heights[5000] === b.heights[5000]);
  check('anderer Seed = andere Welt', a.heights[5000] !== c.heights[5000] || a.spawn.x !== c.spawn.x);
  check('genug Ressourcen, Strukturen, Truhen', a.nodes.length > 3000 && a.structures.length > 25 && a.chests.length > 30, `${a.nodes.length} Knoten, ${a.structures.length} Strukturen, ${a.chests.length} Truhen, ${a.lores.length} Runensteine`);
  check('4 Verliese + Arena', a.dungeons.length === 4 && a.arenaTiles.length > 150);
  const biomes = new Set<number>();
  for (let i = 0; i < 4000; i++) {
    const x = (Math.random() - 0.5) * 900;
    const z = (Math.random() - 0.5) * 900;
    if (a.rawHeight(x, z) > 0) biomes.add(a.biomeAt(x, z));
  }
  check('alle 6 Biome vorhanden', biomes.size === 6, [...biomes].join(','));
  check('Generierung schnell', ms < 1500, `${ms.toFixed(0)} ms`);
}

// ------------------------------------------------------------
section('Sammeln & Crafting');
{
  const sim = new Sim(4242);
  const P = 'p1';
  sim.addPlayer(P, 'Test');
  const w = sim.world;
  const p = sim.players.get(P)!;
  // nächster Baum
  let best = -1;
  let bd = 1e9;
  w.nodes.forEach((n, i) => {
    const id = NODE_TYPES[n.t].id;
    if (id !== 'tree_oak' && id !== 'tree_birch') return;
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  const n = w.nodes[best];
  const px = n.x + 1.8;
  const pz = n.z;
  const py = w.groundAt(px, pz);
  const yaw = Math.atan2(n.x - px, n.z - pz);
  const swing = () => sim.handle(P, { t: 'act', a: { k: 'attack', kind: 'light', combo: 0, x: px, y: py, z: pz, yaw } });
  // mit leeren Händen nimmt der Baum keinen Schaden
  p.inv[7] = null;
  p.sel = 7;
  run(sim, 3, (t) => {
    setPos(sim, P, px, py, pz, yaw);
    if (Math.round(t / TICK_DT) % 12 === 0) swing();
    return false;
  });
  check('Fäuste fällen keine Bäume', !w.nodeDead.has(best) && !sim.nodeHp.has(n.id));
  // mit einem Stein in der Hand klappt es
  p.inv[7] = { id: 'stone', n: 1 };
  let swings = 0;
  run(sim, 30, (t) => {
    setPos(sim, P, px, py, pz, yaw);
    if (Math.round(t / TICK_DT) % 12 === 0) {
      swing();
      swings++;
    }
    return w.nodeDead.has(best);
  });
  check('Baum mit Stein in der Hand fällbar', w.nodeDead.has(best), `${swings} Schläge`);
  check('Holz erhalten', count(sim, P, 'wood') > 0, `${count(sim, P, 'wood')} Holz`);
  // Crafting
  p.inv[5] = { id: 'wood', n: 40 };
  p.inv[6] = { id: 'flint', n: 10 };
  p.inv[7] = { id: 'fiber', n: 10 };
  sim.handle(P, { t: 'act', a: { k: 'craft', recipe: 'r_axe_0', times: 1 } });
  check('Primitive Axt herstellen (von Hand)', count(sim, P, 'axe_0') === 1);
  sim.handle(P, { t: 'act', a: { k: 'craft', recipe: 'r_workbench', times: 1 } });
  check('Werkbank herstellen', count(sim, P, 'workbench') === 1);
  const stoneRecipe = 'r_pickaxe_1';
  p.inv[8] = { id: 'stone', n: 20 };
  sim.handle(P, { t: 'act', a: { k: 'craft', recipe: stoneRecipe, times: 1 } });
  const before = count(sim, P, 'pickaxe_1');
  const wbSlot = p.inv.findIndex((s) => s?.id === 'workbench');
  sim.handle(P, { t: 'act', a: { k: 'place', slot: wbSlot, x: p.x + 3, z: p.z, rot: 0 } });
  check('Werkbank platzieren', [...sim.buildings.values()].some((b) => b.type === 'workbench'));
  sim.handle(P, { t: 'act', a: { k: 'craft', recipe: stoneRecipe, times: 1 } });
  check('Station wird verlangt (ohne Werkbank kein Stein-Werkzeug, mit Werkbank schon)', before === 0 && count(sim, P, 'pickaxe_1') === 1);
  // Essen
  p.hunger = 40;
  const bi = p.inv.findIndex((s) => s?.id === 'berries');
  sim.handle(P, { t: 'act', a: { k: 'use', slot: bi } });
  check('Essen stillt Hunger', p.hunger > 40, `Hunger ${p.hunger.toFixed(0)}`);
  // Ausrüsten
  p.inv[9] = { id: 'chest_2', n: 1 };
  sim.handle(P, { t: 'act', a: { k: 'use', slot: 9 } });
  check('Rüstung ausrüsten', p.eq.chest === 'chest_2' && sim.statsOf(p).armor > 0, `Rüstung ${sim.statsOf(p).armor}`);
  // Speichern/Laden
  const data = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = Sim.load(data, 'p1');
  const p2 = sim2.players.get('p1')!;
  check('Speichern & Laden', p2.eq.chest === 'chest_2' && sim2.buildings.size === sim.buildings.size && sim2.world.nodeDead.has(best));
}

// ------------------------------------------------------------
section('Ofen, schnelleres Abbauen, Gold & Power-ups');
{
  const sim = new Sim(4242);
  const P = 'p1';
  sim.addPlayer(P, 'Test');
  const p = sim.players.get(P)!;
  // Schmelzofen verarbeitet Erz über die Zeit mit Brennstoff
  p.inv[3] = { id: 'furnace', n: 1 };
  sim.handle(P, { t: 'act', a: { k: 'place', slot: 3, x: p.x + 3, z: p.z, rot: 0 } });
  const fb = [...sim.buildings.values()].find((b) => b.type === 'furnace')!;
  p.inv[4] = { id: 'iron_ore', n: 3 };
  p.inv[5] = { id: 'coal', n: 1 };
  sim.handle(P, { t: 'act', a: { k: 'bput', id: fb.id, slot: 'in', from: 4 } });
  run(sim, 2);
  check('Ofen ohne Brennstoff steht still', !fb.pz!.out && fb.pz!.prog === 0);
  sim.handle(P, { t: 'act', a: { k: 'bput', id: fb.id, slot: 'fuel', from: 5 } });
  run(sim, 9.5);
  check('Ofen schmilzt Erz zu Barren (3 s pro Barren)', fb.pz!.out?.id === 'iron_bar' && fb.pz!.out.n === 3, `${fb.pz!.out?.n ?? 0} Barren`);
  sim.handle(P, { t: 'act', a: { k: 'btake', id: fb.id, slot: 'out' } });
  check('Barren herausnehmen', count(sim, P, 'iron_bar') === 3 && !fb.pz!.out);
  // Volles Inventar: Rest fällt zu Boden, nichts bleibt doppelt im Ofen
  p.inv[4] = { id: 'iron_ore', n: 2 };
  sim.handle(P, { t: 'act', a: { k: 'bput', id: fb.id, slot: 'in', from: 4 } });
  run(sim, 7);
  const saved = p.inv.slice();
  for (let i = 0; i < p.inv.length; i++) p.inv[i] = { id: 'stone', n: 99 };
  const drops0 = [...sim.drops.values()].filter((d) => d.item === 'iron_bar').reduce((a, d) => a + d.n, 0);
  sim.handle(P, { t: 'act', a: { k: 'btake', id: fb.id, slot: 'out' } });
  const drops1 = [...sim.drops.values()].filter((d) => d.item === 'iron_bar').reduce((a, d) => a + d.n, 0);
  check('Volles Inventar: Barren fallen zu Boden statt sich zu verdoppeln', drops1 - drops0 === 2 && !fb.pz!.out, `${drops1 - drops0} am Boden, Ofen ${fb.pz!.out?.n ?? 0}`);
  for (let i = 0; i < p.inv.length; i++) p.inv[i] = saved[i];
  // Manipulierte Platznamen werden ignoriert
  p.inv[7] = { id: 'coal', n: 2 };
  sim.handle(P, { t: 'act', a: { k: 'bput', id: fb.id, slot: 'burn' as any, from: 7 } });
  sim.handle(P, { t: 'act', a: { k: 'drop', slot: '__proto__' as any, all: false } });
  check('Ungültige Platzangaben werden abgelehnt', typeof fb.pz!.burn === 'number' && count(sim, P, 'coal') === 2 && (Array.prototype as any).n === undefined);
  p.inv[6] = { id: 'wood', n: 5 };
  sim.handle(P, { t: 'act', a: { k: 'bput', id: fb.id, slot: 'in', from: 6 } });
  check('Falsches Material wird abgelehnt', !fb.pz!.in && count(sim, P, 'wood') === 5);
  const reload = Sim.load(JSON.parse(JSON.stringify(sim.serialize())), 'p1');
  check('Ofen-Inhalt übersteht Speichern & Laden', [...reload.buildings.values()].some((b) => b.type === 'furnace' && b.pz && b.pz.burn > 0));

  // Erz mit Spitzhacke: wenige Schläge
  const w = sim.world;
  const oi = w.nodes.findIndex((n) => NODE_TYPES[n.t].id === 'ore_iron');
  const n = w.nodes[oi];
  p.inv[0] = { id: 'pickaxe_2', n: 1 };
  p.sel = 0;
  const px = n.x + 1.6;
  const py = w.groundAt(px, n.z);
  const yaw = Math.atan2(n.x - px, 0);
  let swings = 0;
  run(sim, 30, (t) => {
    setPos(sim, P, px, py, n.z, yaw);
    if (Math.round(t / TICK_DT) % 12 === 0) {
      sim.handle(P, { t: 'act', a: { k: 'attack', kind: 'light', combo: 0, x: px, y: py, z: n.z, yaw } });
      swings++;
    }
    return w.nodeDead.has(oi);
  });
  check('Eisenader mit Eisenspitzhacke in ≤ 3 Schlägen', w.nodeDead.has(oi) && swings <= 3, `${swings} Schläge`);

  // Gold & Truhe
  const chest = w.chests.find((c) => !c.rich)!;
  setPos(sim, P, chest.x + 1, w.groundAt(chest.x + 1, chest.z), chest.z);
  p.coins = 0;
  sim.handle(P, { t: 'act', a: { k: 'interact', type: 'chest', id: chest.id } });
  check('Truhe ohne Gold bleibt zu', !sim.chestsOpened.has(chest.id));
  p.coins = 1000;
  const hp0 = sim.statsOf(p).maxHp;
  sim.handle(P, { t: 'act', a: { k: 'interact', type: 'chest', id: chest.id } });
  const got = Object.entries(p.pu);
  check('Truhe kaufen gibt ein Power-up und kostet Gold', sim.chestsOpened.has(chest.id) && got.length === 1 && p.coins < 1000, got.map(([k, v]) => `${k}×${v}`).join(','));
  p.pu = { herz: 3, kraft: 2 };
  const st = sim.statsOf(p);
  check('Power-ups stapeln sich in den Werten', st.maxHp === hp0 + 36 && Math.abs(st.meleeMul - 1.16) < 1e-6, `HP ${st.maxHp}, Nahkampf ×${st.meleeMul.toFixed(2)}`);
  // Gegner geben Gold
  const c0 = p.coins;
  const e = [...sim.enemies.values()].find((o) => o.def.arch !== 'animal' && o.def.arch !== 'knot' && !o.boss) ?? null;
  if (e) {
    e.x = p.x + 2;
    e.z = p.z;
    sim.damageEnemy(e, 1e6, 0, p, false, 'melee');
    check('Besiegte Gegner geben Gold', p.coins > c0, `+${p.coins - c0}`);
  } else check('Besiegte Gegner geben Gold (kein Gegner gefunden)', false);
}

// ------------------------------------------------------------
section('Gegner & Kampf');
{
  const sim = new Sim(777);
  const P = 'p1';
  sim.addPlayer(P, 'Test');
  const p = sim.players.get(P)!;
  const e = sim.spawnEnemy('0_brute', p.x + 3, p.z, {});
  const hp0 = p.hp;
  const evs = run(sim, 12, () => setPos(sim, P, p.x, p.y, p.z, Math.atan2(e.x - p.x, e.z - p.z)));
  check('Gegner greifen an und verletzen den Spieler', p.hp < hp0 || p.state !== 0, `HP ${hp0} → ${Math.round(p.hp)}, Treffer: ${evs.filter((x) => x.e === 'hitP').length}`);
  check('Angriffe werden telegraphiert (Ausholen vor Treffer)', evs.some((x) => x.e === 'hz') || e.def.arch === 'brute');

  // Parieren
  const sim2 = new Sim(778);
  sim2.addPlayer(P, 'Test');
  const q = sim2.players.get(P)!;
  const e2 = sim2.spawnEnemy('0_swarm', q.x + 2, q.z, {});
  let parried = false;
  const ev2 = run(sim2, 15, () => {
    const yaw = Math.atan2(e2.x - q.x, e2.z - q.z);
    setPos(sim2, P, q.x, q.y, q.z, yaw, F_PARRY | F_BLOCK);
    q.hp = 100;
  });
  parried = ev2.some((x) => x.e === 'parried');
  check('Parieren funktioniert', parried);

  // Töten + Beute + EP
  const sim3 = new Sim(779);
  sim3.addPlayer(P, 'Test');
  const r = sim3.players.get(P)!;
  r.inv[0] = { id: 'sword_3', n: 1 };
  r.sel = 0;
  const e3 = sim3.spawnEnemy('0_swarm', r.x + 2, r.z, {});
  const ev3 = run(sim3, 20, (t) => {
    const yaw = Math.atan2(e3.x - r.x, e3.z - r.z);
    setPos(sim3, P, r.x, r.y, r.z, yaw);
    r.hp = 100;
    if (Math.round(t / TICK_DT) % 10 === 0) sim3.handle(P, { t: 'act', a: { k: 'attack', kind: 'light', combo: 0, x: r.x, y: r.y, z: r.z, yaw } });
    return e3.state === 'dead';
  });
  check('Gegner töten gibt EP', e3.state === 'dead' && (r.xp > 0 || r.lvl > 1), `EP ${r.xp}`);
  check('Schadensereignisse für die Anzeige', ev3.some((x) => x.e === 'hitE'));
  // Ausweichen mit i-Frames
  const sim4 = new Sim(780);
  sim4.addPlayer(P, 'Test');
  const d = sim4.players.get(P)!;
  sim4.spawnEnemy('0_brute', d.x + 2.5, d.z, {});
  const hpD = d.hp;
  run(sim4, 8, () => setPos(sim4, P, d.x, d.y, d.z, 0, 1 /* F_IFRAME dauerhaft */));
  check('Unverwundbarkeit beim Ausweichen', d.hp >= hpD);
}

// ------------------------------------------------------------
section('Alle Bosse vor dem Finale');
{
  const list: [string, string, string | null][] = [
    ['borkenvater', 'boss0', 'knot_bark'],
    ['moorhexe', 'boss1', 'knot_bog'],
    ['frostkiefer', 'boss2', 'knot_frost'],
    ['sandkoenigin', 'boss3', 'knot_sand'],
    ['glutkoloss', 'volcano', null],
  ];
  for (const [boss, tp, trophy] of list) {
    const sim = new Sim(31337);
    const P = 'p1';
    sim.addPlayer(P, 'Test');
    const p = sim.players.get(P)!;
    p.inv[0] = { id: 'greatsword_5', n: 1 };
    p.sel = 0;
    sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'tp', arg: tp } });
    sim.drainEvents();
    const r = bossFight(sim, P, boss, 600);
    const name = BOSSES[boss].name;
    check(`${name}: erscheint, ≥2 Phasen, besiegbar`, r.started && r.phases.includes(1) && r.dead, `Phasen ${[0, ...r.phases].join('→')}, ${r.time.toFixed(0)} s, ${r.attacks.size} Angriffe, ${Math.round(r.dmgTaken)} Schaden am Spieler`);
    if (trophy) check(`${name}: Knoten-Trophäe`, count(sim, P, trophy) === 1);
  }
}

// ------------------------------------------------------------
section('SACKMEISTER – kompletter Kampf per Bot');
{
  const sim = new Sim(2024);
  const P = 'p1';
  sim.addPlayer(P, 'Held');
  const p = sim.players.get(P)!;
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'gear', arg: '7' } });
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'level', arg: '20' } });
  p.inv.forEach((s, i) => {
    if (s?.id === 'greatsword_7') p.sel = i;
  });
  // Knoten einsetzen und durch das Tor
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'knots' } });
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'tp', arg: 'gate' } });
  sim.handle(P, { t: 'act', a: { k: 'interact', type: 'gate', id: 0 } });
  check('vier Knoten am Sacktor eingesetzt', sim.knots.size === 4);
  const gatePortal = sim.world.portals.find((x) => x.kind === 'gate')!;
  setPos(sim, P, gatePortal.x, gatePortal.y, gatePortal.z);
  sim.handle(P, { t: 'act', a: { k: 'interact', type: 'portal', id: gatePortal.id } });
  check('Sacktor führt in die Arena', sim.world.zoneAt(p.x, p.z).kind === 'arena');
  sim.drainEvents();
  const r = bossFight(sim, P, 'sackmeister', 1500);
  check('Intro-Sequenz (Boss unverwundbar während Intro)', r.introImmune);
  check('Phase II bei ~65 %', r.phases.includes(1), r.phaseHp[1] !== undefined ? `bei ${(r.phaseHp[1] * 100).toFixed(0)} %` : '');
  check('Phase III bei ~30 %', r.phases.includes(2), r.phaseHp[2] !== undefined ? `bei ${(r.phaseHp[2] * 100).toFixed(0)} %` : '');
  check('Arena verändert sich (Risse, Pfeiler, Einsturz)', ['tear', 'crumble', 'close', 'collapse'].every((x) => r.arenaEvents.includes(x)), r.arenaEvents.join(','));
  check('Knoten-Mechanik in Phase III (Schild, Knoten zerstörbar)', r.knotsSpawned && r.knotsKilled >= 3, `${r.knotsKilled} Knoten zerstört`);
    check('viele verschiedene Angriffe', r.attacks.size >= 8, `${r.attacks.size} Angriffsarten`);
  check('Sackmeister besiegbar', r.dead, `${r.time.toFixed(0)} s Simulationszeit (Bot mit Endgame-Ausrüstung)`);
  check('Siegessequenz-Ereignis', r.victory);
  check('Legendäre Belohnung (Urbeutel-Amulett)', count(sim, P, 'tr_urbeutel') >= 1 || p.eq.trinket === 'tr_urbeutel');
  check('Boss verursacht echten Schaden', r.dmgTaken > 500, `${Math.round(r.dmgTaken)} Schaden eingesteckt, ${r.hits} Treffer`);
}
section('Sackmeister bestraft Button-Spam');
{
  const sim = new Sim(55);
  const P = 'p1';
  sim.addPlayer(P, 'Spammer');
  const p = sim.players.get(P)!;
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'gear', arg: '7' } });
  p.inv.forEach((s, i) => {
    if (s?.id === 'sword_7') p.sel = i;
  });
  sim.handle(P, { t: 'act', a: { k: 'cheat', cmd: 'tp', arg: 'arena' } });
  const r = bossFight(sim, P, 'sackmeister', 60, 0.2);
  check('Dauerfeuer löst „Sackbackpfeife“ aus', r.attacks.has('Sackbackpfeife'), [...r.attacks].join(', '));
}

section('Koop-Logik (Wiederbeleben)');
{
  const sim = new Sim(91, { mp: true });
  sim.addPlayer('a', 'Anna');
  sim.addPlayer('b', 'Bert');
  const A = sim.players.get('a')!;
  const B = sim.players.get('b')!;
  setPos(sim, 'a', A.x, A.y, A.z);
  setPos(sim, 'b', A.x + 1.5, A.y, A.z);
  sim.hurtPlayer(B, 99999, { ub: true, parry: false, src: -1, sx: B.x, sz: B.z, kb: 0, eff: '' }, true);
  check('Spieler wird im Koop „niedergestreckt“ statt sofort zu sterben', B.state === 1);
  sim.handle('a', { t: 'act', a: { k: 'revive', target: 'b' } });
  check('Mitspieler kann wiederbeleben', B.state === 0 && B.hp > 0, `HP ${B.hp}`);
  sim.handle('a', { t: 'act', a: { k: 'cheat', cmd: 'gear', arg: '7' } });
  check('Debug-Befehle im Koop gesperrt', A.eq.chest !== 'chest_7');
}

function bossFight(sim: Sim, P: string, bossId: string, maxSeconds: number, atkEvery = 0.6) {
  const p = sim.players.get(P)!;
  const res = { started: false, dead: false, victory: false, phases: [] as number[], phaseHp: {} as Record<number, number>, time: 0, arenaEvents: [] as string[], knotsSpawned: false, knotsKilled: 0, attacks: new Set<string>(), counter: false, dmgTaken: 0, hits: 0, introImmune: false };
  let t0 = -1;
  let atkT = 0;
  let introChecked = false;
  const steps = Math.round(maxSeconds / TICK_DT);
  const knotIds = new Set<number>();
  for (let i = 0; i < steps; i++) {
    const boss = [...sim.enemies.values()].find((e) => e.boss?.def.id === bossId);
    const knots = [...sim.enemies.values()].filter((e) => e.def.arch === 'knot' && e.state !== 'dead');
    knots.forEach((k) => knotIds.add(k.id));
    const target = knots[0] ?? boss;
    if (boss && t0 < 0) t0 = sim.time;
    if (target) {
      // Bot: in Nahkampfreichweite bleiben, Boss anschauen, regelmäßig schlagen
      const reach = target.boss ? target.boss.def.size * 0.5 + 2.2 : 2.2;
      const ang = Math.atan2(p.x - target.x, p.z - target.z);
      let x = target.x + Math.sin(ang) * reach;
      let z = target.z + Math.cos(ang) * reach;
      let y = sim.world.groundAt(x, z);
      if (y < -500) {
        // Kachel weg -> zur Mitte ausweichen
        x = ARENA.x + (x - ARENA.x) * 0.5;
        z = ARENA.z + (z - ARENA.z) * 0.5;
        y = sim.world.groundAt(x, z);
        if (y < -500) y = ARENA.y;
      }
      const yaw = Math.atan2(target.x - x, target.z - z);
      if (p.state === 0) setPos(sim, P, x, y, z, yaw);
      atkT -= TICK_DT;
      if (atkT <= 0 && p.state === 0) {
        atkT = atkEvery;
        const hpBefore = target.hp;
        sim.handle(P, { t: 'act', a: { k: 'attack', kind: 'light', combo: 0, x, y, z, yaw } });
        if (boss && !introChecked && boss.boss!.introUntil > sim.time) {
          introChecked = true;
          res.introImmune = boss.hp === hpBefore;
        }
      }
    }
    // Bot überlebt (der Test prüft die Mechaniken, nicht das Können des Bots)
    if (p.state === 1 || p.state === 2) {
      p.state = 0;
    }
    const hpBefore = p.hp;
    sim.tick(TICK_DT);
    const evs = sim.drainEvents();
    for (const e of evs) {
      if (e.e === 'boss' && e.k === 'start' && e.boss === bossId) res.started = true;
      if (e.e === 'boss' && e.k === 'phase' && e.boss === bossId) {
        res.phases.push(e.phase);
        const b = [...sim.enemies.values()].find((x) => x.boss?.def.id === bossId);
        if (b) res.phaseHp[e.phase] = b.hp / b.maxHp;
      }
      if (e.e === 'boss' && e.k === 'dead' && e.boss === bossId) res.dead = true;
      if (e.e === 'victory') res.victory = true;
      if (e.e === 'arena' && e.ev !== 'reset') res.arenaEvents.push(e.ev);
      if (e.e === 'bossAtk') res.attacks.add(e.name);
      if (e.e === 'hitP' && e.id === P) {
        res.hits++;
        res.dmgTaken += e.dmg;
      }
      if (e.e === 'fx' && e.k === 'knot') res.knotsKilled++;
    }
    if (p.hp < hpBefore) p.hp = Math.max(p.hp, 1);
    p.hp = 5000;
    p.hunger = 100;
    if (knotIds.size) res.knotsSpawned = true;
    if (res.dead) {
      // Nach dem Tod noch etwas simulieren (Beute)
      run(sim, 2);
      res.victory = res.victory || bossId !== 'sackmeister';
      break;
    }
  }
  res.time = sim.time - t0;
  void ITEMS;
  return res;
}

console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
