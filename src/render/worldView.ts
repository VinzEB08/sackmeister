// Darstellung der Welt: Terrain, Wasser, Himmel, Vegetation (Instancing), Strukturen, Dungeons.
import { fitKenney, KenneyBatch } from './kenney';
import { noOutline } from './cel';
import { toon } from './style';
import { buildDungeonDecor, type DungeonDecor } from './dungeonDecor';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World, GRID, CELL, WORLD_HALF, BIOMES, BIOME, NODE_TYPES, DUNGEON_DEFS, type Part } from '../../shared/world';
import { Noise2D, Rng, smoothstep } from '../../shared/rng';
import { colorize, VC_MAT, build, type P } from './geo';
import { nodeGeometry, chestModel, buildingModel, weaponGeometry, hutModel, shrineModel } from './models';
/** Steinfarbe je Biom – wie in world.ts buildStructure */
const SHRINE_STONE: Record<number, number> = { 1: 0x9aa6b8, 2: 0xc8a870, 4: 0x3a3236, 5: 0x7a6a9a, 3: 0x5a6a5a, 0: 0x8a8a82 };
import { buildSackmeisterBust } from './sackmeister';
import type { BuildingEnt, DropEnt } from '../../shared/protocol';

const DUNGEON_Y_FALLBACK = -200;
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
const GRASS_R = 30;
const GRASS_STEP = 0.7;
const GRASS_MAX = 6000;
const fract = (v: number) => v - Math.floor(v);
const CHUNK_GEO = build([{ s: 'box', w: 0.28, h: 0.22, d: 0.22, c: 0xffffff }]);

export function lavaMaterial(base: THREE.MeshToonMaterial) {
  base.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       #ifdef USE_COLOR
       totalEmissiveRadiance += vColor.rgb * smoothstep(0.85, 0.95, vColor.r) * (1.0 - smoothstep(0.08, 0.2, vColor.b)) * step(vColor.g, 0.5) * 1.4;
       #endif`,
    );
  };
  return base;
}

export class WorldView {
  group = new THREE.Group();
  terrain!: THREE.Mesh;
  water!: THREE.Mesh;
  waterMat!: THREE.MeshStandardMaterial;
  nodeMeshes = new Map<number, THREE.InstancedMesh>();
  nodeRef: { mesh: THREE.InstancedMesh; idx: number }[] = [];
  shakes = new Map<number, number>();
  chests = new Map<number, { root: THREE.Group; lid: THREE.Group; open: boolean }>();
  dynParts = new Map<string, THREE.Mesh>();
  portals: { id: number; mesh: THREE.Group; kind: string }[] = [];
  buildings = new Map<number, THREE.Object3D>();
  drops = new Map<number, THREE.Object3D>();
  private falling: { m: THREE.Mesh; base: THREE.Quaternion; axis: THREE.Vector3; t: number; onLand?: () => void }[] = [];
  private flyers: { o: THREE.Object3D; vx: number; vy: number; vz: number; t: number; own: boolean }[] = [];
  gateKnots: THREE.Mesh[] = [];
  fireLights: THREE.PointLight[] = [];
  dungeonDecor!: DungeonDecor;
  private waterTime = { value: 0 };
  private grass!: THREE.InstancedMesh;
  private grassAt = { x: 1e9, z: 1e9 };

  constructor(public world: World, public scene: THREE.Scene) {
    scene.add(this.group);
    this.buildTerrain();
    this.buildWater();
    this.buildNodes();
    this.buildDecor();
    this.buildGrass();
    this.buildParts(world.parts, 'island');
    for (const d of world.dungeons) this.buildParts(d.parts, 'dungeon');
    this.dungeonDecor = buildDungeonDecor(world);
    this.group.add(this.dungeonDecor.group);
    this.buildChests();
    this.buildPortals();
    this.buildShrines();
    this.buildMisc();
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xff9a40, 0, 18, 1.6);
      this.fireLights.push(l);
      scene.add(l);
    }
  }

  // ---------------- Terrain ----------------
  private buildTerrain() {
    const w = this.world;
    const W = GRID + 1;
    const triCount = GRID * GRID * 2;
    const pos = null;
    const col = null;
    void triCount;
    const n = new Noise2D(w.seed ^ 0x99);
    let p = 0;
    const vx = (i: number) => -WORLD_HALF + i * CELL;
    const H = (i: number, j: number) => w.heights[j * W + i];
    const c = new THREE.Color();
    const rock = [0x7a7a72, 0x8a94a4, 0xb08a5a, 0x4a4a3a, 0x2a2224, 0x5a4a7a];
    const triColor = (ax: number, az: number, ah: number, bh: number, ch: number, idx: number) => {
      const h = (ah + bh + ch) / 3;
      const slope = Math.max(Math.abs(ah - bh), Math.abs(ah - ch), Math.abs(bh - ch)) / CELL;
      const wts = [0, 0, 0, 0, 0, 0];
      for (let b = 0; b < 6; b++) wts[b] = w.blend[idx * 6 + b];
      c.setRGB(0, 0, 0);
      const nn = n.noise(ax * 0.05, az * 0.05) * 0.5 + 0.5;
      for (let b = 0; b < 6; b++) {
        if (wts[b] < 0.01) continue;
        tmpC.set(BIOMES[b].ground).lerp(new THREE.Color(BIOMES[b].ground2), nn);
        if (b === BIOME.FOLD) {
          const stripe = Math.floor(h / 5) % 2;
          if (stripe) tmpC.lerp(new THREE.Color(0x4a8a7a), 0.35);
        }
        if (b === BIOME.FOREST && n.noise(ax * 0.13, az * 0.13) > 0.55) tmpC.lerp(new THREE.Color(0x8ac050), 0.4);
        c.r += tmpC.r * wts[b];
        c.g += tmpC.g * wts[b];
        c.b += tmpC.b * wts[b];
      }
      const dom = w.biomeGrid[idx];
      if (slope > 0.75) c.lerp(new THREE.Color(rock[dom]), smoothstep(0.75, 1.2, slope));
      if (dom === BIOME.SNOW && h > 18) c.lerp(new THREE.Color(0xf4f8fc), smoothstep(18, 30, h) * (slope > 1.2 ? 0.4 : 1));
      if (h < 1.4 && dom !== BIOME.SWAMP && dom !== BIOME.VOLCANO) c.lerp(new THREE.Color(0xe0cf98), smoothstep(1.4, 0.6, h));
      if (h < -0.3) c.lerp(new THREE.Color(dom === BIOME.SWAMP ? 0x2a3a1a : 0xb0a070), 0.7).multiplyScalar(Math.max(0.35, 1 + h * 0.05));
      if (w.lavaGrid[idx] === 1 && h < (w.volcano.lava + 0.5) && dom === BIOME.VOLCANO) c.set(0xff5a10);
      else if (w.lavaGrid[idx] === 1) c.set(0xff4a08);
      const v = 0.94 + (Math.sin(ax * 12.9898 + az * 78.233) * 0.5 + 0.5) * 0.1;
      if (w.lavaGrid[idx] !== 1) c.multiplyScalar(v);
      return c;
    };
    const m = lavaMaterial(toon({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    const CH = 28;
    void pos;
    void col;
    for (let cj = 0; cj < GRID / CH; cj++)
      for (let ci = 0; ci < GRID / CH; ci++) {
        // Gemeinsame Eckpunkte -> weiche Normalen und fließende Farbverläufe
        const V = CH + 1;
        const cpos = new Float32Array(V * V * 3);
        const ccol = new Float32Array(V * V * 3);
        for (let vj = 0; vj < V; vj++)
          for (let vi = 0; vi < V; vi++) {
            const i = ci * CH + vi;
            const j = cj * CH + vj;
            const k = (vj * V + vi) * 3;
            const h = H(i, j);
            cpos[k] = vx(i);
            cpos[k + 1] = h;
            cpos[k + 2] = vx(j);
            const col3 = triColor(vx(i), vx(j), h, H(Math.min(i + 1, GRID), j), H(i, Math.min(j + 1, GRID)), j * W + i);
            ccol[k] = col3.r;
            ccol[k + 1] = col3.g;
            ccol[k + 2] = col3.b;
          }
        const index: number[] = [];
        for (let vj = 0; vj < CH; vj++)
          for (let vi = 0; vi < CH; vi++) {
            const a0 = vj * V + vi;
            // gleiche Diagonale wie groundAt (a, c, b) / (b, c, d)
            index.push(a0, a0 + V, a0 + 1, a0 + 1, a0 + V, a0 + V + 1);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(ccol, 3));
        g.setIndex(index);
        const nrm = new Float32Array(V * V * 3);
        for (let vj = 0; vj < V; vj++)
          for (let vi = 0; vi < V; vi++) {
            const i = ci * CH + vi;
            const j = cj * CH + vj;
            const dx = H(Math.min(i + 1, GRID), j) - H(Math.max(i - 1, 0), j);
            const dz = H(i, Math.min(j + 1, GRID)) - H(i, Math.max(j - 1, 0));
            const n3 = new THREE.Vector3(-dx, 2 * CELL, -dz).normalize();
            const k = (vj * V + vi) * 3;
            nrm[k] = n3.x;
            nrm[k + 1] = n3.y;
            nrm[k + 2] = n3.z;
          }
        g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, m);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        this.group.add(mesh);
        this.addToChunk(mesh, vx(ci * CH) + (CH * CELL) / 2, vx(cj * CH) + (CH * CELL) / 2);
        if (!this.terrain) this.terrain = mesh;
      }
  }

  // ---------------- Chunks für Distanz-Culling ----------------
  chunks: { x: number; z: number; objs: THREE.Object3D[] }[] = [];
  cullDist = 420;
  private addToChunk(o: THREE.Object3D, x: number, z: number) {
    let c = this.chunks.find((c) => Math.abs(c.x - x) < 1 && Math.abs(c.z - z) < 1);
    if (!c) {
      c = { x, z, objs: [] };
      this.chunks.push(c);
    }
    c.objs.push(o);
  }
  private static chunkKey(x: number, z: number, size: number) {
    const cx = Math.floor((x + WORLD_HALF) / size);
    const cz = Math.floor((z + WORLD_HALF) / size);
    return { cx, cz, x: -WORLD_HALF + (cx + 0.5) * size, z: -WORLD_HALF + (cz + 0.5) * size };
  }

  // ---------------- Wasser ----------------
  private buildWater() {
    const g = new THREE.PlaneGeometry(1600, 1600, 100, 100);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x2a7ab0, transparent: true, opacity: 0.78, roughness: 0.25, metalness: 0.1 });
    const time = this.waterTime;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         transformed.y += sin(wp.x * 0.15 + uTime * 1.3) * 0.25 + cos(wp.z * 0.12 + uTime * 1.1) * 0.25;`,
      );
    };
    this.waterMat = m;
    this.water = new THREE.Mesh(g, m);
    this.water.position.y = -0.15;
    this.water.receiveShadow = true;
    this.group.add(this.water);
  }

  // ---------------- Ressourcen ----------------
  private buildNodes() {
    const w = this.world;
    const byType = new Map<number, number[]>();
    w.nodes.forEach((n, i) => {
      if (!byType.has(n.t)) byType.set(n.t, []);
      byType.get(n.t)!.push(i);
    });
    const tint: Record<number, number> = { [BIOME.SNOW]: 0xc8d8ee, [BIOME.DESERT]: 0xe8c890, [BIOME.VOLCANO]: 0x6a5a5a, [BIOME.FOLD]: 0xb0a0e0, [BIOME.SWAMP]: 0x8a9a7a };
    this.nodeRef = new Array(w.nodes.length);
    const SZ = 140;
    for (const [t, ids] of byType) {
      const type = NODE_TYPES[t].id;
      const ng = nodeGeometry(type);
      const material = ng.glow !== undefined ? toon({ vertexColors: true, roughness: 0.6, emissive: ng.glow, emissiveIntensity: 0.25 }) : VC_MAT;
      // nach Chunk gruppieren
      const groups = new Map<string, { ids: number[]; x: number; z: number }>();
      for (const id of ids) {
        const n = w.nodes[id];
        const k = n.y < -100 || Math.abs(n.x) > WORLD_HALF ? { cx: 999, cz: 999, x: n.x, z: n.z } : WorldView.chunkKey(n.x, n.z, SZ);
        const key = k.cx === 999 ? `far${Math.round(n.x / 200)}_${Math.round(n.z / 200)}` : `${k.cx},${k.cz}`;
        let gr = groups.get(key);
        if (!gr) groups.set(key, (gr = { ids: [], x: k.x, z: k.z }));
        gr.ids.push(id);
      }
      for (const gr of groups.values()) {
        const im = new THREE.InstancedMesh(ng.g, material, gr.ids.length);
        im.castShadow = ng.shadow;
        im.receiveShadow = true;
        gr.ids.forEach((id, k) => {
          const n = w.nodes[id];
          this.nodeRef[id] = { mesh: im, idx: k };
          this.setNodeMatrix(id, w.nodeDead.has(id) ? 0 : 1, 0);
          const tc = (type === 'rock' || type === 'tree_pine' || type.startsWith('ore_')) && tint[n.biome] ? tint[n.biome] : 0xffffff;
          im.setColorAt(k, tmpC.set(tc));
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        this.nodeMeshes.set(t, im);
        this.group.add(im);
        this.addToChunk(im, gr.x, gr.z);
      }
    }
  }
  setNodeMatrix(id: number, scale: number, shake: number) {
    const n = this.world.nodes[id];
    const ref = this.nodeRef[id];
    if (!ref) return;
    const wall = NODE_TYPES[n.t].wall;
    tmpE.set(shake * 0.06, n.r, shake * 0.06);
    tmpQ.setFromEuler(tmpE);
    tmpS.setScalar(wall ? scale : n.s * scale);
    tmpP.set(n.x, n.y, n.z);
    tmpM.compose(tmpP, tmpQ, tmpS);
    ref.mesh.setMatrixAt(ref.idx, tmpM);
    ref.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Baum kippt vom Spieler weg (Kopie des Instanz-Meshes), Steine verschwinden sofort. */
  nodeDead(id: number, fromX?: number, fromZ?: number, onLand?: () => void) {
    const n = this.world.nodes[id];
    const ref = this.nodeRef[id];
    if (ref && fromX !== undefined && fromZ !== undefined && NODE_TYPES[n.t].id.startsWith('tree')) {
      const mat = (ref.mesh.material as THREE.MeshToonMaterial).clone();
      ref.mesh.getColorAt(ref.idx, mat.color);
      const m = new THREE.Mesh(ref.mesh.geometry, mat);
      ref.mesh.getMatrixAt(ref.idx, tmpM);
      tmpM.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = true;
      const dx = n.x - fromX, dz = n.z - fromZ, l = Math.hypot(dx, dz) || 1;
      this.group.add(m);
      this.falling.push({ m, base: m.quaternion.clone(), axis: new THREE.Vector3(dz / l, 0, -dx / l), t: 0, onLand });
    }
    this.setNodeMatrix(id, 0, 0);
  }
  /** Kleiner Brocken, der aus (x,y,z) hochspringt und dann zum Spieler fliegt. */
  flyChunk(x: number, y: number, z: number, color: number) {
    const m = new THREE.Mesh(CHUNK_GEO, VC_MAT.clone());
    (m.material as THREE.MeshToonMaterial).color.set(color);
    m.position.set(x, y, z);
    this.group.add(m);
    const a = Math.random() * Math.PI * 2;
    this.flyers.push({ o: m, vx: Math.cos(a) * 3, vy: 6 + Math.random() * 3, vz: Math.sin(a) * 3, t: 0, own: true });
  }
  /** Aufgesammelter Drop fliegt zum Spieler statt zu verschwinden. */
  flyDrop(id: number) {
    const o = this.drops.get(id);
    if (!o) return;
    this.drops.delete(id);
    this.flyers.push({ o, vx: 0, vy: 4, vz: 0, t: 0, own: false });
  }
  nodeBack(id: number) {
    this.setNodeMatrix(id, 1, 0);
  }
  shakeNode(id: number) {
    this.shakes.set(id, 0.3);
  }

  // ---------------- Hohes Gras ----------------
  /** Dichter Teppich aus spitzen Grasbüscheln, der mit dem Spieler mitwandert (nur Grünwald/Sumpf). */
  private buildGrass() {
    // 5 Halme je Büschel, jeder eine dreiseitige Spitze ohne Boden (3 Dreiecke), unten dunkel, oben hell
    const pos: number[] = [];
    const col: number[] = [];
    const base = new THREE.Color(0x3a8a22);
    const tip = new THREE.Color(0x9ee35a);
    const blades = [[0, 0, 0.8, 0.12, 0.05], [0.12, 0.03, 0.62, -0.2, 0.1], [-0.05, 0.12, 0.7, 0.05, -0.18], [-0.1, -0.08, 0.55, -0.15, -0.1], [0.06, -0.11, 0.66, 0.18, -0.06]];
    for (const [bx, bz, h, lx, lz] of blades) {
      const r = 0.085;
      const ring = [0, 1, 2].map((k) => [bx + Math.cos(k * 2.094) * r, bz + Math.sin(k * 2.094) * r]);
      for (let k = 0; k < 3; k++) {
        const a = ring[k], b = ring[(k + 1) % 3];
        pos.push(a[0], 0, a[1], bx + lx, h, bz + lz, b[0], 0, b[1]);
        col.push(base.r, base.g, base.b, tip.r, tip.g, tip.b, base.r, base.g, base.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = VC_MAT.clone();
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.waterTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
         float ph = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.25;
         transformed.xz += vec2(sin(uTime * 1.8 + ph), cos(uTime * 1.3 + ph)) * 0.07 * transformed.y;
         #endif`,
      );
    };
    noOutline(m); // Halme ohne Cel-Umriss, sonst flimmert die Wiese schwarz
    this.grass = new THREE.InstancedMesh(g, m, GRASS_MAX);
    this.grass.count = 0;
    this.grass.frustumCulled = false; // Instanzen liegen rund um den Spieler, Bounding-Sphere wäre ständig veraltet
    this.grass.receiveShadow = true;
    this.group.add(this.grass);
  }
  private placeGrass(cx: number, cz: number) {
    const w = this.world;
    const S = GRASS_STEP;
    let n = 0;
    for (let iz = Math.floor((cz - GRASS_R) / S); iz <= (cz + GRASS_R) / S && n < GRASS_MAX; iz++)
      for (let ix = Math.floor((cx - GRASS_R) / S); ix <= (cx + GRASS_R) / S && n < GRASS_MAX; ix++) {
        // fester Zufall pro Zelle: Gras flimmert beim Mitwandern nicht
        const h1 = fract(Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453);
        const h2 = fract(Math.sin(ix * 269.5 + iz * 183.3) * 43758.5453);
        const x = (ix + h1) * S;
        const z = (iz + h2) * S;
        if ((x - cx) ** 2 + (z - cz) ** 2 > GRASS_R * GRASS_R) continue;
        const b = w.biomeAt(x, z);
        if (b !== BIOME.FOREST && b !== BIOME.SWAMP) continue;
        if (w.zoneAt(x, z).kind !== 'island') continue;
        const y = w.groundAt(x, z);
        if (y < 0.6 || w.pointBlocked(x, z, 0.3) || w.slopeAt(x, z) > 0.9) continue;
        let nearBuild = false;
        for (const bm of this.buildings.values()) if (Math.abs(bm.position.x - x) < 2.2 && Math.abs(bm.position.z - z) < 2.2) nearBuild = true;
        if (nearBuild) continue;
        tmpE.set(0, h1 * 6.28, 0);
        tmpQ.setFromEuler(tmpE);
        tmpS.setScalar(0.75 + h2 * 0.55);
        tmpP.set(x, y - 0.05, z);
        tmpM.compose(tmpP, tmpQ, tmpS);
        this.grass.setMatrixAt(n, tmpM);
        this.grass.setColorAt(n, tmpC.setRGB(0.82 + h2 * 0.18, 0.95 + h1 * 0.12, 0.82 + h1 * 0.15));
        n++;
      }
    this.grass.count = n;
    this.grass.instanceMatrix.needsUpdate = true;
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
    this.grassAt.x = cx;
    this.grassAt.z = cz;
  }

  // ---------------- Deko-Vegetation ----------------
  private buildDecor() {
    const w = this.world;
    const rng = new Rng(w.seed ^ 0xdec0);
    const kinds: { g: THREE.BufferGeometry; biomes: number[]; density: number }[] = [
      { g: build([{ s: 'cone', w: 0.06, h: 0.5, y: 0.25, c: 0x6aa040, seg: 3, rz: 0.2 }, { s: 'cone', w: 0.06, h: 0.6, x: 0.1, y: 0.3, c: 0x7ab04a, seg: 3, rz: -0.2 }, { s: 'cone', w: 0.06, h: 0.45, x: -0.08, y: 0.22, z: 0.1, c: 0x5a9036, seg: 3 }]), biomes: [BIOME.FOREST, BIOME.SWAMP], density: 1 },
      { g: build([{ s: 'cyl', w: 0.02, h: 0.4, y: 0.2, c: 0x4a8a2a, seg: 3 }, { s: 'ico', w: 0.09, y: 0.42, c: 0xf0e040 }]), biomes: [BIOME.FOREST], density: 0.25 },
      { g: build([{ s: 'cyl', w: 0.02, h: 0.4, y: 0.2, c: 0x4a8a2a, seg: 3 }, { s: 'ico', w: 0.09, y: 0.42, c: 0xe04a6a }]), biomes: [BIOME.FOREST], density: 0.2 },
      { g: build([{ s: 'cyl', w: 0.03, h: 1.4, y: 0.7, c: 0x6a7a3a, seg: 3 }, { s: 'cyl', w: 0.05, h: 0.3, y: 1.3, c: 0x5a3a22, seg: 4 }, { s: 'cyl', w: 0.03, h: 1.1, x: 0.15, y: 0.55, c: 0x6a7a3a, seg: 3 }]), biomes: [BIOME.SWAMP], density: 0.6 },
      { g: build([{ s: 'dodeca', w: 0.25, y: 0.1, c: 0xdfe6ee }]), biomes: [BIOME.SNOW], density: 0.4 },
      { g: build([{ s: 'cyl', w: 0.02, h: 0.5, y: 0.25, c: 0x9a7a4a, seg: 3, rz: 0.5 }, { s: 'cyl', w: 0.02, h: 0.4, y: 0.2, c: 0x9a7a4a, seg: 3, rz: -0.6 }]), biomes: [BIOME.DESERT], density: 0.35 },
      { g: build([{ s: 'dodeca', w: 0.18, y: 0.08, c: 0x3a2e2a }, { s: 'octa', w: 0.06, x: 0.15, y: 0.08, c: 0xff6a1a }]), biomes: [BIOME.VOLCANO], density: 0.35 },
      { g: build([{ s: 'octa', w: 0.15, y: 0.25, sy: 2, c: 0x9fffe0 }, { s: 'octa', w: 0.1, x: 0.15, y: 0.15, sy: 2, c: 0xc6a8ff }]), biomes: [BIOME.FOLD], density: 0.4 },
    ];
    const per: { m: THREE.Matrix4; k: number }[] = [];
    for (let i = 0; i < 26000; i++) {
      const x = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
      const z = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
      const h = w.rawHeight(x, z);
      if (h < 0.6 || w.isLava(x, z) || w.slopeAt(x, z) > 0.9) continue;
      const b = w.biomeAt(x, z);
      const opts = kinds.map((k, ki) => ({ k: ki, ok: k.biomes.includes(b) })).filter((o) => o.ok);
      if (!opts.length) continue;
      const pick = opts[Math.floor(rng.next() * opts.length)].k;
      if (rng.next() > kinds[pick].density) continue;
      tmpE.set(0, rng.next() * 6.28, 0);
      tmpQ.setFromEuler(tmpE);
      const s = rng.range(0.7, 1.5);
      tmpS.set(s, s, s);
      tmpP.set(x, h - 0.05, z);
      per.push({ m: new THREE.Matrix4().compose(tmpP, tmpQ, tmpS), k: pick });
    }
    const SZ = 140;
    kinds.forEach((k, ki) => {
      const groups = new Map<string, { list: THREE.Matrix4[]; x: number; z: number }>();
      for (const p of per) {
        if (p.k !== ki) continue;
        tmpP.setFromMatrixPosition(p.m);
        const c = WorldView.chunkKey(tmpP.x, tmpP.z, SZ);
        const key = `${c.cx},${c.cz}`;
        let gr = groups.get(key);
        if (!gr) groups.set(key, (gr = { list: [], x: c.x, z: c.z }));
        gr.list.push(p.m);
      }
      for (const gr of groups.values()) {
        const im = new THREE.InstancedMesh(k.g, VC_MAT, gr.list.length);
        gr.list.forEach((m, i) => im.setMatrixAt(i, m));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.userData.decor = true;
        this.group.add(im);
        this.addToChunk(im, gr.x, gr.z);
      }
    });
  }

  // ---------------- Strukturen ----------------
  private partGeometry(p: Part): THREE.BufferGeometry {
    let g: THREE.BufferGeometry;
    switch (p.shape) {
      case 'cyl':
        g = new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 10);
        break;
      case 'cone':
        g = new THREE.ConeGeometry(p.w / 2, p.h, 6);
        break;
      case 'sphere':
        g = new THREE.IcosahedronGeometry(p.w / 2, 0);
        g.scale(1, p.h / p.w, p.d / p.w);
        break;
      default:
        g = new THREE.BoxGeometry(p.w, p.h, p.d);
    }
    g = g.toNonIndexed();
    g.deleteAttribute('uv');
    if (p.rx) g.rotateX(p.rx);
    if (p.rz) g.rotateZ(p.rz);
    if (p.ry) g.rotateY(p.ry);
    g.translate(p.x, p.y, p.z);
    colorize(g, p.c, 0.06);
    g.computeVertexNormals();
    return g;
  }
  private buildParts(parts: Part[], _kind: string) {
    const normal: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];
    const batch = new KenneyBatch();
    for (const p of parts) {
      const km = p.model && !p.dyn ? fitKenney(p.model, p.w, p.h, p.d, p.fit) : null;
      if (km) {
        km.position.set(p.x, p.y - p.h / 2, p.z);
        km.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
        batch.add(km);
        continue;
      }
      const g = this.partGeometry(p);
      if (p.dyn) {
        const m = new THREE.Mesh(g, toon({ color: p.c, emissive: p.c, emissiveIntensity: 0.8, transparent: true, opacity: 0.8 }));
        this.dynParts.set(p.dyn, m);
        m.visible = !this.world.dynOpen.has(p.dyn);
        this.group.add(m);
        continue;
      }
      (p.emissive ? glow : normal).push(g);
    }
    if (normal.length) {
      const m = new THREE.Mesh(mergeGeometries(normal)!, VC_MAT);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    if (glow.length) {
      const m = new THREE.Mesh(mergeGeometries(glow)!, new THREE.MeshBasicMaterial({ vertexColors: true }));
      this.group.add(m);
    }
    for (const m of batch.build()) this.group.add(m);
  }
  setDyn(key: string, open: boolean) {
    const m = this.dynParts.get(key);
    if (m) m.visible = !open;
  }

  private buildChests() {
    for (const c of this.world.chests) {
      const { root, lid } = chestModel(c.rich);
      root.position.set(c.x, c.y, c.z);
      root.rotation.y = (c.id * 1.7) % 6.28;
      this.group.add(root);
      this.chests.set(c.id, { root, lid, open: false });
    }
  }
  openChest(id: number) {
    const c = this.chests.get(id);
    if (!c) return;
    c.open = true;
    c.lid.rotation.x = -1.9;
  }

  private buildPortals() {
    for (const p of this.world.portals) {
      const g = new THREE.Group();
      g.position.set(p.x, p.y + 1.6, p.z);
      let color = 0x6ad8ff;
      if (p.kind === 'dungeon') color = DUNGEON_DEFS[p.dungeon!].accent;
      if (p.kind === 'gate') color = 0xb070ff;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(p.kind === 'gate' ? 4.5 : 1.8, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(p.kind === 'gate' ? 4.6 : 1.9, 0.12, 6, 32), new THREE.MeshBasicMaterial({ color }));
      if (p.kind === 'gate') g.position.y += 5;
      g.add(disc, ring);
      // ausrichten: Scheibe zur nächsten offenen Seite
      g.rotation.y = this.portalYaw(p.x, p.z);
      this.group.add(g);
      this.portals.push({ id: p.id, mesh: g, kind: p.kind });
    }
    // Knoten-Sockel am Sacktor
    const gate = this.world.gate;
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(new THREE.TorusKnotGeometry(0.4, 0.15, 32, 5), toon({ color: 0xd6c08a, emissive: 0xd6f5ff, emissiveIntensity: 0.6 }));
      m.visible = false;
      this.gateKnots.push(m);
      this.group.add(m);
      void gate;
    }
  }
  private portalYaw(x: number, z: number): number {
    // Dungeon-/Tor-Strukturen: Ausrichtung anhand des nächsten Strukturbaus (Teile liegen relativ zur Rotation)
    const s = this.world.structures.find((st) => Math.hypot(st.x - x, st.z - z) < 2);
    if (!s) return 0;
    // Das Tor ist entlang lokaler X-Achse gebaut -> Scheibe in lokaler XY-Ebene; Rotation steckt in den Teilen.
    const wall = this.world.parts.find((p) => Math.hypot(p.x - x, p.z - z) < 6 && p.ry !== undefined && p.h > 6);
    return wall?.ry ?? 0;
  }
  setGateKnots(list: string[]) {
    const g = this.world.gate;
    const wall = this.world.parts.find((p) => Math.hypot(p.x - g.x, p.z - g.z) < 8 && p.h > 10);
    const rot = wall?.ry ?? 0;
    const order = ['knot_bark', 'knot_bog', 'knot_frost', 'knot_sand'];
    order.forEach((k, i) => {
      const lx = -6 + i * 4;
      const lz = 6;
      const x = g.x + lx * Math.cos(rot) - lz * Math.sin(rot);
      const z = g.z + lx * Math.sin(rot) + lz * Math.cos(rot);
      const m = this.gateKnots[i];
      m.position.set(x, g.y + 2.4, z);
      m.visible = list.includes(k);
    });
    const portal = this.portals.find((p) => p.kind === 'gate');
    if (portal) portal.mesh.visible = list.length >= 4;
  }

  private buildShrines() {
    const statue = buildSackmeisterBust(true);
    for (const s of this.world.structures) {
      if (s.kind === 'hut' || s.kind === 'shrine') {
        const m = s.kind === 'hut' ? hutModel(s.biome === BIOME.SNOW) : shrineModel(SHRINE_STONE[s.biome] ?? 0x8a8a82);
        m.position.set(s.x, s.y, s.z);
        m.rotation.y = -(s.rot ?? 0); // world.ts dreht lokale Punkte mit (cos, sin) in der x/z-Ebene = -rot um die y-Achse
        m.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        this.group.add(m);
      }
      if (s.kind !== 'shrine') continue;
      const st = statue.clone();
      st.position.set(s.x, s.y + 0.3, s.z); // Unterkante der Büste liegt 2.8 m über dem Ursprung -> sitzt auf dem Podest (1.9 m)
      st.scale.setScalar(0.55);
      st.rotation.y = Math.atan2(this.world.spawn.x - s.x, this.world.spawn.z - s.z);
      st.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.group.add(st);
    }
  }


  // ---------------- Runensteine, Fallen, Zonen ----------------
  loreMeshes = new Map<number, THREE.Mesh>();
  private buildMisc() {
    const w = this.world;
    const stoneG = build([
      { s: 'box', w: 1.1, h: 2.2, d: 0.5, y: 1.1, c: 0x6a6a72, jitter: 0.06 },
      { s: 'box', w: 1.3, h: 0.3, d: 0.7, y: 0.15, c: 0x55555c },
    ]);
    const glowM = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
    for (const l of w.lores) {
      const m = new THREE.Mesh(stoneG, VC_MAT);
      m.position.set(l.x, l.y, l.z);
      m.rotation.y = (l.id * 2.3) % 6.28;
      m.castShadow = true;
      const rune = new THREE.Mesh(new THREE.TorusKnotGeometry(0.22, 0.05, 24, 4), glowM);
      rune.position.set(0, 1.4, 0.27);
      m.add(rune);
      this.group.add(m);
      this.loreMeshes.set(l.id, m);
    }
    const spikeG = build([
      { s: 'box', w: 3.2, h: 0.1, d: 3.2, y: 0.05, c: 0x4a4440 },
      ...[-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ s: 'cone' as const, w: 0.15, h: 0.3, x: i * 0.9, z: j * 0.9, y: 0.15, c: 0x9a9a9a, seg: 4 }))),
    ]);
    const nozzleG = build([{ s: 'box', w: 1, h: 1.6, d: 1, y: 0.8, c: 0x3a3030 }, { s: 'cyl', w: 0.25, h: 0.6, y: 1.1, z: 0.6, rx: Math.PI / 2, c: 0x222222, seg: 6 }]);
    const rootG = build([{ s: 'cyl', w: 2.8, h: 0.08, y: 0.04, c: 0x3a2a18, seg: 10 }, { s: 'cone', w: 0.15, h: 0.6, x: 0.8, y: 0.3, c: 0x5a3a20, seg: 4, rz: 0.4 }, { s: 'cone', w: 0.15, h: 0.6, x: -0.7, z: 0.5, y: 0.3, c: 0x5a3a20, seg: 4, rz: -0.4 }]);
    for (const d of w.dungeons) {
      for (const t of d.traps) {
        const g = t.kind === 'spikes' ? spikeG : t.kind === 'roots' ? rootG : nozzleG;
        const m = new THREE.Mesh(g, VC_MAT);
        m.position.set(t.x, t.y, t.z);
        m.rotation.y = t.dir + (t.kind === 'flame' || t.kind === 'arrows' ? Math.PI / 2 : 0);
        this.group.add(m);
      }
      for (const z of d.zones) {
        const c = z.kind === 'ice' ? 0xbfeaff : z.kind === 'sand' ? 0xc8a060 : 0x6aff3a;
        const m = new THREE.Mesh(new THREE.CircleGeometry(z.r, 28), toon({ color: c, transparent: true, opacity: z.kind === 'ice' ? 0.55 : 0.6, roughness: z.kind === 'ice' ? 0.1 : 1, emissive: z.kind === 'poison' ? 0x2a8a10 : 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
        m.rotation.x = -Math.PI / 2;
        const y = w.groundAt(z.x, z.z);
        m.position.set(z.x, (y > -500 ? y : DUNGEON_Y_FALLBACK) + 0.05, z.z);
        this.group.add(m);
      }
    }
  }

  // ---------------- Gebäude & Drops ----------------
  addBuilding(b: BuildingEnt) {
    if (this.buildings.has(b.id)) return;
    const m = buildingModel(b.type);
    m.position.set(b.x, b.y, b.z);
    m.rotation.y = b.rot;
    m.userData.type = b.type;
    this.group.add(m);
    this.buildings.set(b.id, m);
  }
  removeBuilding(id: number) {
    const m = this.buildings.get(id);
    if (m) this.group.remove(m);
    this.buildings.delete(id);
  }
  addDrop(d: DropEnt) {
    if (this.drops.has(d.id)) return;
    const g = new THREE.Group();
    const geo = weaponGeometry(d.item);
    if (geo) {
      const m = new THREE.Mesh(geo, VC_MAT);
      m.scale.setScalar(0.8);
      g.add(m);
    }
    const glow = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 16), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.3;
    g.add(glow);
    const gy = this.world.groundAt(d.x, d.z);
    g.position.set(d.x, (gy > -500 ? gy : d.y) + 0.6, d.z);
    g.userData.baseY = g.position.y;
    this.group.add(g);
    this.drops.set(d.id, g);
  }
  removeDrop(id: number) {
    const m = this.drops.get(id);
    if (m) this.group.remove(m);
    this.drops.delete(id);
  }

  update(dt: number, time: number, camPos: THREE.Vector3, biome: number, inIsland: boolean) {
    for (const c of this.chunks) {
      const d = Math.hypot(c.x - camPos.x, c.z - camPos.z);
      const vis = d < this.cullDist + 100;
      for (const o of c.objs) o.visible = vis && (!o.userData.decor || d < Math.min(220, this.cullDist));
    }
    this.waterTime.value = time;
    this.water.position.x = Math.round(camPos.x / 20) * 20;
    this.water.position.z = Math.round(camPos.z / 20) * 20;
    this.water.visible = inIsland;
    this.grass.visible = inIsland;
    if (inIsland && Math.hypot(camPos.x - this.grassAt.x, camPos.z - this.grassAt.z) > 6) this.placeGrass(camPos.x, camPos.z);
    const wc = biome === BIOME.SWAMP ? 0x3a5a2a : biome === BIOME.FOLD ? 0x4a5a9a : biome === BIOME.VOLCANO ? 0x2a4a6a : 0x2a7ab0;
    this.waterMat.color.lerp(tmpC.set(wc), Math.min(1, dt));
    for (const [id, t] of this.shakes) {
      const nt = t - dt;
      if (nt <= 0) {
        this.shakes.delete(id);
        if (!this.world.nodeDead.has(id)) this.setNodeMatrix(id, 1, 0);
      } else {
        this.shakes.set(id, nt);
        if (!this.world.nodeDead.has(id)) this.setNodeMatrix(id, 1, Math.sin(nt * 60) * nt * 3);
      }
    }
    for (const p of this.portals) {
      p.mesh.children[0].rotation.z += dt * 1.5;
      (p.mesh.children[0] as THREE.Mesh).scale.setScalar(1 + Math.sin(time * 3 + p.id) * 0.05);
    }
    for (const m of this.gateKnots) m.rotation.y += dt;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      // beschleunigt kippen (wie echte Bäume), kurz nachfedern, dann im Boden versinken
      const ang = Math.min(Math.PI / 2 - 0.08, 1.6 * f.t * f.t);
      if (f.t > 0.99 && f.onLand) {
        f.onLand();
        f.onLand = undefined;
      }
      const bounce = f.t > 0.99 ? Math.sin(Math.min(1, (f.t - 0.99) * 5) * Math.PI) * 0.06 : 0;
      f.m.quaternion.setFromAxisAngle(f.axis, ang - bounce).multiply(f.base);
      if (f.t > 1.8) f.m.position.y -= dt * 1.5;
      if (f.t > 2.6) {
        this.group.remove(f.m);
        (f.m.material as THREE.Material).dispose();
        this.falling.splice(i, 1);
      }
    }
    tmpP.set(camPos.x, camPos.y - 0.6, camPos.z);
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      const o = f.o;
      if (f.t < 0.35) {
        f.vy -= 22 * dt;
        o.position.x += f.vx * dt;
        o.position.y += f.vy * dt;
        o.position.z += f.vz * dt;
      } else o.position.lerp(tmpP, Math.min(1, dt * (5 + (f.t - 0.35) * 30)));
      o.rotation.x += dt * 9;
      o.rotation.y += dt * 6;
      if ((f.t > 0.35 && o.position.distanceTo(tmpP) < 0.6) || f.t > 2) {
        this.group.remove(o);
        if (f.own) ((o as THREE.Mesh).material as THREE.Material).dispose();
        this.flyers.splice(i, 1);
      }
    }
    for (const d of this.drops.values()) {
      d.rotation.y += dt * 2;
      d.position.y = d.userData.baseY + Math.sin(time * 3 + d.id) * 0.12;
    }
    // Flammen flackern + Lichtquellen den nächsten Feuern zuweisen
    const fires: { x: number; y: number; z: number; d: number }[] = [];
    for (const b of this.buildings.values()) {
      const t = b.userData.type;
      if (t === 'campfire' || t === 'torch' || t === 'furnace') {
        const f = b.getObjectByName('flame');
        if (f) f.scale.set(1 + Math.sin(time * 17 + b.id) * 0.12, 1 + Math.sin(time * 23 + b.id) * 0.2, 1);
        fires.push({ x: b.position.x, y: b.position.y + 1.2, z: b.position.z, d: b.position.distanceTo(camPos) });
      }
      if (t === 'arcane_table') {
        const o = b.getObjectByName('orb');
        if (o) {
          o.rotation.y += dt * 2;
          o.position.y = 1.5 + Math.sin(time * 2) * 0.1;
        }
      }
    }
    // Verliesfackeln (nur wenn die Kamera unter der Erde ist)
    if (camPos.y < -100) {
      for (const t of this.dungeonDecor.torches) {
        const d = Math.abs(t.x - camPos.x) + Math.abs(t.z - camPos.z);
        if (d < 70) fires.push({ x: t.x, y: t.y, z: t.z, d });
      }
    }
    fires.sort((a, b) => a.d - b.d);
    this.fireLights.forEach((l, i) => {
      const f = fires[i];
      if (f && f.d < 90) {
        l.position.set(f.x, f.y, f.z);
        l.intensity = 12 + Math.sin(time * 20 + i) * 2;
      } else l.intensity = 0;
    });
  }
}

// ---------------- Himmel & Licht ----------------
interface SkyKey {
  t: number;
  top: number;
  hor: number;
  sun: number;
  si: number;
  amb: number;
}
const KEYS: SkyKey[] = [
  { t: 0.0, top: 0x5a7ab8, hor: 0xf0a070, sun: 0xffb070, si: 1.3, amb: 0.55 },
  { t: 0.08, top: 0x3a8ee8, hor: 0xf6e2b8, sun: 0xfff0d0, si: 2.4, amb: 1.2 },
  { t: 0.5, top: 0x3a8ee8, hor: 0xf8e6c0, sun: 0xffeccc, si: 2.4, amb: 1.2 },
  { t: 0.6, top: 0x3a4a8a, hor: 0xff8a5a, sun: 0xff9050, si: 1.4, amb: 0.6 },
  { t: 0.66, top: 0x070b1c, hor: 0x1a2440, sun: 0x8aa0d8, si: 0.55, amb: 0.35 },
  { t: 0.95, top: 0x070b1c, hor: 0x1a2440, sun: 0x8aa0d8, si: 0.55, amb: 0.35 },
  { t: 1.0, top: 0x5a7ab8, hor: 0xf0a070, sun: 0xffb070, si: 1.3, amb: 0.55 },
];

export class Sky {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  stars: THREE.Points;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sunDisk: THREE.Mesh;
  moonDisk: THREE.Mesh;
  clouds: THREE.Mesh[] = [];
  cloudMat!: THREE.MeshToonMaterial;
  horizon = new THREE.Color();
  constructor(scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = max(0.0, vP.y); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.55)), 1.0);} ',
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(950, 24, 12), this.mat);
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    // Wolken: Kinder der Himmelskuppel -> folgen der Kamera und verschwinden unter der Erde mit
    const cr = new Rng(11);
    const cloudMat = (this.cloudMat = toon({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.45, fog: false }));
    for (let i = 0; i < 26; i++) {
      const parts: P[] = [];
      const n = cr.int(4, 7);
      for (let k = 0; k < n; k++) parts.push({ s: 'sphere', c: 0xffffff, w: cr.range(10, 20), x: (k - n / 2) * 12 + cr.range(-4, 4), y: cr.range(0, 6), z: cr.range(-6, 6), sy: 0.6 });
      const cm = new THREE.Mesh(build(parts), cloudMat);
      const a = cr.range(0, Math.PI * 2);
      const d = cr.range(250, 700);
      cm.position.set(Math.cos(a) * d, cr.range(140, 230), Math.sin(a) * d);
      cm.rotation.y = cr.range(0, Math.PI);
      this.clouds.push(cm);
      this.mesh.add(cm);
    }
    const sp = new Float32Array(1500 * 3);
    const r = new Rng(7);
    for (let i = 0; i < 1500; i++) {
      const a = r.next() * Math.PI * 2;
      const e = r.range(0.05, 1);
      sp[i * 3] = Math.cos(a) * Math.sqrt(1 - e * e) * 900;
      sp[i * 3 + 1] = e * 900;
      sp[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - e * e) * 900;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);
    this.sunDisk = new THREE.Mesh(new THREE.CircleGeometry(40, 20), new THREE.MeshBasicMaterial({ color: 0xfffbe8, fog: false }));
    // weicher Sonnenschein um die Scheibe (radialer Verlauf, keine harten Ränder)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const cx = cv.getContext('2d')!;
    const gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,244,210,0.9)');
    gr.addColorStop(0.3, 'rgba(255,236,190,0.35)');
    gr.addColorStop(1, 'rgba(255,230,180,0)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, 128, 128);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.z = -1;
    this.sunDisk.add(glow);
    this.moonDisk = new THREE.Mesh(new THREE.CircleGeometry(26, 20), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }));
    scene.add(this.sunDisk, this.moonDisk);
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4a4030, 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70;
    sc.right = 70;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 1;
    sc.far = 400;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);
  }
  setShadowQuality(q: 'off' | 'low' | 'high') {
    this.sun.castShadow = q !== 'off';
    const s = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== s) {
      this.sun.shadow.mapSize.set(s, s);
      this.sun.shadow.map?.dispose();
      (this.sun.shadow as any).map = null;
    }
  }
  update(dayT: number, center: THREE.Vector3, ev: string, fogColorBias: number, scene: THREE.Scene, fogFar: number) {
    let a = KEYS[0];
    let b = KEYS[1];
    for (let i = 0; i < KEYS.length - 1; i++) if (dayT >= KEYS[i].t && dayT <= KEYS[i + 1].t) {
      a = KEYS[i];
      b = KEYS[i + 1];
    }
    const k = (dayT - a.t) / Math.max(0.0001, b.t - a.t);
    const top = new THREE.Color(a.top).lerp(new THREE.Color(b.top), k);
    const hor = new THREE.Color(a.hor).lerp(new THREE.Color(b.hor), k);
    const sunC = new THREE.Color(a.sun).lerp(new THREE.Color(b.sun), k);
    let si = a.si + (b.si - a.si) * k;
    let amb = a.amb + (b.amb - a.amb) * k;
    const night = dayT > 0.62 && dayT < 0.97;
    if (ev === 'blutmond' && night) {
      top.lerp(new THREE.Color(0x3a0606), 0.7);
      hor.lerp(new THREE.Color(0x8a1a1a), 0.7);
      sunC.set(0xff4a3a);
      si *= 1.3;
    }
    hor.lerp(new THREE.Color(fogColorBias), 0.25);
    this.mat.uniforms.top.value.copy(top);
    this.mat.uniforms.bottom.value.copy(hor);
    this.horizon.copy(hor);
    this.mesh.position.copy(center);
    for (const c of this.clouds) {
      c.position.x += 0.02 * c.position.y * 0.05;
      if (c.position.x > 750) c.position.x -= 1500;
    }
    this.stars.position.copy(center);
    (this.stars.material as THREE.PointsMaterial).opacity = night ? 0.9 : Math.max(0, 1 - Math.min(Math.abs(dayT - 0.64), Math.abs(dayT - 0.97)) * 30) * 0;
    // Sonne/Mond
    const dayFrac = dayT < 0.64 ? dayT / 0.64 : -1;
    this.cloudMat.emissiveIntensity = dayFrac >= 0 ? 0.45 : 0.04;
    const nightFrac = dayT >= 0.64 ? (dayT - 0.64) / 0.36 : -1;
    const ang = dayFrac >= 0 ? dayFrac * Math.PI : nightFrac * Math.PI;
    const dir = new THREE.Vector3(Math.cos(ang) * 0.8, Math.sin(ang) * 0.9 + 0.12, 0.35).normalize();
    this.sun.position.copy(center).addScaledVector(dir, 200);
    this.sun.target.position.copy(center);
    this.sun.color.copy(sunC);
    this.sun.intensity = si;
    this.hemi.intensity = amb;
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.5);
    this.hemi.groundColor.set(0x6a6448);
    this.sunDisk.visible = dayFrac >= 0;
    this.moonDisk.visible = nightFrac >= 0;
    const disk = dayFrac >= 0 ? this.sunDisk : this.moonDisk;
    disk.position.copy(center).addScaledVector(dir, 850);
    disk.lookAt(center);
    if (ev === 'blutmond') (this.moonDisk.material as THREE.MeshBasicMaterial).color.set(0xff3a2a);
    else (this.moonDisk.material as THREE.MeshBasicMaterial).color.set(0xdfe8ff);
    const fog = scene.fog as THREE.Fog;
    fog.color.copy(hor);
    fog.far = ev === 'nebel' && night ? 90 : fogFar;
    fog.near = ev === 'nebel' && night ? 5 : Math.min(40, fogFar * 0.12); // früh beginnender Dunst
    scene.background = hor;
  }
}
