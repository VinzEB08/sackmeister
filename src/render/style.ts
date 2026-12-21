// Zentraler Grafikstil: Cel-Shading (harte Toon-Stufen, Umrisse kommen aus render/cel.ts),
// kräftige Farben, runde Formen. Alle Modelle holen ihre Materialien von hier.
import * as THREE from 'three';

/** Cel-Shading: drei harte Lichtstufen (Schatten, Halbschatten, Licht) ohne Übergang. */
export const TOON_RAMP: THREE.DataTexture = (() => {
  // Schattenseite bleibt hell genug, damit Farben lesbar bleiben; Nearest-Filter = harte Kanten
  const v = [150, 205, 255];
  const data = new Uint8Array(v.flatMap((x) => [x, x, x, 255]));
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

export type ToonParams = THREE.MeshToonMaterialParameters & {
  roughness?: number;
  metalness?: number;
  flatShading?: boolean;
};

/** Toon-Material; nimmt auch die Parameter eines Standard-Materials entgegen (Rauheit usw. werden ignoriert). */
export function toon(p: ToonParams = {}): THREE.MeshToonMaterial {
  const { roughness: _r, metalness: _m, flatShading: _f, ...rest } = p;
  void _r;
  void _m;
  void _f;
  return new THREE.MeshToonMaterial({ gradientMap: TOON_RAMP, ...rest });
}

/** Sättigung/Helligkeit einer Farbe anheben – für den fröhlichen Cartoon-Look. */
export function vivid(hex: number, sat = 1.18, light = 1.06): number {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * sat), Math.min(0.92, hsl.l * light));
  return c.getHex();
}

/**
 * Glättet die Normalen: Ecken mit gleicher Position bekommen eine gemittelte Normale.
 * Ergibt runde, weiche Formen statt facettierter Flächen (die Geometrie bleibt nicht-indiziert).
 */
export function smoothNormals(g: THREE.BufferGeometry, creaseDot = -2) {
  g.computeVertexNormals();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const map = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    let l = map.get(k);
    if (!l) map.set(k, (l = []));
    l.push(i);
  }
  const out = new Float32Array(nor.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const list of map.values()) {
    for (const i of list) {
      a.set(nor.getX(i), nor.getY(i), nor.getZ(i));
      const sum = new THREE.Vector3();
      for (const j of list) {
        b.set(nor.getX(j), nor.getY(j), nor.getZ(j));
        if (a.dot(b) >= creaseDot) sum.add(b);
      }
      sum.normalize();
      out[i * 3] = sum.x;
      out[i * 3 + 1] = sum.y;
      out[i * 3 + 2] = sum.z;
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}
