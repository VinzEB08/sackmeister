// Einstiegspunkt: Hauptmenü (mit 3D-Sackmeister), Neues Spiel, Fortsetzen, Koop-Lobby, Einstellungen.
import { kenneyReady } from './render/kenney';
import { toon } from './render/style';
import './style.css';
import * as THREE from 'three';
import { audio } from './audio';
import { loadSettings, saveSettings, type Settings } from './settings';
import { buildSackmeister, SackmeisterAnimator } from './render/sackmeister';
import { Game } from './game/game';
import { LocalTransport, WsClient, readSave, deleteSave, defaultServerUrl } from './game/net';
import { UI, HELP } from './ui/ui';
import { buildSettings } from './ui/settingsPanel';
import { seedFromInput } from '../shared/rng';
import type { LobbyInfo, LobbyMsg } from '../shared/protocol';
import { buildHumanoid, poseRig, type Rig } from './render/models';
import { cleanLook, LOOK_SIZES, SKINS, HAIR_STYLES, HAIR_COLORS, BEARDS, CLOTH, EYES } from '../shared/look';

const settings: Settings = loadSettings();
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // hält Cartoon-Farben satt (ACES entsättigt)
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app')!.appendChild(renderer.domElement);

let game: Game | null = null;
let ws: WsClient | null = null;
const ui = new UI(settings, () => backToMenu(), (s) => game?.applySettings(s));

// ---------------- Menü-Hintergrund ----------------
const menuScene = new THREE.Scene();
menuScene.background = new THREE.Color(0x120c08);
menuScene.fog = new THREE.Fog(0x120c08, 18, 60);
const menuCam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200);
menuScene.add(new THREE.HemisphereLight(0xffe0b0, 0x201008, 0.7));
const key = new THREE.SpotLight(0xffd8a0, 700, 80, 0.55, 0.6, 1.5);
key.position.set(12, 24, 16);
key.target.position.set(8, 6, 0);
key.castShadow = true;
menuScene.add(key, key.target);
const rim = new THREE.PointLight(0x70ffc0, 80, 30, 1.5);
rim.position.set(-8, 10, -6);
menuScene.add(rim);
const sm = buildSackmeister();
const smAnim = new SackmeisterAnimator(sm);
sm.root.position.x = 8;
menuScene.add(sm.root);
const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 40), toon({ color: 0x6a5030, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
menuScene.add(floor);
const motes = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 900 }, (_, i) => (i % 3 === 1 ? Math.random() * 20 : (Math.random() - 0.5) * 40))), 3)),
  new THREE.PointsMaterial({ color: 0xffe0a0, size: 0.08, transparent: true, opacity: 0.7 }),
);
menuScene.add(motes);
// Charakter-Vorschau: steht links vom Sackmeister, die Kamera fährt im Charakter-Menü heran
let charRig: Rig | null = null;
const charLight = new THREE.PointLight(0xfff4e0, 0, 9, 1.2); // Aufhelllicht, nur im Charakter-Menü an
charLight.position.set(-3.2, 2.6, 12);
let charFocus = 0;
let charWant = 0;
function refreshCharRig() {
  if (charRig) menuScene.remove(charRig.root);
  charRig = buildHumanoid(settings.look);
  charRig.root.position.set(-1.5, 0, 9);
  charRig.root.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : 0));
  menuScene.add(charRig.root);
  if (!charLight.parent) menuScene.add(charLight);
}
refreshCharRig();
let menuRunning = true;
let menuT = 0;
const menuClock = new THREE.Clock();
function menuLoop() {
  if (!menuRunning) return;
  requestAnimationFrame(menuLoop);
  const dt = Math.min(0.05, menuClock.getDelta());
  menuT += dt;
  if (menuT % 14 < dt) smAnim.setAnim('yawn');
  if (smAnim.anim === 'yawn' && smAnim.animT > 2) smAnim.setAnim('idle');
  smAnim.update(dt, false);
  sm.root.rotation.y = Math.sin(menuT * 0.15) * 0.3 - 0.15;
  charFocus += (charWant - charFocus) * Math.min(1, dt * 3);
  const f = charFocus * charFocus * (3 - 2 * charFocus);
  menuCam.position.set(THREE.MathUtils.lerp(Math.sin(menuT * 0.05) * 2 + 7, -4.2, f), THREE.MathUtils.lerp(10, 1.75, f), THREE.MathUtils.lerp(25, 14.2, f));
  menuCam.lookAt(THREE.MathUtils.lerp(5, -3.6, f), THREE.MathUtils.lerp(8.8, 1.25, f), THREE.MathUtils.lerp(0, 9, f));
  charLight.intensity = f * 14;
  if (charRig) {
    poseRig(charRig, 'idle', menuT, menuT * 3, '');
    charRig.root.rotation.y = -0.45 + (charWant ? Math.sin(menuT * 0.6) * 0.35 : 0);
  }
  const p = motes.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, (p.getY(i) + dt * 0.3) % 20);
  p.needsUpdate = true;
  renderer.render(menuScene, menuCam);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  menuCam.aspect = innerWidth / innerHeight;
  menuCam.updateProjectionMatrix();
});

// ---------------- Menü-DOM ----------------
const menu = document.getElementById('menu')!;
const $ = (s: string) => menu.querySelector(s) as HTMLElement;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function show(html: string) {
  menu.innerHTML = `<div class="logo"><h1>SACKMEISTER</h1><p>Ein Survival-Roguelike im Inneren des Urbeutels</p></div><div class="menu-card">${html}</div><div class="foot">v1.0 · Three.js · Koop über WebSockets</div>`;
  menu.classList.remove('hidden');
}
let audioReady = false;
addEventListener(
  'pointerdown',
  () => {
    if (!audioReady) {
      audioReady = true;
      audio.init();
      audio.volumes.master = settings.master;
      audio.volumes.music = settings.music;
      audio.volumes.sfx = settings.sfx;
      audio.applyVolumes();
      if (menuRunning) audio.setMusic('menu');
    }
  },
  { capture: true },
);

function mainMenu() {
  const save = readSave();
  show(`
    ${save ? `<button id="mcont">Fortsetzen <small>${esc(save.name)} · Tag ${save.day} · ${new Date(save.savedAt).toLocaleString('de-DE')}</small></button>` : ''}
    <button id="mnew">Neues Spiel (Einzelspieler)</button>
    <button id="mmp">Mehrspieler (Koop)</button>
    <button id="mchar" class="ghost">Charakter anpassen</button>
    <button id="mset" class="ghost">Einstellungen</button>
    <button id="mhelp" class="ghost">Steuerung & Tipps</button>`);
  if (save) $('#mcont').onclick = () => startLocal({ save });
  $('#mnew').onclick = newGameMenu;
  $('#mmp').onclick = mpMenu;
  $('#mset').onclick = settingsMenu;
  $('#mchar').onclick = characterMenu;
  $('#mhelp').onclick = helpMenu;
}

function newGameMenu() {
  const save = readSave();
  show(`<h2>Neues Spiel</h2>
    <label class="set-row"><span>Name</span><input id="nname" maxlength="18" value="${esc(settings.name || 'Fundstück')}"></label>
    <label class="set-row"><span>Seed (leer = zufällig)</span><input id="nseed" maxlength="24" placeholder="z. B. Knoten42"></label>
    <label class="set-row"><span>Hardcore (ein Leben)</span><input id="nhc" type="checkbox"></label>
    ${save ? '<p class="warn">Achtung: Der vorhandene Spielstand wird überschrieben.</p>' : ''}
    <button id="nstart">Den Sack betreten</button><button id="nback" class="ghost">Zurück</button>`);
  $('#nstart').onclick = () => {
    const name = ($('#nname') as HTMLInputElement).value.trim() || 'Fundstück';
    settings.name = name;
    saveSettings(settings);
    const seedStr = ($('#nseed') as HTMLInputElement).value.trim();
    deleteSave();
    startLocal({ seed: seedFromInput(seedStr), name, hardcore: ($('#nhc') as HTMLInputElement).checked });
  };
  $('#nback').onclick = mainMenu;
}

const LOOK_ROWS: [string, readonly (string | number)[]][] = [
  ['Haut', SKINS],
  ['Frisur', HAIR_STYLES],
  ['Haarfarbe', HAIR_COLORS],
  ['Bart', BEARDS],
  ['Oberteil', CLOTH],
  ['Hose', CLOTH],
  ['Augen', EYES],
];
function characterMenu() {
  charWant = 1;
  const look = (settings.look = cleanLook(settings.look));
  const hexc = (c: number) => '#' + c.toString(16).padStart(6, '0');
  const rows = LOOK_ROWS.map(([label, opts], i) =>
    typeof opts[0] === 'string'
      ? `<div class="set-row"><span>${label}</span><span class="pick"><button class="ghost small" data-i="${i}" data-d="-1">◀</button><b>${esc(String(opts[look[i]]))}</b><button class="ghost small" data-i="${i}" data-d="1">▶</button></span></div>`
      : `<div class="set-row"><span>${label}</span><span class="swatches">${opts.map((c, k) => `<i class="${k === look[i] ? 'on' : ''}" data-i="${i}" data-k="${k}" style="background:${hexc(c as number)}"></i>`).join('')}</span></div>`,
  ).join('');
  show(`<h2>Charakter</h2>
    <label class="set-row"><span>Name</span><input id="cname" maxlength="18" value="${esc(settings.name || 'Fundstück')}"></label>
    ${rows}
    <button id="crand" class="ghost">Zufällig</button><button id="cback">Fertig</button>`);
  const apply = () => {
    saveSettings(settings);
    refreshCharRig();
    characterMenu();
  };
  menu.querySelectorAll<HTMLElement>('[data-d]').forEach((b) => (b.onclick = () => {
    const i = +b.dataset.i!;
    look[i] = (look[i] + +b.dataset.d! + LOOK_SIZES[i]) % LOOK_SIZES[i];
    apply();
  }));
  menu.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => (b.onclick = () => {
    look[+b.dataset.i!] = +b.dataset.k!;
    apply();
  }));
  $('#crand').onclick = () => {
    for (let i = 0; i < look.length; i++) look[i] = Math.floor(Math.random() * LOOK_SIZES[i]);
    apply();
  };
  ($('#cname') as HTMLInputElement).onchange = (e) => {
    settings.name = (e.target as HTMLInputElement).value.trim() || 'Fundstück';
    saveSettings(settings);
  };
  $('#cback').onclick = () => {
    charWant = 0;
    mainMenu();
  };
}

function settingsMenu() {
  show('<h2>Einstellungen</h2><div id="sform"></div><button id="sback">Zurück</button>');
  buildSettings($('#sform'), settings, () => {
    audio.volumes.master = settings.master;
    audio.volumes.music = settings.music;
    audio.volumes.sfx = settings.sfx;
    audio.applyVolumes();
  });
  $('#sback').onclick = mainMenu;
}

function helpMenu() {
  show(`<h2>Steuerung</h2><div class="help">${HELP}</div>
    <h3>Tipps</h3><ul class="tips">
    <li>Bäume fällst du mit Axt, Werkzeug oder einem Stein in der Hand (Steine liegen im Geröll), Felsen nur mit der Spitzhacke. Beeren, Pilze und Geröll sammelst du mit <b>E</b>.</li>
    <li>Baue eine <b>Werkbank</b> (Tab → Herstellen). Ofen, Amboss und Arkantisch schalten höhere Stufen frei.</li>
    <li>Nachts kommen stärkere Gegner. Ein Lagerfeuer wärmt, ein Bett setzt deinen Wiederbelebungspunkt.</li>
    <li>Rollen macht kurz unverwundbar. Blockst du im richtigen Moment, <b>parierst</b> du und öffnest den Gegner für einen Konter.</li>
    <li>Vier Verliese bewachen vier <b>Knoten</b>. Setze sie im Faltenland am <b>Sacktor</b> ein. Dahinter wartet der Sackmeister.</li>
    <li>Rote Flächen am Boden zeigen kommende Angriffe. Nicht darin stehen bleiben!</li></ul>
    <button id="hback">Zurück</button>`);
  $('#hback').onclick = mainMenu;
}

// ---------------- Mehrspieler ----------------
let lobbyState: LobbyInfo | null = null;
const lobbyChat: string[] = [];
function mpMenu() {
  show(`<h2>Mehrspieler (Koop)</h2>
    <label class="set-row"><span>Name</span><input id="mpname" maxlength="18" value="${esc(settings.name || 'Fundstück')}"></label>
    <label class="set-row"><span>Server</span><input id="mpurl" value="${esc(settings.server || defaultServerUrl())}"></label>
    <p class="small">Starte den Server mit <code>npm run server</code> (oder <code>npm start</code>). Mitspieler im selben Netz verbinden sich mit <code>ws://DEINE-IP:8080/ws</code>.</p>
    <button id="mpconn">Verbinden</button><button id="mpback" class="ghost">Zurück</button><p id="mperr" class="warn"></p>`);
  $('#mpback').onclick = () => {
    ws?.close();
    ws = null;
    mainMenu();
  };
  $('#mpconn').onclick = async () => {
    const name = ($('#mpname') as HTMLInputElement).value.trim() || 'Fundstück';
    const url = (($('#mpurl') as HTMLInputElement).value.trim()) || defaultServerUrl();
    settings.name = name;
    settings.server = url === defaultServerUrl() ? '' : url;
    saveSettings(settings);
    $('#mperr').textContent = 'Verbinde…';
    ws?.close();
    const c = new WsClient(url, name, settings.look);
    ws = c;
    c.onLobby = onLobbyMsg;
    c.onClose = (r) => {
      if (game && game.transport === c) backToMenu(r);
      else if (ws === c) {
        ws = null;
        mpMenu();
        $('#mperr').textContent = r;
      }
    };
    try {
      await c.ready;
      lobbyBrowser();
    } catch (e) {
      ws = null;
      $('#mperr').textContent = (e as Error).message + ' – läuft der Server?';
    }
  };
}

function lobbyBrowser(list: LobbyInfo[] = []) {
  if (!ws) return mpMenu();
  lobbyState = null;
  const rows = list.length
    ? list.map((l) => `<div class="lobbyrow"><b>${esc(l.name)}</b><span>${l.players.length}/4 · ${l.started ? 'läuft' : 'wartet'}${l.hardcore ? ' · Hardcore' : ''}</span><button data-code="${l.code}">Beitreten</button></div>`).join('')
    : '<p class="small">Keine öffentlichen Lobbys. Erstelle eine!</p>';
  show(`<h2>Lobbys</h2><div class="lobbylist">${rows}</div>
    <div class="row2"><input id="jcode" maxlength="5" placeholder="Code"><button id="jbtn">Per Code beitreten</button></div>
    <h3>Neue Lobby</h3>
    <label class="set-row"><span>Name</span><input id="lname" maxlength="24" value="${esc((settings.name || 'Fundstück') + 's Sack')}"></label>
    <label class="set-row"><span>Seed</span><input id="lseed" maxlength="24" placeholder="zufällig"></label>
    <label class="set-row"><span>Öffentlich</span><input id="lpub" type="checkbox" checked></label>
    <label class="set-row"><span>Hardcore</span><input id="lhc" type="checkbox"></label>
    <button id="lcreate">Lobby erstellen</button><button id="lrefresh" class="ghost">Aktualisieren</button><button id="lback" class="ghost">Trennen</button><p id="mperr" class="warn"></p>`);
  menu.querySelectorAll('[data-code]').forEach((b) => ((b as HTMLElement).onclick = () => ws?.lobby({ t: 'join', code: (b as HTMLElement).dataset.code! })));
  $('#jbtn').onclick = () => ws?.lobby({ t: 'join', code: ($('#jcode') as HTMLInputElement).value.trim().toUpperCase() });
  $('#lcreate').onclick = () =>
    ws?.lobby({ t: 'create', name: ($('#lname') as HTMLInputElement).value, isPublic: ($('#lpub') as HTMLInputElement).checked, seed: ($('#lseed') as HTMLInputElement).value, hardcore: ($('#lhc') as HTMLInputElement).checked });
  $('#lrefresh').onclick = () => ws?.lobby({ t: 'list' });
  $('#lback').onclick = () => {
    ws?.close();
    ws = null;
    mpMenu();
  };
  ws.lobby({ t: 'list' });
}

function lobbyRoom() {
  const l = lobbyState!;
  const meHost = l.players.find((p) => p.id === ws?.myId)?.host;
  const me = l.players.find((p) => p.id === ws?.myId);
  show(`<h2>${esc(l.name)} <small>Code: <b class="code">${l.code}</b></small></h2>
    <p class="small">Seed: ${esc(l.seed)}${l.hardcore ? ' · Hardcore' : ''} · ${l.started ? 'Spiel läuft – Beitritt möglich' : 'Wartet auf Start'}</p>
    <div class="plist">${l.players.map((p) => `<div class="${p.ready ? 'ready' : ''}">${p.host ? '👑 ' : ''}${esc(p.name)}${p.id === ws?.myId ? ' (du)' : ''} <span>${p.ready ? 'bereit' : 'nicht bereit'}</span></div>`).join('')}</div>
    <div class="lchat">${lobbyChat.map((t) => `<div>${esc(t)}</div>`).join('')}</div>
    <div class="row2"><input id="lcin" maxlength="160" placeholder="Nachricht…"><button id="lcsend">Senden</button></div>
    ${l.started ? '<button id="ljoin">Spiel betreten</button>' : `<button id="lready">${me?.ready ? 'Nicht bereit' : 'Bereit'}</button>${meHost ? '<button id="lstart">Spiel starten</button>' : '<p class="small">Der Host startet das Spiel.</p>'}`}
    <button id="lleave" class="ghost">Lobby verlassen</button><p id="mperr" class="warn"></p>`);
  const send = () => {
    const i = $('#lcin') as HTMLInputElement;
    if (i.value.trim()) ws?.lobby({ t: 'lobbyChat', text: i.value.trim() });
    i.value = '';
  };
  $('#lcsend').onclick = send;
  ($('#lcin') as HTMLInputElement).onkeydown = (e) => e.key === 'Enter' && send();
  const rd = menu.querySelector('#lready') as HTMLElement | null;
  if (rd) rd.onclick = () => ws?.lobby({ t: 'ready', ready: !me?.ready });
  const st = menu.querySelector('#lstart') as HTMLElement | null;
  if (st) st.onclick = () => ws?.lobby({ t: 'start' });
  const lj = menu.querySelector('#ljoin') as HTMLElement | null;
  if (lj) lj.onclick = () => ws?.lobby({ t: 'start' });
  $('#lleave').onclick = () => {
    ws?.lobby({ t: 'leave' });
    lobbyBrowser();
  };
}

function onLobbyMsg(m: LobbyMsg) {
  if (game) return;
  switch (m.t) {
    case 'lobbies':
      if (!lobbyState) lobbyBrowser(m.list);
      break;
    case 'lobby':
      lobbyState = m.lobby;
      if (m.lobby) lobbyRoom();
      else lobbyBrowser();
      break;
    case 'lobbyChat':
      lobbyChat.push(`${m.from}: ${m.text}`);
      while (lobbyChat.length > 30) lobbyChat.shift();
      if (lobbyState) lobbyRoom();
      break;
    case 'error': {
      const e = menu.querySelector('#mperr');
      if (e) e.textContent = m.msg;
      break;
    }
    case 'started':
      startOnline();
      break;
  }
}

// ---------------- Spielstart ----------------
function loading(text: string) {
  menu.innerHTML = `<div class="loading"><h1>SACKMEISTER</h1><p>${esc(text)}</p><div class="spinner"></div></div>`;
}
function enterGame(g: Game) {
  menuRunning = false;
  menu.classList.add('hidden');
  game = g;
  g.start();
  renderer.domElement.focus();
}
function startLocal(opts: { seed: number; name: string; hardcore: boolean } | { save: NonNullable<ReturnType<typeof readSave>> }) {
  loading('Die Welt wird in den Sack gestopft…');
  // erst wenn die Kenney-Modelle geladen sind, damit Welt und Bauten sie sofort nutzen
  void kenneyReady.then(() => {
    try {
      const t = new LocalTransport({ ...opts, look: settings.look });
      const g = new Game(renderer, t, ui, settings, (msg) => backToMenu(msg));
      enterGame(g);
    } catch (e) {
      console.error(e);
      mainMenu();
      alert('Fehler beim Starten: ' + (e as Error).message);
    }
  });
}
function startOnline() {
  if (!ws) return;
  loading('Verbinde mit der Koop-Welt…');
  void kenneyReady.then(() => {
    if (!ws) return;
    enterGame(new Game(renderer, ws, ui, settings, (msg) => backToMenu(msg)));
  });
}
function backToMenu(msg?: string) {
  if (game) {
    game.stop();
    game = null;
  }
  ws?.close();
  ws = null;
  lobbyState = null;
  ui.reset();
  menuRunning = true;
  menuClock.getDelta();
  menuLoop();
  audio.setMusic('menu');
  mainMenu();
  if (msg) {
    const p = document.createElement('p');
    p.className = 'warn';
    p.textContent = msg;
    menu.querySelector('.menu-card')?.prepend(p);
  }
}

// Debug-Hilfe für Tests: window.__game
Object.defineProperty(window, '__game', { get: () => game });
menuLoop();
mainMenu();
const autostart = new URLSearchParams(location.search).get('autostart');
if (autostart) startLocal({ seed: seedFromInput(autostart), name: 'Tester', hardcore: false });
