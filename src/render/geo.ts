// Hilfsfunktionen für prozedurale Low-Poly-Geometrie mit Vertexfarben.
import { toon } from './style';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Shape = 'box' | 'cyl' | 'cone' | 'ico' | 'dodeca' | 'sphere' | 'octa' | 'tetra' | 'capsule';

export interface P {
  s: Shape;
  c: number;
  x?: number;
  y?: number;
  z?: number;
  w?: number; // box: Breite, sonst Radius
  h?: number;
  d?: number;
  r2?: number; // cyl: oberer Radius
  seg?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  detail?: number;
  jitter?: number;
  /** veraltet: alles ist jetzt facettiert */
  flat?: boolean;
  /** Kasten mit abgerundeten Kanten – nur für frei stehende Teile; Kästen, die Kante an Kante sitzen, bekämen sonst Spalten */
  round?: boolean;
}

const tmpColor = new THREE.Color();

export function colorize(g: THREE.BufferGeometry, color: number, vary = 0): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  tmpColor.set(color);
  for (let i = 0; i < n; i++) {
    const v = vary ? 1 + (Math.sin(i * 12.9898) * 0.5) * vary : 1;
    arr[i * 3] = tmpColor.r * v;
    arr[i * 3 + 1] = tmpColor.g * v;
    arr[i * 3 + 2] = tmpColor.b * v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Obergrenze für Segmente; für tausendfach instanzierte Weltobjekte gesenkt (siehe withSegCap). */
let segCap = Infinity;
export function withSegCap<T>(cap: number, fn: () => T): T {
  segCap = cap;
  try {
    return fn();
  } finally {
    segCap = Infinity;
  }
}

export function shape(p: P): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  const w = p.w ?? 1;
  const h = p.h ?? 1;
  const d = p.d ?? w;
  switch (p.s) {
    case 'box':
      g = p.round ? new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.22) : new THREE.BoxGeometry(w, h, d);
      break;
    case 'capsule': // w = Radius, h = Länge des geraden Mittelstücks
      g = new THREE.CapsuleGeometry(w, h, 2, Math.min(7, segCap));
      break;
    case 'cyl':
      g = new THREE.CylinderGeometry(p.r2 ?? w, w, h, Math.min(Math.max(p.seg ?? 8, 3), 10, segCap));
      break;
    case 'cone':
      g = new THREE.ConeGeometry(w, h, Math.min(Math.max(p.seg ?? 7, 3), 10, segCap));
      break;
    case 'ico':
      g = new THREE.IcosahedronGeometry(w, p.detail ?? 1);
      break;
    case 'dodeca':
      g = new THREE.DodecahedronGeometry(w, p.detail ?? 1);
      break;
    case 'octa':
      g = new THREE.OctahedronGeometry(w, p.detail ?? 0);
      break;
    case 'tetra':
      g = new THREE.TetrahedronGeometry(w, 0);
      break;
    case 'sphere':
      g = new THREE.SphereGeometry(w, Math.min(Math.max(p.seg ?? 9, 7), 10, segCap), Math.max(5, Math.round(Math.min(Math.max(p.seg ?? 9, 7), 10, segCap) * 0.65)));
      break;
  }
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  // runde Formen leicht unregelmäßig, damit man keine perfekten Grundkörper erkennt
  const jitter = p.jitter ?? (p.s === 'sphere' || p.s === 'capsule' || p.s === 'ico' || p.s === 'dodeca' ? w * 0.07 : 0);
  if (jitter) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    // gleiche Positionen gleich verschieben, damit keine Löcher entstehen
    const map = new Map<string, [number, number, number]>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      let o = map.get(k);
      if (!o) {
        const s = Math.sin(i * 91.7 + pos.getX(i) * 13.1 + pos.getZ(i) * 7.3);
        const s2 = Math.sin(i * 37.1 + pos.getY(i) * 17.7);
        const s3 = Math.sin(i * 53.3 + pos.getZ(i) * 3.7);
        o = [s * jitter, s2 * jitter, s3 * jitter];
        map.set(k, o);
      }
      pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
    }
  }
  if (p.sx || p.sy || p.sz) g.scale(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
  if (p.rx) g.rotateX(p.rx);
  if (p.rz) g.rotateZ(p.rz);
  if (p.ry) g.rotateY(p.ry);
  g.translate(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  colorize(g, p.c);
  // Einheitlicher Low-Poly-Look: jede Fläche flach schattiert (facettiert), nichts glatt
  g.computeVertexNormals();
  return g;
}

export function build(parts: P[]): THREE.BufferGeometry {
  const gs = parts.map(shape);
  const m = mergeGeometries(gs, false)!;
  gs.forEach((g) => g.dispose());
  return m;
}

export function mergeAll(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(gs, false)!;
}

const matCache = new Map<string, THREE.Material>();
export const VC_MAT = toon({ vertexColors: true });
export const VC_GLOW = toon({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.0 });

export function mat(color: number, opts: { emissive?: number; ei?: number; metal?: number; rough?: number; opacity?: number; side?: THREE.Side } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.emissive ?? 0}|${opts.ei ?? 0}|${opts.metal ?? 0}|${opts.rough ?? 0.85}|${opts.opacity ?? 1}|${opts.side ?? 0}`;
  let m = matCache.get(key) as THREE.MeshToonMaterial | undefined;
  if (!m) {
    m = toon({
      color,
      emissive: opts.emissive ?? 0,
      emissiveIntensity: opts.ei ?? 1,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
      depthWrite: (opts.opacity ?? 1) >= 1,
    });
    matCache.set(key, m);
  }
  return m;
}

export function mesh(p: P, material?: THREE.Material): THREE.Mesh {
  const g = shape(p);
  const m = new THREE.Mesh(g, material ?? mat(p.c));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Mesh aus mehreren Teilen mit Vertexfarben (ein Draw Call). */
export function vcMesh(parts: P[], glow = false): THREE.Mesh {
  const m = new THREE.Mesh(build(parts), glow ? VC_GLOW : VC_MAT);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  for (const c of children) g.add(c);
  return g;
}
