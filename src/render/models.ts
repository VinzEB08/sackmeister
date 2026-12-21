// Prozedurale Modelle: Spieler, Waffen, Rüstungen, Gegner, Ressourcen, Gebäude.
import { fitKenney, type Fit } from './kenney';
import { toon } from './style';
import * as THREE from 'three';
import { build, mat, mesh, pivot, vcMesh, VC_MAT, withSegCap, type P } from './geo';
import { ITEMS, TIER_COLORS } from '../../shared/items';
import { cleanLook, SKINS, HAIR_COLORS, CLOTH, EYES, type Look } from '../../shared/look';

// =================== Humanoid-Rig ===================
export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  hand: THREE.Group;
  handL: THREE.Group;
  helm: THREE.Group;
  chestArmor: THREE.Group;
  legArmorL: THREE.Group;
  legArmorR: THREE.Group;
  wR: THREE.Group;
  wL: THREE.Group;
  weaponId: string;
  eqKey: string;
}

/** Spielfigur aus Kapseln und Kugeln: jedes Gelenk hat eine überlappende Kugel, damit beim Animieren keine Lücken entstehen. */
export function buildHumanoid(lookIn: Look): Rig {
  const L = cleanLook(lookIn);
  const skin = SKINS[L[0]];
  const hairC = HAIR_COLORS[L[2]];
  const shirt = CLOTH[L[4]];
  const pants = CLOTH[L[5]];
  const boots = 0x3a2618;
  const dark = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
  const root = new THREE.Group();
  const body = pivot(0, 0.95, 0);
  root.add(body);
  // Rumpf
  const torso = mesh({ s: 'capsule', w: 0.24, h: 0.34, y: 0.42, sx: 1.2, sz: 0.78, c: shirt });
  body.add(torso);
  body.add(mesh({ s: 'capsule', w: 0.2, h: 0.1, y: 0.06, sx: 1.18, sz: 0.82, c: pants }));
  body.add(mesh({ s: 'cyl', w: 0.236, h: 0.07, y: 0.13, sx: 1.17, sz: 0.8, c: 0x4a2e18 }));
  body.add(mesh({ s: 'box', w: 0.08, h: 0.06, d: 0.03, y: 0.13, z: 0.19, c: 0xd8b040, round: true }));
  body.add(mesh({ s: 'cyl', w: 0.082, h: 0.18, y: 0.82, c: skin }));
  body.add(mesh({ s: 'cyl', w: 0.11, r2: 0.09, h: 0.06, y: 0.79, sz: 0.9, c: dark(shirt, 0.8) })); // Kragen
  // Kopf
  const head = pivot(0, 0.86, 0);
  head.add(mesh({ s: 'sphere', w: 0.23, y: 0.2, sy: 1.06, sz: 0.98, c: skin }));
  head.add(mesh({ s: 'sphere', w: 0.18, y: 0.1, z: 0.03, sy: 0.8, c: skin }));
  for (const sx of [-1, 1]) {
    head.add(mesh({ s: 'sphere', w: 0.055, x: sx * 0.222, y: 0.19, sx: 0.55, c: skin }));
    head.add(mesh({ s: 'sphere', w: 0.046, x: sx * 0.085, y: 0.23, z: 0.19, sz: 0.6, c: 0xf8f8f4 }));
    head.add(mesh({ s: 'sphere', w: 0.028, x: sx * 0.085, y: 0.228, z: 0.216, sz: 0.5, c: EYES[L[6]] }));
    head.add(mesh({ s: 'box', w: 0.09, h: 0.024, d: 0.03, x: sx * 0.088, y: 0.295, z: 0.2, rz: -sx * 0.12, c: L[1] === 4 ? dark(hairC, 0.9) : hairC }));
  }
  head.add(mesh({ s: 'sphere', w: 0.042, y: 0.17, z: 0.228, sz: 1.2, c: dark(skin, 0.95) }));
  head.add(mesh({ s: 'box', w: 0.085, h: 0.016, d: 0.02, y: 0.105, z: 0.222, c: 0x6a2a2a }));
  // Frisur
  const cap = (c: number) => mesh({ s: 'sphere', w: 0.25, y: 0.3, z: -0.05, sy: 0.78, c });
  switch (L[1]) {
    case 0:
      head.add(cap(hairC));
      break;
    case 1:
      head.add(cap(hairC));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        head.add(mesh({ s: 'cone', w: 0.06, h: 0.16, x: Math.sin(a) * 0.12, y: 0.42, z: Math.cos(a) * 0.12 - 0.05, rx: Math.cos(a) * 0.7, rz: -Math.sin(a) * 0.7, c: hairC }));
      }
      break;
    case 2:
      head.add(cap(hairC));
      head.add(mesh({ s: 'sphere', w: 0.07, y: 0.3, z: -0.27, c: hairC }));
      head.add(mesh({ s: 'capsule', w: 0.055, h: 0.22, y: 0.13, z: -0.31, rx: 0.25, c: hairC }));
      break;
    case 3:
      for (let i = 0; i < 6; i++) head.add(mesh({ s: 'cone', w: 0.05, h: 0.2, y: 0.46 - Math.abs(i - 2) * 0.02, z: 0.14 - i * 0.07, rx: -0.3 + i * 0.12, c: hairC }));
      break;
    case 5:
      head.add(mesh({ s: 'sphere', w: 0.258, y: 0.31, z: -0.04, sy: 0.82, c: shirt }));
      head.add(mesh({ s: 'cyl', w: 0.255, h: 0.08, y: 0.27, z: -0.035, c: dark(shirt, 0.75) }));
      head.add(mesh({ s: 'sphere', w: 0.065, y: 0.53, z: -0.05, c: 0xf0ece4 }));
      break;
  }
  // Bart
  if (L[3] === 1) head.add(mesh({ s: 'sphere', w: 0.186, y: 0.1, z: 0.03, sy: 0.8, c: new THREE.Color(skin).lerp(new THREE.Color(hairC), 0.45).getHex() }));
  if (L[3] >= 2) head.add(mesh({ s: 'capsule', w: 0.022, h: 0.1, y: 0.135, z: 0.222, rz: Math.PI / 2, c: hairC }));
  if (L[3] === 3) head.add(mesh({ s: 'sphere', w: 0.2, y: 0.07, z: 0.05, sy: 0.95, c: hairC }));
  body.add(head);
  // Arme: Schulter- und Ellbogenkugel decken die Gelenke ab
  const mkArm = (side: number) => {
    const a = pivot(side * 0.33, 0.7, 0);
    a.add(mesh({ s: 'sphere', w: 0.105, c: shirt }));
    a.add(mesh({ s: 'capsule', w: 0.09, h: 0.08, y: -0.07, c: shirt }));
    a.add(mesh({ s: 'capsule', w: 0.072, h: 0.2, y: -0.16, c: skin }));
    const fore = pivot(0, -0.31, 0);
    fore.add(mesh({ s: 'sphere', w: 0.073, c: skin }));
    fore.add(mesh({ s: 'capsule', w: 0.068, h: 0.17, y: -0.13, c: skin }));
    const hand = pivot(0, -0.3, 0.02);
    hand.add(mesh({ s: 'sphere', w: 0.085, sx: 0.85, sz: 1.05, c: skin }));
    hand.add(mesh({ s: 'sphere', w: 0.035, x: -side * 0.06, y: 0.02, z: 0.05, c: skin }));
    fore.add(hand);
    a.add(fore);
    return { a, fore, hand };
  };
  const Larm = mkArm(-1);
  const Rarm = mkArm(1);
  body.add(Larm.a, Rarm.a);
  // Beine: Hüfte sitzt im Becken, Knie mit Kugel
  const mkLeg = (side: number) => {
    const l = pivot(side * 0.13, 0.95, 0);
    l.add(mesh({ s: 'capsule', w: 0.115, h: 0.24, y: -0.2, c: pants }));
    l.add(mesh({ s: 'sphere', w: 0.1, y: -0.46, c: pants }));
    l.add(mesh({ s: 'capsule', w: 0.095, h: 0.22, y: -0.62, c: pants }));
    l.add(mesh({ s: 'cyl', w: 0.108, h: 0.1, y: -0.77, c: dark(boots, 1.2) }));
    l.add(mesh({ s: 'box', w: 0.2, h: 0.15, d: 0.3, y: -0.875, z: 0.04, c: boots, round: true }));
    root.add(l);
    return l;
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);
  const helm = new THREE.Group();
  head.add(helm);
  const chestArmor = new THREE.Group();
  body.add(chestArmor);
  const legArmorL = new THREE.Group();
  const legArmorR = new THREE.Group();
  legL.add(legArmorL);
  legR.add(legArmorR);
  const wR = new THREE.Group();
  const wL = new THREE.Group();
  Rarm.hand.add(wR);
  Larm.hand.add(wL);
  return { root, body, torso, head, armL: Larm.a, armR: Rarm.a, foreR: Rarm.fore, legL, legR, hand: Rarm.hand, handL: Larm.hand, helm, chestArmor, legArmorL, legArmorR, wR, wL, weaponId: '', eqKey: '' };
}

// =================== Waffen ===================
const weaponCache = new Map<string, THREE.BufferGeometry>();
export function weaponGeometry(id: string): THREE.BufferGeometry | null {
  if (weaponCache.has(id)) return weaponCache.get(id)!;
  const d = ITEMS[id];
  if (!d) return null;
  const tier = d.tier;
  const c = TIER_COLORS[Math.min(tier, 7)];
  const wood = 0x6a4a2a;
  const grip = tier >= 5 ? 0x2a1a3a : 0x4a3020;
  let parts: P[] = [];
  const type = d.weapon?.type ?? (d.kind === 'placeable' ? 'place' : d.kind === 'food' ? 'food' : 'misc');
  // Grobe, klobige Low-Poly-Werkzeuge: Klingen mit Rautenquerschnitt, die sich verjüngen; dicke Holzstiele
  const metal2 = tier >= 4 ? 0xd8b040 : 0x6a6a70;
  const blade = (len: number, wid: number, y0: number): P[] => [
    { s: 'cyl', w: wid * 0.8, r2: wid * 0.62, h: len, y: y0 + len / 2, c, seg: 4, sz: 0.3 },
    { s: 'cone', w: wid * 0.62, h: wid * 1.6, y: y0 + len + wid * 0.8, c, seg: 4, sz: 0.3 },
  ];
  const handle = (len: number, r: number, y: number): P => ({ s: 'cyl', w: r, r2: r * 0.85, h: len, y, c: wood, seg: 6 });
  switch (type) {
    case 'sword':
      parts = [
        { s: 'dodeca', w: 0.055, detail: 0, y: -0.15, c: metal2 },
        { s: 'cyl', w: 0.04, h: 0.27, y: 0.0, c: grip, seg: 6 },
        { s: 'box', w: 0.34, h: 0.07, d: 0.1, y: 0.16, c: metal2 },
        ...blade(0.78, 0.12, 0.19),
      ];
      break;
    case 'greatsword':
      parts = [
        { s: 'dodeca', w: 0.07, detail: 0, y: -0.2, c: metal2 },
        { s: 'cyl', w: 0.05, h: 0.45, y: 0.03, c: grip, seg: 6 },
        { s: 'box', w: 0.52, h: 0.09, d: 0.12, y: 0.3, c: metal2 },
        ...blade(1.35, 0.19, 0.34),
      ];
      break;
    case 'dagger':
      parts = [
        { s: 'cyl', w: 0.035, h: 0.18, c: grip, seg: 6 },
        { s: 'box', w: 0.2, h: 0.05, d: 0.08, y: 0.1, c: metal2 },
        ...blade(0.32, 0.09, 0.12),
      ];
      break;
    case 'axe':
      parts = [
        handle(1.0, 0.045, 0.3),
        { s: 'box', w: 0.13, h: 0.2, d: 0.11, x: 0.04, y: 0.7, c: metal2 },
        // Keil: schmal am Stiel, breit an der Schneide
        { s: 'cyl', w: 0.08, r2: 0.2, h: 0.3, x: 0.24, y: 0.7, c, seg: 4, rz: -Math.PI / 2, sz: 0.28 },
      ];
      break;
    case 'pickaxe':
      parts = [
        handle(1.0, 0.045, 0.3),
        { s: 'box', w: 0.14, h: 0.14, d: 0.12, y: 0.74, c: metal2 },
        { s: 'cone', w: 0.07, h: 0.42, x: 0.26, y: 0.7, c, rz: -1.75, seg: 4 },
        { s: 'cone', w: 0.07, h: 0.42, x: -0.26, y: 0.7, c, rz: 1.75, seg: 4 },
      ];
      break;
    case 'spear':
      parts = [
        handle(2.0, 0.04, 0.6),
        { s: 'box', w: 0.1, h: 0.08, d: 0.1, y: 1.6, c: metal2 },
        { s: 'cyl', w: 0.03, r2: 0.09, h: 0.12, y: 1.7, c, seg: 4, sz: 0.4 },
        { s: 'cone', w: 0.09, h: 0.36, y: 1.94, c, seg: 4, sz: 0.4 },
      ];
      break;
    case 'bow': {
      const pts: P[] = [];
      for (let i = -4; i <= 4; i++) {
        const a = (i / 4) * 0.9;
        pts.push({ s: 'cyl', w: 0.04 - Math.abs(i) * 0.003, h: 0.21, x: -Math.cos(a) * 0.5 + 0.5, y: Math.sin(a) * 0.62, rz: a, c: i === 0 ? grip : c, seg: 5 });
      }
      pts.push({ s: 'box', w: 0.012, h: 1.1, d: 0.012, x: 0.12, y: 0, c: 0xeeeeee });
      parts = pts;
      break;
    }
    case 'staff':
      parts = [
        handle(1.7, 0.045, 0.5),
        { s: 'octa', w: 0.17, y: 1.5, sy: 1.4, c: tier >= 5 ? 0xd070ff : c },
        { s: 'cone', w: 0.05, h: 0.3, x: 0.1, y: 1.38, c: wood, rz: 0.5, seg: 4 },
        { s: 'cone', w: 0.05, h: 0.3, x: -0.1, y: 1.38, c: wood, rz: -0.5, seg: 4 },
      ];
      break;
    case 'food':
      parts = [{ s: 'ico', w: 0.14, detail: 0, y: 0.05, c: d.color }];
      break;
    case 'place':
      parts = [{ s: 'box', w: 0.25, h: 0.25, d: 0.25, y: 0.05, c: d.color }];
      break;
    default:
      parts = [{ s: 'dodeca', w: 0.12, detail: 0, y: 0.05, c: d.color }];
  }
  const g = build(parts);
  weaponCache.set(id, g);
  return g;
}

export function weaponMesh(id: string): THREE.Object3D | null {
  const g = weaponGeometry(id);
  if (!g) return null;
  const d = ITEMS[id];
  const glow = d.tier >= 5 && (d.kind === 'weapon' || d.kind === 'tool');
  const m = new THREE.Mesh(g, glow ? toon({ vertexColors: true, emissive: TIER_COLORS[Math.min(d.tier, 7)], emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.3 }) : VC_MAT);
  m.castShadow = true;
  return m;
}

export function setRigWeapon(rig: Rig, id: string) {
  if (rig.weaponId === id) return;
  rig.weaponId = id;
  rig.wR.clear();
  rig.wL.clear();
  const w = id ? weaponMesh(id) : null;
  if (!w) return;
  const t = ITEMS[id].weapon?.type;
  if (t === 'bow') {
    w.rotation.set(0, Math.PI / 2, 0);
    rig.wL.add(w);
    return;
  }
  // Klinge zeigt nach vorne
  w.rotation.set(Math.PI / 2, 0, 0);
  w.position.set(0, -0.02, 0.04);
  rig.wR.add(w);
}

export function setRigArmor(rig: Rig, head: string, chest: string, legs: string) {
  const key = `${head}|${chest}|${legs}`;
  if (rig.eqKey === key) return;
  rig.eqKey = key;
  rig.helm.clear();
  rig.chestArmor.clear();
  rig.legArmorL.clear();
  rig.legArmorR.clear();
  // Rüstung liegt als etwas größere Hülle über Kopf, Rumpf und Oberschenkeln – keine Spalten
  if (head && ITEMS[head]) {
    const t = ITEMS[head].tier;
    const c = TIER_COLORS[t];
    if (t === 0) {
      rig.helm.add(mesh({ s: 'sphere', w: 0.262, y: 0.3, z: -0.05, sy: 0.8, c: 0x9b7a4c }));
      rig.helm.add(mesh({ s: 'cyl', w: 0.258, h: 0.05, y: 0.25, z: -0.05, c: 0x6a4a2a }));
    } else {
      rig.helm.add(mesh({ s: 'sphere', w: 0.272, y: 0.28, z: -0.06, sy: 0.86, c }));
      rig.helm.add(mesh({ s: 'cyl', w: 0.27, h: 0.06, y: 0.2, z: -0.06, c: new THREE.Color(c).multiplyScalar(0.7).getHex() }));
      rig.helm.add(mesh({ s: 'box', w: 0.035, h: 0.13, d: 0.03, y: 0.2, z: 0.24, c, round: true }));
      if (t >= 3) rig.helm.add(mesh({ s: 'capsule', w: 0.035, h: 0.22, y: 0.52, z: -0.08, rx: 1.1, c: t >= 6 ? 0xff5a1a : 0xd8b040 }));
      if (t >= 5) for (const sx of [-1, 1]) rig.helm.add(mesh({ s: 'cone', w: 0.045, h: 0.24, x: sx * 0.25, y: 0.44, z: -0.04, rz: -sx * 0.7, c: 0xf0e8d8 }));
    }
  }
  if (chest && ITEMS[chest]) {
    const t = ITEMS[chest].tier;
    const c = TIER_COLORS[t];
    rig.chestArmor.add(mesh({ s: 'capsule', w: 0.256, h: 0.3, y: 0.44, sx: 1.2, sz: 0.8, c }));
    rig.chestArmor.add(mesh({ s: 'cyl', w: 0.25, h: 0.08, y: 0.13, sx: 1.18, sz: 0.82, c: new THREE.Color(c).multiplyScalar(0.7).getHex() }));
    rig.chestArmor.add(mesh({ s: 'cyl', w: 0.245, r2: 0.25, h: 0.22, y: 0.0, sx: 1.18, sz: 0.84, c })); // Schurz über dem Becken
    if (t >= 2) for (const sx of [-1, 1]) rig.chestArmor.add(mesh({ s: 'sphere', w: 0.135, x: sx * 0.33, y: 0.74, sy: 0.72, c }));
    if (t >= 5) rig.chestArmor.add(mesh({ s: 'octa', w: 0.07, y: 0.5, z: 0.21, c: 0xffffff }, mat(c, { emissive: c, ei: 0.8 })));
  }
  if (legs && ITEMS[legs]) {
    const c = TIER_COLORS[ITEMS[legs].tier];
    for (const g of [rig.legArmorL, rig.legArmorR]) {
      g.add(mesh({ s: 'capsule', w: 0.128, h: 0.22, y: -0.2, c }));
      g.add(mesh({ s: 'sphere', w: 0.11, y: -0.46, sz: 1.1, c }));
      g.add(mesh({ s: 'capsule', w: 0.104, h: 0.16, y: -0.62, c }));
    }
  }
}

/** Pose für Humanoide. t = Animationszeit seit Start, phase = Laufzyklus. */
export function poseRig(rig: Rig, anim: string, t: number, phase: number, weaponType: string) {
  const s = Math.sin(phase);
  const body = rig.body;
  body.rotation.set(0, 0, 0);
  body.position.y = 0.95;
  rig.root.rotation.x = 0;
  rig.head.rotation.set(0, 0, 0);
  rig.armL.rotation.set(0, 0, 0);
  rig.armR.rotation.set(0, 0, 0);
  rig.foreR.rotation.set(0, 0, 0);
  rig.legL.rotation.set(0, 0, 0);
  rig.legR.rotation.set(0, 0, 0);
  const moving = anim === 'walk' || anim === 'run' || anim === 'swim';
  if (moving) {
    const amp = anim === 'run' ? 0.9 : 0.6;
    rig.legL.rotation.x = s * amp;
    rig.legR.rotation.x = -s * amp;
    rig.armL.rotation.x = -s * amp * 0.8;
    rig.armR.rotation.x = s * amp * 0.8;
    body.position.y = 0.95 + Math.abs(Math.cos(phase)) * 0.06;
    if (anim === 'run') body.rotation.x = 0.15;
    if (anim === 'swim') {
      body.rotation.x = 0.9;
      rig.armL.rotation.x = -2.5 + s;
      rig.armR.rotation.x = -2.5 - s;
    }
  } else {
    body.position.y = 0.95 + Math.sin(phase * 0.3) * 0.015;
    rig.armL.rotation.z = 0.08;
    rig.armR.rotation.z = -0.08;
  }
  if (weaponType === 'bow' && !anim.startsWith('draw')) {
    rig.armL.rotation.x = -0.3;
  }
  const k = Math.min(1, t);
  if (anim.startsWith('atk')) {
    // leichte Angriffe: Ausholen -> Schwung
    const n = Number(anim.slice(3)) || 0;
    const w = Math.min(1, t * 3.2);
    const swing = w < 0.35 ? -w / 0.35 : -1 + ((w - 0.35) / 0.65) * 2.2;
    if (weaponType === 'spear' || weaponType === 'dagger') {
      rig.armR.rotation.x = -1.4 - (w < 0.35 ? -0.4 * (w / 0.35) : 0.5 * Math.min(1, (w - 0.35) * 3));
      rig.foreR.rotation.x = w < 0.35 ? -0.8 : -0.1;
      body.rotation.y = w < 0.35 ? -0.3 : 0.2;
    } else if (n % 2 === 0) {
      rig.armR.rotation.x = -1.2 + swing * -1.1;
      rig.armR.rotation.z = -0.4 - swing * 0.6;
      body.rotation.y = -swing * 0.45;
    } else {
      rig.armR.rotation.x = -1.3;
      rig.armR.rotation.z = 0.9 * swing;
      body.rotation.y = swing * 0.5;
    }
    rig.legL.rotation.x = 0.3;
    rig.legR.rotation.x = -0.3;
  } else if (anim === 'heavy') {
    const w = Math.min(1, t * 1.6);
    if (weaponType === 'greatsword') {
      body.rotation.y = w < 0.45 ? -w * 2 : -0.9 + (w - 0.45) * 14;
      rig.armR.rotation.x = -1.5;
      rig.armL.rotation.x = -1.3;
    } else {
      rig.armR.rotation.x = w < 0.5 ? -2.9 * (w / 0.5) : -2.9 + ((w - 0.5) / 0.5) * 3.4;
      rig.armL.rotation.x = rig.armR.rotation.x * 0.8;
      body.rotation.x = w < 0.5 ? -0.25 : 0.35;
    }
  } else if (anim === 'block') {
    rig.armR.rotation.x = -1.2;
    rig.armR.rotation.z = 0.7;
    rig.armL.rotation.x = -1.3;
    rig.armL.rotation.z = -0.5;
    rig.foreR.rotation.x = -0.6;
    body.rotation.x = 0.1;
  } else if (anim.startsWith('draw')) {
    rig.armL.rotation.x = -1.55;
    rig.armR.rotation.x = -1.5;
    rig.armR.rotation.y = -0.2;
    rig.foreR.rotation.x = -Math.min(1.4, t * 2.2);
  } else if (anim === 'cast' || anim === 'nova') {
    rig.armR.rotation.x = anim === 'nova' ? -3 : -1.7 + Math.sin(t * 20) * 0.1;
    rig.armL.rotation.x = anim === 'nova' ? -3 : -0.4;
  } else if (anim === 'dodge') {
    rig.root.rotation.x = Math.min(1, t / 0.55) * Math.PI * 2;
    body.position.y = 0.6;
    rig.legL.rotation.x = -1.2;
    rig.legR.rotation.x = -1.2;
    rig.armL.rotation.x = -1;
    rig.armR.rotation.x = -1;
  } else if (anim === 'jump') {
    rig.legL.rotation.x = -0.6;
    rig.legR.rotation.x = 0.3;
    rig.armL.rotation.x = -0.6;
    rig.armR.rotation.x = -0.6;
  } else if (anim === 'eat') {
    rig.armR.rotation.x = -2.3 + Math.sin(t * 18) * 0.2;
    rig.armR.rotation.z = 0.4;
  } else if (anim === 'hurt') {
    body.rotation.x = -0.35 * (1 - k);
  } else if (anim === 'downed') {
    rig.root.rotation.x = -Math.PI / 2 + 0.2;
    body.position.y = 0.3;
    rig.armL.rotation.x = -2.6 + s * 0.3;
    rig.armR.rotation.x = -2.6 - s * 0.3;
  } else if (anim === 'dead') {
    rig.root.rotation.x = -Math.PI / 2;
    body.position.y = 0.25;
  } else if (anim === 'grabbed') {
    rig.legL.rotation.x = Math.sin(t * 20) * 0.8;
    rig.legR.rotation.x = -Math.sin(t * 20) * 0.8;
    rig.armL.rotation.x = -2.8;
    rig.armR.rotation.x = -2.6;
  } else if (anim === 'harvest') {
    const w = Math.min(1, t * 2.5);
    rig.armR.rotation.x = w < 0.4 ? -2.6 * (w / 0.4) : -2.6 + ((w - 0.4) / 0.6) * 3;
  }
}

// =================== Ressourcen-Knoten ===================
export function nodeGeometry(type: string): { g: THREE.BufferGeometry; glow?: number; shadow: boolean } {
  return withSegCap(10, () => nodeGeometryFull(type));
}
function nodeGeometryFull(type: string): { g: THREE.BufferGeometry; glow?: number; shadow: boolean } {
  switch (type) {
    // Bäume: grobe Low-Poly-Kronen aus wenigen großen Facetten (detail 0 + Unregelmäßigkeit), kantige Stämme mit Astansätzen
    case 'tree_oak':
      return { shadow: true, g: build([
        { s: 'cyl', w: 0.5, r2: 0.3, h: 3.4, y: 1.7, c: 0x7a4e2c, seg: 6 },
        { s: 'cyl', w: 0.16, r2: 0.08, h: 1.3, x: 0.55, y: 2.9, c: 0x7a4e2c, seg: 5, rz: -0.8 },
        { s: 'cyl', w: 0.14, r2: 0.07, h: 1.1, x: -0.5, y: 3.2, z: 0.2, c: 0x7a4e2c, seg: 5, rz: 0.85 },
        { s: 'dodeca', w: 2.0, detail: 0, y: 4.6, sy: 0.85, c: 0x4fae2e, jitter: 0.3 },
        { s: 'dodeca', w: 1.45, detail: 0, x: 1.35, y: 4.0, z: 0.4, c: 0x5cbc36, jitter: 0.22 },
        { s: 'dodeca', w: 1.35, detail: 0, x: -1.25, y: 4.2, z: -0.5, c: 0x46a02a, jitter: 0.22 },
        { s: 'dodeca', w: 1.15, detail: 0, x: 0.2, y: 5.7, z: -0.2, c: 0x68c840, jitter: 0.18 },
      ]) };
    case 'tree_birch':
      // weißer Stamm mit schwarzen Kerben, goldgelbe Herbstkrone
      return { shadow: true, g: build([
        { s: 'cyl', w: 0.26, r2: 0.17, h: 4.4, y: 2.2, c: 0xece8de, seg: 6 },
        { s: 'box', w: 0.2, h: 0.07, d: 0.29, x: 0.05, y: 1.1, c: 0x2a2a2a, ry: 0.4 },
        { s: 'box', w: 0.18, h: 0.07, d: 0.27, x: -0.05, y: 2.0, c: 0x2a2a2a, ry: -0.6 },
        { s: 'box', w: 0.16, h: 0.06, d: 0.25, y: 3.0, c: 0x2a2a2a, ry: 1.1 },
        { s: 'cyl', w: 0.08, r2: 0.04, h: 1.0, x: 0.4, y: 3.8, c: 0xece8de, seg: 5, rz: -0.7 },
        { s: 'ico', w: 1.5, detail: 0, y: 5.2, sy: 1.25, c: 0xf0b02a, jitter: 0.25 },
        { s: 'ico', w: 1.05, detail: 0, x: 0.95, y: 4.4, z: 0.3, c: 0xf6c444, jitter: 0.18 },
        { s: 'ico', w: 0.95, detail: 0, x: -0.8, y: 4.6, z: -0.4, c: 0xe89a20, jitter: 0.16 },
      ]) };
    case 'tree_pine':
      return { shadow: true, g: build([
        { s: 'cyl', w: 0.34, r2: 0.22, h: 2.4, y: 1.2, c: 0x5a3a22, seg: 6 },
        { s: 'cone', w: 2.2, h: 2.4, y: 2.6, c: 0x2c7a44, seg: 7, jitter: 0.15 },
        { s: 'cone', w: 1.7, h: 2.2, y: 3.9, c: 0x338a4e, seg: 7, jitter: 0.12, ry: 0.4 },
        { s: 'cone', w: 1.15, h: 2.0, y: 5.1, c: 0x3c9a58, seg: 6, jitter: 0.1, ry: 0.9 },
      ]) };
    case 'cactus':
      return { shadow: true, g: build([{ s: 'cyl', w: 0.35, h: 2.6, y: 1.3, c: 0x4a8a3a, seg: 7 }, { s: 'cyl', w: 0.22, h: 0.9, x: 0.5, y: 1.5, c: 0x4a8a3a, seg: 6 }, { s: 'cyl', w: 0.2, h: 0.4, x: 0.35, y: 1.2, c: 0x4a8a3a, seg: 6, rz: 1.57 }, { s: 'cyl', w: 0.2, h: 0.8, x: -0.45, y: 1.9, c: 0x4a8a3a, seg: 6 }, { s: 'cyl', w: 0.18, h: 0.35, x: -0.3, y: 1.6, c: 0x4a8a3a, seg: 6, rz: 1.57 }, { s: 'ico', w: 0.16, y: 2.7, c: 0xe85a8a }]) };
    case 'palm': {
      const parts: P[] = [];
      for (let i = 0; i < 6; i++) parts.push({ s: 'cyl', w: 0.22 - i * 0.015, h: 0.85, x: i * i * 0.04, y: 0.42 + i * 0.8, c: i % 2 ? 0x8a6a40 : 0x7a5a34, seg: 6 });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        parts.push({ s: 'box', w: 0.5, h: 0.06, d: 2.2, x: 1.0 + Math.sin(a) * 1.0, y: 4.8, z: Math.cos(a) * 1.0, ry: a, rx: 0.35, c: 0x4a9a3a });
      }
      return { shadow: true, g: build(parts) };
    }
    case 'tree_dead':
      return { shadow: true, g: build([{ s: 'cyl', w: 0.4, r2: 0.22, h: 3.6, y: 1.8, c: 0x3a3028, seg: 5, rz: 0.08 }, { s: 'cyl', w: 0.12, r2: 0.05, h: 1.6, x: 0.6, y: 3, c: 0x3a3028, seg: 4, rz: -0.9 }, { s: 'cyl', w: 0.1, r2: 0.04, h: 1.4, x: -0.5, y: 2.5, c: 0x3a3028, seg: 4, rz: 0.9 }, { s: 'ico', w: 0.9, y: 3.9, c: 0x4a5a2a, jitter: 0.3, sy: 0.6 }, { s: 'box', w: 0.05, h: 0.9, d: 0.05, x: 0.9, y: 2.8, c: 0x5a7a3a }]) };
    case 'tree_ash':
      return { shadow: true, g: build([{ s: 'cyl', w: 0.36, r2: 0.18, h: 3.4, y: 1.7, c: 0x1e1a1a, seg: 5 }, { s: 'cyl', w: 0.1, r2: 0.04, h: 1.3, x: 0.5, y: 2.8, c: 0x1e1a1a, seg: 4, rz: -0.8 }, { s: 'cyl', w: 0.1, r2: 0.04, h: 1.2, x: -0.45, y: 3.1, c: 0x1e1a1a, seg: 4, rz: 0.8 }, { s: 'box', w: 0.12, h: 0.3, d: 0.12, y: 1.4, z: 0.33, c: 0xff6a1a }]) };
    case 'tree_crystal':
      return { shadow: true, glow: 0x6a3aa0, g: build([{ s: 'cyl', w: 0.32, r2: 0.2, h: 3.2, y: 1.6, c: 0x8a6ac0, seg: 5 }, { s: 'octa', w: 1.5, y: 4.2, sy: 1.6, c: 0xc6a8ff }, { s: 'octa', w: 0.7, x: 1.0, y: 3.4, sy: 1.5, c: 0x8fffd0 }, { s: 'octa', w: 0.6, x: -0.9, y: 3.7, sy: 1.5, c: 0xb090ff }]) };
    case 'rock':
      return { shadow: true, g: build([{ s: 'dodeca', w: 1.15, y: 0.5, sy: 0.72, c: 0xa8adb6, jitter: 0.1 }, { s: 'dodeca', w: 0.62, x: 0.85, y: 0.3, z: 0.35, c: 0x989ca6, jitter: 0.06 }]) };
    case 'cracked_wall':
      return { shadow: true, g: build([{ s: 'box', w: 6.4, h: 9, d: 1.2, y: 4.5, c: 0x6a6258 }, { s: 'box', w: 0.2, h: 5, d: 1.3, x: 0.4, y: 4, rz: 0.4, c: 0x2a2420 }, { s: 'box', w: 0.2, h: 3, d: 1.3, x: -0.8, y: 5, rz: -0.6, c: 0x2a2420 }]) };
    case 'bush_berry':
      return { shadow: false, g: build([{ s: 'sphere', w: 0.75, y: 0.5, c: 0x4caa38, jitter: 0.06 }, { s: 'ico', w: 0.1, x: 0.4, y: 0.7, z: 0.4, c: 0xc0283c }, { s: 'ico', w: 0.1, x: -0.3, y: 0.8, z: 0.45, c: 0xc0283c }, { s: 'ico', w: 0.1, x: 0.1, y: 1.05, z: 0.2, c: 0xc0283c }, { s: 'ico', w: 0.1, x: -0.45, y: 0.5, z: -0.3, c: 0xc0283c }]) };
    case 'mushroom':
      return { shadow: false, g: build([{ s: 'cyl', w: 0.08, h: 0.35, y: 0.17, c: 0xeeddcc }, { s: 'cone', w: 0.3, h: 0.2, y: 0.42, c: 0xb04a2a, seg: 7 }, { s: 'cyl', w: 0.06, h: 0.25, x: 0.3, y: 0.12, c: 0xeeddcc }, { s: 'cone', w: 0.2, h: 0.14, x: 0.3, y: 0.3, c: 0xb04a2a, seg: 7 }]) };
    case 'glow_mushroom':
      return { shadow: false, glow: 0x2affb0, g: build([{ s: 'cyl', w: 0.07, h: 0.4, y: 0.2, c: 0xccffee }, { s: 'cone', w: 0.28, h: 0.18, y: 0.48, c: 0x6affd0, seg: 7 }, { s: 'cyl', w: 0.05, h: 0.3, x: -0.25, y: 0.15, c: 0xccffee }, { s: 'cone', w: 0.18, h: 0.12, x: -0.25, y: 0.35, c: 0x6affd0, seg: 7 }]) };
    case 'grass':
      return { shadow: false, g: build([{ s: 'cone', w: 0.08, h: 0.9, y: 0.45, c: 0x7aae4a, seg: 3, rz: 0.2 }, { s: 'cone', w: 0.08, h: 1.0, x: 0.15, y: 0.5, c: 0x8abe5a, seg: 3, rz: -0.2 }, { s: 'cone', w: 0.08, h: 0.8, x: -0.1, y: 0.4, z: 0.12, c: 0x6a9e3a, seg: 3, rx: 0.2 }, { s: 'cone', w: 0.07, h: 0.85, x: 0.05, y: 0.42, z: -0.15, c: 0x7aae4a, seg: 3, rx: -0.25 }]) };
    case 'pepper':
      return { shadow: false, g: build([{ s: 'ico', w: 0.45, y: 0.4, c: 0x3a4a2a, jitter: 0.06 }, { s: 'cone', w: 0.06, h: 0.2, x: 0.25, y: 0.5, z: 0.25, c: 0xff3a10, seg: 4, rx: 3.14 }, { s: 'cone', w: 0.06, h: 0.2, x: -0.2, y: 0.6, z: 0.2, c: 0xff3a10, seg: 4, rx: 3.14 }]) };
    case 'flint_pile':
      return { shadow: false, g: build([{ s: 'dodeca', w: 0.25, y: 0.12, c: 0x5a5550 }, { s: 'dodeca', w: 0.2, x: 0.3, y: 0.1, z: 0.1, c: 0x7a7570 }, { s: 'tetra', w: 0.22, x: -0.2, y: 0.12, z: 0.2, c: 0x4a4540 }]) };
    case 'bones':
      return { shadow: false, g: build([{ s: 'box', w: 0.8, h: 0.1, d: 0.1, y: 0.05, ry: 0.4, c: 0xe8e0c8 }, { s: 'box', w: 0.6, h: 0.1, d: 0.1, y: 0.05, ry: -0.7, z: 0.2, c: 0xe8e0c8 }, { s: 'ico', w: 0.2, x: 0.4, y: 0.15, c: 0xe8e0c8 }]) };
  }
  // Erze: Fels + farbige Kristalle
  const ore: Record<string, [number, number]> = {
    ore_coal: [0x5a5a5e, 0x161616],
    ore_iron: [0x7d7570, 0xc07a4a],
    ore_frost: [0x9aa6b8, 0x9fe8ff],
    ore_amber: [0xb09060, 0xf0a830],
    ore_arcanite: [0x4a4a5a, 0xb070ff],
    ore_obsidian: [0x2a2228, 0xff5a1f],
    ore_fold: [0x5a6a7a, 0x8fffd0],
  };
  const [rc, cc] = ore[type] ?? [0x888888, 0xffffff];
  const glowy = type !== 'ore_coal' && type !== 'ore_iron';
  return {
    shadow: true,
    glow: glowy ? cc : undefined,
    g: build([
      { s: 'dodeca', w: 1.1, y: 0.55, sy: 0.8, c: rc, jitter: 0.1 },
      { s: 'octa', w: 0.32, x: 0.6, y: 1.0, z: 0.4, sy: 1.6, c: cc, rz: -0.4 },
      { s: 'octa', w: 0.26, x: -0.5, y: 1.1, z: 0.3, sy: 1.6, c: cc, rz: 0.5 },
      { s: 'octa', w: 0.22, x: 0.1, y: 1.3, z: -0.5, sy: 1.5, c: cc },
      { s: 'octa', w: 0.2, x: 0.7, y: 0.5, z: -0.3, sy: 1.4, c: cc, rz: -1 },
    ]),
  };
}

// =================== Gebäude ===================
/** Bauteile, für die ein Kenney-Modell besser aussieht; die eigene Form bestimmt Größe und Ausrichtung. */
const KENNEY_BUILD: Record<string, [string, Fit]> = {
  workbench: ['survival/workbench', 'uniform'],
  anvil: ['survival/workbench-anvil', 'uniform'],
  campfire: ['survival/campfire-pit', 'uniform'],
  bed: ['survival/bedroll', 'stretch'],
  wood_wall: ['survival/fence-fortified', 'stretch'],
  stone_wall: ['graveyard/stone-wall', 'stretch'],
  ballista: ['castle/siege-ballista', 'uniform'],
};
export function buildingModel(type: string): THREE.Object3D {
  const g = ownBuildingModel(type);
  const k = KENNEY_BUILD[type];
  if (!k) return g;
  const bb = new THREE.Box3().setFromObject(g);
  const sz = bb.getSize(new THREE.Vector3());
  const km = fitKenney(k[0], sz.x, sz.y, sz.z, k[1]);
  if (!km) return g;
  // leuchtende Teile (Flamme, Kugel) behalten, Rest ersetzen
  for (const c of [...g.children]) if (c.name !== 'flame' && c.name !== 'orb') g.remove(c);
  km.position.set((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2);
  g.add(km);
  return g;
}
function ownBuildingModel(type: string): THREE.Object3D {
  const g = new THREE.Group();
  const W = 0x8a5a2c;
  switch (type) {
    case 'workbench':
      g.add(vcMesh([{ s: 'box', w: 2, h: 0.15, d: 1, y: 0.9, c: 0x9b6a3c }, { s: 'box', w: 0.15, h: 0.9, d: 0.15, x: -0.85, y: 0.45, z: -0.4, c: W }, { s: 'box', w: 0.15, h: 0.9, d: 0.15, x: 0.85, y: 0.45, z: -0.4, c: W }, { s: 'box', w: 0.15, h: 0.9, d: 0.15, x: -0.85, y: 0.45, z: 0.4, c: W }, { s: 'box', w: 0.15, h: 0.9, d: 0.15, x: 0.85, y: 0.45, z: 0.4, c: W }, { s: 'box', w: 0.4, h: 0.1, d: 0.2, x: 0.4, y: 1.03, c: 0x888888 }, { s: 'box', w: 0.08, h: 0.06, d: 0.5, x: -0.4, y: 1.0, c: 0x6a4a2a }]));
      break;
    case 'campfire': {
      g.add(vcMesh([{ s: 'cyl', w: 0.12, h: 1.2, y: 0.12, rz: 1.57, c: 0x5a3a22 }, { s: 'cyl', w: 0.12, h: 1.2, y: 0.15, rz: 1.57, ry: 1.2, c: 0x5a3a22 }, { s: 'cyl', w: 0.12, h: 1.2, y: 0.18, rz: 1.57, ry: 2.4, c: 0x5a3a22 }]));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.add(mesh({ s: 'dodeca', w: 0.18, x: Math.cos(a) * 0.75, y: 0.1, z: Math.sin(a) * 0.75, c: 0x777777 }));
      }
      const fire = mesh({ s: 'cone', w: 0.35, h: 0.9, y: 0.6, c: 0xffaa33, seg: 5 }, mat(0xffaa33, { emissive: 0xff6a10, ei: 1.5 }));
      fire.name = 'flame';
      fire.castShadow = false;
      g.add(fire);
      break;
    }
    case 'torch': {
      g.add(mesh({ s: 'cyl', w: 0.06, h: 1.6, y: 0.8, c: 0x5a3a22, seg: 5 }));
      const f = mesh({ s: 'octa', w: 0.18, y: 1.75, sy: 1.6, c: 0xffaa33 }, mat(0xffaa33, { emissive: 0xff7a20, ei: 2 }));
      f.name = 'flame';
      f.castShadow = false;
      g.add(f);
      break;
    }
    case 'furnace': {
      g.add(vcMesh([{ s: 'box', w: 1.6, h: 1.6, d: 1.6, y: 0.8, c: 0x6a6a6a, jitter: 0.04 }, { s: 'cone', w: 0.9, h: 1, y: 2.0, c: 0x5a5a5a, seg: 4, ry: 0.78 }, { s: 'cyl', w: 0.2, h: 0.8, y: 2.7, c: 0x4a4a4a }]));
      const m = mesh({ s: 'box', w: 0.6, h: 0.5, d: 0.1, y: 0.6, z: 0.8, c: 0xff6a1a }, mat(0xff6a1a, { emissive: 0xff4a0a, ei: 1.4 }));
      m.name = 'flame';
      g.add(m);
      break;
    }
    case 'anvil':
      g.add(vcMesh([{ s: 'box', w: 0.5, h: 0.6, d: 0.5, y: 0.3, c: 0x5a3a22 }, { s: 'box', w: 0.4, h: 0.3, d: 0.3, y: 0.75, c: 0x505860 }, { s: 'box', w: 1.2, h: 0.3, d: 0.45, y: 1.0, c: 0x505860 }, { s: 'cone', w: 0.2, h: 0.5, x: 0.8, y: 1.0, rz: -1.57, c: 0x505860, seg: 4 }]));
      break;
    case 'arcane_table': {
      g.add(vcMesh([{ s: 'cyl', w: 0.9, h: 0.2, y: 0.9, c: 0x3a2a5a, seg: 6 }, { s: 'cyl', w: 0.2, r2: 0.4, h: 0.9, y: 0.45, c: 0x2a1a3a, seg: 6 }]));
      const orb = mesh({ s: 'octa', w: 0.3, y: 1.5, c: 0xb070ff }, mat(0xb070ff, { emissive: 0xb070ff, ei: 1.5 }));
      orb.name = 'orb';
      g.add(orb);
      break;
    }
    case 'wood_wall':
      g.add(vcMesh([{ s: 'box', w: 4, h: 2.6, d: 0.4, y: 1.3, c: W }, { s: 'box', w: 4.1, h: 0.2, d: 0.5, y: 2.2, c: 0x6a4a22 }, { s: 'box', w: 4.1, h: 0.2, d: 0.5, y: 0.6, c: 0x6a4a22 }, { s: 'cone', w: 0.2, h: 0.5, x: -1.5, y: 2.85, c: W, seg: 4 }, { s: 'cone', w: 0.2, h: 0.5, x: 0, y: 2.85, c: W, seg: 4 }, { s: 'cone', w: 0.2, h: 0.5, x: 1.5, y: 2.85, c: W, seg: 4 }]));
      break;
    case 'stone_wall':
      g.add(vcMesh([{ s: 'box', w: 4, h: 3, d: 0.6, y: 1.5, c: 0x8d8f94, jitter: 0.03 }, { s: 'box', w: 0.7, h: 0.5, d: 0.7, x: -1.6, y: 3.2, c: 0x7d7f84 }, { s: 'box', w: 0.7, h: 0.5, d: 0.7, x: 0, y: 3.2, c: 0x7d7f84 }, { s: 'box', w: 0.7, h: 0.5, d: 0.7, x: 1.6, y: 3.2, c: 0x7d7f84 }]));
      break;
    case 'spikes': {
      const parts: P[] = [{ s: 'box', w: 1.8, h: 0.1, d: 1.8, y: 0.05, c: 0x4a3a2a }];
      for (let i = 0; i < 9; i++) parts.push({ s: 'cone', w: 0.08, h: 0.6, x: ((i % 3) - 1) * 0.55, y: 0.35, z: (Math.floor(i / 3) - 1) * 0.55, c: 0xb0b0b0, seg: 4 });
      g.add(vcMesh(parts));
      break;
    }
    case 'ballista': {
      g.add(vcMesh([{ s: 'box', w: 1.2, h: 0.3, d: 1.2, y: 0.15, c: 0x5a3a22 }, { s: 'cyl', w: 0.15, h: 1.2, y: 0.8, c: 0x5a3a22 }]));
      const top = new THREE.Group();
      top.name = 'turret';
      top.position.y = 1.4;
      top.add(vcMesh([{ s: 'box', w: 0.3, h: 0.25, d: 1.8, c: 0x6a4a2a }, { s: 'box', w: 1.8, h: 0.12, d: 0.12, z: 0.5, c: 0x8a6a40 }, { s: 'cone', w: 0.07, h: 0.4, z: 1.0, rx: 1.57, c: 0xaaaaaa, seg: 4 }]));
      g.add(top);
      break;
    }
    case 'bed':
      g.add(vcMesh([{ s: 'box', w: 1.3, h: 0.4, d: 2.3, y: 0.2, c: 0x6a4a2a }, { s: 'box', w: 1.2, h: 0.15, d: 2.1, y: 0.48, c: 0xb04040 }, { s: 'box', w: 0.9, h: 0.15, d: 0.4, y: 0.6, z: -0.8, c: 0xeeeeee }]));
      break;
    default:
      g.add(mesh({ s: 'box', w: 1, h: 1, d: 1, y: 0.5, c: 0xff00ff }));
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function chestModel(rich: boolean): { root: THREE.Group; lid: THREE.Group } {
  const k = fitKenney('survival/chest', 1.25, 1.0, 0.9, 'uniform');
  const kl = k?.getObjectByName('lid');
  if (k && kl) {
    const root = new THREE.Group();
    root.add(k);
    // reiche Truhen leuchten golden, damit man sie vom Holzkistchen unterscheidet
    if (rich) k.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.material = goldChest(m.material as THREE.MeshToonMaterial);
    });
    return { root, lid: kl as THREE.Group };
  }
  const root = new THREE.Group();
  const c = rich ? 0xd8b040 : 0x8a5a2c;
  root.add(vcMesh([{ s: 'box', w: 1.2, h: 0.6, d: 0.8, y: 0.3, c: 0x6a4a22 }, { s: 'box', w: 1.25, h: 0.1, d: 0.85, y: 0.1, c }, { s: 'box', w: 1.25, h: 0.1, d: 0.85, y: 0.55, c }]));
  const lid = pivot(0, 0.62, -0.4);
  lid.add(vcMesh([{ s: 'box', w: 1.2, h: 0.3, d: 0.8, y: 0.1, z: 0.4, c: 0x7a5426 }, { s: 'box', w: 0.2, h: 0.2, d: 0.1, y: 0.0, z: 0.82, c }]));
  root.add(lid);
  return { root, lid };
}

// =================== Bauten der Welt (Hütte, Schrein) ===================
/** Blockhaus: Tür bei +z, Grundriss 7 × 6 m, Wände 3 m – passt zu den Kollisionsboxen in world.ts ('hut'). */
export function hutModel(snow: boolean): THREE.Object3D {
  const log = 0x7a5530;
  const log2 = 0x6a4828;
  const roof = snow ? 0xeef3f8 : 0x8a3e26;
  const stone = 0x8a8a82;
  const parts: P[] = [{ s: 'box', w: 7.6, h: 0.6, d: 6.6, y: 0.05, c: stone }];
  const R = 0.21;
  const logX = (x: number, y: number, z: number, len: number, c: number): P => ({ s: 'cyl', w: R, h: len, x, y, z, rz: Math.PI / 2, c, seg: 6 });
  const logZ = (x: number, y: number, z: number, len: number, c: number): P => ({ s: 'cyl', w: R, h: len, x, y, z, rx: Math.PI / 2, c, seg: 6 });
  for (let k = 0; k < 7; k++) {
    const y = 0.55 + k * 0.4;
    const c = k % 2 ? log : log2;
    parts.push(logX(0, y, -3, 7.4, c));
    // Seitenwände um eine halbe Stammhöhe versetzt -> verzahnte Ecken wie beim echten Blockhaus
    if (k < 6) parts.push(logZ(-3.3, y + 0.2, 0, 6.4, c), logZ(3.3, y + 0.2, 0, 6.4, c)); // oberste Reihe übernimmt der Giebel
    if (y < 2.4) parts.push(logX(-2.2, y, 3, 2.6, c), logX(2.2, y, 3, 2.6, c));
    else parts.push(logX(0, y, 3, 7.4, c));
  }
  // Eckpfosten und Türrahmen
  for (const [x, z] of [[-3.3, -3], [3.3, -3], [-3.3, 3], [3.3, 3]]) parts.push({ s: 'cyl', w: 0.26, h: 2.85, x, y: 1.52, z, c: log2, seg: 6 });
  parts.push({ s: 'box', w: 0.22, h: 2.3, d: 0.5, x: -0.95, y: 1.45, z: 3, c: log2 }, { s: 'box', w: 0.22, h: 2.3, d: 0.5, x: 0.95, y: 1.45, z: 3, c: log2 }, { s: 'box', w: 2.2, h: 0.26, d: 0.5, y: 2.6, z: 3, c: log2 });
  // Satteldach (First entlang x) mit Überstand; Giebel aus kürzer werdenden Stämmen
  const a = 0.6;
  const eaveY = 2.6; // so liegt die Dachunterseite bei z = ±3 bündig auf der obersten Wandreihe (keine Lücke)
  const half = 3.95;
  const ridgeY = eaveY + half * Math.tan(a);
  const L = half / Math.cos(a) + 0.2;
  for (const sgn of [1, -1]) parts.push({ s: 'box', w: 8.2, h: 0.22, d: L, y: eaveY + (half * Math.tan(a)) / 2 + 0.12, z: (sgn * half) / 2, rx: sgn * a, c: roof });
  parts.push({ s: 'cyl', w: 0.2, h: 8.3, y: ridgeY + 0.1, rz: Math.PI / 2, c: log2, seg: 6 });
  for (let y = 3.15; y < ridgeY - 0.25; y += 0.4) {
    const len = 2 * ((ridgeY - y) / Math.tan(a)) - 0.1;
    parts.push(logZ(-3.3, y, 0, len, log), logZ(3.3, y, 0, len, log));
  }
  // Schornstein aus Stein, steht im Dach
  parts.push({ s: 'box', w: 0.8, h: 3.2, d: 0.8, x: 2.1, y: 4.3, z: -1.4, c: 0x7a7670 }, { s: 'box', w: 1.0, h: 0.25, d: 1.0, x: 2.1, y: 5.95, z: -1.4, c: 0x6a6660 });
  return vcMesh(parts);
}

/** Sackschrein: Stufensockel, vier Säulen mit Feuerschalen – passt zu den Kollisionsboxen in world.ts ('shrine'). */
export function shrineModel(stone: number): THREE.Object3D {
  const g = new THREE.Group();
  const dark = new THREE.Color(stone).multiplyScalar(0.75).getHex();
  const parts: P[] = [
    { s: 'box', w: 9.4, h: 0.6, d: 9.4, y: 0.1, c: dark },
    { s: 'box', w: 7.2, h: 0.4, d: 7.2, y: 0.55, c: stone, round: true },
    { s: 'box', w: 5.2, h: 0.4, d: 5.2, y: 0.9, c: stone, round: true },
    // Podest für die Büste (Oberkante 1.9 m)
    { s: 'cyl', w: 1.45, r2: 1.2, h: 0.8, y: 1.5, c: dark, seg: 8 },
    { s: 'cyl', w: 1.4, h: 0.12, y: 1.86, c: stone, seg: 8 },
  ];
  const flames: P[] = [];
  for (const [x, z] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
    parts.push(
      { s: 'box', w: 1.0, h: 0.4, d: 1.0, x, y: 0.55, z, c: dark },
      { s: 'cyl', w: 0.34, r2: 0.3, h: 2.7, x, y: 2.1, z, c: stone, seg: 6 },
      { s: 'box', w: 0.9, h: 0.3, d: 0.9, x, y: 3.55, z, c: dark },
      { s: 'cyl', w: 0.3, r2: 0.5, h: 0.4, x, y: 3.88, z, c: 0x4a4440, seg: 7 },
    );
    flames.push({ s: 'cone', w: 0.32, h: 0.8, x, y: 4.35, z, c: 0xffa040, seg: 5 }, { s: 'cone', w: 0.18, h: 0.5, x: x + 0.05, y: 4.3, z: z - 0.04, c: 0xffe070, seg: 5 });
  }
  g.add(vcMesh(parts));
  g.add(new THREE.Mesh(build(flames), new THREE.MeshBasicMaterial({ vertexColors: true })));
  return g;
}

let goldMat: THREE.MeshToonMaterial | null = null;
function goldChest(m: THREE.MeshToonMaterial) {
  if (!goldMat) {
    goldMat = m.clone();
    goldMat.color.set(0xffd860);
    goldMat.emissive.set(0x6a4a00);
  }
  return goldMat;
}
