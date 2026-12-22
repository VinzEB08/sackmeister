// Ich-Perspektive: das gehaltene Werkzeug (oder der Stein) vor der Kamera, ohne Hand.
// Eigene Szene, die nach der Welt mit frischem Tiefenpuffer gezeichnet wird – so steckt der Arm nie in Wänden.
import * as THREE from 'three';
import { mesh } from './geo';
import { weaponMesh } from './models';
import { ITEMS } from '../../shared/items';

const BASE = new THREE.Vector3(0.3, -0.3, -0.5);
const TRAIL = 14; // Stützpunkte der Schwungspur
const TRAIL_LIFE = 0.14;

export class ViewModel {
  scene = new THREE.Scene();
  private root = new THREE.Group(); // folgt der Kamera
  private arm = new THREE.Group(); // wird animiert
  private item = new THREE.Group();
  private itemId = '-';
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private sun = new THREE.DirectionalLight(0xffffff, 1.5);
  private pos = BASE.clone();
  private rot = new THREE.Euler();
  /** Nachziehen beim Umschauen und Hochnehmen nach dem Itemwechsel */
  private sway = new THREE.Vector2();
  private lastQ = new THREE.Quaternion();
  private switchT = 1;
  /** Schwungspur: Band zwischen Klingenmitte und Spitze, in Kamera-Koordinaten */
  private tip = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private samples: { a: THREE.Vector3; b: THREE.Vector3; age: number }[] = [];
  private trail = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA=alpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(1.0,0.96,0.85,vA*0.55); }',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );

  constructor() {
    this.sun.position.set(0.4, 1, 0.6);
    this.scene.add(this.hemi, this.sun, this.root);
    this.root.add(this.arm);
    this.arm.add(this.item);
    const g = this.trail.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(TRAIL * 2), 1));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    this.trail.frustumCulled = false;
    this.root.add(this.trail);
  }

  private setItem(id: string) {
    if (id === this.itemId) return;
    if (this.itemId !== '-') this.switchT = 0;
    this.itemId = id;
    this.item.clear();
    this.item.userData.w = null;
    this.samples.length = 0;
    // Werkzeug groß unten rechts (Griff unterm Bildrand); ein Stein liegt als Brocken da; leere Hände zeigen nichts
    const w = !id ? null : id === 'stone' || id === 'flint' ? mesh({ s: 'dodeca', w: 0.11, sy: 0.8, c: ITEMS[id].color }) : weaponMesh(id);
    if (!w) return;
    if (id === 'stone' || id === 'flint') {
      this.item.position.set(-0.02, 0.07, -0.08);
      w.rotation.set(0.4, 0.6, 0.2);
    } else if (ITEMS[id].weapon?.type === 'bow') {
      this.item.position.set(-0.08, 0.02, -0.15);
      w.rotation.set(0, 0.35, 0.12);
    } else {
      this.item.position.set(0.1, -0.22, -0.22);
      w.rotation.set(-0.12, 0.3, 0.12);
    }
    w.scale.setScalar(0.72);
    this.item.add(w);
    // Klingenspitze und -mitte im Modell (Waffen zeigen nach +y)
    const box = new THREE.Box3();
    w.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.computeBoundingBox();
        box.union(m.geometry.boundingBox!);
      }
    });
    this.tip.set(0, box.max.y * 0.95, 0);
    this.mid.set(0, box.max.y * 0.5, 0);
    this.item.userData.w = w;
  }

  /** Lichter der Welt übernehmen, damit das Werkzeug nachts nicht leuchtet. */
  syncLights(hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight) {
    this.hemi.color.copy(hemi.color);
    this.hemi.groundColor.copy(hemi.groundColor);
    this.hemi.intensity = hemi.intensity;
    this.sun.color.copy(sun.color);
    this.sun.intensity = sun.intensity * 0.6;
  }

  update(dt: number, cam: THREE.Camera, o: { item: string; type: string; anim: string; t: number; phase: number; moving: boolean; visible: boolean }) {
    this.setItem(o.item);
    this.root.visible = o.visible;
    this.root.position.copy(cam.position);
    this.root.quaternion.copy(cam.quaternion);
    // Zielpose
    const p = BASE.clone();
    const r = new THREE.Vector3();
    const { anim, t, type } = o;
    if (o.moving) {
      const k = anim === 'run' ? 1.7 : 1;
      p.x += Math.sin(o.phase) * 0.014 * k;
      p.y += Math.abs(Math.cos(o.phase)) * 0.018 * k;
    } else p.y += Math.sin(o.phase * 0.3) * 0.004;
    let snap = false;
    if (anim.startsWith('atk')) {
      snap = true;
      const w = Math.min(1, t * 3.2);
      if (type === 'spear' || type === 'dagger') {
        p.z += w < 0.35 ? 0.08 * (w / 0.35) : 0.08 - 0.38 * Math.min(1, (w - 0.35) * 4);
        p.x -= 0.1 * Math.min(1, w * 3);
      } else {
        const side = Number(anim.slice(3)) % 2 ? -1 : 1;
        if (w < 0.35) {
          const k = w / 0.35;
          r.set(0.7 * k, 0, -0.5 * k * side);
          p.y += 0.1 * k;
          p.x += 0.06 * k * side;
        } else {
          const k = Math.min(1, (w - 0.35) / 0.3);
          r.set(0.7 - 2.0 * k, 0, (-0.5 + 1.3 * k) * side);
          p.x -= 0.3 * k * side;
          p.y -= 0.08 * k;
        }
      }
    } else if (anim === 'heavy' || anim === 'harvest') {
      snap = true;
      const w = Math.min(1, t * (anim === 'heavy' ? 1.6 : 2.5));
      const up = anim === 'heavy' ? 0.5 : 0.4;
      if (w < up) {
        const k = w / up;
        r.set(1.1 * k, 0, -0.2 * k);
        p.y += 0.16 * k;
      } else {
        const k = Math.min(1, (w - up) / 0.25);
        r.set(1.1 - 2.4 * k, 0, -0.2);
        p.y += 0.16 - 0.3 * k;
        p.x -= 0.1 * k;
      }
    } else if (anim === 'block') {
      r.set(0.2, 0, 1.25);
      p.x -= 0.2;
      p.y += 0.08;
    } else if (anim.startsWith('draw')) {
      p.set(0.1, -0.18, -0.45 + Math.min(1, t) * 0.08);
    } else if (anim === 'cast' || anim === 'nova') {
      r.set(-0.4, 0, 0);
      p.y += 0.1 + Math.sin(t * 20) * 0.01;
      p.x -= 0.08;
    } else if (anim === 'eat') {
      p.set(0.1, -0.2 + Math.sin(t * 18) * 0.02, -0.3);
      r.set(0.8, 0, 0.6);
    } else if (anim === 'dodge' || anim === 'hurt' || anim === 'jump') {
      p.y -= anim === 'jump' ? 0.04 : 0.12;
    } else if (anim === 'downed' || anim === 'dead' || anim === 'grabbed') {
      p.y -= 0.6; // Arm aus dem Bild
    }
    // Umschauen: das Werkzeug zieht ein wenig hinterher
    const dq = this.lastQ.clone().invert().multiply(cam.quaternion);
    this.lastQ.copy(cam.quaternion);
    const e = new THREE.Euler().setFromQuaternion(dq, 'YXZ');
    const inv = 1 / Math.max(dt, 1e-3);
    const sa = 1 - Math.exp(-dt * 9);
    this.sway.x += (THREE.MathUtils.clamp(e.y * inv * 0.012, -0.05, 0.05) - this.sway.x) * sa;
    this.sway.y += (THREE.MathUtils.clamp(-e.x * inv * 0.012, -0.05, 0.05) - this.sway.y) * sa;
    p.x += this.sway.x;
    p.y += this.sway.y;
    r.z += this.sway.x * 2;
    // Itemwechsel: neues Ding kommt von unten ins Bild
    this.switchT = Math.min(1, this.switchT + dt / 0.28);
    const lift = 1 - this.switchT;
    p.y -= 0.28 * lift * lift;
    r.x -= 0.6 * lift * lift;
    const a = snap ? 1 : 1 - Math.exp(-dt * 16);
    this.pos.lerp(p, a);
    this.rot.set(this.rot.x + (r.x - this.rot.x) * a, this.rot.y + (r.y - this.rot.y) * a, this.rot.z + (r.z - this.rot.z) * a);
    this.arm.position.copy(this.pos);
    this.arm.rotation.copy(this.rot);
    this.updateTrail(dt, snap && !!this.item.userData.w && this.itemId !== 'stone' && this.itemId !== 'flint' && type !== 'bow');
  }

  private updateTrail(dt: number, swinging: boolean) {
    for (const s of this.samples) s.age += dt;
    while (this.samples.length && this.samples[0].age > TRAIL_LIFE) this.samples.shift();
    if (swinging) {
      const w = this.item.userData.w as THREE.Object3D;
      this.root.updateMatrixWorld(true);
      const inv = this.root.matrixWorld.clone().invert();
      const a = this.mid.clone().applyMatrix4(w.matrixWorld).applyMatrix4(inv);
      const b = this.tip.clone().applyMatrix4(w.matrixWorld).applyMatrix4(inv);
      const last = this.samples[this.samples.length - 1];
      if (!last || last.b.distanceToSquared(b) > 1e-5) this.samples.push({ a, b, age: 0 });
      if (this.samples.length > TRAIL) this.samples.shift();
    }
    const g = this.trail.geometry;
    const pos = g.attributes.position.array as Float32Array;
    const al = g.attributes.alpha.array as Float32Array;
    const n = this.samples.length;
    for (let i = 0; i < TRAIL; i++) {
      // fehlende Stützpunkte auf den ältesten legen: entartete, unsichtbare Dreiecke
      const s = this.samples[Math.max(0, Math.min(n - 1, i - (TRAIL - n)))];
      const k = s && i >= TRAIL - n ? (1 - s.age / TRAIL_LIFE) * ((i - (TRAIL - n)) / Math.max(1, n - 1)) : 0;
      if (s) {
        s.a.toArray(pos, i * 6);
        s.b.toArray(pos, i * 6 + 3);
      }
      al[i * 2] = k * 0.3;
      al[i * 2 + 1] = k;
    }
    this.trail.visible = n > 1;
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }
}
