// SACKMEISTER – prozedurales 3D-Modell nach dem Referenzbild.
// Merkmale: grüne, faltige Trollhaut, riesige spitze Ohren, gelbe Augen unter schweren Lidern,
// gewaltige Knollennase, Pony-Frisur mit stumpfem Schnitt, Stoppelbart, kleine Hauer, schwarzer Pullover.
import { toon } from './style';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Tint = (c: THREE.Color) => THREE.Color;
const ID: Tint = (c) => c;
const STONE: Tint = (c) => {
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  return c.setRGB(0.35 + l * 0.45, 0.35 + l * 0.44, 0.36 + l * 0.44);
};

const g2 = (v: number, s: number) => Math.exp(-(v * v) / s);
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (x: number, y: number, z: number) => (Math.sin(x * 5.1 + Math.sin(y * 3.7)) * Math.sin(y * 4.3 + z * 2.1) * Math.sin(z * 4.7 + x * 1.3) + 1) * 0.5;

function finish(g: THREE.BufferGeometry, colorFn: (x: number, y: number, z: number, i: number) => THREE.Color, tint: Tint): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  // Farbe pro Dreieck (Flat-Look): Mittelpunkt des Dreiecks
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const c = tint(colorFn(cx, cy, cz, i).clone());
    for (let k = 0; k < 3; k++) {
      col[(i + k) * 3] = c.r;
      col[(i + k) * 3 + 1] = c.g;
      col[(i + k) * 3 + 2] = c.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

const C = (hex: number) => new THREE.Color(hex);
const SKIN = C(0x6e8a34);
const SKIN_DARK = C(0x4a6224);
const SKIN_RED = C(0x9a6a46);
const SKIN_PINK = C(0xc48070);
const HAIR = C(0x1b1f2c);
const HAIR2 = C(0x2c3344);
const STUBBLE = C(0x3a3a20);
const SWEATER = C(0x141416);
const SWEATER2 = C(0x1e1e22);

function skinColor(x: number, y: number, z: number, crease = 0): THREE.Color {
  const n = vnoise(x * 3, y * 3, z * 3);
  const n2 = hash(Math.round(x * 20), Math.round(y * 20), Math.round(z * 20));
  const c = SKIN.clone();
  // rötliche Flecken (Wangen, Stirn)
  const red = Math.max(0, n - 0.55) * 1.6 + g2(Math.abs(x) - 0.55, 0.05) * g2(y + 0.15, 0.06) * 0.5;
  c.lerp(SKIN_RED, Math.min(0.65, red));
  // nur leichte Helligkeitsstufen pro Facette, kein Rauschen
  c.lerp(SKIN_DARK, Math.min(0.6, crease * 6));
  c.multiplyScalar(0.96 + n2 * 0.06);
  return c;
}

/** Baut den Kopf. Liefert statische Geometrie sowie bewegliche Teile (Kiefer, Lider, Augen). */
function buildHead(tint: Tint) {
  const parts: THREE.BufferGeometry[] = [];
  // ---------- Schädel (oberer Teil) ----------
  {
    const g = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.7);
    const pos = g.attributes.position;
    const creaseArr = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);
      const front = Math.max(0, nz);
      let d = 0;
      // Brauenwulst
      d += 0.13 * g2(ny - 0.3, 0.006) * g2(nx, 0.22) * (nz > 0.35 ? 1 : 0);
      // Zornesfalte zwischen den Brauen
      d -= 0.045 * g2(nx, 0.0025) * g2(ny - 0.36, 0.012) * front;
      // Augenhöhlen
      d -= 0.1 * g2(Math.abs(nx) - 0.33, 0.012) * g2(ny - 0.13, 0.01) * front;
      // dicke Wangen
      d += 0.16 * g2(Math.abs(nx) - 0.52, 0.05) * g2(ny + 0.25, 0.05) * front;
      // Schläfen eingefallen
      d -= 0.05 * g2(Math.abs(nx) - 0.85, 0.02) * g2(ny - 0.3, 0.05);
      // Nasolabialfalten (Falte von der Nase zum Mundwinkel)
      const fx = Math.abs(nx);
      const lineX = 0.22 + (0.05 - ny) * 0.55;
      const crease = g2(fx - lineX, 0.0018) * (ny < 0.05 && ny > -0.5 ? 1 : 0) * front;
      d -= 0.05 * crease;
      d += 0.035 * g2(fx - lineX - 0.07, 0.003) * (ny < 0.05 && ny > -0.5 ? 1 : 0) * front;
      // Stirnfalten
      let wr = 0;
      if (ny > 0.42 && ny < 0.75 && nz > 0.35) wr = Math.max(0, Math.sin(ny * 75)) * 0.014;
      // Krähenfüße
      if (fx > 0.5 && fx < 0.75 && ny > 0 && ny < 0.3 && nz > 0.4) wr += Math.max(0, Math.sin((ny + fx) * 90)) * 0.01;
      d -= wr;
      // allgemeine Unebenheit
      d += (vnoise(nx * 6, ny * 6, nz * 6) - 0.5) * 0.04;
      let X = nx * (1 + d) * 1.08;
      let Y = ny * (1 + d) * 1.2;
      let Z = nz * (1 + d) * 0.98;
      // birnenförmig: unten breiter (Hängebacken)
      if (Y < 0.1) X *= 1 + (0.1 - Y) * 0.32;
      // Hinterkopf etwas flacher
      if (Z < -0.5) Z *= 0.94;
      pos.setXYZ(i, X, Y, Z);
      creaseArr[i] = crease * 0.05 + wr;
    }
    g.computeVertexNormals();
    parts.push(finish(g, (x, y, z) => {
      const crease = Math.abs(x) > 0.15 && y < 0.05 && y > -0.5 && z > 0.6 ? g2(Math.abs(x) - (0.24 + (0.05 - y) * 0.6), 0.002) * 0.08 : 0;
      const eyeShadow = g2(Math.abs(x) - 0.36, 0.015) * g2(y - 0.14, 0.012) * (z > 0.5 ? 1 : 0) * 0.08;
      return skinColor(x, y, z, crease + eyeShadow + (y > 0.45 && y < 0.8 && z > 0.4 && Math.sin(y * 75) > 0.6 ? 0.03 : 0));
    }, tint));
  }
  // ---------- Nase: gewaltige Knolle ----------
  {
    const nose: THREE.BufferGeometry[] = [];
    const bulb = new THREE.SphereGeometry(0.34, 10, 7);
    bulb.scale(1.2, 0.98, 0.95);
    const bp = bulb.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i);
      const y = bp.getY(i);
      const z = bp.getZ(i);
      const n = (vnoise(x * 14, y * 14, z * 14) - 0.5) * 0.035;
      // Spitze leicht nach unten gezogen
      bp.setXYZ(i, x * (1 + n), y * (1 + n) - Math.max(0, z) * 0.06, z * (1 + n));
    }
    bulb.translate(0, -0.06, 1.1);
    nose.push(bulb);
    const bridge = new THREE.SphereGeometry(0.2, 14, 10);
    bridge.scale(1.0, 1.7, 0.9);
    bridge.rotateX(-0.45);
    bridge.translate(0, 0.14, 0.95);
    nose.push(bridge);
    for (const s of [-1, 1]) {
      const ala = new THREE.SphereGeometry(0.17, 12, 10);
      ala.scale(1, 0.9, 1.1);
      ala.translate(s * 0.29, -0.15, 0.97);
      nose.push(ala);
    }
    const merged = mergeGeometries(nose.map((g) => g.toNonIndexed()))!;
    parts.push(
      finish(merged, (x, y, z) => {
        const c = SKIN_PINK.clone();
        // oben zur Stirn hin grünlich
        c.lerp(SKIN, Math.max(0, Math.min(1, (y + 0.05) * 3.2)));
        const pore = hash(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40));
        if (pore > 0.86) c.multiplyScalar(0.8);
        c.lerp(C(0xd88a78), Math.max(0, z - 1.25) * 2);
        return c;
      }, tint),
    );
    // Nasenlöcher
    for (const s of [-1, 1]) {
      const nl = new THREE.SphereGeometry(0.07, 8, 6);
      nl.scale(1.2, 0.6, 1);
      nl.translate(s * 0.13, -0.27, 1.1);
      parts.push(finish(nl, () => C(0x2a1410), tint));
    }
  }
  // ---------- Augenbrauen ----------
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const b = new THREE.BoxGeometry(0.13, 0.07, 0.08);
      b.rotateZ(s * (0.32 - k * 0.04) + (hash(k, s, 1) - 0.5) * 0.3);
      b.translate(s * (0.18 + k * 0.1), 0.33 + k * 0.035 + (hash(k, s, 2) - 0.5) * 0.02, 0.94 - k * 0.04);
      parts.push(finish(b, () => C(0x2a2418), tint));
    }
  }
  // ---------- Augen-Tränensäcke ----------
  for (const s of [-1, 1]) {
    const bag = new THREE.SphereGeometry(0.15, 12, 8);
    bag.scale(1.3, 0.45, 0.7);
    bag.translate(s * 0.34, 0.0, 0.88);
    parts.push(finish(bag, (x, y, z) => skinColor(x, y, z, 0.02).lerp(SKIN_RED, 0.3), tint));
  }
  // ---------- Ohren: riesig, spitz, abstehend ----------
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.5, 2.1, 10, 6);
    const ep = ear.attributes.position;
    for (let i = 0; i < ep.count; i++) {
      let x = ep.getX(i);
      let y = ep.getY(i);
      let z = ep.getZ(i);
      // flach drücken und zur Muschel formen
      z *= 0.28;
      const t = (y + 1.05) / 2.1; // 0 Basis, 1 Spitze
      x *= 1 + Math.sin(t * Math.PI) * 0.35;
      if (z > 0) z -= Math.abs(x) * 0.25; // Muschelvertiefung vorne
      const n = (vnoise(x * 8, y * 8, z * 8) - 0.5) * 0.05;
      ep.setXYZ(i, x + n, y, z + n);
    }
    ear.translate(0, 1.05, 0);
    ear.rotateY(s * -0.35);
    ear.rotateZ(s * -(Math.PI / 2 - 0.42));
    ear.translate(s * 0.98, 0.12, -0.08);
    parts.push(
      finish(ear, (x, y, z) => {
        const edge = Math.min(1, Math.max(0, (Math.abs(x) - 1.4) * 0.6));
        const c = skinColor(x, y, z, 0);
        // Innenseite rosa
        if (z > -0.05) c.lerp(SKIN_PINK, 0.55);
        c.lerp(SKIN_RED, edge * 0.5);
        return c;
      }, tint),
    );
  }
  // ---------- Oberlippe (nach unten gezogen) ----------
  for (const s of [-1, 1]) {
    const lip = new THREE.SphereGeometry(0.22, 12, 8);
    lip.scale(1.15, 0.42, 0.55);
    lip.rotateZ(s * 0.2);
    lip.translate(s * 0.19, -0.5, 0.98);
    parts.push(finish(lip, (x, y, z) => skinColor(x, y, z, 0.02).lerp(SKIN_RED, 0.35), tint));
  }
  // ---------- Haare: Pony mit stumpfem Schnitt ----------
  {
    const cap = new THREE.SphereGeometry(1.12, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.4);
    const cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      const y = cp.getY(i);
      const z = cp.getZ(i);
      const n = 1 + (vnoise(x * 7, y * 7, z * 7) - 0.4) * 0.12 + hash(Math.round(x * 12), Math.round(y * 12), Math.round(z * 12)) * 0.04;
      cp.setXYZ(i, x * n * 1.06, y * n * 1.1 + 0.08, z * n * 0.99);
    }
    parts.push(finish(cap, (x, y, z) => HAIR.clone().lerp(HAIR2, hash(Math.round(x * 10), Math.round(y * 10), Math.round(z * 10)) * 0.7), tint));
    // Haarkranz mit Pony: vorne stumpf über der Stirn geschnitten, hinten länger
    {
      const ring = new THREE.CylinderGeometry(0.86, 1.18, 1.0, 64, 3, true);
      const rp = ring.attributes.position;
      for (let i = 0; i < rp.count; i++) {
        const x = rp.getX(i);
        const y = rp.getY(i);
        const z = rp.getZ(i);
        const th = Math.atan2(x, z); // 0 = vorne
        const strandIdx = Math.floor((th + Math.PI) * 11);
        const ridge = strandIdx % 2 ? 0.05 : -0.01;
        const rr = Math.hypot(x, z);
        const f = (rr + ridge + hash(strandIdx, 1, 1) * 0.04) / rr;
        const front = Math.max(0, Math.cos(th));
        const bottom = 0.62 - (1 - front) * 0.75 + hash(strandIdx, 2, 2) * 0.05;
        const top = 1.08 - (1 - front) * 0.15;
        const t = (y + 0.5) / 1.0; // 0 unten, 1 oben
        const ny = bottom + (top - bottom) * t;
        rp.setXYZ(i, x * f * 1.07, ny, z * f * 0.99);
      }
      parts.push(finish(ring, (x, y, z) => HAIR.clone().lerp(HAIR2, hash(Math.floor((Math.atan2(x, z) + Math.PI) * 11), Math.round(y * 6), 3) * 0.8), tint));
    }
    // Koteletten
    for (const s of [-1, 1]) {
      const sb = new THREE.BoxGeometry(0.12, 0.35, 0.16);
      sb.translate(s * 1.08, 0.25, 0.1);
      parts.push(finish(sb, () => HAIR.clone(), tint));
    }
  }
  // ---------- Mundraum ----------
  {
    const m = new THREE.SphereGeometry(0.38, 12, 8);
    m.scale(1.2, 0.7, 0.8);
    m.translate(0, -0.58, 0.55);
    parts.push(finish(m, () => C(0x2a0808), tint));
  }
  const staticGeo = mergeGeometries(parts)!;

  // ---------- Kiefer (beweglich) ----------
  const jawParts: THREE.BufferGeometry[] = [];
  {
    const g = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);
      let X = nx * 1.16;
      let Y = ny * 0.82;
      let Z = nz * 0.94;
      // Hängebacken
      Y -= g2(Math.abs(nx) - 0.7, 0.06) * 0.12;
      // Kinn
      Z += g2(nx, 0.06) * g2(ny + 0.7, 0.08) * 0.12;
      const n = (vnoise(nx * 7, ny * 7, nz * 7) - 0.5) * 0.05;
      pos.setXYZ(i, X * (1 + n), Y * (1 + n), Z * (1 + n));
    }
    g.translate(0, 0.0, 0.0);
    jawParts.push(
      finish(g, (x, y, z) => {
        const c = skinColor(x, y, z, 0);
        // Stoppelbart am Kinn und Kiefer
        const st = Math.max(0, -y - 0.15) * 2 + (z < 0.2 ? 0.2 : 0);
        if (hash(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30)) < Math.min(0.8, st)) c.lerp(STUBBLE, 0.7);
        return c;
      }, tint),
    );
    // Unterlippe, dick und vorgeschoben (grimmig)
    const lip = new THREE.SphereGeometry(0.3, 14, 8);
    lip.scale(1.35, 0.45, 0.6);
    lip.translate(0, -0.05, 0.99);
    jawParts.push(finish(lip, (x, y, z) => skinColor(x, y, z, 0).lerp(SKIN_RED, 0.45), tint));
    // Hauer
    for (const s of [-1, 1]) {
      const tusk = new THREE.ConeGeometry(0.065, 0.3, 6);
      tusk.rotateZ(s * -0.18);
      tusk.translate(s * 0.4, 0.08, 0.82);
      jawParts.push(finish(tusk, (x, y) => C(0xe6d6a0).lerp(C(0xb8a070), Math.max(0, -y) * 2), tint));
    }
  }
  const jawGeo = mergeGeometries(jawParts)!;

  // ---------- Augen ----------
  const eyeball = finish(new THREE.SphereGeometry(0.21, 16, 12), () => C(0xe2d698), tint);
  const iris = new THREE.CircleGeometry(0.115, 16);
  const pupil = new THREE.CircleGeometry(0.04, 10);
  const lid = finish(
    (() => {
      const l = new THREE.SphereGeometry(0.225, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      return l;
    })(),
    (x, y, z) => skinColor(x, y, z, 0.02),
    tint,
  );
  return { staticGeo, jawGeo, eyeball, iris, pupil, lid };
}

function buildBody(tint: Tint) {
  const fabric = (x: number, y: number, z: number) => {
    const c = SWEATER.clone().lerp(SWEATER2, hash(Math.round(x * 6), Math.round(y * 8), Math.round(z * 6)));
    return c;
  };
  // Rumpf als Drehkörper
  const prof = [
    [0.95, 0],
    [1.3, 0.18],
    [1.42, 0.6],
    [1.55, 1.3],
    [1.62, 2.0],
    [1.5, 2.5],
    [1.05, 2.82],
    [0.6, 2.95],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = new THREE.LatheGeometry(prof, 18);
  const tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i);
    const y = tp.getY(i);
    const z = tp.getZ(i);
    const fold = Math.sin(y * 9 + x * 2) * 0.025 + (vnoise(x * 3, y * 3, z * 3) - 0.5) * 0.06;
    tp.setXYZ(i, x * (1 + fold), y, z * 0.78 * (1 + fold));
  }
  const torsoGeo = finish(torso, (x, y, z) => (y < 0.2 ? SWEATER2.clone().multiplyScalar(1.3) : fabric(x, y, z)), tint);
  // Rippbündchen am Kragen
  const collar = new THREE.TorusGeometry(0.66, 0.14, 6, 20);
  collar.rotateX(Math.PI / 2);
  collar.scale(1, 1, 0.85);
  collar.translate(0, 2.92, 0);
  const collarGeo = finish(collar, (x, y, z) => (Math.floor((Math.atan2(z, x) + 4) * 6) % 2 ? C(0x26262c) : C(0x1c1c20)), tint);
  // Emblem (kleiner grüner Sack) auf der Brust
  const emb: THREE.BufferGeometry[] = [];
  const s1 = new THREE.SphereGeometry(0.14, 8, 6);
  s1.scale(1, 1.1, 0.4);
  s1.translate(0.72, 1.75, 1.2);
  emb.push(s1);
  const s2 = new THREE.ConeGeometry(0.06, 0.12, 5);
  s2.translate(0.72, 1.93, 1.18);
  emb.push(s2);
  const embGeo = finish(mergeGeometries(emb.map((g) => g.toNonIndexed()))!, () => C(0x3aa04a), tint);
  return { torsoGeo, collarGeo, embGeo };
}

function limb(len: number, r1: number, r2: number, color: (x: number, y: number, z: number) => THREE.Color, tint: Tint, seg = 8): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r2, r1, len, seg, 2);
  g.translate(0, -len / 2, 0);
  return finish(g, color, tint);
}

export interface SackmeisterParts {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  lids: THREE.Mesh[];
  irises: THREE.Mesh[];
  shL: THREE.Group;
  shR: THREE.Group;
  elL: THREE.Group;
  elR: THREE.Group;
  fistR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  knL: THREE.Group;
  knR: THREE.Group;
  sack: THREE.Group;
  irisMat: THREE.MeshToonMaterial;
  bodyMat: THREE.MeshToonMaterial;
}

function sackProp(tint: Tint): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.SphereGeometry(1, 16, 12);
  const p = s.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const neck = y > 0.6 ? 1 - (y - 0.6) * 1.6 : 1;
    const n = 1 + (vnoise(x * 4, y * 4, z * 4) - 0.5) * 0.18;
    p.setXYZ(i, x * neck * n, y * 1.2, z * neck * n);
  }
  const geo = finish(s, (x, y, z) => {
    const c = C(0xb09060).lerp(C(0x8a6a40), hash(Math.round(x * 8), Math.round(y * 8), Math.round(z * 8)) * 0.6);
    if (Math.abs(x) < 0.06 && z > 0) c.set(0xe8e0c0); // Naht
    return c;
  }, tint);
  const m = new THREE.Mesh(geo, toon({ vertexColors: true, roughness: 1 }));
  m.castShadow = true;
  g.add(m);
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 6, 12), toon({ color: tint(C(0xd6c08a)) }));
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 1.0;
  g.add(rope);
  return g;
}

export function buildSackmeister(opts: { stone?: boolean; bust?: boolean } = {}): SackmeisterParts {
  const tint = opts.stone ? STONE : ID;
  const bodyMat = toon({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const M = (g: THREE.BufferGeometry, m: THREE.Material = bodyMat) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = true;
    x.receiveShadow = true;
    return x;
  };
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 3.0;
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);
  const { torsoGeo, collarGeo, embGeo } = buildBody(tint);
  torso.add(M(torsoGeo), M(collarGeo), M(embGeo));
  const neck = new THREE.Group();
  neck.position.set(0, 2.85, 0.15);
  torso.add(neck);
  const neckMesh = M(limb(0.7, 0.62, 0.55, (x, y, z) => skinColor(x, y, z), tint));
  neckMesh.position.y = 0.55;
  neck.add(neckMesh);
  const head = new THREE.Group();
  head.position.set(0, 1.25, 0.1);
  head.scale.setScalar(1.18);
  neck.add(head);
  const H = buildHead(tint);
  head.add(M(H.staticGeo));
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.42, -0.15);
  const jawMesh = M(H.jawGeo);
  jawMesh.position.set(0, -0.04, 0.12);
  jaw.add(jawMesh);
  head.add(jaw);
  const irisMat = toon({ color: tint(C(0xe8c020)), emissive: tint(C(0xb08010)), emissiveIntensity: 0.6, roughness: 0.4 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a });
  const lids: THREE.Mesh[] = [];
  const irises: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.35, 0.16, 0.84);
    eye.add(M(H.eyeball));
    const iris = new THREE.Mesh(H.iris, irisMat);
    iris.position.z = 0.2;
    iris.position.x = -s * 0.01;
    eye.add(iris);
    irises.push(iris);
    const pupil = new THREE.Mesh(H.pupil, pupilMat);
    pupil.position.z = 0.204;
    pupil.position.x = -s * 0.01;
    eye.add(pupil);
    const lid = M(H.lid);
    lid.rotation.x = 0.25; // schwere Lider
    eye.add(lid);
    lids.push(lid);
    head.add(eye);
  }
  // ---------- Arme ----------
  const sleeve = (x: number, y: number, z: number) => SWEATER.clone().lerp(SWEATER2, hash(Math.round(x * 7), Math.round(y * 7), Math.round(z * 7)));
  const mkArm = (s: number) => {
    const sh = new THREE.Group();
    sh.position.set(s * 1.62, 2.35, 0);
    torso.add(sh);
    const shoulder = M(finish(new THREE.SphereGeometry(0.66, 12, 10), sleeve, tint));
    sh.add(shoulder);
    sh.add(M(limb(1.7, 0.52, 0.58, sleeve, tint)));
    const el = new THREE.Group();
    el.position.y = -1.65;
    sh.add(el);
    el.add(M(limb(1.55, 0.46, 0.52, sleeve, tint)));
    const cuff = M(limb(0.28, 0.5, 0.5, (x, y, z) => (Math.floor((Math.atan2(z, x) + 4) * 4) % 2 ? C(0x26262c) : C(0x1c1c20)), tint));
    cuff.position.y = -1.4;
    el.add(cuff);
    const fist = new THREE.Group();
    fist.position.y = -1.95;
    el.add(fist);
    const fm = M(finish(new THREE.DodecahedronGeometry(0.62, 1), (x, y, z) => skinColor(x, y, z, 0), tint));
    fm.scale.set(1, 0.95, 1.1);
    fist.add(fm);
    for (let k = 0; k < 4; k++) {
      const kn = M(finish(new THREE.BoxGeometry(0.2, 0.22, 0.24), (x, y, z) => skinColor(x, y, z, 0.03), tint));
      kn.position.set(-0.3 + k * 0.2, -0.25, 0.48);
      fist.add(kn);
    }
    return { sh, el, fist };
  };
  const AL = mkArm(-1);
  const AR = mkArm(1);
  // ---------- Beine ----------
  const pants = (x: number, y: number, z: number) => C(0x26262e).lerp(C(0x32323c), hash(Math.round(x * 6), Math.round(y * 6), Math.round(z * 6)));
  const pelvis = M(finish(new THREE.CylinderGeometry(1.2, 1.15, 0.8, 12), pants, tint));
  pelvis.scale.z = 0.8;
  hips.add(pelvis);
  const mkLeg = (s: number) => {
    const lg = new THREE.Group();
    lg.position.set(s * 0.62, -0.2, 0);
    hips.add(lg);
    lg.add(M(limb(1.5, 0.55, 0.62, pants, tint)));
    const kn = new THREE.Group();
    kn.position.y = -1.45;
    lg.add(kn);
    kn.add(M(limb(1.35, 0.5, 0.55, pants, tint)));
    const foot = M(finish(new THREE.BoxGeometry(0.85, 0.45, 1.3), (x, y, z) => skinColor(x, y, z, 0), tint));
    foot.position.set(0, -1.38, 0.25);
    kn.add(foot);
    for (let k = 0; k < 3; k++) {
      const toe = M(finish(new THREE.SphereGeometry(0.17, 6, 5), (x, y, z) => skinColor(x, y, z, 0.02), tint));
      toe.position.set(-0.25 + k * 0.25, -1.45, 0.92);
      kn.add(toe);
    }
    return { lg, kn };
  };
  const LL = mkLeg(-1);
  const LR = mkLeg(1);
  const sack = sackProp(tint);
  sack.visible = false;
  sack.scale.setScalar(1.2);
  root.add(sack);
  if (opts.bust) {
    // Nur Kopf und Schultern
    hips.remove(LL.lg, LR.lg, pelvis);
    AL.sh.remove(AL.el);
    AR.sh.remove(AR.el);
    hips.position.y = -1.6;
  }
  return { root, hips, torso, neck, head, jaw, lids, irises, shL: AL.sh, shR: AR.sh, elL: AL.el, elR: AR.el, fistR: AR.fist, legL: LL.lg, legR: LR.lg, knL: LL.kn, knR: LR.kn, sack, irisMat, bodyMat };
}

// =================== Animation ===================
interface Pose {
  hipY: number;
  hipZ: number;
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  headX: number;
  headY: number;
  headZ: number;
  jaw: number;
  lid: number;
  shL: [number, number];
  shR: [number, number];
  elL: number;
  elR: number;
  legL: number;
  legR: number;
  knL: number;
  knR: number;
}
const BASE: Pose = { hipY: 3.0, hipZ: 0, torsoX: 0.05, torsoY: 0, torsoZ: 0, headX: 0, headY: 0, headZ: 0.08, jaw: 0, lid: 0.32, shL: [0, 0.18], shR: [0, -0.18], elL: -0.25, elR: -0.25, legL: 0, legR: 0, knL: 0, knR: 0 };

export class SackmeisterAnimator {
  p: SackmeisterParts;
  cur: Pose = JSON.parse(JSON.stringify(BASE));
  anim = 'idle';
  animT = 0;
  walkPhase = 0;
  blinkT = 3;
  phase = 0;
  deathT = -1;
  constructor(p: SackmeisterParts) {
    this.p = p;
  }
  setAnim(a: string) {
    if (a !== this.anim) {
      this.anim = a;
      this.animT = 0;
    }
  }
  setPhase(ph: number) {
    this.phase = ph;
    const m = this.p.irisMat;
    if (ph === 0) {
      m.emissive.set(0xb08010);
      m.emissiveIntensity = 0.35;
    } else if (ph === 1) {
      m.emissive.set(0xff8010);
      m.emissiveIntensity = 1.2;
    } else {
      m.emissive.set(0xff2a10);
      m.emissiveIntensity = 2.5;
      m.color.set(0xff6a20);
    }
  }
  private target(dt: number, moving: boolean): Pose {
    const t = this.animT;
    const P: Pose = JSON.parse(JSON.stringify(BASE));
    const breath = Math.sin(performance.now() / 900) * 0.03;
    P.torsoX += breath;
    P.headZ = 0.08 + Math.sin(performance.now() / 2300) * 0.05;
    if (this.phase >= 1) P.lid = 0.25;
    if (this.phase >= 2) P.lid = 0.05;
    if (moving && (this.anim === 'walk' || this.anim === 'idle')) {
      this.walkPhase += dt * 4.5;
      const s = Math.sin(this.walkPhase);
      P.legL = s * 0.55;
      P.legR = -s * 0.55;
      P.knL = Math.max(0, -s) * 0.7;
      P.knR = Math.max(0, s) * 0.7;
      P.shL[0] = -s * 0.35;
      P.shR[0] = s * 0.35;
      P.torsoZ = s * 0.06;
      P.hipY = 3.0 + Math.abs(Math.cos(this.walkPhase)) * 0.15;
    }
    const k = (a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
    switch (this.anim) {
      case 'intro': {
        // 0-4 s sitzt gelangweilt, Kinn auf der Faust; 4-6 steht auf; 6-8 Nacken knacken; 8 Brüllen
        const up = k(4, 6);
        P.hipY = 1.6 + up * 1.4;
        P.legL = -1.45 * (1 - up);
        P.legR = -1.45 * (1 - up);
        P.knL = 1.5 * (1 - up);
        P.knR = 1.5 * (1 - up);
        P.torsoX = 0.35 * (1 - up);
        P.shR = [-1.2 * (1 - up), -0.4 * (1 - up)];
        P.elR = -2.3 * (1 - up);
        P.headX = 0.15 * (1 - up);
        P.headZ = 0.25 * (1 - up) + 0.08;
        P.lid = 0.75 * (1 - up) + 0.4 * up;
        if (t > 2.2 && t < 3.6) {
          const y = Math.sin(((t - 2.2) / 1.4) * Math.PI);
          P.jaw = y * 0.75;
          P.headX -= y * 0.3;
          P.lid = 1;
        }
        if (t > 6 && t < 7.4) P.headZ = Math.sin((t - 6) * 6) * 0.35;
        if (t > 7.6) {
          const r = Math.min(1, (t - 7.6) * 4);
          P.jaw = 0.65 * r;
          P.shL = [-0.4, 1.3 * r];
          P.shR = [-0.4, -1.3 * r];
          P.torsoX = -0.2 * r;
          P.lid = 0.1;
        }
        break;
      }
      case 'punch_wind':
        P.shR = [1.0, -0.3];
        P.elR = -1.8;
        P.torsoY = -0.55;
        P.legL = -0.3;
        P.hipY = 2.8;
        break;
      case 'punch':
        P.shR = [-1.65, -0.1];
        P.elR = -0.05;
        P.torsoY = 0.45;
        P.torsoX = 0.3;
        P.legL = -0.5;
        P.legR = 0.4;
        P.hipZ = 0.8;
        P.hipY = 2.7;
        break;
      case 'jab_wind':
        P.shL = [0.8, 0.3];
        P.elL = -1.9;
        P.torsoY = 0.4;
        break;
      case 'jab':
        P.shL = [-1.6, 0.1];
        P.elL = -0.1;
        P.torsoY = -0.35;
        P.hipZ = 0.5;
        break;
      case 'jab2_wind':
        P.shR = [0.8, -0.3];
        P.elR = -1.9;
        P.torsoY = -0.4;
        break;
      case 'jab2':
        P.shR = [-1.6, -0.1];
        P.elR = -0.1;
        P.torsoY = 0.35;
        P.hipZ = 0.5;
        break;
      case 'stomp_wind':
        P.legR = -1.3;
        P.knR = 1.1;
        P.shL = [-0.2, 1.2];
        P.shR = [-0.2, -1.2];
        P.torsoX = -0.2;
        P.hipY = 3.1;
        break;
      case 'stomp':
        P.legR = -0.3;
        P.knR = 0.2;
        P.hipY = 2.4;
        P.torsoX = 0.4;
        P.shL = [-0.6, 0.5];
        P.shR = [-0.6, -0.5];
        P.jaw = 0.3;
        break;
      case 'sweep_wind':
        P.torsoY = -1.0;
        P.shL = [-1.2, 0.8];
        P.shR = [-1.2, -0.2];
        P.elL = -0.2;
        P.elR = -0.3;
        break;
      case 'sweep':
        P.torsoY = 1.0;
        P.shL = [-1.3, 0.2];
        P.shR = [-1.3, -0.9];
        P.elL = -0.2;
        P.elR = -0.2;
        P.hipY = 2.7;
        break;
      case 'grab_wind':
        P.shL = [-1.0, 0.7];
        P.shR = [-1.0, -0.7];
        P.elL = -0.3;
        P.elR = -0.3;
        P.torsoX = 0.3;
        P.lid = 0.2;
        break;
      case 'grab':
        P.shL = [-1.6, 0.05];
        P.shR = [-1.6, -0.05];
        P.elL = -0.6;
        P.elR = -0.6;
        P.torsoX = 0.15;
        P.jaw = 0.25;
        break;
      case 'backhand_wind':
        P.shR = [-0.9, 1.0];
        P.elR = -1.3;
        P.torsoY = 0.7;
        P.lid = 0.85;
        break;
      case 'backhand':
        P.shR = [-0.6, -1.6];
        P.elR = -0.2;
        P.torsoY = -0.8;
        break;
      case 'crouch':
        P.hipY = 2.0;
        P.knL = 1.4;
        P.knR = 1.4;
        P.legL = -0.8;
        P.legR = -0.8;
        P.torsoX = 0.6;
        P.shL = [0.8, 0.4];
        P.shR = [0.8, -0.4];
        break;
      case 'shake': {
        const s = Math.sin(t * 22) * 0.35;
        P.shR = [-2.7 + s, -0.2];
        P.elR = -0.3;
        P.headX = -0.3;
        P.jaw = 0.15;
        break;
      }
      case 'sack_open':
        P.shL = [-1.3, 0.45];
        P.shR = [-1.3, -0.45];
        P.elL = -0.4;
        P.elR = -0.4;
        P.jaw = 0.5;
        P.lid = 0;
        P.torsoX = 0.25;
        P.hipY = 2.8;
        break;
      case 'sack_slam':
        P.shL = [-0.3, 0.3];
        P.shR = [-0.3, -0.3];
        P.torsoX = 0.7;
        P.hipY = 2.4;
        P.jaw = 0.4;
        break;
      case 'yawn': {
        const y = Math.sin(Math.min(1, t / 1.7) * Math.PI);
        P.jaw = 0.85 * y;
        P.headX = -0.45 * y;
        P.shL = [-2.9 * y, 0.3];
        P.shR = [-2.9 * y, -0.3];
        P.lid = 1;
        P.torsoX = -0.2 * y;
        break;
      }
      case 'roar':
        P.jaw = 0.8;
        P.headX = 0.15;
        P.shL = [-0.3, 1.3];
        P.shR = [-0.3, -1.3];
        P.elL = -0.6;
        P.elR = -0.6;
        P.torsoX = -0.25;
        P.lid = 0;
        break;
      case 'stagger': {
        P.torsoX = 0.6;
        P.headZ = Math.sin(t * 4) * 0.4;
        P.headX = 0.3;
        P.hipY = 2.3;
        P.knL = 0.9;
        P.knR = 0.9;
        P.legL = -0.5;
        P.legR = -0.5;
        P.shL = [0.2, 0.4];
        P.shR = [0.2, -0.4];
        P.lid = 0.9;
        P.jaw = 0.3;
        break;
      }
      case 'death': {
        const kneel = k(0, 1.5);
        const fall = k(2, 3.5);
        P.hipY = 3.0 - kneel * 1.6 - fall * 0.8;
        P.knL = kneel * 1.8;
        P.knR = kneel * 1.8;
        P.legL = -kneel * 0.3;
        P.legR = -kneel * 0.3;
        P.torsoX = 0.4 * kneel - fall * 1.3;
        P.headX = -0.4 * fall;
        P.jaw = 0.5;
        P.lid = 0.95;
        P.shL = [-0.5, 1.0 * fall];
        P.shR = [-0.5, -1.0 * fall];
        break;
      }
    }
    // Blinzeln
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      P.lid = 1.1;
      if (this.blinkT < -0.15) this.blinkT = 2 + Math.random() * 4;
    }
    return P;
  }
  update(dt: number, moving: boolean) {
    this.animT += dt;
    const P = this.target(dt, moving);
    const fast = this.anim === 'punch' || this.anim === 'jab' || this.anim === 'jab2' || this.anim === 'stomp' || this.anim === 'sweep' || this.anim === 'backhand' || this.anim === 'grab' || this.anim === 'sack_slam';
    const a = 1 - Math.exp(-dt * (fast ? 22 : 7));
    const c = this.cur;
    const L = (x: number, y: number) => x + (y - x) * a;
    c.hipY = L(c.hipY, P.hipY);
    c.hipZ = L(c.hipZ, P.hipZ);
    c.torsoX = L(c.torsoX, P.torsoX);
    c.torsoY = L(c.torsoY, P.torsoY);
    c.torsoZ = L(c.torsoZ, P.torsoZ);
    c.headX = L(c.headX, P.headX);
    c.headY = L(c.headY, P.headY);
    c.headZ = L(c.headZ, P.headZ);
    c.jaw = L(c.jaw, P.jaw);
    c.lid = L(c.lid, P.lid);
    c.shL = [L(c.shL[0], P.shL[0]), L(c.shL[1], P.shL[1])];
    c.shR = [L(c.shR[0], P.shR[0]), L(c.shR[1], P.shR[1])];
    c.elL = L(c.elL, P.elL);
    c.elR = L(c.elR, P.elR);
    c.legL = L(c.legL, P.legL);
    c.legR = L(c.legR, P.legR);
    c.knL = L(c.knL, P.knL);
    c.knR = L(c.knR, P.knR);
    const p = this.p;
    p.hips.position.y = c.hipY;
    p.hips.position.z = c.hipZ;
    p.torso.rotation.set(c.torsoX, c.torsoY, c.torsoZ);
    p.head.rotation.set(c.headX, c.headY, c.headZ);
    p.jaw.rotation.x = c.jaw * 0.75;
    for (const l of p.lids) l.rotation.x = -0.15 + Math.min(1.1, c.lid) * 1.15;
    p.shL.rotation.set(c.shL[0], 0, c.shL[1]);
    p.shR.rotation.set(c.shR[0], 0, c.shR[1]);
    p.elL.rotation.x = c.elL;
    p.elR.rotation.x = c.elR;
    p.legL.rotation.x = c.legL;
    p.legR.rotation.x = c.legR;
    p.knL.rotation.x = c.knL;
    p.knR.rotation.x = c.knR;
    // Sack-Requisite
    const sackAnim = this.anim === 'shake' || this.anim === 'sack_open' || this.anim === 'sack_slam';
    if (this.anim === 'death') {
      // Der Sack verschlingt seinen Meister
      const t = this.animT;
      const grow = Math.max(0, Math.min(1, (t - 3.5) / 2.5));
      p.sack.visible = grow > 0;
      p.sack.position.set(0, 1.5 + grow * 1.0 - Math.max(0, t - 7) * 1.5, 0.5);
      p.sack.scale.setScalar(0.5 + grow * 4.6);
      p.sack.rotation.z = Math.sin(t * 6) * 0.1 * grow;
      p.hips.scale.setScalar(Math.max(0.01, 1 - grow * 0.95));
    } else if (sackAnim) {
      p.sack.visible = true;
      p.hips.scale.setScalar(1);
      if (this.anim === 'shake') {
        p.sack.scale.setScalar(1.3);
        const wp = new THREE.Vector3();
        p.fistR.getWorldPosition(wp);
        p.root.worldToLocal(wp);
        p.sack.position.copy(wp).add(new THREE.Vector3(0, 1.4, 0));
        p.sack.rotation.set(0, 0, Math.sin(this.animT * 22) * 0.4);
      } else {
        p.sack.scale.setScalar(this.anim === 'sack_open' ? 2.4 + Math.sin(this.animT * 8) * 0.1 : 2.0);
        p.sack.position.set(0, 3.6, 2.6);
        p.sack.rotation.set(this.anim === 'sack_open' ? -1.2 : -0.3, 0, 0);
      }
    } else {
      p.sack.visible = false;
      p.hips.scale.setScalar(1);
    }
  }
}

/** Büste für Schreine (Stein) und Himmelserscheinung. */
export function buildSackmeisterBust(stone: boolean): THREE.Group {
  const p = buildSackmeister({ stone, bust: true });
  const anim = new SackmeisterAnimator(p);
  anim.update(1, false);
  return p.root;
}
