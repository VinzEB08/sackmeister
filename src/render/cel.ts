// Cel-Shading-Umrisse als ein Bildschirm-Durchgang: Szene (und Arm) in ein Zwischenbild mit Tiefenpuffer rendern,
// dann überall dunkle Linien ziehen, wo die Tiefe zum Nachbarpixel springt (Silhouetten).
// Gras schreibt Alpha 0 ins Zwischenbild und bekommt so keine Linien (sonst flimmert die Wiese schwarz).
// Retro-Modus (PS2-Look): Zwischenbild in niedriger Auflösung, harte Pixel beim Hochskalieren,
// 15-Bit-Farbtiefe mit 4×4-Bayer-Dithering.
import * as THREE from 'three';

const RETRO = /* glsl */ `
uniform float retro;
uniform vec2 lowRes;
vec3 retroColor(vec3 c) {
  if (retro < 0.5) return c;
  ivec2 p = ivec2(mod(floor(vUv * lowRes), 4.0));
  const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  float d = (B[p.x + p.y * 4] + 0.5) / 16.0;
  return floor(c * 31.0 + d) / 31.0;
}`;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float near;
uniform float far;
varying vec2 vUv;
${RETRO}
float viewZ(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return -perspectiveDepthToViewZ(d, near, far);
}
void main() {
  vec4 c = texture2D(tColor, vUv);
  float dc = viewZ(vUv);
  float edge = 0.0;
  if (c.a > 0.5) {
    // Linie nur auf der vorderen Seite der Kante -> gleichmäßig dünn; Nachbarn ohne Umriss (Gras) zählen nicht
    float th = 0.25 + dc * 0.045;
    vec2 o[8];
    o[0] = vec2(texel.x, 0.0); o[1] = vec2(-texel.x, 0.0); o[2] = vec2(0.0, texel.y); o[3] = vec2(0.0, -texel.y);
    o[4] = texel * 0.7; o[5] = -texel * 0.7; o[6] = vec2(texel.x, -texel.y) * 0.7; o[7] = vec2(-texel.x, texel.y) * 0.7;
    for (int i = 0; i < 8; i++) {
      vec2 uv = vUv + o[i];
      if (texture2D(tColor, uv).a < 0.5) continue;
      edge = max(edge, smoothstep(th, th * 1.6, viewZ(uv) - dc));
    }
    edge *= 1.0 - smoothstep(70.0, 160.0, dc); // in der Ferne keine Linien (würde nur rauschen)
  }
  vec3 col = mix(c.rgb, c.rgb * 0.12 + vec3(0.01, 0.01, 0.02), edge * 0.92);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = retroColor(gl_FragColor.rgb);
}`;

// Arm/Waffe: eigenes Zwischenbild mit transparentem Hintergrund, Umriss aus der Silhouette (Alpha-Kante)
const FRAG_OVERLAY = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 texel;
uniform float spread;
varying vec2 vUv;
${RETRO}
void main() {
  vec4 c = texture2D(tColor, vUv);
  float n = 0.0;
  for (int i = 0; i < 8; i++) {
    vec2 o = i == 0 ? vec2(texel.x, 0.0) : i == 1 ? vec2(-texel.x, 0.0) : i == 2 ? vec2(0.0, texel.y) : i == 3 ? vec2(0.0, -texel.y)
      : i == 4 ? texel * 0.7 : i == 5 ? -texel * 0.7 : i == 6 ? vec2(texel.x, -texel.y) * 0.7 : vec2(-texel.x, texel.y) * 0.7;
    n = max(n, texture2D(tColor, vUv + o * spread).a); // Hand/Waffe sind nah: im Cel-Modus breitere Linie
  }
  // außerhalb der Silhouette, aber direkt daneben: Umrisslinie
  float line = (1.0 - c.a) * smoothstep(0.05, 0.45, n);
  if (c.a < 0.01 && line < 0.01) discard;
  vec3 col = c.a > 0.01 ? c.rgb / c.a : vec3(0.0);
  gl_FragColor = vec4(mix(col, vec3(0.03, 0.025, 0.04), line), max(c.a, line));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = retroColor(gl_FragColor.rgb);
}`;

export class CelOutline {
  private rt: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private rt2: THREE.WebGLRenderTarget;
  private mat2: THREE.ShaderMaterial;
  private scene2 = new THREE.Scene();
  private clear = new THREE.Color();
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();
  private low = new THREE.Vector2();
  /** Retro-PS2-Look (niedrige Auflösung, harte Pixel, Dithering) statt glattem Cel-Shading */
  retro = true;
  private builtRetro = true;

  private targets(retro: boolean) {
    // Retro: kein Multisampling und Nearest-Filter, damit die Pixel beim Hochskalieren hart bleiben
    const f = retro ? THREE.NearestFilter : THREE.LinearFilter;
    const o = { type: THREE.HalfFloatType, samples: retro ? 0 : 4, minFilter: f, magFilter: f };
    return [new THREE.WebGLRenderTarget(1, 1, { ...o, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }), new THREE.WebGLRenderTarget(1, 1, o)];
  }

  constructor(private renderer: THREE.WebGLRenderer) {
    [this.rt, this.rt2] = this.targets(this.retro);
    const shared = { retro: { value: 1 }, lowRes: { value: this.low } };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, texel: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1000 }, ...shared },
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.mat2 = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG_OVERLAY,
      uniforms: { tColor: { value: this.rt2.texture }, texel: { value: this.mat.uniforms.texel.value }, spread: { value: 1 }, ...shared },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      premultipliedAlpha: false,
    });
    const q2 = new THREE.Mesh(this.quad.geometry, this.mat2);
    q2.frustumCulled = false;
    this.scene2.add(q2);
  }

  /** Welt mit Tiefen-Umrissen auf den Bildschirm, danach den Arm (eigener Tiefenpuffer) mit Silhouetten-Umriss darüber. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, overlay?: THREE.Scene) {
    const r = this.renderer;
    if (this.builtRetro !== this.retro) {
      this.rt.dispose();
      this.rt2.dispose();
      [this.rt, this.rt2] = this.targets(this.retro);
      this.mat.uniforms.tColor.value = this.rt.texture;
      this.mat.uniforms.tDepth.value = this.rt.depthTexture;
      this.mat2.uniforms.tColor.value = this.rt2.texture;
      this.builtRetro = this.retro;
    }
    r.getDrawingBufferSize(this.size);
    // Retro: ganzzahliger Faktor, damit alle Pixel gleich groß sind (~360 Zeilen, wie damals auf dem Röhrenfernseher)
    const k = this.retro ? Math.max(2, Math.round(this.size.y / 360)) : 1;
    this.low.set(Math.ceil(this.size.x / k), Math.ceil(this.size.y / k));
    for (const t of [this.rt, this.rt2]) if (t.width !== this.low.x || t.height !== this.low.y) t.setSize(this.low.x, this.low.y);
    // Linienbreite: Retro genau ein grober Pixel; sonst wächst sie mit der Auflösung, damit sie nicht verschwindet
    const px = this.retro ? 1 : Math.max(1.5, this.size.y / 480);
    this.mat.uniforms.texel.value.set(px / this.low.x, px / this.low.y);
    this.mat.uniforms.retro.value = this.retro ? 1 : 0;
    this.mat2.uniforms.spread.value = this.retro ? 1 : 1.8;
    this.mat.uniforms.near.value = camera.near;
    this.mat.uniforms.far.value = camera.far;
    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.setRenderTarget(this.rt);
    r.autoClear = true;
    r.render(scene, camera);
    r.setRenderTarget(prevTarget);
    r.render(this.scene, this.cam);
    if (overlay) {
      r.getClearColor(this.clear);
      const a = r.getClearAlpha();
      r.setRenderTarget(this.rt2);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(overlay, camera);
      r.setClearColor(this.clear, a);
      r.setRenderTarget(prevTarget);
      r.autoClear = false;
      r.render(this.scene2, this.cam);
    }
    r.autoClear = prevAuto;
  }
}

/** Material schreibt Alpha 0 ins Zwischenbild: bekommt keine Umrisse (z. B. Gras). */
export function noOutline(m: THREE.Material) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(/}\s*$/, '  gl_FragColor.a = 0.0;\n}');
  };
  m.customProgramCacheKey = () => 'noOutline-' + m.uuid;
}
