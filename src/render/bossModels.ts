// Modelle und Animationen der Bosse.
import { toon } from './style';
import * as THREE from 'three';
import { mesh, pivot, type P } from './geo';
import { buildSackmeister, SackmeisterAnimator } from './sackmeister';

export interface BossView {
  root: THREE.Group;
  height: number;
  update(anim: string, dt: number, moving: boolean, phase: number): void;
  mats: THREE.MeshToonMaterial[];
}

interface GenericParts {
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legs: THREE.Group[];
  extra?: (anim: string, t: number, dt: number) => void;
}

function genericView(root: THREE.Group, parts: GenericParts, height: number, mats: THREE.MeshToonMaterial[]): BossView {
  let cur = '';
  let t = 0;
  let walk = 0;
  const v = { bodyY: 0, bodyX: 0, bodyRotY: 0, armL: 0, armR: 0, armLz: 0, armRz: 0, headX: 0, scale: 1 };
  return {
    root,
    height,
    mats,
    update(anim, dt, moving, phase) {
      if (anim !== cur) {
        cur = anim;
        t = 0;
      }
      t += dt;
      const T = { bodyY: 0, bodyX: 0, bodyRotY: 0, armL: 0, armR: 0, armLz: 0.2, armRz: -0.2, headX: 0, scale: 1 };
      if (moving && (anim === 'walk' || anim === 'idle')) {
        walk += dt * 5;
        parts.legs.forEach((l, i) => (l.rotation.x = Math.sin(walk + i * Math.PI) * 0.5));
        T.armL = Math.sin(walk) * 0.4;
        T.armR = -Math.sin(walk) * 0.4;
        T.bodyY = Math.abs(Math.sin(walk)) * 0.15;
      } else parts.legs.forEach((l) => (l.rotation.x *= 0.9));
      switch (anim) {
        case 'windup':
        case 'windup2':
        case 'tail':
          T.armR = -2.6;
          T.armL = anim === 'windup2' ? -2.6 : -0.6;
          T.bodyX = -0.25;
          T.bodyRotY = anim === 'windup2' ? 0.5 : -0.5;
          break;
        case 'slam':
          T.armR = -0.5;
          T.armL = -0.5;
          T.bodyX = 0.45;
          T.bodyY = -0.2;
          break;
        case 'stomp':
          T.bodyY = t < 0.7 ? 0.6 : -0.3;
          T.armL = -1.2;
          T.armR = -1.2;
          T.armLz = 1;
          T.armRz = -1;
          break;
        case 'cast':
          T.armL = -1.6;
          T.armR = -1.6;
          T.headX = -0.2;
          break;
        case 'roar':
          T.armLz = 1.3;
          T.armRz = -1.3;
          T.headX = -0.5;
          T.bodyX = -0.2;
          break;
        case 'breath':
          T.headX = 0.4;
          T.bodyX = 0.25;
          break;
        case 'crouch':
          T.bodyY = -0.6;
          T.bodyX = 0.35;
          break;
        case 'charge':
          T.bodyX = 0.5;
          T.headX = 0.3;
          break;
        case 'spin':
          T.bodyRotY = t * 12;
          T.armLz = 1.4;
          T.armRz = -1.4;
          break;
        case 'vanish':
          T.scale = Math.max(0.05, 1 - t * 2);
          break;
        case 'burrow':
          T.bodyY = -Math.min(height * 1.2, t * height * 1.5);
          break;
        case 'emerge':
          T.bodyY = Math.min(0, -height + t * height * 3);
          T.armLz = 1;
          T.armRz = -1;
          break;
        case 'stagger':
          T.bodyX = 0.5;
          T.bodyRotY = Math.sin(t * 6) * 0.3;
          T.armL = 0.3;
          T.armR = 0.3;
          break;
        case 'death':
          T.bodyX = Math.min(1.5, t * 1.2);
          T.bodyY = -Math.min(height * 0.6, Math.max(0, t - 1) * height * 0.4);
          break;
        case 'intro':
          T.headX = -0.4;
          T.armLz = 1.2;
          T.armRz = -1.2;
          break;
      }
      const fast = anim === 'slam' || anim === 'stomp' || anim === 'charge';
      const a = 1 - Math.exp(-dt * (fast ? 18 : 7));
      for (const k of Object.keys(v) as (keyof typeof v)[]) {
        if (k === 'bodyRotY' && anim === 'spin') v[k] = T[k];
        else v[k] += (T[k] - v[k]) * a;
      }
      parts.body.position.y = v.bodyY;
      parts.body.rotation.x = v.bodyX;
      parts.body.rotation.y = v.bodyRotY;
      parts.armL.rotation.x = v.armL;
      parts.armR.rotation.x = v.armR;
      parts.armL.rotation.z = v.armLz;
      parts.armR.rotation.z = v.armRz;
      parts.head.rotation.x = v.headX;
      root.scale.setScalar(v.scale);
      parts.extra?.(anim, t, dt);
      for (const m of mats) if (m.userData.phaseGlow) m.emissiveIntensity = 0.4 + phase * 0.8 + Math.sin(performance.now() / 200) * 0.2 * phase;
    },
  };
}

function collect(root: THREE.Object3D): THREE.MeshToonMaterial[] {
  const out = new Set<THREE.MeshToonMaterial>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshToonMaterial | undefined;
    if (m && (m as any).isMeshToonMaterial) out.add(m);
  });
  return [...out];
}

function uniqueMat(c: number, em = 0, ei = 0, glow = false) {
  const m = toon({ color: c, roughness: 0.85, emissive: em, emissiveIntensity: ei });
  if (glow) m.userData.phaseGlow = true;
  return m;
}
function M(parent: THREE.Object3D, p: P, m?: THREE.Material) {
  const x = mesh(p, m ?? uniqueMat(p.c));
  parent.add(x);
  return x;
}

export function buildBoss(id: string): BossView {
  const root = new THREE.Group();
  if (id === 'sackmeister') {
    const parts = buildSackmeister();
    parts.root.scale.setScalar(1.55);
    root.add(parts.root);
    const anim = new SackmeisterAnimator(parts);
    let lastPhase = -1;
    return {
      root,
      height: 14.5,
      mats: [parts.bodyMat],
      update(a, dt, moving, phase) {
        if (phase !== lastPhase) {
          lastPhase = phase;
          anim.setPhase(phase);
        }
        anim.setAnim(a === 'walk' ? 'idle' : a);
        anim.update(dt, moving);
      },
    };
  }
  const body = new THREE.Group();
  root.add(body);
  let head = new THREE.Group();
  let armL = new THREE.Group();
  let armR = new THREE.Group();
  const legs: THREE.Group[] = [];
  let height = 6;
  let extra: GenericParts['extra'];
  /** Kapsel von a nach b (beide im Elternraum) – Gliedmaßen schließen damit lückenlos an Gelenkkugeln an */
  const bone = (parent: THREE.Object3D, ax: number, ay: number, bx: number, by: number, r: number, m: THREE.Material, az = 0, bz = 0) => {
    const v = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = v.length();
    const g = new THREE.CapsuleGeometry(r, Math.max(0.01, len), 5, 12);
    const x = new THREE.Mesh(g, m);
    x.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    x.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
    parent.add(x);
    return x;
  };
  switch (id) {
    case 'borkenvater': {
      // Uralter Baumriese mit Moosbart und einem Vogelnest im Laub
      const bark = uniqueMat(0x6a4a2e);
      const barkD = uniqueMat(0x4a321e);
      const moss = uniqueMat(0x5a9a34);
      const leaf = uniqueMat(0x4f9a2e);
      const leaf2 = uniqueMat(0x6ab83a);
      const glow = uniqueMat(0xd8ff6a, 0xb0ff4a, 1.6, true);
      M(body, { s: 'capsule', w: 1.25, h: 2.6, y: 3.6, sx: 1.1, sz: 0.85, c: 0 }, bark);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        M(body, { s: 'capsule', w: 0.14, h: 1.6 + (i % 3) * 0.4, x: Math.sin(a) * 1.3, y: 3.9, z: Math.cos(a) * 1.02, c: 0 }, barkD);
      }
      // Laubkrone überlappt die Stammspitze
      const crown: [number, number, number, number, THREE.Material][] = [[0, 6.6, -0.2, 1.6, leaf], [-1.2, 6.2, 0.1, 1.15, leaf2], [1.2, 6.3, -0.1, 1.2, leaf], [0.3, 7.5, -0.4, 1.0, leaf2], [-0.6, 6.9, -1.0, 1.0, leaf], [0.8, 6.5, 0.8, 0.9, leaf2]];
      for (const [x, y, z, r, m] of crown) M(body, { s: 'sphere', w: r, x, y, z, sy: 0.82, c: 0 }, m);
      M(body, { s: 'cyl', w: 0.5, r2: 0.62, h: 0.32, x: 0.5, y: 8.25, z: -0.3, c: 0 }, barkD);
      for (let i = 0; i < 3; i++) M(body, { s: 'sphere', w: 0.13, x: 0.38 + i * 0.13, y: 8.42, z: -0.3 + (i % 2) * 0.1, sy: 1.25, c: 0xe8f0ff });
      head = pivot(0, 5.0, 0.72);
      M(head, { s: 'sphere', w: 0.85, sz: 0.6, sx: 1.05, c: 0 }, bark);
      M(head, { s: 'capsule', w: 0.17, h: 1.1, y: 0.42, z: 0.38, rz: Math.PI / 2, c: 0 }, barkD); // Stirnwulst
      for (const sx of [-1, 1]) {
        M(head, { s: 'sphere', w: 0.2, x: sx * 0.32, y: 0.16, z: 0.42, c: 0x1a1008 });
        M(head, { s: 'sphere', w: 0.13, x: sx * 0.32, y: 0.16, z: 0.5, c: 0 }, glow);
      }
      M(head, { s: 'capsule', w: 0.12, h: 0.5, y: -0.28, z: 0.46, rz: Math.PI / 2, c: 0x1a1008 });
      for (let i = 0; i < 5; i++) M(head, { s: 'sphere', w: 0.26 - Math.abs(i - 2) * 0.03, x: (i - 2) * 0.24, y: -0.55 - (2 - Math.abs(i - 2)) * 0.12, z: 0.36, sy: 1.4, c: 0 }, moss);
      body.add(head);
      const mkArm = (s: number) => {
        const a = pivot(s * 1.35, 4.9, 0);
        M(a, { s: 'sphere', w: 0.62, c: 0 }, bark);
        M(a, { s: 'sphere', w: 0.5, y: 0.35, x: s * 0.1, sy: 0.6, c: 0 }, moss);
        bone(a, 0, 0, s * 0.15, -1.6, 0.4, bark);
        M(a, { s: 'sphere', w: 0.48, x: s * 0.15, y: -1.6, c: 0 }, bark);
        bone(a, s * 0.15, -1.6, s * 0.2, -3.0, 0.5, bark);
        for (let k = 0; k < 3; k++) bone(a, s * 0.2 + (k - 1) * 0.28, -3.2, s * 0.2 + (k - 1) * 0.42, -4.0, 0.12, barkD, 0.1, 0.35);
        M(a, { s: 'sphere', w: 0.38, x: s * 0.35, y: -0.9, z: 0.2, c: 0 }, leaf2);
        body.add(a);
        return a;
      };
      armL = mkArm(-1);
      armR = mkArm(1);
      for (const s of [-1, 1]) {
        const l = pivot(s * 0.62, 1.8, 0);
        M(l, { s: 'sphere', w: 0.62, c: 0 }, bark);
        bone(l, 0, 0, 0, -1.5, 0.52, bark);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4;
          bone(l, 0, -1.45, Math.sin(a) * 0.85, -1.75, 0.17, barkD, 0, Math.cos(a) * 0.85 + 0.2);
        }
        body.add(l);
        legs.push(l);
      }
      height = 7.5;
      break;
    }
    case 'moorhexe': {
      // Sumpfhexe: Flickenrobe, Warzennase, schiefer Hut, Totenkopfstab
      const robe = uniqueMat(0x34482a);
      const robeD = uniqueMat(0x223020);
      const skin = uniqueMat(0x8aae64);
      const hair = uniqueMat(0xb8b8a8);
      const wood = uniqueMat(0x4a3420);
      const glow = uniqueMat(0x9fff4a, 0x7fff2a, 2, true);
      M(body, { s: 'cone', w: 1.1, h: 3.0, y: 1.6, c: 0 }, robe);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        M(body, { s: 'cone', w: 0.28, h: 0.6, x: Math.sin(a) * 0.98, y: 0.05, z: Math.cos(a) * 0.98, rx: Math.PI, c: 0 }, i % 2 ? robe : robeD);
      }
      M(body, { s: 'capsule', w: 0.42, h: 0.45, y: 2.95, sz: 0.8, c: 0 }, robe);
      M(body, { s: 'cyl', w: 0.5, r2: 0.3, h: 0.3, y: 3.15, c: 0 }, robeD); // Schal
      M(body, { s: 'box', w: 0.3, h: 0.3, d: 0.05, x: 0.25, y: 1.6, z: 0.62, rz: 0.2, c: 0x6a4a2a }); // Flicken
      M(body, { s: 'cyl', w: 0.62, h: 0.12, y: 2.2, c: 0x3a2418 }); // Gürtel
      M(body, { s: 'sphere', w: 0.22, x: -0.55, y: 2.0, z: 0.35, c: 0x8a3ad0 }, uniqueMat(0x8a3ad0, 0x6a2ab0, 0.8, true)); // Trankflasche
      head = pivot(0, 3.4, 0.1);
      M(head, { s: 'sphere', w: 0.36, y: 0.18, sy: 1.1, c: 0 }, skin);
      M(head, { s: 'cone', w: 0.09, h: 0.55, y: 0.15, z: 0.5, rx: 1.75, c: 0 }, skin);
      M(head, { s: 'sphere', w: 0.05, x: 0.05, y: 0.12, z: 0.62, c: 0 }, skin);
      M(head, { s: 'cone', w: 0.1, h: 0.3, y: -0.12, z: 0.26, rx: 2.4, c: 0 }, skin);
      for (const sx of [-1, 1]) {
        M(head, { s: 'sphere', w: 0.07, x: sx * 0.13, y: 0.28, z: 0.3, c: 0 }, glow);
        bone(head, sx * 0.3, 0.4, sx * 0.42, -0.6, 0.06, hair, -0.05, -0.15);
      }
      M(head, { s: 'cyl', w: 0.78, h: 0.06, y: 0.48, c: 0 }, robeD);
      const hat1 = pivot(0, 0.5, 0);
      M(hat1, { s: 'cyl', w: 0.24, r2: 0.42, h: 0.75, y: 0.37, c: 0 }, robeD);
      const hat2 = pivot(0, 0.72, 0);
      hat2.rotation.z = 0.5;
      M(hat2, { s: 'cone', w: 0.24, h: 0.8, y: 0.38, c: 0 }, robeD);
      M(hat2, { s: 'sphere', w: 0.1, y: 0.8, c: 0 }, glow);
      hat1.add(hat2);
      head.add(hat1);
      M(head, { s: 'cyl', w: 0.425, h: 0.1, y: 0.6, c: 0x7a3a8a });
      body.add(head);
      const mkArm = (s: number) => {
        const a = pivot(s * 0.52, 3.1, 0);
        M(a, { s: 'sphere', w: 0.22, c: 0 }, robe);
        bone(a, 0, 0, 0, -0.85, 0.16, robe);
        M(a, { s: 'cyl', w: 0.17, r2: 0.28, h: 0.35, y: -0.95, c: 0 }, robeD);
        M(a, { s: 'sphere', w: 0.13, y: -1.15, c: 0 }, skin);
        for (let k = 0; k < 3; k++) bone(a, (k - 1) * 0.06, -1.2, (k - 1) * 0.1, -1.42, 0.03, skin, 0.05, 0.12);
        body.add(a);
        return a;
      };
      armL = mkArm(-1);
      armR = mkArm(1);
      M(armR, { s: 'cyl', w: 0.06, r2: 0.075, h: 3.4, y: -0.6, z: 0.05, c: 0 }, wood);
      M(armR, { s: 'sphere', w: 0.22, y: 1.22, z: 0.05, sy: 1.1, c: 0xe8e0c8 }); // Schädel
      for (const sx of [-1, 1]) M(armR, { s: 'sphere', w: 0.055, x: sx * 0.08, y: 1.24, z: 0.24, c: 0 }, glow);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        bone(armR, 0, 1.0, Math.sin(a) * 0.22, 1.5, 0.035, wood, 0.05, Math.cos(a) * 0.22 + 0.05);
      }
      height = 4.6;
      extra = () => {
        body.position.y += 0.4 + Math.sin(performance.now() / 500) * 0.2; // schwebt
      };
      break;
    }
    case 'frostkiefer': {
      // Zottiger Eisbär-Wolf mit Eiszapfen am Rücken und einem viel zu kleinen Strickschal
      const fur = uniqueMat(0xe8eef6);
      const furD = uniqueMat(0xc4d0e0);
      const ice = uniqueMat(0x9fe8ff, 0x4ac8ff, 0.6, true);
      const eye = uniqueMat(0x4ac8ff, 0x4ac8ff, 2, true);
      const dark = uniqueMat(0x2a3040);
      M(body, { s: 'capsule', w: 1.35, h: 2.4, y: 3.0, rx: Math.PI / 2, c: 0 }, fur);
      for (let i = 0; i < 7; i++) M(body, { s: 'sphere', w: 0.75, x: (i % 2 ? 0.45 : -0.45), y: 3.9, z: -1.8 + i * 0.6, sy: 0.7, c: 0 }, i % 2 ? fur : furD);
      for (let i = 0; i < 6; i++) M(body, { s: 'octa', w: 0.42, x: (i % 2 ? 0.35 : -0.35), y: 4.55, z: -1.6 + i * 0.65, sy: 2.3, rz: (i % 2 ? -0.25 : 0.25), c: 0 }, ice);
      M(body, { s: 'sphere', w: 0.55, y: 3.0, z: -2.6, c: 0 }, furD); // Stummelschwanz
      M(body, { s: 'cyl', w: 0.95, h: 0.42, y: 3.4, z: 2.2, rx: 0.5, c: 0xd83a2a }); // Schal
      M(body, { s: 'box', w: 0.32, h: 1.0, d: 0.08, x: 0.5, y: 2.75, z: 2.7, rz: 0.15, c: 0xd83a2a });
      head = pivot(0, 3.6, 2.4);
      M(head, { s: 'sphere', w: 1.0, c: 0 }, fur);
      M(head, { s: 'sphere', w: 0.95, z: 0.55, sy: 0.92, c: 0 }, fur);
      M(head, { s: 'capsule', w: 0.52, h: 0.6, y: -0.2, z: 1.35, rx: Math.PI / 2, c: 0 }, furD);
      M(head, { s: 'sphere', w: 0.2, y: -0.05, z: 1.95, sx: 1.3, c: 0 }, dark);
      M(head, { s: 'capsule', w: 0.42, h: 0.5, y: -0.62, z: 1.15, rx: Math.PI / 2 + 0.15, c: 0 }, furD); // Unterkiefer
      for (const sx of [-1, 1]) {
        bone(head, sx * 0.35, -0.55, sx * 0.5, -1.25, 0.09, uniqueMat(0xf8f8f0), 1.55, 1.75);
        M(head, { s: 'sphere', w: 0.13, x: sx * 0.42, y: 0.32, z: 1.1, c: 0 }, eye);
        M(head, { s: 'sphere', w: 0.18, x: sx * 0.42, y: 0.5, z: 1.05, sy: 0.4, c: 0 }, dark);
        M(head, { s: 'cone', w: 0.2, h: 1.0, x: sx * 0.65, y: 1.0, z: 0.1, rz: -sx * 0.5, c: 0 }, ice);
      }
      body.add(head);
      const mkLeg = (x: number, z: number) => {
        const l = pivot(x, 2.2, z);
        M(l, { s: 'sphere', w: 0.72, c: 0 }, fur);
        bone(l, 0, 0, 0, -1.8, 0.48, fur);
        M(l, { s: 'sphere', w: 0.6, y: -1.95, z: 0.15, sy: 0.5, sz: 1.2, c: 0 }, furD);
        for (let k = 0; k < 3; k++) M(l, { s: 'cone', w: 0.07, h: 0.25, x: (k - 1) * 0.22, y: -2.05, z: 0.85, rx: 1.7, c: 0 }, dark);
        body.add(l);
        return l;
      };
      armL = mkLeg(-1.1, 1.6);
      armR = mkLeg(1.1, 1.6);
      legs.push(mkLeg(-1.1, -1.6), mkLeg(1.1, -1.6));
      height = 5.5;
      break;
    }
    case 'sandkoenigin': {
      // Skorpionkönigin mit Krone und Perlenkette
      const shellM = uniqueMat(0xc09858);
      const shellD = uniqueMat(0x8a6a3a);
      const crown = uniqueMat(0xf0c040, 0xf0a020, 0.8, true);
      const eye = uniqueMat(0xff3a1a, 0xff3a1a, 2, true);
      M(body, { s: 'capsule', w: 0.95, h: 2.2, y: 1.5, sx: 1.35, rx: Math.PI / 2, c: 0 }, shellM);
      for (let i = 0; i < 4; i++) M(body, { s: 'sphere', w: 0.95, y: 1.95, z: -1.3 + i * 0.85, sx: 1.3, sy: 0.45, c: 0 }, i % 2 ? shellM : shellD);
      M(body, { s: 'sphere', w: 0.85, y: 1.75, z: 2.0, sx: 1.15, c: 0 }, shellM);
      head = pivot(0, 1.95, 2.6);
      M(head, { s: 'sphere', w: 0.6, sx: 1.2, sz: 0.9, c: 0 }, shellD);
      M(head, { s: 'cyl', w: 0.42, h: 0.14, y: 0.45, c: 0 }, crown);
      for (let i = 0; i < 5; i++) M(head, { s: 'cone', w: 0.08, h: 0.36, x: Math.sin(i * 1.26) * 0.36, y: 0.68, z: Math.cos(i * 1.26) * 0.36, c: 0 }, crown);
      for (const sx of [-1, 1]) {
        M(head, { s: 'sphere', w: 0.11, x: sx * 0.24, y: 0.18, z: 0.48, c: 0 }, eye);
        M(head, { s: 'sphere', w: 0.07, x: sx * 0.42, y: 0.26, z: 0.38, c: 0 }, eye);
        bone(head, sx * 0.25, -0.3, sx * 0.12, -0.5, 0.07, shellD, 0.4, 0.75);
      }
      for (let i = 0; i < 9; i++) M(head, { s: 'sphere', w: 0.07, x: Math.sin(-1.2 + i * 0.3) * 0.66, y: -0.5 + Math.abs(i - 4) * 0.04, z: Math.cos(-1.2 + i * 0.3) * 0.4 - 0.1, c: 0xf4f0f8 });
      body.add(head);
      const mkPincer = (s: number) => {
        const a = pivot(s * 1.1, 1.7, 2.2);
        M(a, { s: 'sphere', w: 0.4, c: 0 }, shellD);
        bone(a, 0, 0, s * 0.3, 0.1, 0.27, shellM, 0, 1.4);
        M(a, { s: 'sphere', w: 0.34, x: s * 0.3, y: 0.1, z: 1.4, c: 0 }, shellD);
        M(a, { s: 'sphere', w: 0.52, x: s * 0.35, y: 0.1, z: 2.1, sz: 1.35, c: 0 }, shellM);
        bone(a, s * 0.15, 0.1, s * 0.05, 0.1, 0.14, shellD, 2.5, 3.3);
        bone(a, s * 0.55, 0.1, s * 0.55, 0.1, 0.14, shellD, 2.5, 3.3);
        body.add(a);
        return a;
      };
      armL = mkPincer(-1);
      armR = mkPincer(1);
      // Schwanz: überlappende Kugeln, damit die Kette beim Schwingen geschlossen bleibt
      const tail = pivot(0, 2.0, -1.6);
      let parent: THREE.Object3D = tail;
      for (let i = 0; i < 5; i++) {
        const seg = pivot(0, 0.5, -0.4);
        M(seg, { s: 'sphere', w: Math.max(0.42 - i * 0.04, 0.34), c: 0 }, i % 2 ? shellD : shellM);
        seg.rotation.x = -0.55;
        parent.add(seg);
        parent = seg;
      }
      M(parent, { s: 'sphere', w: 0.3, y: 0.25, z: 0.2, c: 0 }, shellD);
      M(parent, { s: 'cone', w: 0.18, h: 0.9, y: 0.4, z: 0.6, rx: 1.2, c: 0 }, uniqueMat(0x5aff3a, 0x3aff1a, 1, true));
      body.add(tail);
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? -1 : 1;
        const l = pivot(s * 1.05, 1.3, -1.0 + (i % 3) * 1.0);
        M(l, { s: 'sphere', w: 0.2, c: 0 }, shellD);
        bone(l, 0, 0, s * 0.9, 0.5, 0.13, shellM);
        M(l, { s: 'sphere', w: 0.16, x: s * 0.9, y: 0.5, c: 0 }, shellD);
        bone(l, s * 0.9, 0.5, s * 1.3, -1.25, 0.085, shellD);
        body.add(l);
        legs.push(l);
      }
      extra = (anim) => {
        tail.rotation.x = anim === 'tail' ? -0.5 : anim === 'windup' ? 0.2 : Math.sin(performance.now() / 400) * 0.08;
      };
      height = 4;
      break;
    }
    case 'glutkoloss': {
      // Lavagolem aus kantigen Felsbrocken, Glut scheint durch die Risse
      const rock = uniqueMat(0x6a5a56);
      const rockD = uniqueMat(0x4a3e3c);
      const lava = uniqueMat(0xff5a1a, 0xff4a0a, 1.4, true);
      const R = (parent: THREE.Object3D, w: number, x: number, y: number, z: number, m = rock, sy = 1) => M(parent, { s: 'dodeca', w, x, y, z, sy, flat: true, c: 0 }, m);
      M(body, { s: 'sphere', w: 1.75, y: 4.2, c: 0 }, lava); // glühender Kern zwischen den Brocken
      R(body, 2.0, 0, 4.4, -0.3, rock, 1.1);
      R(body, 1.3, -0.9, 3.4, 0.6, rockD);
      R(body, 1.3, 0.9, 3.5, 0.5, rock);
      R(body, 1.2, 0, 5.6, 0.4, rockD);
      R(body, 1.0, 0, 2.6, 0, rockD);
      for (const sx of [-1, 1]) {
        M(body, { s: 'cone', w: 0.4, h: 1.2, x: sx * 1.6, y: 6.6, z: -0.4, rz: -sx * 0.4, flat: true, c: 0 }, rockD);
        M(body, { s: 'cone', w: 0.3, h: 0.9, x: sx * 0.8, y: 6.5, z: -1.2, rz: -sx * 0.2, flat: true, c: 0 }, rockD);
      }
      head = pivot(0, 6.4, 0.6);
      R(head, 0.9, 0, 0.1, 0);
      M(head, { s: 'capsule', w: 0.09, h: 0.6, y: -0.25, z: 0.78, rz: Math.PI / 2, c: 0 }, lava);
      for (const sx of [-1, 1]) M(head, { s: 'sphere', w: 0.13, x: sx * 0.32, y: 0.18, z: 0.76, c: 0 }, lava);
      body.add(head);
      const mkArm = (s: number) => {
        const a = pivot(s * 2.2, 5.2, 0);
        R(a, 1.1, 0, 0, 0);
        M(a, { s: 'sphere', w: 0.5, y: -1.1, c: 0 }, lava);
        R(a, 0.8, 0, -1.2, 0, rockD);
        R(a, 0.85, 0, -2.3, 0);
        M(a, { s: 'sphere', w: 0.6, y: -2.9, c: 0 }, lava);
        R(a, 1.2, 0, -3.5, 0.1);
        body.add(a);
        return a;
      };
      armL = mkArm(-1);
      armR = mkArm(1);
      for (const s of [-1, 1]) {
        const l = pivot(s * 1.0, 2.4, 0);
        R(l, 0.95, 0, 0, 0, rockD);
        M(l, { s: 'sphere', w: 0.45, y: -0.6, c: 0 }, lava);
        R(l, 0.85, 0, -1.1, 0);
        R(l, 1.05, 0, -2.05, 0.25, rockD, 0.6);
        body.add(l);
        legs.push(l);
      }
      height = 8;
      break;
    }
  }
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return genericView(root, { body, head, armL, armR, legs, extra }, height, collect(root));
}

