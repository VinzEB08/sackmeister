// Gegnermodelle und ihre Animationen.
// Jedes Körperteil ist ein Mesh aus mehreren facettierten Formen (Vertex-Farben, ein Toon-Material je Gegner),
// damit die Figuren Details haben, aber wenig Zeichenaufrufe kosten.
// Posen werden pro Bild neu berechnet und weich überblendet – kein Springen zwischen Zuständen.
import * as THREE from 'three';
import { build, mesh, pivot, VC_MAT, type P } from './geo';
import { toon } from './style';
import { weaponGeometry } from './models';
import type { EnemyDef } from '../../shared/enemies';

export interface EnemyView {
  root: THREE.Group;
  body: THREE.Group;
  /** Hauptmasse (Rumpf): atmet, staucht, neigt sich */
  core: THREE.Group;
  head: THREE.Group | null;
  jaw: THREE.Group | null;
  armL: THREE.Group | null;
  armR: THREE.Group | null;
  tail: THREE.Group | null;
  /** schwebendes Leuchtding (Stabkugel des Schamanen) */
  orb: THREE.Group | null;
  legs: THREE.Group[];
  height: number;
  flashMats: THREE.MeshToonMaterial[];
  kind: string;
  /** alle animierten Teile, ihre Ruhelage und die zuletzt gezeigte Pose (für weiche Übergänge) */
  parts: THREE.Object3D[];
  rest: Float32Array;
  last: Float32Array;
  fresh: boolean;
  fade: THREE.Material[];
}

const tmp = new THREE.Color();
const shade = (c: number, f: number) => tmp.set(c).multiplyScalar(f).getHex();
const mix = (a: number, b: number, t: number) => tmp.set(a).lerp(new THREE.Color(b), t).getHex();
const BONE = 0xeae2cc;
const DARK = 0x1a1614;

export function buildEnemy(def: EnemyDef, elite: boolean): EnemyView {
  const c1 = def.color;
  const c2 = def.color2;
  const dark = shade(c1, 0.55);
  const light = mix(c1, 0xffffff, 0.3);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const core = new THREE.Group();
  body.add(core);
  const ghost = def.arch === 'ghost';
  const skin = toon({ vertexColors: true, roughness: 0.85, transparent: ghost, opacity: ghost ? 0.78 : 1 });
  const glow = toon({ color: c2, emissive: c2, emissiveIntensity: 1.3, transparent: ghost });
  const mats: THREE.MeshToonMaterial[] = [skin, glow];
  /** mehrere Formen als ein Mesh an ein Gelenk hängen */
  const part = (parent: THREE.Object3D, ps: P[], m: THREE.Material = skin) => {
    const x = new THREE.Mesh(build(ps), m);
    x.castShadow = true;
    parent.add(x);
    return x;
  };
  const eyes = (parent: THREE.Object3D, y: number, z: number, sp: number, s = 0.06, white = false) => {
    if (white) part(parent, [{ s: 'sphere', w: s * 1.7, x: -sp, y, z: z - 0.02, c: 0xf4f0e0 }, { s: 'sphere', w: s * 1.7, x: sp, y, z: z - 0.02, c: 0xf4f0e0 }]);
    part(parent, [{ s: 'sphere', w: s, x: -sp, y, z: z + (white ? s * 0.9 : 0), c: c2 }, { s: 'sphere', w: s, x: sp, y, z: z + (white ? s * 0.9 : 0), c: c2 }], glow);
  };
  let head: THREE.Group | null = null;
  let jaw: THREE.Group | null = null;
  let armL: THREE.Group | null = null;
  let armR: THREE.Group | null = null;
  let tail: THREE.Group | null = null;
  let orb: THREE.Group | null = null;
  const legs: THREE.Group[] = [];
  let height = 2;

  /** zweibeiniges Skelett (Schütze, Klinge, Schamane): Beine, Rumpf, Kopf, Arme */
  const humanoid = (o: { chest: number; pants: number; boots: number; slim?: number; legs?: boolean }) => {
    const sw = o.slim ?? 1;
    core.position.set(0, 0.95, 0);
    if (o.legs !== false) {
      for (const sd of [-1, 1]) {
        const lg = pivot(sd * 0.14, 0.95, 0);
        part(lg, [
          { s: 'box', w: 0.2, h: 0.5, d: 0.22, y: -0.24, c: o.pants, round: true },
          { s: 'box', w: 0.17, h: 0.36, d: 0.19, y: -0.64, c: o.pants },
          { s: 'box', w: 0.21, h: 0.15, d: 0.31, y: -0.87, z: 0.05, c: o.boots, round: true },
          { s: 'box', w: 0.2, h: 0.08, d: 0.2, y: -0.47, z: 0.02, c: o.boots },
        ]);
        body.add(lg);
        legs.push(lg);
      }
      part(core, [{ s: 'box', w: 0.42, h: 0.22, d: 0.27, y: 0.06, c: o.pants, round: true }]);
    }
    part(core, [
      { s: 'box', w: 0.54 * sw, h: 0.56, d: 0.3, y: 0.45, c: o.chest, round: true },
      { s: 'box', w: 0.5 * sw, h: 0.08, d: 0.32, y: 0.2, c: DARK },
      { s: 'box', w: 0.08, h: 0.07, d: 0.04, y: 0.2, z: 0.17, c: c2 },
      { s: 'cyl', w: 0.08, h: 0.1, y: 0.77, c: dark, seg: 6 },
    ]);
    head = pivot(0, 0.8, 0);
    core.add(head);
    const mkArm = (sd: number) => {
      const a = pivot(sd * 0.34 * sw, 0.68, 0);
      part(a, [
        { s: 'dodeca', w: 0.12, y: -0.02, c: o.chest },
        { s: 'box', w: 0.13, h: 0.34, d: 0.14, y: -0.18, c: o.chest, round: true },
        { s: 'box', w: 0.12, h: 0.3, d: 0.13, y: -0.48, c: dark },
        { s: 'box', w: 0.14, h: 0.1, d: 0.15, y: -0.42, c: c2 },
        { s: 'box', w: 0.11, h: 0.11, d: 0.11, y: -0.68, c: shade(c1, 0.75), round: true },
      ]);
      core.add(a);
      return a;
    };
    armL = mkArm(-1);
    armR = mkArm(1);
  };

  switch (def.arch) {
    case 'swarm': {
      // kleiner Hüpfer mit Kulleraugen, Zähnchen und einem Spross auf dem Kopf
      core.position.set(0, 0.5, 0);
      part(core, [
        { s: 'dodeca', w: 0.42, sy: 0.9, c: c1, jitter: 0.05 },
        { s: 'dodeca', w: 0.28, y: -0.08, z: 0.18, sy: 0.85, c: light },
        { s: 'box', w: 0.2, h: 0.05, d: 0.04, y: -0.07, z: 0.39, c: DARK },
        { s: 'cone', w: 0.025, h: 0.07, x: -0.05, y: -0.1, z: 0.4, c: BONE, rx: Math.PI, seg: 4 },
        { s: 'cone', w: 0.025, h: 0.07, x: 0.05, y: -0.1, z: 0.4, c: BONE, rx: Math.PI, seg: 4 },
        { s: 'cone', w: 0.08, h: 0.26, x: -0.3, y: 0.22, c: c1, rz: 0.9, seg: 4 },
        { s: 'cone', w: 0.08, h: 0.26, x: 0.3, y: 0.22, c: c1, rz: -0.9, seg: 4 },
      ]);
      eyes(core, 0.1, 0.33, 0.13, 0.055, true);
      head = pivot(0, 0.34, 0);
      part(head, [
        { s: 'cone', w: 0.07, h: 0.28, y: 0.12, c: c2, seg: 4 },
        { s: 'cone', w: 0.06, h: 0.22, x: 0.08, y: 0.08, c: shade(c2, 0.8), rz: -0.6, seg: 4 },
        { s: 'cone', w: 0.06, h: 0.22, x: -0.08, y: 0.08, c: shade(c2, 0.8), rz: 0.6, seg: 4 },
      ]);
      core.add(head);
      for (let i = 0; i < 4; i++) {
        const lg = pivot(i < 2 ? -0.2 : 0.2, 0.3, i % 2 ? 0.15 : -0.15);
        part(lg, [{ s: 'box', w: 0.09, h: 0.22, d: 0.09, y: -0.12, c: dark }, { s: 'box', w: 0.12, h: 0.06, d: 0.17, y: -0.25, z: 0.04, c: shade(c1, 0.4), round: true }]);
        body.add(lg);
        legs.push(lg);
      }
      tail = pivot(0, 0.0, -0.38);
      part(tail, [{ s: 'cone', w: 0.06, h: 0.3, z: -0.1, c: c1, rx: -2.1, seg: 4 }]);
      core.add(tail);
      height = 1.1;
      break;
    }
    case 'brute': {
      // buckliger Oger mit Hauern, Schulterpanzern und Steinkeule
      core.position.set(0, 1.05, 0);
      for (const sd of [-1, 1]) {
        const lg = pivot(sd * 0.38, 1.0, 0);
        part(lg, [
          { s: 'box', w: 0.46, h: 0.6, d: 0.5, y: -0.26, c: c1, round: true },
          { s: 'box', w: 0.4, h: 0.42, d: 0.42, y: -0.7, c: dark },
          { s: 'box', w: 0.5, h: 0.18, d: 0.66, y: -0.91, z: 0.08, c: shade(c1, 0.4), round: true },
          { s: 'cone', w: 0.05, h: 0.12, x: -0.14, y: -0.88, z: 0.42, c: BONE, rx: 1.57, seg: 4 },
          { s: 'cone', w: 0.05, h: 0.12, x: 0.14, y: -0.88, z: 0.42, c: BONE, rx: 1.57, seg: 4 },
        ]);
        body.add(lg);
        legs.push(lg);
      }
      part(core, [
        { s: 'box', w: 1.3, h: 0.85, d: 0.9, y: 0.35, c: c1, rx: 0.2, round: true },
        { s: 'box', w: 1.5, h: 0.72, d: 0.98, y: 0.92, z: 0.1, c: c1, rx: 0.32, round: true },
        { s: 'dodeca', w: 0.48, sy: 0.85, sz: 0.6, y: 0.42, z: 0.36, c: light },
        { s: 'box', w: 1.34, h: 0.18, d: 0.94, y: 0.0, c: DARK },
        { s: 'box', w: 0.2, h: 0.16, d: 0.06, y: 0.0, z: 0.48, c: c2 },
        { s: 'box', w: 0.5, h: 0.42, d: 0.06, y: -0.26, z: 0.44, c: shade(c2, 0.6) },
        { s: 'dodeca', w: 0.4, x: -0.78, y: 1.15, z: 0.05, c: c2, jitter: 0.04 },
        { s: 'dodeca', w: 0.4, x: 0.78, y: 1.15, z: 0.05, c: c2, jitter: 0.04 },
        { s: 'cone', w: 0.07, h: 0.3, x: -0.8, y: 1.5, c: BONE, seg: 4 },
        { s: 'cone', w: 0.07, h: 0.3, x: 0.8, y: 1.5, c: BONE, seg: 4 },
        { s: 'cone', w: 0.06, h: 0.24, x: -0.62, y: 1.42, z: -0.12, c: BONE, rz: 0.4, seg: 4 },
        { s: 'cone', w: 0.06, h: 0.24, x: 0.62, y: 1.42, z: -0.12, c: BONE, rz: -0.4, seg: 4 },
      ]);
      head = pivot(0, 1.42, 0.5);
      part(head, [
        { s: 'box', w: 0.56, h: 0.44, d: 0.5, y: 0.12, c: c1, round: true },
        { s: 'box', w: 0.6, h: 0.1, d: 0.14, y: 0.25, z: 0.22, c: dark },
        { s: 'box', w: 0.14, h: 0.16, d: 0.12, y: 0.06, z: 0.28, c: shade(c1, 0.8) },
      ]);
      eyes(head, 0.15, 0.26, 0.13, 0.045);
      jaw = pivot(0, -0.02, 0.04);
      part(jaw, [
        { s: 'box', w: 0.5, h: 0.17, d: 0.46, y: -0.06, z: 0.04, c: dark, round: true },
        { s: 'cone', w: 0.05, h: 0.22, x: -0.18, y: 0.08, z: 0.25, c: BONE, rx: -0.25, seg: 4 },
        { s: 'cone', w: 0.05, h: 0.22, x: 0.18, y: 0.08, z: 0.25, c: BONE, rx: -0.25, seg: 4 },
      ]);
      head.add(jaw);
      core.add(head);
      const mkArm = (sd: number, club: boolean) => {
        const a = pivot(sd * 0.86, 1.05, 0.05);
        const ps: P[] = [
          { s: 'box', w: 0.42, h: 0.7, d: 0.44, y: -0.3, c: c1, round: true },
          { s: 'box', w: 0.52, h: 0.62, d: 0.52, y: -0.9, c: c1, round: true },
          { s: 'box', w: 0.56, h: 0.14, d: 0.56, y: -0.72, c: DARK },
          { s: 'dodeca', w: 0.32, y: -1.3, c: shade(c1, 0.8) },
        ];
        if (club) ps.push(
          { s: 'cyl', w: 0.08, r2: 0.2, h: 1.5, y: -1.3, z: 0.75, rx: 1.57, c: 0x6a4a2a, seg: 6 },
          { s: 'dodeca', w: 0.26, y: -1.3, z: 1.4, c: 0x8a8a90, jitter: 0.06 },
          { s: 'cone', w: 0.05, h: 0.18, x: 0.2, y: -1.3, z: 1.3, c: BONE, rz: -1.57, seg: 4 },
          { s: 'cone', w: 0.05, h: 0.18, x: -0.2, y: -1.3, z: 1.3, c: BONE, rz: 1.57, seg: 4 },
          { s: 'cone', w: 0.05, h: 0.18, y: -1.1, z: 1.3, c: BONE, seg: 4 },
        );
        part(a, ps);
        core.add(a);
        return a;
      };
      armL = mkArm(-1, false);
      armR = mkArm(1, true);
      height = 2.9;
      break;
    }
    case 'archer': {
      // Kapuzenschütze mit Umhang, Köcher und Bogen
      humanoid({ chest: c1, pants: 0x4a3a2a, boots: 0x2e2218 });
      part(head!, [
        { s: 'box', w: 0.34, h: 0.36, d: 0.32, y: 0.2, c: shade(c1, 0.9), round: true },
        { s: 'cone', w: 0.27, h: 0.42, y: 0.52, z: -0.05, c: c1, rx: -0.25, seg: 5 },
        { s: 'box', w: 0.25, h: 0.22, d: 0.05, y: 0.17, z: 0.15, c: 0x121010 },
      ]);
      eyes(head!, 0.19, 0.18, 0.06, 0.035);
      part(core, [
        { s: 'box', w: 0.56, h: 0.16, d: 0.36, y: 0.72, c: shade(c1, 0.8), round: true },
        { s: 'box', w: 0.06, h: 0.7, d: 0.34, x: 0.0, y: 0.45, c: 0x5a3a22, rz: 0.7 },
        { s: 'cyl', w: 0.09, h: 0.6, x: 0.12, y: 0.55, z: -0.22, rz: -0.35, c: 0x6a4a2a, seg: 6 },
        { s: 'cone', w: 0.04, h: 0.12, x: 0.24, y: 0.9, z: -0.22, c: c2, rz: -0.35, seg: 3 },
        { s: 'cone', w: 0.04, h: 0.12, x: 0.19, y: 0.92, z: -0.2, c: 0xf0f0f0, rz: -0.35, seg: 3 },
      ]);
      tail = pivot(0, 0.74, -0.17);
      part(tail, [{ s: 'box', w: 0.5, h: 0.95, d: 0.04, y: -0.46, c: shade(c1, 0.65) }]);
      core.add(tail);
      const bow = new THREE.Mesh(weaponGeometry('bow_1')!, VC_MAT);
      bow.position.set(0, -0.68, 0.05);
      bow.rotation.y = Math.PI / 2;
      armL!.add(bow);
      height = 2.1;
      break;
    }
    case 'assassin': {
      // geduckte Klinge: Maske mit Sehschlitz, wehender Schal, zwei Dolche
      humanoid({ chest: shade(c1, 0.8), pants: 0x262224, boots: 0x161214, slim: 0.88 });
      part(head!, [
        { s: 'box', w: 0.33, h: 0.36, d: 0.32, y: 0.2, c: 0x26222a, round: true },
        { s: 'cone', w: 0.25, h: 0.5, y: 0.5, z: -0.1, c: c1, rx: -0.6, seg: 4 },
        { s: 'box', w: 0.35, h: 0.14, d: 0.34, y: 0.07, c: c2 },
      ]);
      part(head!, [{ s: 'box', w: 0.24, h: 0.045, d: 0.03, y: 0.22, z: 0.17, c: c2 }], glow);
      part(core, [
        { s: 'box', w: 0.22, h: 0.18, d: 0.36, x: -0.26, y: 0.72, c: 0x3a3438, rz: 0.3, round: true },
        { s: 'box', w: 0.1, h: 0.4, d: 0.06, x: 0.18, y: 0.38, z: 0.16, c: 0x3a3438, rz: 0.6 },
      ]);
      tail = pivot(0, 0.78, -0.14);
      part(tail, [
        { s: 'box', w: 0.1, h: 0.6, d: 0.03, x: -0.06, y: -0.28, c: c2, rz: 0.12 },
        { s: 'box', w: 0.09, h: 0.48, d: 0.03, x: 0.07, y: -0.22, c: shade(c2, 0.8), rz: -0.15 },
      ]);
      core.add(tail);
      for (const a of [armL!, armR!])
        part(a, [
          { s: 'box', w: 0.045, h: 0.5, d: 0.02, y: -0.72, z: 0.25, c: 0xd0d8e0, rx: 1.3 },
          { s: 'box', w: 0.14, h: 0.03, d: 0.04, y: -0.68, z: 0.05, c: 0x8a7a50, rx: 1.3 },
        ]);
      height = 2.0;
      break;
    }
    case 'caster': {
      // Schamane: Robe ohne sichtbare Beine (schwebt), Spitzhut, Bart, Stab mit schwebender Kugel
      humanoid({ chest: c1, pants: c1, boots: c1, legs: false });
      part(core, [
        { s: 'cone', w: 0.56, h: 1.35, y: -0.2, c: c1, seg: 7, jitter: 0.03 },
        { s: 'cyl', w: 0.6, r2: 0.56, h: 0.09, y: -0.84, c: c2, seg: 7 },
        { s: 'box', w: 0.1, h: 0.9, d: 0.04, y: -0.2, z: 0.3, c: shade(c2, 0.7), rx: -0.2 },
      ]);
      part(head!, [
        { s: 'box', w: 0.32, h: 0.34, d: 0.3, y: 0.18, c: mix(c1, 0xd8b890, 0.5), round: true },
        { s: 'cone', w: 0.16, h: 0.45, y: -0.12, z: 0.13, c: mix(c2, 0xf0f0e8, 0.6), rx: Math.PI + 0.25, seg: 5 },
        { s: 'cyl', w: 0.38, h: 0.05, y: 0.37, c: shade(c1, 0.7), seg: 8 },
        { s: 'cone', w: 0.22, h: 0.62, y: 0.68, z: -0.08, c: shade(c1, 0.8), rx: -0.3, seg: 6 },
        { s: 'cyl', w: 0.225, h: 0.06, y: 0.42, c: c2, seg: 8 },
      ]);
      eyes(head!, 0.2, 0.16, 0.07, 0.035);
      // Ärmel: breiter werdende Trichter
      for (const a of [armL!, armR!]) part(a, [{ s: 'cyl', w: 0.15, r2: 0.08, h: 0.36, y: -0.52, c: c1, seg: 6 }]);
      part(armR!, [{ s: 'cyl', w: 0.035, h: 1.7, y: -0.45, z: 0.1, c: 0x5a3a22, seg: 5 }, { s: 'cone', w: 0.09, h: 0.18, y: 0.42, z: 0.1, c: 0x5a3a22, rx: Math.PI, seg: 4 }]);
      orb = pivot(0, 0.62, 0.1);
      part(orb, [{ s: 'octa', w: 0.15, c: c2 }], glow);
      armR!.add(orb);
      height = 2.2;
      break;
    }
    case 'ghost': {
      // Nachtmahr: zerfetzte Kutte, leere Kapuze, Krallenhände
      core.position.set(0, 1.2, 0);
      // Kutte unten weit, oben schmal; zerfetzter Saum hängt als Zipfel am unteren Rand
      const hem: P[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        hem.push({ s: 'cone', w: 0.14, h: 0.42 + (i % 3) * 0.12, x: Math.cos(a) * 0.46, y: -1.0, z: Math.sin(a) * 0.46, c: i % 2 ? dark : c1, rx: Math.PI, seg: 4 });
      }
      part(core, [{ s: 'cyl', w: 0.56, r2: 0.3, h: 1.5, y: -0.15, c: c1, seg: 8, jitter: 0.03 }, { s: 'cyl', w: 0.42, r2: 0.28, h: 0.4, y: 0.62, c: shade(c1, 0.85), seg: 7 }, ...hem]);
      head = pivot(0, 0.95, 0);
      part(head, [
        { s: 'cone', w: 0.34, h: 0.6, y: 0.12, z: -0.05, c: c1, rx: -0.15, seg: 6 },
        { s: 'box', w: 0.24, h: 0.26, d: 0.05, y: 0.0, z: 0.19, c: 0x05030a },
      ]);
      eyes(head, 0.02, 0.22, 0.07, 0.05);
      core.add(head);
      const mkArm = (sd: number) => {
        const a = pivot(sd * 0.4, 0.62, 0);
        part(a, [
          { s: 'cyl', w: 0.16, r2: 0.08, h: 0.8, y: -0.4, c: c1, seg: 5 },
          { s: 'cone', w: 0.03, h: 0.2, x: -0.05, y: -0.88, c: BONE, rx: Math.PI, seg: 3 },
          { s: 'cone', w: 0.03, h: 0.22, y: -0.9, c: BONE, rx: Math.PI, seg: 3 },
          { s: 'cone', w: 0.03, h: 0.2, x: 0.05, y: -0.88, c: BONE, rx: Math.PI, seg: 3 },
        ]);
        core.add(a);
        return a;
      };
      armL = mkArm(-1);
      armR = mkArm(1);
      height = 2.4;
      break;
    }
    case 'animal': {
      buildAnimal(def.biome, { core, body, legs, part, setHead: (h) => (head = h), setTail: (t) => (tail = t), glow });
      height = def.biome === 3 ? 0.9 : 1.2;
      break;
    }
    case 'knot': {
      const k = new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.42, 48, 6, 2, 3), toon({ color: 0xd6c08a, emissive: 0x6a5020, emissiveIntensity: 0.2 }));
      mats.push(k.material as THREE.MeshToonMaterial);
      k.position.y = 2.2;
      k.castShadow = true;
      const g2 = new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.12, 48, 4, 2, 3), new THREE.MeshBasicMaterial({ color: 0xd6f5ff }));
      g2.position.y = 2.2;
      core.add(mesh({ s: 'cyl', w: 0.8, r2: 0.5, h: 1.2, y: 0.6, c: 0x5a4a3a, seg: 8 }));
      head = pivot(0, 0, 0, k, g2);
      core.add(head);
      height = 3.6;
      break;
    }
  }
  if (def.miniboss) {
    const crown = toon({ color: 0xd8b040, emissive: 0xd8b040, emissiveIntensity: 0.6 });
    mats.push(crown);
    const top: THREE.Object3D = head ?? core;
    const ps: P[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ps.push({ s: 'cone', w: 0.07, h: 0.25, x: Math.cos(a) * 0.22, y: def.arch === 'brute' ? 0.5 : 0.72, z: Math.sin(a) * 0.22, c: 0xd8b040, seg: 4 });
    }
    ps.push({ s: 'cyl', w: 0.25, h: 0.08, y: def.arch === 'brute' ? 0.38 : 0.6, c: 0xd8b040, seg: 8 });
    part(top, ps, crown);
  }
  if (elite || def.miniboss) {
    skin.emissive.set(0x8a6a10);
    skin.emissiveIntensity = 0.25;
  }
  const parts: THREE.Object3D[] = [body, core, ...[head, jaw, armL, armR, tail, orb].filter((o): o is THREE.Group => !!o), ...legs];
  const rest = new Float32Array(parts.length * 6);
  parts.forEach((o, i) => rest.set([o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z], i * 6));
  const fade = ghost ? [skin, glow] : [];
  return { root, body, core, head, jaw, armL, armR, tail, orb, legs, height, flashMats: mats, kind: def.arch, parts, rest, last: rest.slice(), fresh: true, fade };
}

/** Tiere je Biom: Keiler, Bergziege, Echse, Kröte, Glutschwein, Wollbock */
function buildAnimal(
  biome: number,
  o: { core: THREE.Group; body: THREE.Group; legs: THREE.Group[]; part: (p: THREE.Object3D, ps: P[], m?: THREE.Material) => THREE.Mesh; setHead: (h: THREE.Group) => void; setTail: (t: THREE.Group) => void; glow: THREE.Material },
) {
  const { core, body, legs, part } = o;
  const look = [
    { fur: 0x7a5a3a, dark: 0x4a3222, snout: 0xc89080 },
    { fur: 0xdcdcd4, dark: 0x8a8478, snout: 0x9a9088 },
    { fur: 0xc8a060, dark: 0x8a6a34, snout: 0xb08848 },
    { fur: 0x5a7a3a, dark: 0x3a5226, snout: 0x9ab060 },
    { fur: 0x4a3a34, dark: 0x2a201c, snout: 0x8a5a50 },
    { fur: 0xece4f4, dark: 0x3a3048, snout: 0x4a4058 },
  ][biome] ?? { fur: 0x8a6a4a, dark: 0x5a3a2a, snout: 0xd09a8a };
  const lizard = biome === 2;
  const toad = biome === 3;
  const legH = lizard ? 0.3 : toad ? 0.28 : 0.5;
  core.position.set(0, legH + (toad ? 0.15 : lizard ? 0.12 : 0.22), 0);
  // Rumpf
  if (toad) {
    part(core, [
      { s: 'dodeca', w: 0.55, sy: 0.62, c: look.fur, jitter: 0.05 },
      { s: 'dodeca', w: 0.42, y: -0.1, z: 0.12, sy: 0.5, c: 0xc8d090 },
      { s: 'sphere', w: 0.07, x: -0.25, y: 0.18, z: -0.1, c: look.dark },
      { s: 'sphere', w: 0.06, x: 0.2, y: 0.22, z: -0.2, c: look.dark },
      { s: 'sphere', w: 0.05, x: 0.05, y: 0.28, z: 0.05, c: look.dark },
    ]);
  } else if (biome === 5) {
    const wool: P[] = [];
    for (let i = 0; i < 9; i++) wool.push({ s: 'dodeca', w: 0.26, x: ((i % 3) - 1) * 0.22, y: 0.08 + (i % 2) * 0.08, z: (Math.floor(i / 3) - 1) * 0.3, c: i % 2 ? look.fur : 0xd8d0e8 });
    part(core, wool);
  } else {
    part(core, [
      { s: 'box', w: lizard ? 0.5 : 0.62, h: lizard ? 0.32 : 0.55, d: lizard ? 1.1 : 1.0, c: look.fur, round: true },
      { s: 'box', w: lizard ? 0.52 : 0.66, h: lizard ? 0.34 : 0.6, d: 0.45, z: 0.3, y: 0.03, c: look.fur, round: true },
      { s: 'box', w: lizard ? 0.42 : 0.5, h: 0.1, d: 0.8, y: lizard ? -0.15 : -0.26, c: shade(look.fur, 1.15) },
    ]);
  }
  // Rückenkamm: Borsten (Keiler), Glutstacheln (Glutschwein), Streifen (Echse)
  if (biome === 0) part(core, [0, 1, 2, 3, 4].map((i): P => ({ s: 'cone', w: 0.05, h: 0.2, y: 0.3, z: 0.4 - i * 0.2, c: look.dark, rx: -0.4, seg: 3 })));
  if (biome === 4) part(core, [0, 1, 2, 3].map((i): P => ({ s: 'cone', w: 0.06, h: 0.22, y: 0.32, z: 0.3 - i * 0.22, c: 0xff6a2a, rx: -0.3, seg: 4 })), o.glow);
  if (lizard) part(core, [0, 1, 2].map((i): P => ({ s: 'box', w: 0.52, h: 0.04, d: 0.08, y: 0.15, z: 0.3 - i * 0.3, c: look.dark })));
  // Kopf
  const head = pivot(0, toad ? 0.05 : lizard ? 0.02 : 0.12, toad ? 0.38 : 0.58);
  const hp: P[] = toad
    ? [
        { s: 'box', w: 0.5, h: 0.2, d: 0.3, z: 0.05, c: look.fur, round: true },
        { s: 'box', w: 0.46, h: 0.04, d: 0.05, y: -0.04, z: 0.2, c: look.dark },
        { s: 'sphere', w: 0.09, x: -0.15, y: 0.14, c: 0xe8d040 },
        { s: 'sphere', w: 0.09, x: 0.15, y: 0.14, c: 0xe8d040 },
        { s: 'box', w: 0.04, h: 0.08, d: 0.02, x: -0.15, y: 0.14, z: 0.085, c: DARK },
        { s: 'box', w: 0.04, h: 0.08, d: 0.02, x: 0.15, y: 0.14, z: 0.085, c: DARK },
      ]
    : [
        { s: 'box', w: lizard ? 0.3 : 0.42, h: lizard ? 0.22 : 0.38, d: lizard ? 0.45 : 0.42, z: 0.12, c: look.fur, round: true },
        { s: 'box', w: lizard ? 0.24 : 0.26, h: lizard ? 0.14 : 0.2, d: 0.18, y: -0.05, z: lizard ? 0.38 : 0.38, c: look.snout },
        { s: 'box', w: 0.05, h: 0.05, d: 0.02, x: -0.15, y: 0.08, z: lizard ? 0.28 : 0.34, c: DARK },
        { s: 'box', w: 0.05, h: 0.05, d: 0.02, x: 0.15, y: 0.08, z: lizard ? 0.28 : 0.34, c: DARK },
      ];
  if (biome === 0 || biome === 4) hp.push({ s: 'cone', w: 0.04, h: 0.18, x: -0.15, y: -0.04, z: 0.44, c: 0xfff6e0, rx: 0.8, seg: 4 }, { s: 'cone', w: 0.04, h: 0.18, x: 0.15, y: -0.04, z: 0.44, c: 0xfff6e0, rx: 0.8, seg: 4 });
  if (!toad && !lizard) hp.push({ s: 'cone', w: 0.07, h: 0.16, x: -0.17, y: 0.24, z: 0.02, c: look.dark, rx: -0.3, rz: 0.4, seg: 4 }, { s: 'cone', w: 0.07, h: 0.16, x: 0.17, y: 0.24, z: 0.02, c: look.dark, rx: -0.3, rz: -0.4, seg: 4 });
  if (biome === 1) hp.push({ s: 'cone', w: 0.05, h: 0.4, x: -0.12, y: 0.32, z: -0.05, c: 0x6a5a44, rx: -0.9, seg: 4 }, { s: 'cone', w: 0.05, h: 0.4, x: 0.12, y: 0.32, z: -0.05, c: 0x6a5a44, rx: -0.9, seg: 4 }, { s: 'cone', w: 0.05, h: 0.2, y: -0.22, z: 0.28, c: 0xf0ece0, rx: Math.PI, seg: 4 });
  if (biome === 5) hp.push({ s: 'cyl', w: 0.1, r2: 0.04, h: 0.25, x: -0.22, y: 0.16, z: 0.02, c: 0xc8b890, rz: 1.2, seg: 5 }, { s: 'cyl', w: 0.1, r2: 0.04, h: 0.25, x: 0.22, y: 0.16, z: 0.02, c: 0xc8b890, rz: -1.2, seg: 5 });
  if (lizard) hp.push({ s: 'cone', w: 0.22, h: 0.1, y: 0.12, z: -0.05, c: 0xd86a3a, rx: -1.57, seg: 5 });
  part(head, hp);
  core.add(head);
  o.setHead(head);
  // Beine mit Hufen/Zehen
  const sx = lizard ? 0.3 : toad ? 0.3 : 0.22;
  const sz = lizard ? 0.38 : toad ? 0.2 : 0.33;
  for (let i = 0; i < 4; i++) {
    const lg = pivot(i % 2 ? sx : -sx, legH, i < 2 ? sz : -sz);
    part(lg, [
      { s: 'box', w: 0.15, h: legH * 0.8, d: 0.15, y: -legH * 0.4, c: biome === 5 ? look.dark : look.fur, rz: lizard ? (i % 2 ? -0.5 : 0.5) : 0 },
      { s: 'box', w: lizard || toad ? 0.2 : 0.17, h: 0.09, d: lizard || toad ? 0.24 : 0.19, y: -legH + 0.05, z: 0.03, c: look.dark, round: true },
    ]);
    body.add(lg);
    legs.push(lg);
  }
  if (!toad) {
    const tail = pivot(0, lizard ? 0 : 0.12, lizard ? -0.5 : -0.5);
    part(tail, lizard ? [{ s: 'cone', w: 0.16, h: 1.0, z: -0.45, c: look.fur, rx: -1.57, seg: 5 }] : biome === 5 ? [{ s: 'dodeca', w: 0.12, z: -0.06, c: look.fur }] : [{ s: 'box', w: 0.06, h: 0.3, d: 0.06, y: -0.1, z: -0.05, c: look.dark, rx: -0.5 }, { s: 'cone', w: 0.06, h: 0.1, y: -0.27, z: -0.13, c: look.dark, rx: Math.PI - 0.5, seg: 4 }]);
    core.add(tail);
    o.setTail(tail);
  }
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * state: 0 idle, 1 chase, 2 windup, 3 recover, 4 stagger, 5 dead, 6 flee, 7 retreat, 8 strafe
 * st = Zeit im aktuellen Zustand, t = Lebenszeit (für Atmen usw.), phase = Schrittphase, hit = 0..1 frischer Treffer
 */
export function poseEnemy(v: EnemyView, state: number, st: number, t: number, phase: number, dt: number, hit = 0) {
  const { parts, rest, last } = v;
  // Ruhelage herstellen, dann Zielpose aufbauen, zuletzt von der vorigen Pose aus überblenden
  parts.forEach((o, i) => {
    o.position.set(rest[i * 6], rest[i * 6 + 1], rest[i * 6 + 2]);
    o.rotation.set(rest[i * 6 + 3], rest[i * 6 + 4], rest[i * 6 + 5]);
  });
  const k = v.kind;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const moving = state === 1 || state === 6 || state === 7 || state === 8;
  const { body, core, head, jaw, armL, armR, tail, orb, legs } = v;
  const quad = k === 'animal' || k === 'swarm';
  let squash = 1;

  if (k === 'knot') {
    if (head) head.rotation.y = t * 1.5;
    head?.position.setY(Math.sin(t * 1.3) * 0.12);
    v.last.set(rest);
    return;
  }

  // ---- Grundbewegung ----
  if (moving) {
    const amp = k === 'brute' ? 0.55 : quad ? 0.75 : 0.7;
    legs.forEach((lg, i) => {
      // Vierbeiner: diagonale Paare; Zweibeiner: links/rechts gegengleich
      const sign = quad ? ((i % 2 === 0) === (i < 2) ? 1 : -1) : i % 2 ? 1 : -1;
      lg.rotation.x += s * amp * sign;
    });
    body.position.y += Math.abs(c) * (k === 'brute' ? 0.12 : quad ? 0.05 : 0.07);
    core.rotation.x += k === 'assassin' ? 0.35 : k === 'brute' ? 0.12 : quad ? s * 0.06 : 0.1;
    core.rotation.z += s * (k === 'brute' ? 0.07 : 0.03);
    if (armL) armL.rotation.x += -s * (k === 'brute' ? 0.4 : 0.6);
    if (armR) armR.rotation.x += s * (k === 'brute' ? 0.4 : 0.6);
    if (k === 'assassin') {
      if (armL) armL.rotation.x += 0.7;
      if (armR) armR.rotation.x += 0.7;
      body.position.y -= 0.12;
    }
    if (k === 'swarm') {
      body.position.y += Math.abs(s) * 0.28;
      squash = 1 + (Math.abs(s) - 0.5) * 0.24;
    }
    if (head) head.rotation.x += (quad ? c * 0.12 : 0) - (k === 'assassin' ? 0.3 : 0);
    if (tail) tail.rotation.y += Math.sin(phase * 2) * 0.35;
  } else {
    // Leerlauf: atmen, umschauen, Gewicht verlagern
    squash = 1 + Math.sin(t * 2.3) * 0.035;
    body.position.y += Math.sin(t * 2.3) * 0.015;
    if (head) {
      head.rotation.y += Math.sin(t * 0.7) * 0.45 * (quad ? 0.6 : 1);
      head.rotation.x += Math.sin(t * 1.1 + 1) * 0.08;
    }
    if (armL) armL.rotation.z += -0.08 - Math.sin(t * 2.3) * 0.04;
    if (armR) armR.rotation.z += 0.08 + Math.sin(t * 2.3) * 0.04;
    if (k === 'brute') core.rotation.x += 0.1;
    if (k === 'assassin') {
      core.rotation.x += 0.25;
      body.position.y -= 0.08;
    }
    if (tail) tail.rotation.y += Math.sin(t * 3) * 0.25;
    if (jaw) jaw.rotation.x += Math.max(0, Math.sin(t * 0.9)) * 0.12;
  }
  if (k === 'ghost') {
    body.position.y += 0.3 + Math.sin(t * 2) * 0.15;
    if (armL) armL.rotation.x += moving ? 0.7 : Math.sin(t * 1.6) * 0.2;
    if (armR) armR.rotation.x += moving ? 0.7 : Math.sin(t * 1.6 + 1) * 0.2;
    core.rotation.z += Math.sin(t * 1.3) * 0.06;
  }
  if (k === 'caster') {
    body.position.y += 0.08 + Math.sin(t * 1.8) * 0.06;
    core.rotation.z += Math.sin(t * 1.2) * 0.04;
  }
  if (tail && k === 'archer') tail.rotation.x += moving ? 0.35 + Math.abs(s) * 0.15 : 0.04 + Math.sin(t * 1.5) * 0.03;
  if (tail && k === 'assassin') tail.rotation.x += moving ? 0.9 : 0.15 + Math.sin(t * 2.5) * 0.1;
  if (orb) {
    orb.position.y += Math.sin(t * 3) * 0.05;
    orb.rotation.y = t * 2.5;
  }

  // ---- Angriffe ----
  if (state === 2) {
    const w = ease(st / 0.45);
    switch (k) {
      case 'brute':
        armR!.rotation.x += -2.9 * w;
        armL!.rotation.x += -2.3 * w;
        core.rotation.x += -0.4 * w;
        body.position.y -= 0.12 * w;
        if (jaw) jaw.rotation.x += 0.45 * w;
        break;
      case 'archer':
        armL!.rotation.x += -1.55 * w;
        armR!.rotation.x += -1.45 * w;
        armR!.position.z -= 0.16 * w;
        core.rotation.y += 0.35 * w;
        if (head) head.rotation.y -= 0.3 * w;
        break;
      case 'caster':
        armR!.rotation.x += -2.7 * w;
        armL!.rotation.x += -1.3 * w;
        armL!.rotation.z += -0.5 * w;
        body.position.y += 0.18 * w;
        if (orb) orb.scale.setScalar(1 + w * 0.8 + Math.sin(st * 30) * 0.1 * w);
        break;
      case 'assassin':
        body.position.y -= 0.2 * w;
        core.rotation.x += 0.45 * w;
        armL!.rotation.x += 1.0 * w;
        armR!.rotation.x += 1.0 * w;
        armL!.rotation.z += -0.4 * w;
        armR!.rotation.z += 0.4 * w;
        break;
      case 'swarm':
        squash = 1 - 0.3 * w;
        core.rotation.x += -0.25 * w;
        break;
      case 'animal':
        if (head) head.rotation.x += 0.5 * w;
        core.rotation.x += 0.15 * w;
        if (legs[0]) legs[0].rotation.x += Math.sin(st * 22) * 0.5 * w;
        break;
      case 'ghost':
        armL!.rotation.x += -2.1 * w;
        armR!.rotation.x += -2.1 * w;
        armL!.rotation.z += -0.4 * w;
        armR!.rotation.z += 0.4 * w;
        body.position.y += 0.35 * w;
        if (head) head.rotation.x += -0.3 * w;
        break;
    }
  } else if (state === 3) {
    // Schlag ausführen, dann langsam lösen
    const hitIn = ease(st / 0.1);
    const back = ease((st - 0.25) / 0.5);
    const w = hitIn * (1 - back);
    switch (k) {
      case 'brute':
        armR!.rotation.x += -0.8 * w;
        armL!.rotation.x += -0.6 * w;
        core.rotation.x += 0.45 * w;
        if (jaw) jaw.rotation.x += 0.3 * w;
        break;
      case 'archer':
        armL!.rotation.x += -1.5 * w;
        armR!.rotation.x += -0.6 * w;
        armR!.position.z -= 0.25 * w;
        break;
      case 'caster':
        armR!.rotation.x += -1.5 * w;
        if (orb) orb.scale.setScalar(1 + 0.4 * (1 - hitIn));
        break;
      case 'assassin':
        core.rotation.x += 0.55 * w;
        armL!.rotation.x += -1.5 * w;
        armR!.rotation.x += -1.5 * w;
        armL!.rotation.z += 0.3 * w;
        armR!.rotation.z += -0.3 * w;
        break;
      case 'swarm':
        squash = 1 + 0.25 * w;
        core.rotation.x += 0.5 * w;
        break;
      case 'animal':
        if (head) head.rotation.x += -0.5 * w;
        core.rotation.x += -0.12 * w;
        break;
      case 'ghost':
        armL!.rotation.x += -0.5 * w;
        armR!.rotation.x += -0.5 * w;
        core.rotation.x += 0.35 * w;
        break;
    }
  } else if (state === 4) {
    // Taumeln: zurückgeworfen, wackelt aus
    const d = Math.max(0, 1 - st / 0.8);
    core.rotation.x += -0.35 * d;
    core.rotation.z += Math.sin(st * 18) * 0.14 * d;
    if (head) head.rotation.x += -0.4 * d;
    if (armL) armL.rotation.z += -0.7 * d;
    if (armR) armR.rotation.z += 0.7 * d;
    if (jaw) jaw.rotation.x += 0.35 * d;
  } else if (state === 5) {
    const w = ease(st / 0.55);
    if (quad) {
      body.rotation.z += (Math.PI / 2) * w;
      body.position.y += 0.15 * w;
      legs.forEach((lg, i) => (lg.rotation.x += (i % 2 ? 0.4 : -0.4) * w));
    } else if (k === 'ghost') {
      body.position.y += 0.9 * w;
      core.rotation.x += 0.6 * w;
      for (const m of v.fade) {
        (m as THREE.MeshToonMaterial).opacity = (m === v.fade[0] ? 0.78 : 1) * (1 - w);
        m.depthWrite = w < 0.05; // sonst bleibt der Cel-Umriss des unsichtbaren Geists stehen
      }
    } else if (k === 'caster') {
      body.position.y -= 0.35 * w;
      core.rotation.x += 0.7 * w;
      core.rotation.z += 0.3 * w;
    } else {
      // nach hinten umkippen, Arme fliegen auseinander
      body.rotation.x += (-Math.PI / 2) * w;
      if (armL) armL.rotation.z += -1.1 * w;
      if (armR) armR.rotation.z += 1.1 * w;
      if (head) head.rotation.x += -0.4 * w;
      if (jaw) jaw.rotation.x += 0.5 * w;
    }
  }

  // Treffer-Rückstoß
  if (hit > 0) {
    core.rotation.x -= 0.28 * hit;
    if (head) head.rotation.x -= 0.25 * hit;
    squash *= 1 - 0.12 * hit;
  }
  core.scale.set(2 - squash, squash, 2 - squash);

  // weich überblenden; Treffer und Tod reagieren schneller
  const a = v.fresh ? 1 : 1 - Math.exp(-dt * (hit > 0 || state === 3 ? 26 : 13));
  v.fresh = false;
  parts.forEach((o, i) => {
    const j = i * 6;
    o.position.set(last[j] + (o.position.x - last[j]) * a, last[j + 1] + (o.position.y - last[j + 1]) * a, last[j + 2] + (o.position.z - last[j + 2]) * a);
    o.rotation.set(last[j + 3] + (o.rotation.x - last[j + 3]) * a, last[j + 4] + (o.rotation.y - last[j + 4]) * a, last[j + 5] + (o.rotation.z - last[j + 5]) * a);
    last.set([o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z], j);
  });
}
