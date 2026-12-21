// Rein optische Ausstattung der Verliese: Bodenfliesen, Wandsockel und -balken, Banner, Fackelhalter,
// Geröll und Knochen sowie themenspezifische Requisiten. Keine Kollision – die Spiellogik bleibt unberührt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DUNGEON_DEFS, type World, type Dungeon, type Room } from '../../shared/world';
import { Rng } from '../../shared/rng';
import { build, type P, VC_MAT } from './geo';
import { fitKenney, KenneyBatch, type Fit } from './kenney';

const WH = 9;

export interface DungeonDecor {
  group: THREE.Group;
  /** Fackelpositionen für dynamische Lichter */
  torches: { x: number; y: number; z: number; c: number }[];
  flames: THREE.Mesh;
}

export function buildDungeonDecor(world: World): DungeonDecor {
  const group = new THREE.Group();
  const solid: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const flames: THREE.BufferGeometry[] = [];
  const torches: DungeonDecor['torches'] = [];
  const batch = new KenneyBatch();
  /** Kenney-Modell in Box w×h×d an (x,y,z) stellen; false wenn nicht geladen (dann eigene Form als Ersatz) */
  const kadd = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, fit: Fit = 'uniform') => {
    const m = fitKenney(name, w, h, d, fit);
    if (!m) return false;
    m.position.set(x, y, z);
    m.rotation.y = ry;
    batch.add(m);
    return true;
  };
  const add = (list: THREE.BufferGeometry[], parts: P[], x: number, y: number, z: number, ry = 0, s = 1) => {
    const g = build(parts);
    g.scale(s, s, s);
    g.rotateY(ry);
    g.translate(x, y, z);
    list.push(g);
  };
  for (const d of world.dungeons) decorate(d);

  function decorate(d: Dungeon) {
    const def = DUNGEON_DEFS[d.id];
    const rng = new Rng(world.seed ^ (0x5eed + d.id * 977));
    const y = d.y;
    const dark = new THREE.Color(def.wall).multiplyScalar(0.62).getHex();
    const light = new THREE.Color(def.wall).lerp(new THREE.Color(0xffffff), 0.18).getHex();
    const floorA = new THREE.Color(def.floor).multiplyScalar(0.86).getHex();
    const floorB = new THREE.Color(def.floor).lerp(new THREE.Color(0xffffff), 0.08).getHex();
    // Bossraum: normaler Boden mit nur einem Hauch Akzentfarbe (reiner Akzent war zu grell)
    const bossA = new THREE.Color(def.floor).lerp(new THREE.Color(def.accent), 0.3).getHex();
    const bossB = new THREE.Color(def.floor).lerp(new THREE.Color(def.accent), 0.15).multiplyScalar(0.85).getHex();
    for (const r of d.rooms) {
      const h = r.half;
      // Seite mit Durchgang = an der Wandmitte steht keine Kollisionsbox (Lücke ±3.2 m)
      const open = (sx: number, sz: number) => {
        const px = r.cx + sx * h;
        const pz = r.cz + sz * h;
        return !world.boxes.some((b) => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ);
      };
      const DOOR = 3.9; // halbe Türbreite + Rand
      // Bodenfliesen (leicht versetzte Platten in zwei Tönen)
      const tile = r.type === 'boss' ? 4 : 3;
      for (let tx = -h + tile / 2; tx < h; tx += tile)
        for (let tz = -h + tile / 2; tz < h; tz += tile) {
          if (rng.chance(0.12)) continue; // Lücken zeigen den Grund
          const c = r.type === 'boss' ? (((tx + tz) / tile) & 1 ? bossA : bossB) : rng.chance(0.5) ? floorA : floorB;
          add(solid, [{ s: 'box', c, w: tile - 0.12, h: 0.12, d: tile - 0.12, y: 0.06 + rng.range(0, 0.04) }], r.cx + tx, y, r.cz + tz);
        }
      // Sockel und Deckenbalken entlang der Wände (Lücken an Türöffnungen sind unkritisch, liegen in Wandflucht)
      for (const [sx, sz, horiz] of [[0, -1, true], [0, 1, true], [-1, 0, false], [1, 0, false]] as [number, number, boolean][]) {
        const wx = r.cx + sx * (h - 0.75);
        const wz = r.cz + sz * (h - 0.75);
        const len = h * 2 - 1.5;
        if (!open(sx, sz)) add(solid, [{ s: 'box', c: dark, w: horiz ? len : 0.5, h: 0.9, d: horiz ? 0.5 : len, y: 0.45 }], wx, y, wz);
        else {
          // Sockel links und rechts der Tür, nicht quer durch den Durchgang
          const segLen = h - 0.75 - DOOR;
          for (const k of [-1, 1]) {
            const o = k * (DOOR + segLen / 2);
            add(solid, [{ s: 'box', c: dark, w: horiz ? segLen : 0.5, h: 0.9, d: horiz ? 0.5 : segLen, y: 0.45 }], wx + (horiz ? o : 0), y, wz + (horiz ? 0 : o));
          }
        }
        add(solid, [{ s: 'box', c: dark, w: horiz ? len : 0.7, h: 0.6, d: horiz ? 0.7 : len, y: WH - 0.3 }], wx, y, wz);
        // senkrechte Wandpfeiler
        for (let k = -1; k <= 1; k += 2) {
          const px = horiz ? r.cx + k * h * 0.45 : wx;
          const pz = horiz ? wz : r.cz + k * h * 0.45;
          add(solid, [{ s: 'box', c: light, w: 0.9, h: WH, d: 0.9, y: WH / 2 }], px, y, pz);
        }
      }
      if (r.type === 'secret') {
        // Geheimkammer: Kristalle + Schatzglanz
        for (let i = 0; i < 6; i++) {
          const a = rng.range(0, Math.PI * 2);
          add(glow, [{ s: 'octa', c: 0x7fe0ff, w: rng.range(0.3, 0.6), sy: 2.2 }], r.cx + Math.cos(a) * (h - 1.5), y + 0.6, r.cz + Math.sin(a) * (h - 1.5), a);
        }
        continue;
      }
      // Wandfackeln mit Halter (zusätzlich zu den Säulenfackeln)
      for (const [sx, sz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (rng.chance(0.35)) continue;
        // an offenen Wänden neben die Tür (zwischen Tür und Wandpfeiler), sonst frei auf der Wand
        const off = open(sx, sz) ? (rng.chance(0.5) ? 1 : -1) * rng.range(DOOR + 0.2, h * 0.45 - 0.7) : rng.range(-h * 0.3, h * 0.3);
        if (Math.abs(off) > h * 0.45 - 0.6 && open(sx, sz)) continue; // kleiner Raum: kein Platz neben der Tür
        const tx = r.cx + sx * (h - 0.9) + (sz ? off : 0);
        const tz = r.cz + sz * (h - 0.9) + (sx ? off : 0);
        // lokales +z zeigt zur Wand: Halter steckt in der Wand (Wandfläche liegt 0.3 m hinter der Fackel)
        add(solid, [
          { s: 'box', c: 0x2a2420, w: 0.3, h: 0.3, d: 0.75, z: 0.3, y: 3.6 },
          { s: 'box', c: 0x2a2420, w: 0.6, h: 0.7, d: 0.12, z: 0.26, y: 3.7 }, // Wandplatte direkt vor der Wandfläche
          { s: 'cyl', c: 0x3a2a1a, w: 0.12, r2: 0.2, h: 0.9, y: 4.1, seg: 6 },
        ], tx, y, tz, Math.atan2(sx, sz));
        add(flames, [{ s: 'cone', c: 0xffb040, w: 0.22, h: 0.6, y: 4.85 }], tx, y, tz);
        torches.push({ x: tx, y: y + 4.9, z: tz, c: 0xff9a40 });
      }
      // Fackeln an den vier Raumsäulen (Säule 1.4 m breit, in world.ts bei half-2.5): Halter steckt in der Säule
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const tx = r.cx + sx * (h - 2.5) - sx * 1.0;
        const tz = r.cz + sz * (h - 2.5);
        add(solid, [
          { s: 'box', c: 0x2a2420, w: 0.75, h: 0.3, d: 0.3, x: -0.3 * -sx, y: 3.6 },
          { s: 'cyl', c: 0x3a2a1a, w: 0.12, r2: 0.2, h: 0.9, y: 4.1, seg: 6 },
        ], tx, y, tz);
        add(flames, [{ s: 'cone', c: 0xffb040, w: 0.22, h: 0.6, y: 4.85 }], tx, y, tz);
        torches.push({ x: tx, y: y + 4.9, z: tz, c: 0xffa040 });
      }
      // Banner in Akzentfarbe
      if (r.type !== 'start') {
        for (let i = 0; i < 2; i++) {
          const side = rng.int(0, 3);
          const [sx, sz] = [[0, -1], [0, 1], [-1, 0], [1, 0]][side];
          if (open(sx, sz)) continue; // nie quer über einen Durchgang
          const off = rng.range(-h * 0.25, h * 0.25);
          const bx = r.cx + sx * (h - 0.68) + (sz ? off : 0);
          const bz = r.cz + sz * (h - 0.68) + (sx ? off : 0);
          add(solid, [
            { s: 'box', c: 0x2a2018, w: 2.4, h: 0.15, d: 0.15, y: 7.3 },
            { s: 'box', c: def.accent, w: 1.8, h: 3.4, d: 0.06, y: 5.5 },
            { s: 'tetra', c: def.accent, w: 0.65, y: 3.6, rz: Math.PI, sx: 1.35, sz: 0.1 },
            { s: 'box', c: 0xd8c890, w: 0.6, h: 0.6, d: 0.08, y: 5.9 },
          ], bx, y, bz, Math.atan2(sx, sz));
        }
      }
      // Geröll und Knochen
      const n = r.type === 'boss' ? 14 : 8;
      for (let i = 0; i < n; i++) {
        const along = rng.range(-h + 1.5, h - 1.5);
        const side = rng.int(0, 3);
        const [sx, sz] = [[0, -1], [0, 1], [-1, 0], [1, 0]][side];
        const x = r.cx + (sx ? sx * (h - rng.range(1.2, 2.4)) : along);
        const z = r.cz + (sz ? sz * (h - rng.range(1.2, 2.4)) : along);
        if (rng.chance(0.6)) add(solid, [{ s: 'dodeca', c: rng.chance(0.5) ? dark : light, w: rng.range(0.25, 0.7), jitter: 0.15, sy: 0.7 }], x, y + 0.2, z, rng.range(0, 6));
        else
          add(solid, [
            { s: 'cyl', c: 0xe8e0c8, w: 0.07, h: 1.1, rz: Math.PI / 2, y: 0.12 },
            { s: 'sphere', c: 0xe8e0c8, w: 0.13, x: -0.55, y: 0.12, seg: 5 },
            { s: 'sphere', c: 0xe8e0c8, w: 0.13, x: 0.55, y: 0.12, seg: 5 },
            ...(rng.chance(0.35) ? [{ s: 'sphere', c: 0xeae2cc, w: 0.28, x: 0.3, z: 0.4, y: 0.25, seg: 6, sy: 0.85 } as P] : []),
          ], x, y, z, rng.range(0, 6));
      }
      // Opferaltar im Bossraum, hinter der Kampffläche an einer geschlossenen Wand
      if (r.type === 'boss') {
        for (const [sx, sz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          if (open(sx, sz)) continue;
          kadd('graveyard/altar-stone', 3.2, 1.6, 2, r.cx + sx * (h - 2.4), y, r.cz + sz * (h - 2.4), Math.atan2(sx, sz));
          break;
        }
      }
      themed(d, r, rng);
    }
  }

  function themed(d: Dungeon, r: Room, rng: Rng) {
    const y = d.y;
    const h = r.half;
    const spot = () => {
      const s = rng.int(0, 3);
      const along = rng.range(-h + 2, h - 2);
      const inset = rng.range(1.6, 3);
      return [
        [r.cx + along, r.cz - h + inset],
        [r.cx + along, r.cz + h - inset],
        [r.cx - h + inset, r.cz + along],
        [r.cx + h - inset, r.cz + along],
      ][s];
    };
    const count = r.type === 'boss' ? 10 : 5;
    switch (d.id) {
      case 0: // Wurzelgruft: Wurzeln aus Wand und Decke, Moos, Pilze
        for (let i = 0; i < count; i++) {
          const [x, z] = spot();
          const len = rng.range(3, 7);
          add(solid, [
            // oberes Ende reicht 0.5 m in die Decke, auch wenn die Wurzel schräg hängt
            { s: 'cyl', c: 0x5a3a22, w: 0.08, r2: 0.35, h: len, y: WH - len / 2 + 0.5, rx: rng.range(-0.4, 0.4), rz: rng.range(-0.4, 0.4) },
            { s: 'cyl', c: 0x4a3020, w: 0.05, r2: 0.25, h: len * 0.6, y: WH - len * 0.23 + 0.4, x: 0.6, rz: 0.7 },
          ], x, y, z, rng.range(0, 6));
          add(solid, [{ s: 'sphere', c: 0x4f7a2a, w: rng.range(0.6, 1.2), sy: 0.25, y: 0.1, seg: 7 }], x + 0.5, y, z, 0);
        }
        for (let i = 0; i < count; i++) {
          const [x, z] = spot();
          add(glow, [
            { s: 'cyl', c: 0xd8d0b0, w: 0.07, h: 0.35, y: 0.18 },
            { s: 'sphere', c: 0x9aff6a, w: 0.22, sy: 0.5, y: 0.38, seg: 6 },
          ], x, y, z);
        }
        break;
      case 1: // Versunkener Zirkel: Brackwasser-Pfützen, Ritualsteine, Kerzen
        for (let i = 0; i < Math.ceil(count / 2); i++) {
          const [x, z] = spot();
          add(glow, [{ s: 'cyl', c: 0x2f5a2a, w: rng.range(1.2, 2.2), h: 0.04, y: 0.14, seg: 10 }], x, y, z);
        }
        for (let i = 0; i < count; i++) {
          const [x, z] = spot();
          const sh = rng.range(1.4, 2.6);
          // Unterkante 0.25 m im Boden, damit auch der schräge Stein nirgends abhebt
          add(solid, [{ s: 'box', c: 0x3a4a3a, w: 0.7, h: sh, d: 0.5, y: sh / 2 - 0.25, rz: rng.range(-0.15, 0.15) }], x, y, z, rng.range(0, 6));
          const cr = rng.range(0, 6);
          if (!kadd('graveyard/candle-multiple', 0.7, 0.6, 0.7, x + Math.cos(cr) * 0.8, y, z - Math.sin(cr) * 0.8, cr))
            add(glow, [
              { s: 'cyl', c: 0xe8e0c0, w: 0.08, h: 0.4, y: 0.2, x: 0.7 },
              { s: 'cone', c: 0x9aff6a, w: 0.07, h: 0.18, y: 0.5, x: 0.7 },
            ], x, y, z, cr);
        }
        if (r.type === 'boss') add(glow, [{ s: 'cyl', c: 0x7fff7a, w: 6, r2: 6, h: 0.03, y: 0.15, seg: 24 }, { s: 'cyl', c: 0x0f2a10, w: 5.7, h: 0.04, y: 0.16, seg: 24 }], r.cx, y, r.cz);
        break;
      case 2: // Eisrachen: Eiszapfen, Eiskristalle, Schneewehen
        for (let i = 0; i < count * 2; i++) {
          const x = r.cx + rng.range(-h + 1, h - 1);
          const z = r.cz + rng.range(-h + 1, h - 1);
          const l = rng.range(0.8, 2.4);
          add(solid, [{ s: 'cone', c: 0xcfeaff, w: rng.range(0.15, 0.35), h: l, y: WH - l / 2, rx: Math.PI }], x, y, z);
        }
        for (let i = 0; i < count; i++) {
          const [x, z] = spot();
          add(glow, [
            { s: 'octa', c: 0x9fe8ff, w: rng.range(0.4, 0.8), sy: 2.4, y: 0.9, rz: rng.range(-0.3, 0.3) },
            { s: 'octa', c: 0xbff2ff, w: rng.range(0.25, 0.5), sy: 2.2, y: 0.6, x: 0.6, rz: 0.4 },
          ], x, y, z, rng.range(0, 6));
          add(solid, [{ s: 'sphere', c: 0xeaf4ff, w: rng.range(1, 1.8), sy: 0.22, y: 0, seg: 7 }], x - 0.8, y, z, 0);
        }
        break;
      case 3: // Grab der Königin: Urnen, Sarkophage, Sandhaufen, Goldglanz
        for (let i = 0; i < count; i++) {
          const [x, z] = spot();
          if (!kadd('graveyard/urn-round', 0.9, 1.2, 0.9, x, y, z, rng.range(0, 6)))
            add(solid, [
              { s: 'cyl', c: 0xa0603a, w: 0.35, r2: 0.25, h: 0.9, y: 0.45, seg: 8 },
              { s: 'sphere', c: 0xa0603a, w: 0.42, y: 0.55, sy: 0.8, seg: 8 },
              { s: 'cyl', c: 0x7a4428, w: 0.2, h: 0.25, y: 1.05, seg: 8 },
            ], x, y, z);
          add(solid, [{ s: 'sphere', c: 0xd8b878, w: rng.range(0.8, 1.6), sy: 0.3, y: 0, seg: 7 }], x + 0.9, y, z + 0.3, 0);
        }
        for (let i = 0; i < (r.type === 'boss' ? 4 : 1); i++) {
          const [x, z] = spot();
          const sr = rng.chance(0.5) ? 0 : Math.PI / 2;
          if (!kadd('graveyard/coffin', 1.4, 1.2, 2.9, x, y, z, sr))
            add(solid, [
              { s: 'box', c: 0xb89a60, w: 1.3, h: 0.9, d: 2.8, y: 0.45 },
              { s: 'box', c: 0xd0b070, w: 1.4, h: 0.25, d: 2.9, y: 1.0 },
              { s: 'box', c: 0x3a7ac0, w: 0.5, h: 0.08, d: 0.9, y: 1.16, z: -0.6 },
            ], x, y, z, sr);
        }
        for (let i = 0; i < 6; i++) {
          const [x, z] = spot();
          add(glow, [{ s: 'dodeca', c: 0xffd860, w: 0.18 }], x, y + 0.15, z);
        }
        break;
    }
  }

  if (solid.length) {
    const m = new THREE.Mesh(mergeGeometries(solid)!, VC_MAT);
    m.receiveShadow = true;
    group.add(m);
  }
  if (glow.length) group.add(new THREE.Mesh(mergeGeometries(glow)!, new THREE.MeshBasicMaterial({ vertexColors: true })));
  for (const m of batch.build()) group.add(m);
  const flameMesh = new THREE.Mesh(flames.length ? mergeGeometries(flames)! : new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }));
  group.add(flameMesh);
  return { group, torches, flames: flameMesh };
}
