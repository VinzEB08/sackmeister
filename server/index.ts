// SACKMEISTER – Koop-Server: Lobbys + serverautoritative Simulation über WebSockets.
// Start: npm run server  (Port 8080, Pfad /ws)   ·   npm start  (baut den Client und liefert ihn mit aus)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { Sim } from '../shared/sim';
import { seedFromInput } from '../shared/rng';
import { cleanLook, type Look } from '../shared/look';
import { TICK_DT, type ClientMsg, type LobbyClientMsg, type LobbyInfo, type ServerMsg, type LobbyMsg } from '../shared/protocol';

const PORT = Number(process.env.PORT || 8080);
const MAX_PLAYERS = 4;
const MAX_GAMES = 32; // jede Welt kostet ~120 ms CPU beim Erzeugen und ~2 MB
const SERVE_DIST = process.argv.includes('--serve-dist');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '../dist');

interface Client {
  id: string;
  name: string;
  ws: WebSocket;
  lobby: Lobby | null;
  ready: boolean;
  inGame: boolean;
  lastAct: number;
  actBudget: number;
  alive: boolean;
  look: Look;
}
interface Lobby {
  code: string;
  name: string;
  hostId: string;
  members: Map<string, Client>;
  isPublic: boolean;
  hardcore: boolean;
  seedText: string;
  sim: Sim | null;
  timer: NodeJS.Timeout | null;
  emptySince: number;
}

const clients = new Map<string, Client>();
const lobbies = new Map<string, Lobby>();
let nextId = 1;

function send(c: Client, m: ServerMsg | LobbyMsg) {
  if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m));
}
function info(l: Lobby): LobbyInfo {
  return {
    code: l.code,
    name: l.name,
    host: l.members.get(l.hostId)?.name ?? '',
    players: [...l.members.values()].map((m) => ({ id: m.id, name: m.name, ready: m.ready, host: m.id === l.hostId })),
    started: !!l.sim,
    hardcore: l.hardcore,
    seed: l.seedText,
    isPublic: l.isPublic,
  };
}
function broadcastLobby(l: Lobby) {
  const i = info(l);
  for (const m of l.members.values()) send(m, { t: 'lobby', lobby: i });
}
function publicList(): LobbyInfo[] {
  return [...lobbies.values()].filter((l) => l.isPublic && l.members.size > 0).map(info);
}
function makeCode(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  do {
    c = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('');
  } while (lobbies.has(c));
  return c;
}
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

function leaveLobby(c: Client) {
  const l = c.lobby;
  if (!l) return;
  l.members.delete(c.id);
  if (l.sim && c.inGame) {
    const p = l.sim.players.get(c.id);
    if (p) l.sim.msg(`${p.name} hat das Spiel verlassen.`, 'info');
    l.sim.removePlayer(c.id);
  }
  c.lobby = null;
  c.inGame = false;
  c.ready = false;
  if (l.members.size === 0) {
    l.emptySince = Date.now();
    if (!l.sim) lobbies.delete(l.code);
  } else {
    if (l.hostId === c.id) l.hostId = [...l.members.keys()][0];
    broadcastLobby(l);
  }
}

function joinGame(l: Lobby, c: Client) {
  const sim = l.sim!;
  c.inGame = true;
  sim.addPlayer(c.id, c.name, c.look);
  sim.msg(`${c.name} betritt den Urbeutel.`, 'event');
  send(c, { t: 'started' });
  send(c, sim.welcome(c.id));
  const y = sim.you(c.id, true);
  if (y) send(c, y);
}

function startGame(l: Lobby) {
  const seed = l.seedText ? seedFromInput(l.seedText) : Math.floor(Math.random() * 2 ** 31);
  if (!l.seedText) l.seedText = String(seed);
  const t0 = Date.now();
  l.sim = new Sim(seed, { hardcore: l.hardcore, mp: true });
  console.log(`[${l.code}] Welt erzeugt (Seed ${l.seedText}) in ${Date.now() - t0} ms`);
  for (const m of l.members.values()) joinGame(l, m);
  broadcastLobby(l);
  let last = Date.now();
  let acc = 0;
  l.timer = setInterval(() => {
    const now = Date.now();
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    const sim = l.sim!;
    while (acc >= TICK_DT) {
      acc -= TICK_DT;
      sim.tick(TICK_DT);
      const evs = sim.drainEvents();
      for (const c of l.members.values()) {
        if (!c.inGame) continue;
        const mine = evs.filter((e) => !e.to || e.to === c.id);
        if (mine.length) send(c, { t: 'ev', list: mine });
        send(c, sim.snapshot(c.id));
        const y = sim.you(c.id);
        if (y) send(c, y);
      }
    }
    // Leere Lobby nach 2 Minuten schließen
    if (l.members.size === 0 && now - l.emptySince > 120000) {
      clearInterval(l.timer!);
      lobbies.delete(l.code);
      console.log(`[${l.code}] geschlossen (leer)`);
    }
  }, 1000 * TICK_DT);
}

function onLobbyMsg(c: Client, m: LobbyClientMsg) {
  switch (m.t) {
    case 'hello':
      c.name = clean(m.name, 18) || 'Fundstück';
      c.look = cleanLook(m.look);
      return;
    case 'list':
      send(c, { t: 'lobbies', list: publicList() });
      return;
    case 'create': {
      leaveLobby(c);
      const l: Lobby = {
        code: makeCode(),
        name: clean(m.name, 24) || `${c.name}s Sack`,
        hostId: c.id,
        members: new Map([[c.id, c]]),
        isPublic: !!m.isPublic,
        hardcore: !!m.hardcore,
        seedText: clean(m.seed, 24),
        sim: null,
        timer: null,
        emptySince: 0,
      };
      lobbies.set(l.code, l);
      c.lobby = l;
      c.ready = false;
      broadcastLobby(l);
      console.log(`[${l.code}] Lobby „${l.name}“ von ${c.name}`);
      return;
    }
    case 'join': {
      const l = lobbies.get(clean(m.code, 5).toUpperCase());
      if (!l) return send(c, { t: 'error', msg: 'Lobby nicht gefunden.' });
      if (l.members.size >= MAX_PLAYERS) return send(c, { t: 'error', msg: 'Lobby ist voll (max. 4).' });
      if (l.sim?.hardcore && l.sim.gameOver) return send(c, { t: 'error', msg: 'Dieser Hardcore-Lauf ist vorbei.' });
      leaveLobby(c);
      l.members.set(c.id, c);
      c.lobby = l;
      if (l.members.size === 1) l.hostId = c.id;
      broadcastLobby(l);
      for (const o of l.members.values()) if (o !== c) send(o, { t: 'lobbyChat', from: 'System', text: `${c.name} ist beigetreten.` });
      return;
    }
    case 'leave':
      leaveLobby(c);
      send(c, { t: 'lobby', lobby: null });
      return;
    case 'ready':
      if (!c.lobby) return;
      c.ready = !!m.ready;
      broadcastLobby(c.lobby);
      return;
    case 'start': {
      const l = c.lobby;
      if (!l) return;
      if (l.sim) {
        if (!c.inGame) joinGame(l, c); // späteres Beitreten
        return;
      }
      if (l.hostId !== c.id) return send(c, { t: 'error', msg: 'Nur der Host kann starten.' });
      const notReady = [...l.members.values()].filter((x) => x.id !== l.hostId && !x.ready);
      if (notReady.length) return send(c, { t: 'error', msg: `Noch nicht bereit: ${notReady.map((x) => x.name).join(', ')}` });
      if ([...lobbies.values()].filter((x) => x.sim).length >= MAX_GAMES) return send(c, { t: 'error', msg: 'Server ist voll – bitte später erneut versuchen.' });
      startGame(l);
      return;
    }
    case 'lobbyChat':
      if (!c.lobby) return;
      for (const o of c.lobby.members.values()) send(o, { t: 'lobbyChat', from: c.name, text: clean(m.text, 160) });
      return;
  }
}

function onGameMsg(c: Client, m: ClientMsg) {
  const l = c.lobby;
  if (!l?.sim || !c.inGame) return;
  if (m.t === 'act') {
    const a = m.a;
    if (!a || typeof a !== 'object') return;
    if (a.k === 'cheat') return; // Debug-Befehle nur im Einzelspieler
    if (a.k === 'chat') {
      const p = l.sim.players.get(c.id);
      l.sim.msg(`${p?.name ?? c.name}: ${clean(a.text, 160)}`, 'chat');
      return;
    }
  }
  l.sim.handle(c.id, m);
}

// ---------------- HTTP (+ optional statischer Client) ----------------
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, lobbies: lobbies.size, clients: clients.size }));
    return;
  }
  if (!SERVE_DIST) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('SACKMEISTER-Server läuft. WebSocket-Endpunkt: /ws');
    return;
  }
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400); // kaputte %-Kodierung darf den Prozess nicht beenden
    res.end();
    return;
  }
  let file = path.normalize(path.join(DIST, rel));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Nicht gefunden – wurde „npm run build“ ausgeführt?');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', (ws) => {
  const c: Client = { id: 'c' + nextId++, name: 'Fundstück', ws, lobby: null, ready: false, inGame: false, lastAct: Date.now(), actBudget: 30, alive: true, look: cleanLook(null) };
  clients.set(c.id, c);
  send(c, { t: 'hello', id: c.id, version: 1 });
  ws.on('message', (raw) => {
    let m: any;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!m || typeof m.t !== 'string') return;
    // Ratenbegrenzung für alle Nachrichten außer Positionsupdates
    if (m.t !== 'state') {
      const now = Date.now();
      c.actBudget = Math.min(30, c.actBudget + ((now - c.lastAct) / 1000) * 12);
      c.lastAct = now;
      if (c.actBudget < 1) return;
      c.actBudget -= 1;
    }
    try {
      if (m.t === 'state' || m.t === 'act') onGameMsg(c, m);
      else onLobbyMsg(c, m);
    } catch (e) {
      console.error('Fehler bei Nachricht', m.t, e);
    }
  });
  ws.on('pong', () => (c.alive = true));
  ws.on('close', () => {
    leaveLobby(c);
    clients.delete(c.id);
  });
});
// Verbindungen ohne Antwort aufräumen
setInterval(() => {
  for (const c of clients.values()) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    c.ws.ping();
  }
}, 15000);

server.listen(PORT, () => {
  console.log(`SACKMEISTER-Server auf http://localhost:${PORT}  (WebSocket: ws://localhost:${PORT}/ws)${SERVE_DIST ? '  – liefert auch den Client aus' : ''}`);
});
