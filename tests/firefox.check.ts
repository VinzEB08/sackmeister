// Prüft das Spiel in einem lokal installierten Firefox (headless) über WebDriver BiDi – ohne Zusatzdownloads.
// Voraussetzung: `npm run dev` (Port 5173) und für den Koop-Teil `npm run server` (Port 8080) laufen.
// Aufruf: npx tsx tests/firefox.check.ts [Pfad zu firefox.exe]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';

const FF = process.argv[2] || (process.platform === 'win32' ? 'C:/Program Files/Mozilla Firefox/firefox.exe' : 'firefox');
const BASE = process.env.BASE || 'http://localhost:5173';
const PORT = 9300 + Math.floor(Math.random() * 300);
const OUT = process.env.OUT || os.tmpdir();
let passed = 0;
let failed = 0;
const check = (n: string, ok: boolean, info = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? '  ✔' : '  ✘'} ${n}${info ? '  – ' + info : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-ff-'));
fs.writeFileSync(path.join(profile, 'user.js'), ['user_pref("webgl.force-enabled", true);', 'user_pref("media.autoplay.default", 0);', 'user_pref("browser.shell.checkDefaultBrowser", false);'].join('\n'));
const ff = spawn(FF, ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${PORT}`, '--width=1280', '--height=720'], { stdio: ['ignore', 'pipe', 'pipe'] });
let ffLog = '';
ff.stderr.on('data', (d) => (ffLog += d));
ff.stdout.on('data', (d) => (ffLog += d));

let ws: WebSocket;
let nextId = 1;
const pending = new Map<number, (m: any) => void>();
const logs: string[] = [];
function cmd(method: string, params: any = {}): Promise<any> {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => {
    pending.set(id, (m) => (m.type === 'error' ? rej(new Error(`${method}: ${m.error} ${m.message}`)) : res(m.result)));
  });
}
async function evaluate(ctx: string, expr: string): Promise<any> {
  const r = await cmd('script.evaluate', { expression: `(async () => { ${expr} })().then(v => JSON.stringify(v))`, target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' });
  if (r.type === 'exception') throw new Error(r.exceptionDetails?.text ?? 'Ausnahme im Skript');
  return JSON.parse(r.result.value ?? 'null');
}
async function shot(ctx: string, name: string) {
  const r = await cmd('browsingContext.captureScreenshot', { context: ctx });
  const f = path.join(OUT, name);
  fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
  return f;
}

async function main() {
  for (let i = 0; i < 60; i++) {
    if (ffLog.includes('WebDriver BiDi listening')) break;
    await sleep(250);
  }
  ws = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
  await new Promise((r, j) => {
    ws.once('open', r);
    ws.once('error', j);
  });
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)!(m);
      pending.delete(m.id);
    } else if (m.method === 'log.entryAdded') logs.push(`${m.params.level}: ${m.params.text}`);
  });
  const ses = await cmd('session.new', { capabilities: {} });
  console.log(`Firefox ${ses.capabilities.browserVersion}`);
  await cmd('session.subscribe', { events: ['log.entryAdded'] });
  const tree = await cmd('browsingContext.getTree', {});
  const ctx = tree.contexts[0].context;
  await cmd('browsingContext.setViewport', { context: ctx, viewport: { width: 1280, height: 720 } }).catch(() => {});

  // ---- Boss-Galerie (nur mit GALLERY=1): ein Bild pro Boss und Phase ----
  if (process.env.GALLERY) {
    const gal: [string, number][] = [['borkenvater', 1], ['moorhexe', 1], ['frostkiefer', 1], ['sandkoenigin', 1], ['glutkoloss', 1], ['sackmeister', 0], ['sackmeister', 1], ['sackmeister', 2]];
    for (const [id, ph] of gal) {
      await cmd('browsingContext.navigate', { context: ctx, url: `${BASE}/preview.html?boss=${id}&phase=${ph}&ang=0.5`, wait: 'complete' });
      await sleep(1800);
      const f = await shot(ctx, `boss-${id}-${ph + 1}.png`);
      check(`Boss-Bild ${id} Phase ${ph + 1}`, fs.statSync(f).size > 10000, f);
    }
    // Charakter-Menü und Spielfigur aus der Nähe
    await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/', wait: 'complete' });
    await sleep(1500);
    await evaluate(ctx, `document.querySelector('#mchar').click(); await new Promise(r=>setTimeout(r,2500)); return 1;`);
    check('Charakter-Menü', fs.statSync(await shot(ctx, 'charakter-menu.png')).size > 10000);
    for (let i = 1; i <= 2; i++) {
      await evaluate(ctx, `document.querySelector('#crand').click(); await new Promise(r=>setTimeout(r,900)); return 1;`);
      await shot(ctx, `charakter-zufall-${i}.png`);
    }
    // Ich-Perspektive: Hand mit Waffe, Angriff, Bogen
    await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/?autostart=figur', wait: 'complete' });
    await sleep(4000);
    await evaluate(ctx, `const g=window.__game; g.act({k:'cheat',cmd:'gear',arg:'3'}); await new Promise(r=>setTimeout(r,600)); const i=g.you.inv.findIndex(s=>s&&s.id==='sword_3'); g.select(i); g.player.camPitch=-0.1; await new Promise(r=>setTimeout(r,800)); return 1;`);
    await shot(ctx, 'fps-schwert.png');
    await evaluate(ctx, `const g=window.__game; g.input.mouse.lP=true; g.input.mouse.l=true; await new Promise(r=>setTimeout(r,130)); g.input.mouse.l=false; return 1;`);
    await shot(ctx, 'fps-schlag.png');
    const vmEmpty = await evaluate(ctx, `const g=window.__game; g.act({k:'move',from:g.you.sel,to:20}); await new Promise(r=>setTimeout(r,800)); let n=0; g.vm.scene.traverse(o=>{ if(o.isMesh && o.visible) n++; }); g.act({k:'move',from:20,to:g.you.sel}); await new Promise(r=>setTimeout(r,600)); return n;`);
    check('Ich-Perspektive: leere Hände zeigen keine Hand', vmEmpty === 0, `${vmEmpty} Meshes`);
    const vmOk = await evaluate(ctx, `const g=window.__game; let n=0; g.vm.scene.traverse(o=>{ if(o.isMesh && o.visible) n++; }); return { n, eye: +(g.camera.position.y - g.player.pos.y).toFixed(2), body: g.myRig.root.visible };`);
    check('Ich-Perspektive: Kamera auf Augenhöhe, Waffe sichtbar, Körper versteckt', vmOk.n >= 1 && vmOk.eye > 1.3 && vmOk.eye < 1.8 && !vmOk.body, JSON.stringify(vmOk));
    await evaluate(ctx, `const g=window.__game; const i=g.you.inv.findIndex(s=>s&&s.id==='bow_3'); g.select(i); await new Promise(r=>setTimeout(r,500)); g.input.mouse.l=true; await new Promise(r=>setTimeout(r,700)); return 1;`);
    await shot(ctx, 'fps-bogen.png');
    await evaluate(ctx, `const g=window.__game; g.input.mouse.l=false; return 1;`);
    // Bauwerke der Oberwelt (Durchsicht: nichts darf schweben oder fehlen)
    await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/?autostart=bauten', wait: 'complete' });
    await sleep(4000);
    for (const kind of ['ruin', 'camp', 'vault', 'entrance', 'gate', 'shrine', 'hut']) {
      const ok = await evaluate(ctx, `const g=window.__game; g.intro=99; g.input.locked=true; g.act({k:'cheat',cmd:'god'}); const s=g.world.structures.find(s=>s.kind==='${kind}'); if(!s) return 0; const sim=g.transport.sim; const d=${kind === 'gate' ? 30 : 14}; const a=0.7; const x=s.x+Math.cos(a)*d, z=s.z+Math.sin(a)*d; sim.teleport(sim.players.get('p1'), x, g.world.groundAt(x,z)+0.5, z); await new Promise(r=>setTimeout(r,900)); g.player.camYaw=Math.atan2(s.x-g.player.pos.x, s.z-g.player.pos.z)+Math.PI; g.player.camPitch=${kind === 'gate' ? 0.25 : 0.12}; await new Promise(r=>setTimeout(r,1400)); return 1;`);
      if (ok) await shot(ctx, `bau-${kind}.png`);
    }
    // ein normaler Raum je Verlies
    for (let i = 0; i < 4; i++) {
      await evaluate(ctx, `const g=window.__game; g.act({k:'cheat',cmd:'tp',arg:'dungeon${i}'}); await new Promise(r=>setTimeout(r,2500)); const d=g.world.dungeons[${i}]; const r=d.rooms.find(r=>r.type==='combat')||d.rooms[0]; const sim=g.transport.sim; sim.teleport(sim.players.get('p1'), r.cx-2, d.y+0.5, r.cz+r.half-3); await new Promise(r=>setTimeout(r,2500)); g.player.camYaw=0.4; g.player.camPitch=0.05; await new Promise(r=>setTimeout(r,800)); return 1;`);
      await shot(ctx, `dungeon-${i + 1}-raum.png`);
    }
    // Bossräume der vier Dungeons
    for (let i = 0; i < 4; i++) {
      // pro Raum neu laden: ein laufender Bosskampf sperrt das Teleportieren
      await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/?autostart=gallery' + i, wait: 'complete' });
      await sleep(4000);
      await evaluate(ctx, `for(let k=0;k<100&&!(window.__game&&window.__game.ready);k++) await new Promise(r=>setTimeout(r,100)); const g=window.__game; g.intro=99; g.act({k:'cheat',cmd:'god'}); const r=g.world.dungeons[${i}].rooms.find(r=>r.type==='boss'); const x=r.cx-r.half+3; g.player.teleport(x, g.world.groundAt(x,r.cz)+0.5, r.cz); g.player.camYaw=-Math.PI/2; g.player.camPitch=-0.25; g.input.locked=true; await new Promise(r=>setTimeout(r,1500)); return 1;`);
      const f = await shot(ctx, `dungeon-${i + 1}-bossraum.png`);
      check(`Bossraum-Bild Dungeon ${i + 1}`, fs.statSync(f).size > 10000, f);
    }
  }

  // ---- Hauptmenü ----
  await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/', wait: 'complete' });
  await sleep(2500);
  const menu = await evaluate(ctx, `const c=document.createElement('canvas').getContext('webgl2'); const dbg=c&&c.getExtension('WEBGL_debug_renderer_info'); return { webgl2: !!c, renderer: dbg? c.getParameter(dbg.UNMASKED_RENDERER_WEBGL): c&&c.getParameter(c.RENDERER), buttons: [...document.querySelectorAll('#menu button')].map(b=>b.innerText.split('\\n')[0]) };`);
  check('WebGL2 verfügbar', menu.webgl2, String(menu.renderer));
  check('Hauptmenü wird angezeigt', menu.buttons.includes('Mehrspieler (Koop)'), menu.buttons.join(' | '));
  console.log('  Screenshot: ' + (await shot(ctx, 'ff-menu.png')));

  // ---- Einzelspieler ----
  await cmd('browsingContext.navigate', { context: ctx, url: BASE + '/?autostart=firefox1', wait: 'complete' });
  await sleep(4000);
  const sp = await evaluate(ctx, `const g=window.__game; const f0=g.renderer.info.render.frame; await new Promise(r=>setTimeout(r,2000)); const f1=g.renderer.info.render.frame; return { ready: g.ready, fps: (f1-f0)/2, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, zone: g.zoneKind };`);
  check('Spiel startet und rendert', sp.ready && sp.fps > 5, `${sp.fps.toFixed(0)} Bilder/s (headless, Software-Rendering möglich), ${sp.calls} Draw Calls, ${sp.tris} Dreiecke`);
  const play = await evaluate(ctx, `
    const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const g=window.__game; const P=g.player; g.input.locked=true;
    const p0=P.pos.clone(); g.input.keys.add('KeyW'); await w(1200); g.input.keys.delete('KeyW'); const moved=P.pos.distanceTo(p0);
    // Baum fällen
    let best=-1,bd=1e9; g.world.nodes.forEach((n,i)=>{ if(g.world.nodeDead.has(i)||n.t>1) return; const d=Math.hypot(n.x-P.pos.x,n.z-P.pos.z); if(d<bd){bd=d;best=i;} });
    const n=g.world.nodes[best]; const x=n.x+1.8,z=n.z; P.teleport(x,g.world.groundAt(x,z),z); await w(400);
    g.act({k:'move',from:0,to:20}); g.act({k:'cheat',cmd:'give',arg:'stone 1'}); await w(300); g.select(g.you.inv.findIndex(s=>s&&s.id==='stone')); await w(200);
    let hitN=0, atk=0, juice={}; const o0=g.onEvent.bind(g); g.onEvent=(ev)=>{ if(ev.e==='hitN') hitN++; o0(ev); if(ev.e==='nodeDead') juice={ falling: g.wv.falling.length, flyers: g.wv.flyers.length }; }; const s0=g.transport.send.bind(g.transport); g.transport.send=(m)=>{ if(m.t==='act'&&m.a.k==='attack') atk++; s0(m); };
    for(let i=0;i<20&&!g.world.nodeDead.has(best);i++){ P.camYaw=Math.atan2(n.x-P.pos.x,n.z-P.pos.z)+Math.PI; g.input.mouse.lP=true; await w(450); }
    await w(400); g.onEvent=o0; g.transport.send=s0; const dbg={hitN, atk, dist: Math.hypot(n.x-P.pos.x,n.z-P.pos.z).toFixed(2), dy:(P.pos.y-n.y).toFixed(2), type:n.t, st:g.you.st, busy:P.busy, held:g.you.inv[g.you.sel]?.id};
    await w(400); // Inventar-Update kommt mit der nächsten Statusnachricht
    const wood=g.you.inv.filter(s=>s&&s.id==='wood').reduce((a,s)=>a+s.n,0);
    // Inventar-Fenster
    g.ui.open('inv'); await w(300); const invOpen=!document.querySelector('#panel').classList.contains('hidden'); g.ui.close();
    // Kampf
    g.act({k:'cheat',cmd:'gear',arg:'3'}); await w(400);
    const si=g.you.inv.findIndex(s=>s&&s.id==='sword_3'); g.act({k:'move',from:si,to:2}); await w(300); g.select(2);
    const sim=g.transport.sim; const e=sim.spawnEnemy('0_swarm', P.pos.x+3, P.pos.z, {}); await w(500);
    let hits=0; const orig=g.onEvent.bind(g); g.onEvent=(ev)=>{ if(ev.e==='hitE') hits++; orig(ev); };
    for(let i=0;i<25&&e.state!=='dead';i++){ P.lockId=e.id; const d=Math.hypot(e.x-P.pos.x,e.z-P.pos.z); if(d>2.4) g.input.keys.add('KeyW'); else { g.input.keys.delete('KeyW'); g.input.mouse.lP=true; } await w(300); }
    g.input.keys.delete('KeyW'); g.onEvent=orig;
    return { dbg, juice, moved, felled: g.world.nodeDead.has(best), wood, invOpen, hits, enemyDead: e.state==='dead' };`);
  check('Bewegen (WASD)', play.moved > 3, `${play.moved.toFixed(1)} m`);
  check('Baum fällen, Holz erhalten', play.felled && play.wood > 0, `${play.wood} Holz ${play.felled ? '' : JSON.stringify(play.dbg)}`);
  check('Baum kippt um, Brocken fliegen zum Spieler', play.juice.falling > 0 && play.juice.flyers > 0, JSON.stringify(play.juice));
  check('Inventar öffnet', play.invOpen);
  check('Kampf: Gegner getroffen und besiegt', play.hits > 0 && play.enemyDead, `${play.hits} Treffer`);
  const walk = await evaluate(ctx, `const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const g=window.__game; const P=g.player; const p0=P.pos.clone(); let busy=0; g.input.keys.add('KeyW'); for(let i=0;i<8;i++){ g.input.mouse.lP=true; await w(150); if(P.busy==='light') busy++; } g.input.keys.delete('KeyW'); return { moved: +P.pos.distanceTo(p0).toFixed(2), busy, grass: g.wv.grass.count };`);
  check('Weiterlaufen beim Schlagen', walk.moved > 4 && walk.busy >= 4, JSON.stringify(walk));
  check('Hohes Gras im Grünwald', walk.grass > 1000, `${walk.grass} Büschel`);
  const demo = await evaluate(ctx, `const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const g=window.__game; const P=g.player;
    const count=()=>g.you.inv.filter(s=>s&&s.id==='campfire').reduce((a,s)=>a+s.n,0);
    g.act({k:'cheat',cmd:'give',arg:'campfire 1'}); await w(500); const before=count();
    const fx=-Math.sin(P.camYaw), fz=-Math.cos(P.camYaw); const x=Math.round((P.pos.x+fx*2.5)*2)/2, z=Math.round((P.pos.z+fz*2.5)*2)/2;
    g.act({k:'place',slot:g.you.inv.findIndex(s=>s&&s.id==='campfire'),x,z,rot:0}); await w(600);
    const id=[...g.wv.buildings].find(([,b])=>Math.hypot(b.position.x-x,b.position.z-z)<0.6)?.[0] ?? -1; const placed=count();
    const prompt=document.querySelector('#prompt')?.textContent ?? ''; const target=g.demolishTarget;
    g.input.pressed.add('KeyX'); await w(600);
    return { id, target, prompt, before, placed, after: count(), gone: !g.wv.buildings.has(id) };`);
  check('Bauwerk anschauen und mit X abbauen', demo.id >= 0 && demo.target === demo.id && demo.prompt.includes('abbauen') && demo.gone && demo.after === demo.before, JSON.stringify(demo));
  console.log('  Screenshot: ' + (await shot(ctx, 'ff-game.png')));

  // Sackmeister-Arena
  const arena = await evaluate(ctx, `const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const g=window.__game; g.act({k:'cheat',cmd:'god'}); g.act({k:'cheat',cmd:'tp',arg:'arena'}); for(let i=0;i<80&&!(g.intro>6);i++) await w(100); return { intro: g.intro, boss: g.boss && g.boss.name, enemies: [...g.enemies.values()].map(e=>e.d) };`);
  check('Sackmeister-Intro läuft', arena.boss === 'SACKMEISTER' && arena.intro > 0, `Intro ${Number(arena.intro).toFixed(1)} s`);
  console.log('  Screenshot: ' + (await shot(ctx, 'ff-sackmeister.png')));

  // ---- Koop gegen den laufenden Server ----
  const mp = await evaluate(ctx, `
    const w=(ms)=>new Promise(r=>setTimeout(r,ms)); location.href='${BASE}/'; return true;`).catch(() => true);
  void mp;
  await sleep(3000);
  const coop = await evaluate(ctx, `
    const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const $=(s)=>document.querySelector(s);
    $('#mmp').click(); await w(200); $('#mpname').value='Fuchs'; $('#mpconn').click(); await w(1500);
    if(!$('#lcreate')) return { err: $('#mperr')?.textContent };
    $('#lcreate').click(); await w(800); $('#lstart').click(); await w(5000);
    const g=window.__game; return { mp: g && !g.transport.local, enemies: g && g.enemies.size, hp: g && g.you && g.you.hp };`);
  check('Koop: Lobby erstellen und Spiel über den Server starten', !!coop.mp && coop.hp > 0, coop.err ?? `${coop.enemies} Gegner synchronisiert`);

  const errors = logs.filter((l) => l.startsWith('error'));
  check('keine JavaScript-Fehler in der Konsole', errors.length === 0, errors.slice(0, 3).join(' | '));
}

main()
  .catch((e) => {
    check('Unerwarteter Fehler', false, e.message);
    console.log(ffLog.slice(-1500));
  })
  .finally(async () => {
    try {
      await cmd('session.end').catch(() => {});
    } catch {}
    ff.kill();
    await sleep(800);
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {}
    console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
    process.exit(failed ? 1 : 0);
  });
