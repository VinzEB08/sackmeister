// Partikel (ein Draw Call, Objekt-Pool), Gefahren-Markierungen und Schadenszahlen.
import * as THREE from 'three';
import type { HazardEnt } from '../../shared/protocol';

const MAX = 4000;

export class Particles {
  points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private baseSize = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private next = 0;
  /** glow: leuchtende runde Funken (additiv); sonst deckende Pixel-Brocken für Staub, Rauch, Splitter */
  constructor(scene: THREE.Scene, glow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { scale: { value: window.innerHeight / 2 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha; uniform float scale;
        void main(){ vColor=color; vec4 mv=modelViewMatrix*vec4(position,1.0); vAlpha=alpha*smoothstep(0.8,2.2,-mv.z); // nah an der Kamera ausblenden
          gl_PointSize = size * scale / max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c);
          ${glow ? 'if(d>0.5) discard; gl_FragColor=vec4(vColor, vAlpha*(1.0-d*1.8));' : 'if(vAlpha<0.02) discard; gl_FragColor=vec4(vColor, vAlpha);'} }`,
      transparent: true,
      depthWrite: false,
      blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x: number, y: number, z: number, n: number, o: { color: number; speed?: number; up?: number; size?: number; life?: number; grav?: number; spread?: number; color2?: number; drag?: number; grow?: number; vel?: [number, number, number] }) {
    const c = new THREE.Color(o.color);
    const c2 = o.color2 !== undefined ? new THREE.Color(o.color2) : c;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const sp = o.spread ?? 0.3;
      this.pos[i * 3] = x + (Math.random() - 0.5) * sp;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * sp;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * sp;
      const s = o.speed ?? 4;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 2 - 1;
      this.vel[i * 3] = Math.cos(a) * Math.sqrt(1 - e * e) * s * Math.random();
      this.vel[i * 3 + 1] = (o.up ?? 2) + e * s * 0.5 * Math.random();
      this.vel[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - e * e) * s * Math.random();
      if (o.vel) {
        this.vel[i * 3] += o.vel[0];
        this.vel[i * 3 + 1] += o.vel[1];
        this.vel[i * 3 + 2] += o.vel[2];
      }
      this.drag[i] = o.drag ?? 0;
      this.grow[i] = o.grow ?? 0;
      const mix = Math.random();
      this.col[i * 3] = c.r + (c2.r - c.r) * mix;
      this.col[i * 3 + 1] = c.g + (c2.g - c.g) * mix;
      this.col[i * 3 + 2] = c.b + (c2.b - c.b) * mix;
      this.life[i] = this.maxLife[i] = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.grav[i] = o.grav ?? 9;
      this.baseSize[i] = (o.size ?? 0.3) * (0.6 + Math.random() * 0.8);
    }
  }
  ring(x: number, y: number, z: number, r: number, n: number, color: number, up = 1) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      this.emit(x + Math.cos(a) * r, y + 0.2, z + Math.sin(a) * r, 1, { color, speed: 1, up, size: 0.6, life: 0.7, grav: 2, spread: 0.5 });
    }
  }
  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      if (this.drag[i] > 0) {
        const f = Math.exp(-this.drag[i] * dt);
        this.vel[i * 3] *= f;
        this.vel[i * 3 + 1] *= f;
        this.vel[i * 3 + 2] *= f;
      }
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = this.grow[i] > 0 ? k * Math.min(1, (1 - k) * 5) * 0.55 : k; // Rauch blendet weich ein und aus
      this.size[i] = this.baseSize[i] * (this.grow[i] > 0 ? 1 + (1 - k) * this.grow[i] : 0.4 + k * 0.6);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

// ---------------- Gefahren-Telegraphen ----------------
const FX_COLORS: Record<string, number> = {
  fire: 0xff6a10,
  meteor: 0xff4a10,
  frost: 0x6ad8ff,
  poison: 0x7aff3a,
  roots: 0x9acd32,
  magic: 0xc070ff,
  rift: 0x8fffd0,
  sack: 0xd6a050,
  yawn: 0xffe070,
  shock: 0xff3030,
  grab: 0xffa0ff,
  spikes: 0xff4040,
  dust: 0xff4a2a,
  '': 0xff3030,
};

interface Tele {
  h: HazardEnt;
  group: THREE.Group;
  fill: THREE.Mesh;
  edge: THREE.Mesh;
}

export class Telegraphs {
  private list = new Map<number, Tele>();
  constructor(private scene: THREE.Scene) {}
  add(h: HazardEnt) {
    if (this.list.has(h.id)) return;
    const color = FX_COLORS[h.fx] ?? 0xff3030;
    const fillM = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const edgeM = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
    let fillG: THREE.BufferGeometry;
    let edgeG: THREE.BufferGeometry;
    switch (h.shape) {
      case 'circle':
        fillG = new THREE.CircleGeometry(h.r, 40);
        edgeG = new THREE.RingGeometry(Math.max(0, h.r - 0.18), h.r, 48);
        break;
      case 'ring':
        fillG = new THREE.RingGeometry(h.r2, h.r, 56);
        edgeG = new THREE.RingGeometry(Math.max(0, h.r - 0.2), h.r, 56);
        break;
      case 'cone':
        fillG = new THREE.CircleGeometry(h.r, 32, -Math.PI / 2 - h.a, h.a * 2);
        edgeG = new THREE.RingGeometry(Math.max(0, h.r - 0.2), h.r, 32, 1, -Math.PI / 2 - h.a, h.a * 2);
        break;
      case 'line':
      default:
        fillG = new THREE.PlaneGeometry(h.w, h.r);
        edgeG = new THREE.PlaneGeometry(h.w + 0.3, 0.25);
        break;
    }
    const group = new THREE.Group();
    group.position.set(h.x, h.y + 0.25, h.z);
    group.rotation.y = h.rot;
    const fill = new THREE.Mesh(fillG, fillM);
    fill.rotation.x = -Math.PI / 2;
    const edge = new THREE.Mesh(edgeG, edgeM);
    edge.rotation.x = -Math.PI / 2;
    if (h.shape === 'line') {
      // Rahmen: vordere und hintere Kante
      const e2 = edge.clone();
      edge.position.z = h.r / 2;
      e2.position.z = -h.r / 2;
      group.add(e2);
    }
    group.add(fill, edge);
    group.renderOrder = 5;
    this.scene.add(group);
    this.list.set(h.id, { h, group, fill, edge });
  }
  remove(id: number) {
    const t = this.list.get(id);
    if (!t) return;
    this.scene.remove(t.group);
    t.fill.geometry.dispose();
    t.edge.geometry.dispose();
    this.list.delete(id);
  }
  get(id: number) {
    return this.list.get(id)?.h;
  }
  update(now: number) {
    for (const t of this.list.values()) {
      const total = Math.max(0.01, t.h.fire - t.h.born);
      const k = Math.min(1, Math.max(0, (now - t.h.born) / total));
      const m = t.fill.material as THREE.MeshBasicMaterial;
      if (t.h.shape === 'circle' || t.h.shape === 'cone') {
        t.fill.scale.setScalar(0.05 + k * 0.95);
        m.opacity = 0.2 + k * 0.25;
      } else m.opacity = 0.1 + k * 0.35;
      (t.edge.material as THREE.MeshBasicMaterial).opacity = k > 0.75 ? 0.6 + Math.sin(now * 40) * 0.4 : 0.8;
      if (now > t.h.fire + 0.35) this.remove(t.h.id);
    }
  }
  clear() {
    for (const id of [...this.list.keys()]) this.remove(id);
  }
}

// ---------------- Schadenszahlen ----------------
export class DamageNumbers {
  private pool: { el: HTMLDivElement; pos: THREE.Vector3; t: number; vy: number }[] = [];
  private layer: HTMLDivElement;
  constructor() {
    this.layer = document.createElement('div');
    this.layer.className = 'dmg-layer';
    document.body.appendChild(this.layer);
  }
  spawn(x: number, y: number, z: number, text: string, cls: string) {
    let item = this.pool.find((p) => p.t <= 0);
    if (!item) {
      if (this.pool.length > 60) return;
      const el = document.createElement('div');
      el.className = 'dmg';
      this.layer.appendChild(el);
      item = { el, pos: new THREE.Vector3(), t: 0, vy: 0 };
      this.pool.push(item);
    }
    item.el.textContent = text;
    item.el.className = 'dmg ' + cls;
    item.pos.set(x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8);
    item.t = 1.1;
    item.vy = 2.2;
    item.el.style.display = 'block';
  }
  update(dt: number, cam: THREE.Camera) {
    const v = new THREE.Vector3();
    for (const p of this.pool) {
      if (p.t <= 0) continue;
      p.t -= dt;
      p.pos.y += p.vy * dt;
      p.vy *= 0.95;
      v.copy(p.pos).project(cam);
      if (p.t <= 0 || v.z > 1) {
        p.el.style.display = 'none';
        continue;
      }
      p.el.style.transform = `translate(${((v.x + 1) / 2) * window.innerWidth}px, ${((1 - v.y) / 2) * window.innerHeight}px) translate(-50%,-50%)`;
      p.el.style.opacity = String(Math.min(1, p.t * 2));
    }
  }
  clear() {
    for (const p of this.pool) {
      p.t = 0;
      p.el.style.display = 'none';
    }
  }
}
