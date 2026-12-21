// Netzwerkprotokoll – gemeinsam für lokalen Transport (Singleplayer) und WebSocket (Koop).
import type { Stack, EquipSlot } from './items';

export const TICK_RATE = 20;
export const TICK_DT = 1 / TICK_RATE;
export const DAY_LEN = 480; // Sekunden pro Tag/Nacht-Zyklus
export const NIGHT_START = 0.62;
export const NIGHT_END = 0.97;

export const F_IFRAME = 1;
export const F_BLOCK = 2;
export const F_PARRY = 4;
export const F_SPRINT = 8;

export type Action =
  | { k: 'attack'; kind: 'light' | 'heavy'; combo: number; x: number; y: number; z: number; yaw: number }
  | { k: 'shoot'; x: number; y: number; z: number; dx: number; dy: number; dz: number; charge: number }
  | { k: 'cast'; x: number; y: number; z: number; dx: number; dy: number; dz: number; heavy: boolean }
  | { k: 'interact'; type: 'node' | 'chest' | 'lore' | 'portal' | 'gate'; id: number }
  | { k: 'craft'; recipe: string; times: number }
  | { k: 'move'; from: number; to: number }
  | { k: 'use'; slot: number }
  | { k: 'drop'; slot: number; all: boolean }
  | { k: 'select'; slot: number }
  | { k: 'place'; slot: number; x: number; z: number; rot: number }
  | { k: 'demolish'; id: number }
  | { k: 'bput'; id: number; slot: 'in' | 'fuel'; from: number }
  | { k: 'btake'; id: number; slot: 'in' | 'fuel' | 'out' }
  | { k: 'skill'; id: string }
  | { k: 'void' }
  | { k: 'respawn' }
  | { k: 'revive'; target: string }
  | { k: 'chat'; text: string }
  | { k: 'cheat'; cmd: string; arg?: string };

export type ClientMsg =
  | { t: 'state'; p: [number, number, number]; r: number; a: string; f: number; s: number }
  | { t: 'act'; a: Action };

export interface SnapPlayer {
  id: string;
  n: string;
  c: number;
  /** Aussehen (siehe shared/look.ts) */
  lk: number[];
  x: number;
  y: number;
  z: number;
  r: number;
  a: string;
  hp: number;
  mhp: number;
  st: number; // 0 lebend, 1 niedergestreckt, 2 tot
  w: string;
  eq: string[];
  dt: number; // Niederstreck-Restzeit
}
export interface SnapEnemy {
  id: number;
  d: string;
  x: number;
  y: number;
  z: number;
  r: number;
  s: number; // Zustand
  a: string; // Animation (Bosse)
  hp: number; // Anteil 0..1
  el: number;
  sc: number;
  ph: number;
  sh: number;
}
export interface SnapProj {
  id: number;
  k: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}
export interface Snap {
  t: 'snap';
  time: number;
  dayT: number;
  day: number;
  ev: string;
  pl: SnapPlayer[];
  en: SnapEnemy[];
  pr: SnapProj[];
}
export interface YouMsg {
  t: 'you';
  hp: number;
  mhp: number;
  hunger: number;
  inv: (Stack | null)[];
  eq: Record<EquipSlot, string | null>;
  sel: number;
  xp: number;
  lvl: number;
  sp: number;
  skills: string[];
  buffs: Record<string, number>;
  st: number;
  respawnIn: number;
  cold: boolean;
  lore: number[];
  kills: number;
  deaths: number;
  coins: number;
  pu: Record<string, number>;
}
export interface HazardEnt {
  id: number;
  shape: 'circle' | 'cone' | 'line' | 'ring';
  x: number;
  y: number;
  z: number;
  rot: number;
  r: number;
  r2: number;
  a: number;
  w: number;
  born: number;
  fire: number;
  fx: string;
  team: string;
}
export interface DropEnt {
  id: number;
  item: string;
  n: number;
  x: number;
  y: number;
  z: number;
}
export interface BuildingEnt {
  id: number;
  type: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  owner: string;
  /** Ofen/Lagerfeuer: Eingang, Brennstoff, Ausgang, Restbrennzeit, Fortschritt (0..1) */
  pz?: { in: Stack | null; fuel: Stack | null; out: Stack | null; burn: number; prog: number };
}
export interface Welcome {
  t: 'welcome';
  id: string;
  seed: number;
  hardcore: boolean;
  mp: boolean;
  nodeDead: number[];
  dyn: string[];
  tiles: number[];
  drops: DropEnt[];
  buildings: BuildingEnt[];
  chests: number[];
  hazards: HazardEnt[];
  time: number;
  bosses: string[];
  knots: string[];
  arena: string[];
  x: number;
  y: number;
  z: number;
}
export type GameEvent = { e: string; to?: string; x?: any; y?: any; z?: any; [k: string]: any };
export interface EvMsg {
  t: 'ev';
  list: GameEvent[];
}
export type ServerMsg = Snap | YouMsg | Welcome | EvMsg | LobbyMsg;

// ---- Lobby ----
export interface LobbyInfo {
  code: string;
  name: string;
  host: string;
  players: { id: string; name: string; ready: boolean; host: boolean }[];
  started: boolean;
  hardcore: boolean;
  seed: string;
  isPublic: boolean;
}
export type LobbyMsg =
  | { t: 'hello'; id: string; version: number }
  | { t: 'lobbies'; list: LobbyInfo[] }
  | { t: 'lobby'; lobby: LobbyInfo | null }
  | { t: 'lobbyChat'; from: string; text: string }
  | { t: 'error'; msg: string }
  | { t: 'started' };
export type LobbyClientMsg =
  | { t: 'hello'; name: string; look?: number[] }
  | { t: 'list' }
  | { t: 'create'; name: string; isPublic: boolean; seed: string; hardcore: boolean }
  | { t: 'join'; code: string }
  | { t: 'leave' }
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  | { t: 'lobbyChat'; text: string };
