// Die Arena des Sackmeisters: das Innere des Urbeutels.
import { toon } from './style';
import * as THREE from 'three';
import { ARENA, ARENA_TILE, type World } from '../../shared/world';
import { build, colorize, VC_MAT } from './geo';

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();

export class ArenaView {
  group = new THREE.Group();
  tiles: THREE.InstancedMesh;
  fall = new Map<number, { t: number; vy: number; rx: number }>();
  pillars: { mesh: THREE.Group; k: number; fall: number }[] = [];
  wallMat: THREE.MeshToonMaterial;
  tearMat: THREE.MeshBasicMaterial;
  tears: THREE.Mesh;
  shaft: THREE.Mesh;
  shaftMat: THREE.MeshBasicMaterial;
  top: THREE.Light;
  rim: THREE.PointLight[] = [];
  motes: THREE.Points;
  neck: THREE.Mesh;
  state = new Set<string>();
  private closeK = 0;
  private tearK = 0;

  constructor(public world: World, scene: THREE.Scene) {
    this.group.position.set(ARENA.x, ARENA.y, ARENA.z);
    scene.add(this.group);
    // ---- Bodenplatten (gestepptes Leinen) ----
    const tg = build([{ s: 'box', w: ARENA_TILE - 0.12, h: 1.2, d: ARENA_TILE - 0.12, y: -0.6, c: 0xa88a5e, jitter: 0.02 }]);
    const tMat = toon({ vertexColors: true, roughness: 1 });
    this.tiles = new THREE.InstancedMesh(tg, tMat, world.arenaTiles.length);
    const col = new THREE.Color();
    world.arenaTiles.forEach((t, i) => {
      tmpM.makeTranslation(t.x - ARENA.x, 0, t.z - ARENA.z);
      this.tiles.setMatrixAt(i, tmpM);
      const base = t.ring === 0 ? 0xc8a878 : t.ring === 1 ? 0xb89868 : 0xa08060;
      col.set(base).multiplyScalar(0.9 + ((i * 7919) % 13) / 60);
      this.tiles.setColorAt(i, col);
    });
    this.tiles.receiveShadow = true;
    this.tiles.castShadow = false;
    this.group.add(this.tiles);
    // Nahtlinien auf dem Boden (Kreise)
    for (const r of [16, 28]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.15, r + 0.15, 64), new THREE.MeshBasicMaterial({ color: 0xf0e0b0, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      this.group.add(ring);
    }
    // ---- Sackwände ----
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = -30 + t * 130;
      // bauchig, oben zur Schnürung verengt
      const r = 62 + Math.sin(t * Math.PI * 0.85) * 22 - Math.pow(Math.max(0, t - 0.6) / 0.4, 1.6) * 74;
      prof.push(new THREE.Vector2(Math.max(5, r), y));
    }
    let wall: THREE.BufferGeometry = new THREE.LatheGeometry(prof, 48).toNonIndexed();
    const wp = wall.attributes.position;
    for (let i = 0; i < wp.count; i++) {
      const x = wp.getX(i);
      const y = wp.getY(i);
      const z = wp.getZ(i);
      const a = Math.atan2(z, x);
      const fold = 1 + Math.sin(a * 9 + y * 0.05) * 0.035 + Math.sin(a * 23 + y * 0.13) * 0.012;
      wp.setXYZ(i, x * fold, y, z * fold);
    }
    wall.deleteAttribute('uv');
    colorize(wall, 0x9a7a50, 0.12);
    // Nähte: senkrechte helle Streifen
    const cw = wall.attributes.color;
    for (let i = 0; i < wp.count; i += 3) {
      const a = Math.atan2(wp.getZ(i), wp.getX(i));
      const seam = Math.abs(Math.sin(a * 4)) < 0.05;
      const yy = wp.getY(i);
      for (let k = 0; k < 3; k++) {
        if (seam) cw.setXYZ(i + k, 0.92, 0.86, 0.7);
        else {
          const shade = 0.75 + Math.min(1, Math.max(0, (yy + 30) / 130)) * 0.35;
          cw.setXYZ(i + k, cw.getX(i + k) * shade, cw.getY(i + k) * shade, cw.getZ(i + k) * shade);
        }
      }
    }
    wall.computeVertexNormals();
    this.wallMat = toon({ vertexColors: true, side: THREE.BackSide, roughness: 1, emissive: 0x000000 });
    const wallMesh = new THREE.Mesh(wall, this.wallMat);
    wallMesh.receiveShadow = true;
    this.group.add(wallMesh);
    // Abgrund unter der Arena: dunkles Gewebe
    const abyss = new THREE.Mesh(new THREE.CircleGeometry(90, 32), new THREE.MeshBasicMaterial({ color: 0x1a0e08 }));
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -28;
    this.group.add(abyss);
    // Risse in der Wand (Phase 2) – leuchtende Rauten
    const tearG: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const r = 76;
      const g = new THREE.OctahedronGeometry(1, 0).toNonIndexed();
      g.scale(0.6, 7 + (i % 3) * 3, 0.6);
      g.rotateZ(((i * 37) % 10) / 20 - 0.25);
      g.rotateY(-a);
      g.translate(Math.cos(a) * r, 18 + (i % 4) * 6, Math.sin(a) * r);
      tearG.push(g);
    }
    this.tearMat = new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0 });
    this.tears = new THREE.Mesh(mergeList(tearG), this.tearMat);
    this.group.add(this.tears);
    // Schnürung oben + Lichtschacht
    const neck = new THREE.Mesh(new THREE.TorusGeometry(8, 2.2, 8, 24), toon({ color: 0xd6c08a, roughness: 0.9 }));
    neck.rotation.x = Math.PI / 2;
    neck.position.y = 96;
    this.neck = neck;
    this.group.add(neck);
    this.shaftMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(6, 22, 100, 24, 1, true), this.shaftMat);
    this.shaft.position.y = 48;
    this.group.add(this.shaft);
    const spot = new THREE.SpotLight(0xfff0d0, 900, 160, 0.5, 0.6, 1.4);
    spot.position.set(0, 95, 0);
    spot.target.position.set(0, 0, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    this.group.add(spot, spot.target);
    this.top = spot;
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffa050, 60, 70, 1.5);
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      l.position.set(Math.cos(a) * 36, 8, Math.sin(a) * 36);
      this.group.add(l);
      this.rim.push(l);
    }
    // Feuerschalen an den Lichtern
    for (const l of this.rim) {
      const bowl = new THREE.Mesh(build([{ s: 'cyl', w: 1.6, r2: 0.6, h: 0.8, y: 0, c: 0x3a3030, seg: 8 }, { s: 'cyl', w: 0.4, h: 6, y: -3.4, c: 0x2a2224, seg: 6 }]), VC_MAT);
      bowl.position.copy(l.position).setY(6.4);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
      fl.position.y = 1.1;
      fl.name = 'flame';
      bowl.add(fl);
      this.group.add(bowl);
    }
    // ---- Nahtpfeiler ----
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const g = new THREE.Group();
      g.position.set(Math.cos(a) * 33, 0, Math.sin(a) * 33);
      const m = new THREE.Mesh(
        build([
          { s: 'cyl', w: 1.8, h: 22, y: 11, c: 0x8a6a40, seg: 8, jitter: 0.05 },
          { s: 'cyl', w: 2.3, h: 1.2, y: 0.6, c: 0x6a5030, seg: 8 },
          ...Array.from({ length: 7 }, (_, i) => ({ s: 'box' as const, w: 3.8, h: 0.25, d: 0.5, y: 2.5 + i * 2.8, ry: i * 0.7, c: 0xf0e0b0 })),
        ]),
        VC_MAT,
      );
      m.castShadow = true;
      g.add(m);
      this.group.add(g);
      this.pillars.push({ mesh: g, k, fall: -1 });
    }
    // ---- Thron aus Säcken ----
    const throne = new THREE.Mesh(
      build([
        { s: 'box', w: 9, h: 3.2, d: 5, y: 1.6, c: 0x8a6a40, jitter: 0.2 },
        { s: 'box', w: 9, h: 9, d: 2, y: 4.5, z: -2.6, c: 0x7a5a36, jitter: 0.25 },
        { s: 'ico', w: 2.6, x: -4.6, y: 3.6, z: 0, c: 0x9a7a4a, detail: 1 },
        { s: 'ico', w: 2.6, x: 4.6, y: 3.6, z: 0, c: 0x9a7a4a, detail: 1 },
        { s: 'ico', w: 3.2, x: 0, y: 9.6, z: -2.6, c: 0xa88a5a, detail: 1 },
        { s: 'cone', w: 1.2, h: 1.8, x: 0, y: 12.6, z: -2.6, c: 0xd6c08a, seg: 6 },
      ]),
      VC_MAT,
    );
    throne.position.set(0, 0, -19.5);
    throne.castShadow = true;
    throne.receiveShadow = true;
    this.group.add(throne);
    // ---- schwebende Stofffusseln ----
    const n = 400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 60;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 60;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xfff0c8, size: 0.3, map: softDot(), alphaTest: 0.02, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.group.add(this.motes);
    this.applyState();
  }

  event(ev: string) {
    if (ev === 'reset') {
      this.state.clear();
      this.world.tileGone.clear();
      this.fall.clear();
      this.world.arenaTiles.forEach((t, i) => {
        tmpM.makeTranslation(t.x - ARENA.x, 0, t.z - ARENA.z);
        this.tiles.setMatrixAt(i, tmpM);
      });
      this.tiles.instanceMatrix.needsUpdate = true;
      for (const p of this.pillars) {
        p.fall = -1;
        p.mesh.rotation.set(0, 0, 0);
        p.mesh.position.y = 0;
        p.mesh.visible = true;
      }
    } else this.state.add(ev);
  }
  /** Setzt verlorene Kacheln / Pfeiler (z. B. beim Beitreten). */
  applyState() {
    for (const i of this.world.tileGone) {
      tmpS.setScalar(0);
      tmpM.makeScale(0, 0, 0);
      this.tiles.setMatrixAt(i, tmpM);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    for (const p of this.pillars) {
      if (this.world.dynOpen.has(`pillar_${p.k}`)) {
        p.mesh.visible = false;
      }
    }
  }
  dropTiles(ids: number[]) {
    for (const i of ids) this.fall.set(i, { t: 0, vy: 0, rx: (Math.random() - 0.5) * 2 });
  }
  pillarsFall() {
    for (const p of this.pillars) if (this.world.dynOpen.has(`pillar_${p.k}`) && p.fall < 0 && p.mesh.visible) p.fall = 0;
  }
  update(dt: number, time: number, phase: number, bossActive: boolean) {
    // Fallende Kacheln
    for (const [i, f] of this.fall) {
      f.t += dt;
      f.vy += 25 * dt;
      const t = this.world.arenaTiles[i];
      const shake = f.t < 0.8 ? Math.sin(f.t * 60) * 0.08 : 0;
      const y = f.t < 0.8 ? 0 : -(f.vy * (f.t - 0.8));
      tmpP.set(t.x - ARENA.x + shake, y, t.z - ARENA.z);
      tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.max(0, f.t - 0.8) * f.rx);
      tmpS.setScalar(f.t > 3 ? 0 : 1);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.tiles.setMatrixAt(i, tmpM);
      if (f.t > 3) this.fall.delete(i);
    }
    if (this.fall.size) this.tiles.instanceMatrix.needsUpdate = true;
    for (const p of this.pillars) {
      if (p.fall < 0) continue;
      p.fall += dt;
      p.mesh.rotation.z = Math.min(1.5, p.fall * p.fall * 1.2) * (p.k % 2 ? 1 : -1);
      p.mesh.position.y = -Math.max(0, p.fall - 1.2) * 12;
      if (p.fall > 4) {
        p.mesh.visible = false;
        p.fall = -1;
      }
    }
    // Atmosphäre je Phase
    const tearTarget = this.state.has('tear') ? 1 : 0;
    const closeTarget = this.state.has('close') ? 1 : 0;
    this.tearK += (tearTarget - this.tearK) * Math.min(1, dt * 0.8);
    this.closeK += (closeTarget - this.closeK) * Math.min(1, dt * 0.5);
    this.tearMat.opacity = this.tearK * (0.75 + Math.sin(time * 5) * 0.2);
    this.wallMat.emissive.setRGB(0.25 * this.tearK + 0.25 * this.closeK, 0.05 * this.tearK, 0.02);
    this.shaftMat.opacity = 0.12 * (1 - this.closeK) + 0.03;
    this.neck.scale.setScalar(1 - this.closeK * 0.7);
    (this.top as THREE.SpotLight).intensity = 900 * (1 - this.closeK * 0.75) + (bossActive ? 0 : 0);
    (this.top as THREE.SpotLight).color.setRGB(1, 0.94 - this.closeK * 0.5, 0.82 - this.closeK * 0.6);
    for (const [i, l] of this.rim.entries()) {
      l.color.setRGB(1, 0.6 - this.closeK * 0.45, 0.3 - this.closeK * 0.25);
      l.intensity = 60 + Math.sin(time * 9 + i * 2) * 8 + this.closeK * 60;
    }
    const mp = this.motes.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mp.count; i++) {
      let y = mp.getY(i) + dt * (0.6 + phase * 1.2) * (this.closeK > 0.5 ? -2 : 1);
      if (y > 60) y = 0;
      if (y < 0) y = 60;
      mp.setY(i, y);
    }
    mp.needsUpdate = true;
    (this.motes.material as THREE.PointsMaterial).color.setRGB(1, 0.94 - this.closeK * 0.6, 0.78 - this.closeK * 0.6);
  }
  get darkness() {
    return this.closeK;
  }
}

function mergeList(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // kleine Hilfe ohne zusätzlichen Import
  let count = 0;
  for (const g of gs) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  let o = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array as Float32Array, o);
    o += g.attributes.position.count * 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

let dotTex: THREE.Texture | null = null;
/** Weicher runder Punkt statt quadratischer Partikel. */
function softDot(): THREE.Texture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}
