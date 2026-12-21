// Modell-Vorschau (Entwicklungswerkzeug): /preview.html?anim=idle&view=face
import { toon } from './render/style';
import * as THREE from 'three';
import { buildSackmeister, SackmeisterAnimator } from './render/sackmeister';
import { buildBoss } from './render/bossModels';

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7ab8f0);
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x4a4030, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(10, 24, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.6;
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 120 });
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
// ?boss=<id>&phase=N zeigt einen Boss im Spielmaßstab
const bossId = params.get('boss');
const boss = bossId ? buildBoss(bossId) : null;
const p = buildSackmeister();
const anim = new SackmeisterAnimator(p);
anim.setAnim(params.get('anim') ?? 'idle');
if (boss) scene.add(boss.root);
else scene.add(p.root);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), toon({ color: 0x6cc24a }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const view = params.get('view') ?? 'full';
let ang = Number(params.get('ang') ?? 0);
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(0.05, clock.getDelta());
  if (boss) {
    boss.update(params.get('anim') ?? 'idle', dt, false, Number(params.get('phase') ?? 0));
    const h = boss.height;
    cam.position.set(Math.sin(ang) * h * 2.3, h * 0.55, Math.cos(ang) * h * 2.3);
    cam.lookAt(0, h * 0.45, 0);
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
    return;
  }
  anim.update(dt, params.get('walk') === '1');
  if (params.get('spin') === '1') ang += dt * 0.4;
  const head = new THREE.Vector3();
  p.head.getWorldPosition(head);
  if (view === 'face') {
    cam.position.set(head.x + Math.sin(ang) * 6.5, head.y + 0.2, head.z + Math.cos(ang) * 6.5);
    cam.lookAt(head.x, head.y - 0.2, head.z);
  } else {
    cam.position.set(Math.sin(ang) * 22, 7, Math.cos(ang) * 22);
    cam.lookAt(0, 5, 0);
  }
  renderer.render(scene, cam);
  requestAnimationFrame(loop);
}
loop();
