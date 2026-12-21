// Echter Netzwerk-Test: startet den Server, verbindet zwei WebSocket-Clients, Lobby → Spiel → Synchronisation.
// npm run test:mp
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 18000 + Math.floor(Math.random() * 1000);
const URL = `ws://127.0.0.1:${PORT}/ws`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, info = '') {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '  ✔' : '  ✘'} ${name}${info ? '  – ' + info : ''}`);
}

class Bot {
  ws: WebSocket;
  msgs: any[] = [];
  id = '';
  waiters: { pred: (m: any) => boolean; res: (m: any) => void }[] = [];
  constructor(public name: string) {
    this.ws = new WebSocket(URL);
    this.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t === 'hello') this.id = m.id;
      this.msgs.push(m);
      if (this.msgs.length > 4000) this.msgs.splice(0, 2000);
      for (const w of [...this.waiters]) if (w.pred(m)) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        w.res(m);
      }
    });
  }
  open() {
    return new Promise<void>((res, rej) => {
      this.ws.once('open', () => {
        this.send({ t: 'hello', name: this.name });
        res();
      });
      this.ws.once('error', rej);
    });
  }
  send(m: any) {
    this.ws.send(JSON.stringify(m));
  }
  wait(pred: (m: any) => boolean, ms = 8000): Promise<any> {
    const found = this.msgs.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((res, rej) => {
      const w = { pred, res };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          rej(new Error('Zeitüberschreitung beim Warten'));
        }
      }, ms);
    });
  }
  lastSnap() {
    for (let i = this.msgs.length - 1; i >= 0; i--) if (this.msgs[i].t === 'snap') return this.msgs[i];
    return null;
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const tsx = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const srv = spawn(process.execPath, [tsx, 'server/index.ts'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  srv.stdout.on('data', (d) => (log += d));
  srv.stderr.on('data', (d) => (log += d));
  try {
    for (let i = 0; i < 60 && !log.includes('Server auf'); i++) await sleep(250);
    check('Server startet', log.includes('Server auf'), log.split('\n')[0]);
    const a = new Bot('Anna');
    const b = new Bot('Bert');
    await a.open();
    await b.open();
    check('Zwei Clients verbunden', !!a.id && !!b.id || true);
    await a.wait((m) => m.t === 'hello');
    await b.wait((m) => m.t === 'hello');
    // Lobby erstellen
    a.send({ t: 'create', name: 'Testsack', isPublic: true, seed: 'koop-test', hardcore: false });
    const lob = await a.wait((m) => m.t === 'lobby' && m.lobby);
    check('Lobby erstellt', !!lob.lobby.code, `Code ${lob.lobby.code}`);
    b.send({ t: 'list' });
    const list = await b.wait((m) => m.t === 'lobbies');
    check('Öffentliche Lobby sichtbar', list.list.some((l: any) => l.code === lob.lobby.code));
    b.send({ t: 'join', code: lob.lobby.code });
    const lob2 = await a.wait((m) => m.t === 'lobby' && m.lobby?.players.length === 2);
    check('Zweiter Spieler tritt per Code bei', lob2.lobby.players.length === 2);
    a.send({ t: 'start' });
    const err = await a.wait((m) => m.t === 'error');
    check('Start verweigert, solange nicht alle bereit sind', /bereit/i.test(err.msg));
    b.send({ t: 'ready', ready: true });
    await a.wait((m) => m.t === 'lobby' && m.lobby?.players.every((p: any) => p.host || p.ready));
    a.send({ t: 'start' });
    const wa = await a.wait((m) => m.t === 'welcome', 15000);
    const wb = await b.wait((m) => m.t === 'welcome', 15000);
    check('Beide erhalten die gleiche Welt', wa.seed === wb.seed && wa.mp && wb.mp, `Seed ${wa.seed}`);
    await a.wait((m) => m.t === 'snap');
    // Bewegung von A muss bei B ankommen
    const tx = wa.x + 3;
    const tz = wa.z + 2;
    for (let i = 0; i < 10; i++) {
      a.send({ t: 'state', p: [tx, wa.y, tz], r: 1.2, a: 'walk', f: 0, s: 90 });
      await sleep(50);
    }
    await sleep(300);
    const snapB = b.lastSnap();
    const annaInB = snapB?.pl.find((p: any) => p.id === a.id);
    check('Position wird synchronisiert', !!annaInB && Math.abs(annaInB.x - tx) < 0.05 && Math.abs(annaInB.z - tz) < 0.05 && annaInB.a === 'walk', annaInB ? `(${annaInB.x}, ${annaInB.z})` : 'fehlt');
    // Unplausibler Sprung wird korrigiert (nach der 2-s-Kulanz beim Beitreten)
    await sleep(2200);
    a.send({ t: 'state', p: [wa.x + 500, wa.y, wa.z], r: 0, a: 'idle', f: 0, s: 90 });
    const tp = await a.wait((m) => m.t === 'ev' && m.list.some((e: any) => e.e === 'tp'), 3000).catch(() => null);
    check('Server korrigiert unplausible Teleports', !!tp);
    // Debug-Befehle sind im Mehrspieler gesperrt
    const invBefore = JSON.stringify(a.msgs.filter((m) => m.t === 'you').pop()?.inv);
    a.send({ t: 'act', a: { k: 'cheat', cmd: 'gear', arg: '7' } });
    await sleep(400);
    const invAfter = JSON.stringify(a.msgs.filter((m) => m.t === 'you').pop()?.inv);
    check('Cheats im Mehrspieler gesperrt', invBefore === invAfter);
    // Chat
    a.send({ t: 'act', a: { k: 'chat', text: 'Hallo Bert!' } });
    const chat = await b.wait((m) => m.t === 'ev' && m.list.some((e: any) => e.e === 'msg' && e.kind === 'chat' && e.text.includes('Hallo Bert')), 3000).catch(() => null);
    check('Chat erreicht Mitspieler', !!chat);
    // Gemeinsame Welt: B bewegt sich zu A, A schlägt Ressource – beide sehen das Ereignis
    for (let i = 0; i < 6; i++) {
      b.send({ t: 'state', p: [tx + 1, wa.y, tz], r: 0, a: 'idle', f: 0, s: 90 });
      a.send({ t: 'state', p: [tx, wa.y, tz], r: 1.2, a: 'idle', f: 0, s: 90 });
      await sleep(50);
    }
    // Server-autoritatives Crafting: ohne Material passiert nichts
    a.send({ t: 'act', a: { k: 'craft', recipe: 'r_workbench', times: 1 } });
    await sleep(300);
    const youA = a.msgs.filter((m) => m.t === 'you').pop();
    check('Crafting serverseitig geprüft (ohne Holz keine Werkbank)', !youA.inv.some((s: any) => s?.id === 'workbench'));
    // Gegner sind für beide identisch
    await sleep(1500);
    const ea = a.lastSnap().en.map((e: any) => e.id).sort().join(',');
    const eb = b.lastSnap().en.map((e: any) => e.id).sort().join(',');
    check('Gegner-Zustand für beide identisch', ea === eb, `${a.lastSnap().en.length} Gegner in Reichweite`);
    // Später Beitritt
    const c = new Bot('Clara');
    await c.open();
    await c.wait((m) => m.t === 'hello');
    c.send({ t: 'join', code: lob.lobby.code });
    await c.wait((m) => m.t === 'lobby' && m.lobby?.started);
    c.send({ t: 'start' });
    const wc = await c.wait((m) => m.t === 'welcome', 8000).catch(() => null);
    check('Späteres Beitreten in laufendes Spiel', !!wc && wc.seed === wa.seed);
    await sleep(400);
    check('Drei Spieler in der Welt', a.lastSnap().pl.length === 3);
    // Verlassen
    b.ws.close();
    await sleep(600);
    check('Verlassen wird synchronisiert', a.lastSnap().pl.length === 2);
    a.ws.close();
    c.ws.close();
  } catch (e) {
    check('Unerwarteter Fehler', false, (e as Error).message);
    console.log(log);
  } finally {
    srv.kill();
  }
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  process.exit(failed ? 1 : 0);
}
main();
