import { cleanLook } from '../../shared/look';
// Transporte: lokal (Singleplayer, Simulation läuft im Browser) und WebSocket (Koop).
import { Sim } from '../../shared/sim';
import { TICK_DT, type ClientMsg, type ServerMsg, type LobbyClientMsg, type LobbyMsg } from '../../shared/protocol';

export interface Transport {
  local: boolean;
  paused: boolean;
  sim?: Sim;
  myId: string;
  onMsg: (m: ServerMsg) => void;
  send(m: ClientMsg): void;
  update(dt: number): void;
  close(): void;
}

export const SAVE_KEY = 'sackmeister_save_v1';

export interface SaveFile {
  v: 1;
  savedAt: number;
  name: string;
  day: number;
  data: ReturnType<Sim['serialize']>;
}

export function readSave(): SaveFile | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveFile;
    if (s.v !== 1 || !s.data) return null;
    return s;
  } catch {
    return null;
  }
}
export function deleteSave() {
  localStorage.removeItem(SAVE_KEY);
}

export class LocalTransport implements Transport {
  local = true;
  paused = false;
  sim: Sim;
  myId = 'p1';
  onMsg: (m: ServerMsg) => void = () => {};
  private acc = 0;
  private started = false;
  constructor(opts: ({ seed: number; name: string; hardcore: boolean } | { save: SaveFile }) & { look?: number[] }) {
    if ('save' in opts) {
      this.sim = Sim.load(opts.save.data, this.myId);
      if (opts.look) this.sim.players.get(this.myId)!.look = cleanLook(opts.look); // aktuelles Aussehen aus dem Menü
    } else {
      this.sim = new Sim(opts.seed, { hardcore: opts.hardcore });
      this.sim.addPlayer(this.myId, opts.name, opts.look);
    }
  }
  start() {
    this.started = true;
    this.onMsg(this.sim.welcome(this.myId));
    const y = this.sim.you(this.myId, true);
    if (y) this.onMsg(y);
  }
  send(m: ClientMsg) {
    this.sim.handle(this.myId, m);
  }
  update(dt: number) {
    if (!this.started || this.paused) return;
    this.acc += Math.min(dt, 0.25);
    let steps = 0;
    while (this.acc >= TICK_DT && steps < 5) {
      this.acc -= TICK_DT;
      steps++;
      this.sim.tick(TICK_DT);
      const ev = this.sim.drainEvents().filter((e) => !e.to || e.to === this.myId);
      if (ev.length) this.onMsg({ t: 'ev', list: ev });
      this.onMsg(this.sim.snapshot(this.myId));
      const y = this.sim.you(this.myId);
      if (y) this.onMsg(y);
    }
  }
  save(): boolean {
    if (this.sim.hardcore && this.sim.gameOver) return false;
    const p = this.sim.players.get(this.myId);
    const s: SaveFile = { v: 1, savedAt: Date.now(), name: p?.name ?? '?', day: this.sim.day, data: this.sim.serialize() };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      return true;
    } catch {
      return false;
    }
  }
  close() {
    this.started = false;
  }
}

export function defaultServerUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  const saved = localStorage.getItem('sackmeister_server');
  if (saved) return saved;
  // Im Dev-Modus (Vite, Port 5173) läuft der Server separat auf 8080, sonst gleicher Host.
  if (location.port === '5173') return `ws://${location.hostname}:8080/ws`;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/** WebSocket-Verbindung: erst Lobby, dann Spiel über dieselbe Verbindung. */
export class WsClient implements Transport {
  local = false;
  paused = false;
  myId = '';
  ws: WebSocket;
  onMsg: (m: ServerMsg) => void = () => {};
  onLobby: (m: LobbyMsg) => void = () => {};
  onClose: (reason: string) => void = () => {};
  ready: Promise<void>;
  closed = false;
  constructor(url: string, name: string, look: number[]) {
    this.ws = new WebSocket(url);
    this.ready = new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('Zeitüberschreitung beim Verbinden')), 6000);
      this.ws.onopen = () => {
        clearTimeout(to);
        this.ws.send(JSON.stringify({ t: 'hello', name, look }));
        res();
      };
      this.ws.onerror = () => {
        clearTimeout(to);
        rej(new Error('Server nicht erreichbar'));
      };
    });
    this.ws.onmessage = (ev) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === 'hello') this.myId = m.id;
      if (m.t === 'hello' || m.t === 'lobbies' || m.t === 'lobby' || m.t === 'lobbyChat' || m.t === 'error' || m.t === 'started') this.onLobby(m);
      else this.onMsg(m);
    };
    this.ws.onclose = () => {
      if (this.closed) return;
      this.closed = true;
      this.onClose('Verbindung zum Server getrennt.');
    };
  }
  lobby(m: LobbyClientMsg) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  send(m: ClientMsg) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  update() {}
  close() {
    this.closed = true;
    try {
      this.ws.close();
    } catch {
      /* egal */
    }
  }
}
