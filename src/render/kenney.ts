// Modelle aus den Kenney-Paketen (CC0, www.kenney.nl): Survival Kit, Graveyard Kit, Castle Kit.
// Die GLB-Dateien werden als Data-URL ins Bundle gelegt (auch die Einzeldatei läuft so ohne Server).
// Jedes Paket nutzt eine kleine Farbpaletten-Textur; alle Teile eines Pakets teilen sich ein Toon-Material.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOON_RAMP } from './style';

const GLBS = import.meta.glob('../assets/kenney/*/*.glb', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
const MAPS = import.meta.glob('../assets/kenney/*/colormap.png', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;

const cache = new Map<string, THREE.Object3D>();
const kitMat = new Map<string, THREE.MeshToonMaterial>();

async function load() {
  const jobs = Object.entries(GLBS).map(async ([path, url]) => {
    const [kit, file] = path.split('/').slice(-2);
    const name = `${kit}/${file.replace('.glb', '')}`;
    const manager = new THREE.LoadingManager();
    // Die Palette liegt im GLB als relativer Pfad – auf die eingebettete Datei umbiegen
    manager.setURLModifier((u) => (u.includes('colormap.png') ? MAPS[`../assets/kenney/${kit}/colormap.png`] : u));
    const gltf = await new GLTFLoader(manager).loadAsync(url);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      let mat = kitMat.get(kit);
      if (!mat) {
        const map = (m.material as THREE.MeshStandardMaterial).map!;
        // Palette aus Farbfeldern: harte Filter, sonst laufen benachbarte Farben ineinander
        map.magFilter = map.minFilter = THREE.NearestFilter;
        map.generateMipmaps = false;
        map.needsUpdate = true;
        mat = new THREE.MeshToonMaterial({ map, gradientMap: TOON_RAMP });
        kitMat.set(kit, mat);
      }
      m.material = mat;
      // Kenney-Feuerstelle hat lachsfarbene Steine; auf das graue Palettenfeld verschieben (passt zu den Felsen der Welt)
      if (name === 'survival/campfire-pit' && m.name.startsWith('campfire-pit')) m.material = greyStone(mat);
      m.castShadow = m.receiveShadow = true;
    });
    cache.set(name, gltf.scene);
  });
  await Promise.all(jobs);
}
function greyStone(mat: THREE.MeshToonMaterial) {
  const m = mat.clone();
  m.map = mat.map!.clone();
  m.map.offset.x = -11 / 16; // Palettenspalte 13 (pfirsich) → 2 (grau); Kenney-Paletten haben 16 Spalten
  return m;
}
/** Lädt alle Modelle einmal beim Start; danach liefern kenney()/fitKenney() sofort. */
export const kenneyReady: Promise<void> = load().catch((e) => console.warn('Kenney-Modelle nicht geladen', e));

/** Kopie eines Modells (teilt Geometrie und Material), oder null falls (noch) nicht geladen. */
export function kenney(name: string): THREE.Object3D | null {
  const o = cache.get(name);
  return o ? o.clone(true) : null;
}

const box = new THREE.Box3();
const size = new THREE.Vector3();
const center = new THREE.Vector3();

export type Fit = 'uniform' | 'stretch' | 'tile';
/**
 * Modell in eine Box w×h×d setzen (Boden bei y=0, Mitte bei x=z=0).
 * uniform: gleichmäßig skaliert, Grundfläche passt; stretch: jede Achse einzeln; tile: entlang der längeren
 * waagrechten Achse aneinandergereiht (Mauern), damit Zinnen und Steine nicht verzerrt werden.
 */
export function fitKenney(name: string, w: number, h: number, d: number, fit: Fit = 'uniform'): THREE.Group | null {
  const src = cache.get(name);
  if (!src) return null;
  const g = new THREE.Group();
  box.setFromObject(src);
  box.getSize(size);
  box.getCenter(center);
  const place = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const o = src.clone(true);
    o.scale.set(sx, sy, sz);
    o.position.set(x - center.x * sx, y - box.min.y * sy, z - center.z * sz);
    g.add(o);
  };
  if (fit === 'uniform') {
    const s = Math.min(w / size.x, d / size.z, h > 0 ? h / size.y : Infinity);
    place(s, s, s, 0, 0, 0);
  } else if (fit === 'stretch') {
    place(w / size.x, h / size.y, d / size.z, 0, 0, 0);
  } else {
    // so viele Teile, dass jedes etwa seine Original-Proportion (Breite:Höhe) behält
    const alongX = w >= d;
    const L = alongX ? w : d;
    const n = Math.max(1, Math.round(L / ((alongX ? size.x : size.z) * (h / size.y))));
    const seg = L / n;
    for (let i = 0; i < n; i++) {
      const off = -L / 2 + seg * (i + 0.5);
      if (alongX) place(seg / size.x, h / size.y, d / size.z, off, 0, 0);
      else place(w / size.x, h / size.y, seg / size.z, 0, 0, off);
    }
  }
  return g;
}

/**
 * Viele statische Kenney-Teile zu einem Mesh je Paket backen (ein Zeichenaufruf statt hunderter).
 * Jedes Objekt muss bereits seine endgültige Weltlage haben.
 */
export class KenneyBatch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(o: THREE.Object3D) {
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
      const list = this.parts.get(m.material as THREE.Material) ?? [];
      list.push(g.index ? g.toNonIndexed() : g);
      this.parts.set(m.material as THREE.Material, list);
    });
  }
  build(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.parts) {
      const merged = mergeGeometries(list);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}
