import { POWERUP_MAP, RARITY_COLORS, RARITY_NAMES } from '../../shared/powerups';
// Spiel-UI: HUD, Inventar, Crafting, Fähigkeiten, Karte, Kodex, Pause, Tod, Sieg.
import { Tutorial } from './tutorial';
import * as THREE from 'three';
import { ITEMS, RECIPES, INV_SIZE, HOTBAR, EQUIP_SLOTS, EQUIP_INDEX, TIER_COLORS, STATION_BUILDING, PROCESS, FUEL, NEEDS_FUEL, type Recipe, type Station } from '../../shared/items';
import { SKILLS, BRANCHES, SKILL_MAP, xpForLevel, type Stats } from '../../shared/skills';
import { LORE } from '../../shared/lore';
import { BIOMES, WORLD_HALF, DUNGEON_DEFS } from '../../shared/world';
import type { YouMsg } from '../../shared/protocol';
import type { Game } from '../game/game';
import { icon } from './icons';
import { buildSettings } from './settingsPanel';
import { audio } from '../audio';
import type { Settings } from '../settings';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const el = (tag: string, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

const STATION_NAMES: Record<string, string> = { hand: 'Von Hand', workbench: 'Werkbank', furnace: 'Schmelzofen', anvil: 'Amboss', campfire: 'Lagerfeuer', arcane: 'Arkantisch' };
const BUFF_NAMES: Record<string, string> = { str: 'Stärke', warmstr: 'Feuerkraft', stam: 'Ausdauer', weak: 'Schwäche', cool: 'Kühlung', regen: 'Regeneration', warm: 'Wärme' };

type Panel = '' | 'inv' | 'skills' | 'map' | 'codex' | 'pause' | 'settings' | 'lore' | 'station';

export class UI {
  root: HTMLElement;
  game: Game | null = null;
  you: YouMsg | null = null;
  stats: Stats | null = null;
  panel: Panel = '';
  dead = false;
  ended = false;
  private held: number | null = null;
  private craftCat = 'Alle';
  private toastBox: HTMLElement;
  private tut: Tutorial;
  private bossEl: HTMLElement;
  private promptEl: HTMLElement;
  private subEl: HTMLElement;
  private bannerEl: HTMLElement;
  private hotbarEl: HTMLElement;
  private lockEl: HTMLElement;
  private bars: { hp: HTMLElement; st: HTMLElement; hu: HTMLElement; xp: HTMLElement; hpT: HTMLElement; stT: HTMLElement; huT: HTMLElement; lvl: HTMLElement };
  private ebars: HTMLElement[] = [];
  private subT = 0;
  private bannerT = 0;
  private nodeHpT = 0;
  private fpsT = 0;
  private frames = 0;
  private mapBase: HTMLCanvasElement | null = null;
  private mapT = 0;
  private chatOpen = false;
  private tip: HTMLElement;
  constructor(
    private settings: Settings,
    private onQuit: () => void,
    private onSettings: (s: Settings) => void,
  ) {
    this.root = $('#ui');
    this.root.innerHTML = `
      <div id="hud" class="hidden">
        <div id="vignette"></div>
        <div id="letterbox"><div></div><div></div></div>
        <div id="topbar"><span id="clock"></span><span id="zone"></span><span id="fps"></span></div>
        <div id="bars">
          <div class="lvl" id="lvl">1</div>
          <div class="bar hp"><i></i><b></b></div>
          <div class="bar st"><i></i><b></b></div>
          <div class="bar hu"><i></i><b></b></div>
          <div class="bar xp"><i></i></div>
          <div id="buffs"></div>
        </div>
        <div id="coins">0</div>
        <div id="pubar"></div>
        <div id="hotbar"></div>
        <div id="crosshair"></div>
        <div id="lockon"></div>
        <div id="prompt"></div>
        <div id="nodehp"><span></span><div class="bar"><i></i></div></div>
        <div id="tut" class="hidden"></div>
        <div id="toasts"></div>
        <div id="bossbar"><div class="bname"></div><div class="btitle"></div><div class="bar"><i></i><s></s></div><div class="batk"></div></div>
        <div id="banner"><h2></h2><p></p></div>
        <div id="subtitle"></div>
        <div id="ebars"></div>
        <div id="chat"><div id="chatlog"></div><input id="chatin" maxlength="160" placeholder="Nachricht… (Enter)"></div>
        <div id="hint">Tab Inventar · K Fähigkeiten · M Karte · L Kodex · Esc Pause</div>
      </div>
      <div id="panel" class="hidden"></div>
      <div id="death" class="hidden overlay"><h1>DU BIST GEFALLEN</h1><p id="deathtxt"></p><button id="respawnbtn">Wiederbeleben</button><button id="deathquit" class="ghost">Hauptmenü</button></div>
      <div id="tip" class="hidden"></div>`;
    this.toastBox = $('#toasts');
    this.tut = new Tutorial($('#tut'));
    this.bossEl = $('#bossbar');
    this.promptEl = $('#prompt');
    this.subEl = $('#subtitle');
    this.bannerEl = $('#banner');
    this.hotbarEl = $('#hotbar');
    this.lockEl = $('#lockon');
    this.tip = $('#tip');
    this.bars = {
      hp: $('#bars .hp i'),
      st: $('#bars .st i'),
      hu: $('#bars .hu i'),
      xp: $('#bars .xp i'),
      hpT: $('#bars .hp b'),
      stT: $('#bars .st b'),
      huT: $('#bars .hu b'),
      lvl: $('#lvl'),
    };
    for (let i = 0; i < HOTBAR; i++) {
      const s = el('div', 'slot');
      s.dataset.i = String(i);
      s.innerHTML = `<span class="key">${i + 1}</span>`;
      s.onclick = () => this.game?.select(i);
      this.hotbarEl.appendChild(s);
    }
    $('#respawnbtn').onclick = () => {
      this.game?.act({ k: 'respawn' });
    };
    $('#deathquit').onclick = () => this.quit();
    addEventListener('keydown', (e) => this.onKey(e));
    const chatIn = $<HTMLInputElement>('#chatin');
    chatIn.onkeydown = (e) => {
      if (e.key === 'Enter') {
        const t = chatIn.value.trim();
        if (t) this.game?.act({ k: 'chat', text: t });
        chatIn.value = '';
        this.closeChat();
        e.stopPropagation();
      } else if (e.key === 'Escape') {
        this.closeChat();
        e.stopPropagation();
      }
    };
  }

  // ---------------- Lebenszyklus ----------------
  onGameReady(g: Game) {
    this.game = g;
    this.ended = false;
    $('#hud').classList.remove('hidden');
    $('#chat').classList.toggle('hidden', g.transport.local);
    this.mapBase = null;
  }
  reset() {
    this.game = null;
    this.you = null;
    this.panel = '';
    this.dead = false;
    this.ended = false;
    $('#hud').classList.add('hidden');
    $('#panel').classList.add('hidden');
    $('#death').classList.add('hidden');
    this.bossBar(null);
    this.toastBox.innerHTML = '';
    $('#chatlog').innerHTML = '';
    document.querySelectorAll('.endscreen').forEach((e) => e.remove());
    this.letterbox(false);
  }
  anyOpen() {
    return this.panel !== '' || this.dead || this.ended || this.chatOpen;
  }
  blocking() {
    return this.panel === 'pause' || this.panel === 'settings' || this.ended || this.chatOpen;
  }

  private onKey(e: KeyboardEvent) {
    const g = this.game;
    if (!g || !g.ready || this.ended) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (g.intro >= 0 || g.victory >= 0) return;
    const toggle = (p: Panel) => {
      if (this.panel === p) this.close();
      else this.open(p);
    };
    switch (e.code) {
      case 'Tab':
      case 'KeyI':
        e.preventDefault();
        if (this.panel === 'pause' || this.dead) return;
        toggle('inv');
        break;
      case 'KeyK':
        if (this.panel === 'pause' || this.dead) return;
        toggle('skills');
        break;
      case 'KeyM':
        if (this.panel === 'pause' || this.dead) return;
        toggle('map');
        break;
      case 'KeyL':
        if (this.panel === 'pause' || this.dead) return;
        toggle('codex');
        break;
      case 'Escape':
        if (this.panel === 'settings') this.open('pause');
        else if (this.panel && this.panel !== 'pause') this.close();
        else if (this.panel === 'pause') this.close();
        else if (!this.dead) this.open('pause');
        break;
      case 'Enter':
        if (!g.transport.local && !this.panel) this.openChat();
        break;
    }
  }
  openPause() {
    if (!this.panel) this.open('pause');
  }
  open(p: Panel) {
    this.panel = p;
    this.held = null;
    this.game?.input.unlock();
    this.game?.setPaused(p === 'pause' || p === 'settings');
    this.render();
    audio.play('ui');
  }
  close() {
    this.panel = '';
    this.held = null;
    $('#panel').classList.add('hidden');
    this.tip.classList.add('hidden');
    this.game?.setPaused(false);
    if (!this.dead) this.game?.input.lock();
  }
  private openChat() {
    this.chatOpen = true;
    this.game?.input.unlock();
    const i = $<HTMLInputElement>('#chatin');
    i.classList.add('on');
    setTimeout(() => i.focus(), 0);
  }
  private closeChat() {
    this.chatOpen = false;
    const i = $<HTMLInputElement>('#chatin');
    i.classList.remove('on');
    i.blur();
    this.game?.input.lock();
  }
  chatLine(text: string) {
    const log = $('#chatlog');
    const d = el('div', '', esc(text));
    log.appendChild(d);
    while (log.children.length > 8) log.firstChild!.remove();
  }
  private quit() {
    if (this.game) {
      this.game.save();
      this.onQuit();
    }
  }

  // ---------------- Daten ----------------
  onYou(y: YouMsg, st: Stats) {
    this.you = y;
    this.stats = st;
    // Hotbar
    const slots = this.hotbarEl.children;
    for (let i = 0; i < HOTBAR; i++) {
      const s = slots[i] as HTMLElement;
      const it = y.inv[i];
      s.classList.toggle('sel', y.sel === i);
      s.innerHTML = `<span class="key">${i + 1}</span>` + (it ? `<img src="${icon(it.id)}"><span class="n">${it.n > 1 ? it.n : ''}</span>` : '');
      s.title = it ? ITEMS[it.id].name : '';
    }
    this.bars.lvl.textContent = String(y.lvl);
    $('#coins').textContent = String(y.coins);
    $('#pubar').innerHTML = Object.entries(y.pu)
      .map(([id, n]) => {
        const d = POWERUP_MAP[id];
        if (!d) return '';
        const c = '#' + d.color.toString(16).padStart(6, '0');
        const r = '#' + RARITY_COLORS[d.rarity].toString(16).padStart(6, '0');
        return `<span class="pu" style="--c:${c};--r:${r}" title="${d.name} (${RARITY_NAMES[d.rarity]}): ${d.desc}"><i></i>${n > 1 ? `<b>${n}</b>` : ''}</span>`;
      })
      .join('');
    const bf = $('#buffs');
    bf.innerHTML = Object.entries(y.buffs)
      .map(([k, v]) => `<span class="buff ${k === 'weak' ? 'bad' : ''}">${BUFF_NAMES[k] ?? k} ${v}s</span>`)
      .join('') + (y.cold ? '<span class="buff bad">Kälte</span>' : '') + (y.hunger <= 0 ? '<span class="buff bad">Verhungern</span>' : '');
    if (this.panel === 'inv' || this.panel === 'skills' || this.panel === 'codex' || this.panel === 'station') this.render();
  }

  // ---------------- HUD-Elemente ----------------
  toast(text: string, kind = 'info') {
    if (!text) return;
    // gleiche Meldung steht schon da (z. B. bei jedem Schlag): nicht stapeln
    const last = this.toastBox.lastElementChild as HTMLElement | null;
    if (last && !last.classList.contains('out') && last.textContent === text) return;
    const t = el('div', 'toast ' + kind, esc(text));
    this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 6) this.toastBox.firstChild!.remove();
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4800);
  }
  gain(id: string, n: number) {
    const d = ITEMS[id];
    if (!d) return;
    const t = el('div', 'toast gain', `<img src="${icon(id)}"> +${n} ${esc(d.name)}`);
    this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 6) this.toastBox.firstChild!.remove();
    setTimeout(() => t.classList.add('out'), 2400);
    setTimeout(() => t.remove(), 3000);
  }
  banner(title: string, sub = '') {
    $('h2', this.bannerEl).textContent = title;
    $('p', this.bannerEl).textContent = sub;
    this.bannerEl.classList.add('on');
    this.bannerT = 4;
  }
  bossTitle(name: string, title: string) {
    this.banner(name.toUpperCase(), title);
    this.bannerEl.classList.add('boss');
    this.bannerT = 4.5;
  }
  subtitle(name: string, text: string) {
    this.subEl.innerHTML = `<b>${esc(name)}:</b> „${esc(text)}“`;
    this.subEl.classList.add('on');
    this.subT = 4.5;
  }
  nodeHp(name: string, hp: number, max: number) {
    const n = $('#nodehp');
    $('span', n).textContent = name;
    $<HTMLElement>('i', n).style.width = Math.max(0, (hp / max) * 100) + '%';
    n.classList.add('on');
    this.nodeHpT = 2;
  }
  bossBar(b: { name: string; title: string; hp: number; phase: number; sh: number; def: string } | null) {
    if (!b) {
      this.bossEl.classList.remove('on');
      return;
    }
    this.bossEl.classList.add('on');
    $('.bname', this.bossEl).textContent = b.name.toUpperCase();
    const phases = b.def === 'sackmeister' ? ['I', 'II', 'III'][b.phase] : b.phase > 0 ? 'wütend' : '';
    $('.btitle', this.bossEl).textContent = b.title + (phases ? ` · Phase ${phases}` : '') + (b.sh === 1 ? ' · VERKNOTET (90% Schutz)' : b.sh === 2 ? ' · VERWUNDBAR!' : '');
    $<HTMLElement>('.bar i', this.bossEl).style.width = b.hp * 100 + '%';
    this.bossEl.classList.toggle('shield', b.sh === 1);
    this.bossEl.classList.toggle('broken', b.sh === 2);
    this.bossEl.dataset.phase = String(b.phase);
  }
  bossAttack(name: string) {
    const a = $('.batk', this.bossEl);
    a.textContent = name;
    a.classList.remove('flash');
    void a.offsetWidth;
    a.classList.add('flash');
  }
  letterbox(on: boolean) {
    $('#letterbox').classList.toggle('on', on);
    $('#bars').classList.toggle('hidden', on);
    this.hotbarEl.classList.toggle('hidden', on);
  }
  showDeath(respawnIn: number, hardcore: boolean) {
    this.dead = true;
    this.panel = '';
    $('#panel').classList.add('hidden');
    $('#death').classList.remove('hidden');
    $('#respawnbtn').classList.toggle('hidden', hardcore);
    this.updateDeath(respawnIn);
  }
  updateDeath(respawnIn: number) {
    const hc = !!this.game?.welcome?.hardcore;
    $('#deathtxt').textContent = hc ? 'Hardcore: Dieser Lauf ist vorbei.' : respawnIn > 0.5 ? `Wiederbelebung möglich in ${Math.ceil(respawnIn)} s` : 'Leertaste oder Knopf: am Bett / Startpunkt erwachen. Gegenstände bleiben erhalten.';
    ($('#respawnbtn') as HTMLButtonElement).disabled = respawnIn > 0.5;
  }
  hideDeath() {
    this.dead = false;
    $('#death').classList.add('hidden');
    this.game?.input.lock();
  }
  showLore(page: number) {
    const p = LORE[page];
    if (!p) return;
    this.panel = 'lore';
    this.game?.input.unlock();
    const box = $('#panel');
    box.className = 'panel lore';
    box.innerHTML = `<div class="paper"><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p><button id="lclose">Schließen (Esc)</button></div>`;
    $('#lclose', box).onclick = () => this.close();
    audio.play('whisper');
  }
  showVictory(d: any) {
    this.ended = true;
    this.panel = '';
    $('#panel').classList.add('hidden');
    const s = el('div', 'endscreen victory overlay');
    const mins = Math.floor((d?.time ?? 0) / 60);
    const rows = (d?.players ?? []).map((p: any) => `<tr><td>${esc(p.name)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.dmg}</td></tr>`).join('');
    s.innerHTML = `<h1>DER SACK IST OFFEN</h1>
      <p class="lead">Der Sackmeister ist besiegt. Der Urbeutel gehört nun euch – und mit ihm das <b style="color:#8fffd0">Urbeutel-Amulett</b>.</p>
      <div class="stats"><div><b>Tag</b>${d?.day ?? '?'}</div><div><b>Spielzeit</b>${mins} min</div><div><b>Besiegte Gegner</b>${d?.kills ?? 0}</div></div>
      <table><tr><th>Held</th><th>Kills</th><th>Tode</th><th>Schaden</th></tr>${rows}</table>
      <p class="small">„Na gut… dann… eben… zu.“ – Die Welt hört auf, sich zu falten. Fürs Erste.</p>
      <div class="btns"><button id="vcont">Weiterspielen</button><button id="vquit" class="ghost">Hauptmenü</button></div>`;
    document.body.appendChild(s);
    $('#vcont', s).onclick = () => {
      s.remove();
      this.ended = false;
      if (this.game) this.game.victory = -1;
      this.game?.input.lock();
    };
    $('#vquit', s).onclick = () => {
      s.remove();
      this.quit();
    };
  }
  showGameOver(d: any) {
    this.ended = true;
    $('#death').classList.add('hidden');
    const s = el('div', 'endscreen gameover overlay');
    s.innerHTML = `<h1>DER SACK BLEIBT ZU</h1><p class="lead">Hardcore-Lauf beendet an Tag ${d?.day ?? '?'} nach ${Math.floor((d?.time ?? 0) / 60)} Minuten.</p><div class="btns"><button id="gq">Hauptmenü</button></div>`;
    document.body.appendChild(s);
    $('#gq', s).onclick = () => {
      s.remove();
      this.onQuit();
    };
  }

  // ---------------- Panels ----------------
  render() {
    const box = $('#panel');
    const g = this.game;
    if (!g || !this.panel) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    box.className = 'panel ' + this.panel;
    if (this.panel === 'inv') this.renderInventory(box, g);
    else if (this.panel === 'station') this.renderStation(box, g);
    else if (this.panel === 'skills') this.renderSkills(box);
    else if (this.panel === 'map') this.renderMap(box, g);
    else if (this.panel === 'codex') this.renderCodex(box, g);
    else if (this.panel === 'pause') this.renderPause(box, g);
    else if (this.panel === 'settings') this.renderSettings(box);
  }

  private slotEl(idx: number, id: string | null, n: number, label = '') {
    const s = el('div', 'slot' + (this.held === idx ? ' held' : '') + (idx < HOTBAR ? ' hb' : ''));
    if (label && !id) s.innerHTML = `<span class="lbl">${label}</span>`;
    if (id) {
      const d = ITEMS[id];
      s.innerHTML = `<img src="${icon(id)}"><span class="n">${n > 1 ? n : ''}</span>`;
      s.style.borderColor = d.tier > 0 ? hex(TIER_COLORS[d.tier]) : '';
      s.onmouseenter = (e) => this.showTip(id, e);
      s.onmousemove = (e) => this.moveTip(e);
      s.onmouseleave = () => this.tip.classList.add('hidden');
    }
    s.onmousedown = (e) => {
      e.preventDefault();
      const g = this.game!;
      if (e.button === 2) {
        if (idx >= 100) {
          const free = this.you!.inv.findIndex((x) => !x);
          if (free >= 0) g.act({ k: 'move', from: idx, to: free });
          else this.toast('Inventar voll.', 'warn');
        } else if (id) g.act({ k: 'use', slot: idx });
        return;
      }
      if (e.shiftKey && id && idx < 100) {
        // Schnell zwischen Hotbar und Rucksack verschieben
        const range = idx < HOTBAR ? [HOTBAR, INV_SIZE] : [0, HOTBAR];
        let to = -1;
        for (let i = range[0]; i < range[1]; i++) if (!this.you!.inv[i] || this.you!.inv[i]!.id === id) {
          to = i;
          if (this.you!.inv[i]) break;
        }
        if (to >= 0) g.act({ k: 'move', from: idx, to });
        return;
      }
      if (this.held === null) {
        if (id) this.held = idx;
      } else {
        if (this.held !== idx) g.act({ k: 'move', from: this.held, to: idx });
        this.held = null;
      }
      this.render();
    };
    s.oncontextmenu = (e) => e.preventDefault();
    return s;
  }
  private showTip(id: string, e: MouseEvent) {
    const d = ITEMS[id];
    const lines: string[] = [`<b style="color:${d.tier ? hex(TIER_COLORS[d.tier]) : '#fff'}">${esc(d.name)}</b>`];
    if (d.weapon) lines.push(`Schaden ${d.weapon.damage.toFixed(0)} · Reichweite ${d.weapon.range.toFixed(1)} · Tempo ${d.weapon.speed.toFixed(2)}`, `Krit ${(d.weapon.crit * 100).toFixed(0)}% · Ausdauer ${d.weapon.stamina}`);
    if (d.tool) lines.push(`${d.tool.type === 'axe' ? 'Axt' : 'Spitzhacke'} · Stufe ${d.tool.tier} · Kraft ${d.tool.power}`);
    if (d.armor) lines.push(`Rüstung ${d.armor.armor}${d.armor.warm ? ' · wärmt' : ''}`);
    if (d.food) lines.push(`Sättigung +${d.food.hunger}${d.food.heal ? ` · Heilung ${d.food.heal > 0 ? '+' : ''}${d.food.heal}` : ''}${d.food.buff ? ` · ${BUFF_NAMES[d.food.buff] ?? d.food.buff}` : ''}`);
    if (d.trinket) lines.push(Object.entries(d.trinket).map(([k, v]) => `${k} +${v}`).join(', '));
    if (d.desc) lines.push(`<i>${esc(d.desc)}</i>`);
    lines.push('<small>Klick: aufnehmen/ablegen · Rechtsklick: benutzen/ausrüsten · Shift: verschieben</small>');
    this.tip.innerHTML = lines.join('<br>');
    this.tip.classList.remove('hidden');
    this.moveTip(e);
  }
  private moveTip(e: MouseEvent) {
    this.tip.style.left = Math.min(innerWidth - 280, e.clientX + 16) + 'px';
    this.tip.style.top = Math.min(innerHeight - 160, e.clientY + 12) + 'px';
  }
  private count(id: string) {
    let n = 0;
    for (const s of this.you?.inv ?? []) if (s?.id === id) n += s.n;
    return n;
  }

  private renderInventory(box: HTMLElement, g: Game) {
    const y = this.you;
    if (!y) return;
    this.tip.classList.add('hidden');
    box.innerHTML = '';
    const left = el('div', 'col inv-col');
    left.appendChild(el('h3', '', 'Ausrüstung'));
    const eq = el('div', 'equip');
    const names: Record<string, string> = { head: 'Kopf', chest: 'Brust', legs: 'Beine', trinket: 'Talisman' };
    for (const s of EQUIP_SLOTS) eq.appendChild(this.slotEl(EQUIP_INDEX[s], y.eq[s], 1, names[s]));
    left.appendChild(eq);
    const st = this.stats!;
    left.appendChild(el('div', 'statline', `❤ ${y.hp}/${y.mhp} · ⚡ ${Math.round(st.maxStamina)} · 🛡 ${Math.round(st.armor)} · Krit ${Math.round(st.crit * 100)}%`));
    left.appendChild(el('h3', '', 'Rucksack'));
    const grid = el('div', 'grid');
    for (let i = HOTBAR; i < INV_SIZE; i++) grid.appendChild(this.slotEl(i, y.inv[i]?.id ?? null, y.inv[i]?.n ?? 0));
    left.appendChild(grid);
    left.appendChild(el('h3', '', 'Schnellleiste'));
    const hb = el('div', 'grid hbgrid');
    for (let i = 0; i < HOTBAR; i++) hb.appendChild(this.slotEl(i, y.inv[i]?.id ?? null, y.inv[i]?.n ?? 0));
    left.appendChild(hb);
    const drop = el('button', 'ghost small', 'Gehaltenes wegwerfen');
    drop.onclick = () => {
      if (this.held !== null && this.held < 100) g.act({ k: 'drop', slot: this.held, all: true });
      this.held = null;
    };
    left.appendChild(drop);
    box.append(left, this.recipePanel(g, 'hand', 'Von Hand herstellen <small>Werkbank, Ofen & Co. öffnest du mit E</small>'));
  }

  stationId = -1;
  openStation(id: number) {
    this.stationId = id;
    this.open('station');
  }
  /** Stationsfenster: Ofen/Lagerfeuer mit Plätzen + nur die Rezepte dieser Station. */
  private renderStation(box: HTMLElement, g: Game) {
    const y = this.you;
    const b = g.wv.buildings.get(this.stationId);
    if (!y || !b) return this.close();
    const type: string = b.userData.type;
    const station = (Object.keys(STATION_BUILDING) as Station[]).find((k) => STATION_BUILDING[k] === type);
    this.tip.classList.add('hidden');
    box.innerHTML = '';
    const left = el('div', 'col inv-col');
    const pz = g.pz.get(this.stationId);
    if (pz && PROCESS[type]) {
      left.appendChild(el('h3', '', `${esc(ITEMS[type]?.name ?? type)} <small>${NEEDS_FUEL[type] ? 'Brennstoff unten, Material oben' : 'Rohes hineinlegen'}</small>`));
      const row = el('div', 'pzrow');
      const slot = (k: 'in' | 'fuel' | 'out', label: string) => {
        const st = pz[k];
        const e = el('div', 'slot pz-' + k);
        e.innerHTML = st ? `<img src="${icon(st.id)}"><span class="n">${st.n > 1 ? st.n : ''}</span>` : `<span class="lbl">${label}</span>`;
        e.title = st ? `${ITEMS[st.id].name} – Klick: herausnehmen` : label;
        e.onclick = () => st && g.act({ k: 'btake', id: this.stationId, slot: k });
        return e;
      };
      const mid = el('div', 'pzmid');
      mid.appendChild(slot('in', 'Material'));
      if (NEEDS_FUEL[type]) {
        const fire = el('div', 'pzfire' + (pz.burn > 0 ? ' on' : ''));
        mid.appendChild(fire);
        mid.appendChild(slot('fuel', 'Brennstoff'));
      }
      const arrow = el('div', 'pzarrow');
      arrow.innerHTML = `<i style="width:${Math.round(pz.prog * 100)}%"></i>`;
      row.append(mid, arrow, slot('out', 'Ergebnis'));
      left.appendChild(row);
      const hint = Object.entries(PROCESS[type]).map(([i, r]) => `${r.n > 1 ? r.n + '× ' : ''}${ITEMS[i].name} → ${ITEMS[r.out].name}`).join(' · ');
      left.appendChild(el('div', 'statline', esc(hint) + (NEEDS_FUEL[type] ? `<br>Brennstoff: ${Object.keys(FUEL).map((f) => ITEMS[f].name).join(', ')}` : '')));
    }
    left.appendChild(el('h3', '', 'Rucksack <small>Klick legt in die Station</small>'));
    const grid = el('div', 'grid');
    for (let i = 0; i < INV_SIZE; i++) {
      const it = y.inv[i];
      const s = el('div', 'slot' + (i < HOTBAR ? ' hb' : ''));
      if (it) s.innerHTML = `<img src="${icon(it.id)}"><span class="n">${it.n > 1 ? it.n : ''}</span>`;
      const usable = it && pz && (PROCESS[type]?.[it.id] || (NEEDS_FUEL[type] && FUEL[it.id] !== undefined));
      if (pz && it && !usable) s.classList.add('dim');
      s.onclick = () => {
        if (!it || !pz) return;
        if (PROCESS[type]?.[it.id]) g.act({ k: 'bput', id: this.stationId, slot: 'in', from: i });
        else if (NEEDS_FUEL[type] && FUEL[it.id] !== undefined) g.act({ k: 'bput', id: this.stationId, slot: 'fuel', from: i });
        audio.play('ui');
      };
      if (it) {
        s.onmouseenter = (e) => this.showTip(it.id, e);
        s.onmousemove = (e) => this.moveTip(e);
        s.onmouseleave = () => this.tip.classList.add('hidden');
      }
      grid.appendChild(s);
    }
    left.appendChild(grid);
    box.appendChild(left);
    if (station && RECIPES.some((r) => r.station === station)) box.appendChild(this.recipePanel(g, station, `${STATION_NAMES[station]}: herstellen`));
  }

  private recipePanel(g: Game, station: Station, title: string) {
    const right = el('div', 'col craft-col');
    right.appendChild(el('h3', '', title));
    const cats = ['Alle', 'Werkzeug', 'Waffen', 'Rüstung', 'Bauen', 'Material', 'Nahrung', 'Magie'];
    const tabs = el('div', 'tabs');
    for (const c of cats) {
      const b = el('button', c === this.craftCat ? 'on' : '', c);
      b.onclick = () => {
        this.craftCat = c;
        this.render();
      };
      tabs.appendChild(b);
    }
    right.appendChild(tabs);
    const list = el('div', 'recipes');
    const recipes = RECIPES.filter((r) => r.station === station && (this.craftCat === 'Alle' || r.cat === this.craftCat));
    const avail = (r: Recipe) => Object.entries(r.inputs).every(([id, n]) => this.count(id) >= n);
    const near = (_r: Recipe) => true;
    recipes.sort((a, b) => Number(near(b) && avail(b)) - Number(near(a) && avail(a)) || Number(near(b)) - Number(near(a)) || ITEMS[a.out].tier - ITEMS[b.out].tier);
    for (const r of recipes) {
      const d = ITEMS[r.out];
      const ok = avail(r) && near(r);
      const row = el('div', 'recipe' + (ok ? ' ok' : near(r) ? '' : ' far'));
      const ins = Object.entries(r.inputs)
        .map(([id, n]) => {
          const have = this.count(id);
          return `<span class="${have >= n ? 'have' : 'miss'}"><img src="${icon(id)}">${have}/${n} ${esc(ITEMS[id].name)}</span>`;
        })
        .join('');
      row.innerHTML = `<img class="out" src="${icon(r.out)}"><div class="rinfo"><b style="color:${d.tier ? hex(TIER_COLORS[d.tier]) : '#eee'}">${esc(d.name)}${r.count > 1 ? ' ×' + r.count : ''}</b><small>${STATION_NAMES[r.station]}</small><div class="ins">${ins}</div></div>`;
      const btn = el('button', '', 'Herstellen');
      (btn as HTMLButtonElement).disabled = !ok;
      btn.title = 'Shift: 5×';
      btn.onclick = (e) => {
        g.act({ k: 'craft', recipe: r.id, times: (e as MouseEvent).shiftKey ? 5 : 1 });
        audio.play('craft');
      };
      row.appendChild(btn);
      row.onmouseenter = (e) => this.showTip(r.out, e);
      row.onmousemove = (e) => this.moveTip(e);
      row.onmouseleave = () => this.tip.classList.add('hidden');
      list.appendChild(row);
    }
    right.appendChild(list);
    return right;
  }

  private renderSkills(box: HTMLElement) {
    const y = this.you;
    if (!y) return;
    const owned = new Set(y.skills);
    box.innerHTML = `<h2>Fähigkeitsbaum <small>Stufe ${y.lvl} · ${y.sp} Punkte verfügbar · EP ${y.xp}/${xpForLevel(y.lvl)}</small></h2>`;
    const wrap = el('div', 'skilltree');
    for (const b of BRANCHES) {
      const col = el('div', 'branch');
      col.innerHTML = `<h3 style="color:${b.color}">${b.name}</h3>`;
      for (const s of SKILLS.filter((x) => x.branch === b.id)) {
        const has = owned.has(s.id);
        const can = !has && y.sp >= s.cost && (!s.req || owned.has(s.req));
        const n = el('div', 'skill' + (has ? ' has' : can ? ' can' : '') + (s.capstone ? ' cap' : ''));
        n.style.setProperty('--c', b.color);
        n.innerHTML = `<b>${esc(s.name)}</b><span>${esc(s.desc)}</span><em>${has ? 'Erlernt' : `${s.cost} Punkt${s.cost > 1 ? 'e' : ''}`}</em>`;
        n.onclick = () => {
          if (can) {
            this.game?.act({ k: 'skill', id: s.id });
            audio.play('level');
          } else if (!has) this.toast(s.req && !owned.has(s.req) ? `Benötigt zuerst: ${SKILL_MAP[s.req].name}` : 'Nicht genug Fähigkeitspunkte.', 'warn');
        };
        col.appendChild(n);
      }
      wrap.appendChild(col);
    }
    box.appendChild(wrap);
  }

  private renderMap(box: HTMLElement, g: Game) {
    box.innerHTML = '<h2>Karte des Urbeutels <small>Nur erkundete Gebiete werden angezeigt</small></h2>';
    const cv = document.createElement('canvas');
    cv.width = cv.height = 640;
    cv.className = 'mapcv';
    box.appendChild(cv);
    const legend = el('div', 'legend', BIOMES.map((b) => `<span><i style="background:${hex(b.ground)}"></i>${b.name}</span>`).join('') + '<span><i class="m-you"></i>Du</span><span><i class="m-poi"></i>Ort</span>');
    box.appendChild(legend);
    this.drawMap(cv, g);
  }
  private drawMap(cv: HTMLCanvasElement, g: Game) {
    const w = g.world;
    const S = 640;
    if (!this.mapBase) {
      const b = document.createElement('canvas');
      b.width = b.height = 160;
      const c = b.getContext('2d')!;
      const img = c.createImageData(160, 160);
      for (let j = 0; j < 160; j++)
        for (let i = 0; i < 160; i++) {
          const x = -WORLD_HALF + (i + 0.5) * (2 * WORLD_HALF / 160);
          const z = -WORLD_HALF + (j + 0.5) * (2 * WORLD_HALF / 160);
          const h = w.rawHeight(x, z);
          const col = new THREE.Color();
          if (h < 0) col.set(0x1e5a8a).multiplyScalar(Math.max(0.5, 1 + h * 0.03));
          else if (w.isLava(x, z)) col.set(0xff5010);
          else col.set(BIOMES[w.biomeAt(x, z)].ground).multiplyScalar(0.75 + Math.min(0.5, h / 80));
          const k = (j * 160 + i) * 4;
          img.data[k] = col.r * 255;
          img.data[k + 1] = col.g * 255;
          img.data[k + 2] = col.b * 255;
          img.data[k + 3] = 255;
        }
      c.putImageData(img, 0, 0);
      this.mapBase = b;
    }
    const c = cv.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#0a0d12';
    c.fillRect(0, 0, S, S);
    c.drawImage(this.mapBase, 0, 0, S, S);
    // Nebel des Unerforschten
    const cell = S / 96;
    c.fillStyle = 'rgba(10,13,18,0.94)';
    for (let j = 0; j < 96; j++) for (let i = 0; i < 96; i++) if (!g.explored[j * 96 + i]) c.fillRect(i * cell - 0.5, j * cell - 0.5, cell + 1, cell + 1);
    const toMap = (x: number, z: number) => [((x + WORLD_HALF) / (2 * WORLD_HALF)) * S, ((z + WORLD_HALF) / (2 * WORLD_HALF)) * S];
    const seen = (x: number, z: number) => {
      const i = Math.floor(((x + WORLD_HALF) / (2 * WORLD_HALF)) * 96);
      const j = Math.floor(((z + WORLD_HALF) / (2 * WORLD_HALF)) * 96);
      return g.explored[j * 96 + i] === 1;
    };
    c.font = 'bold 12px system-ui';
    c.textAlign = 'center';
    for (const s of w.structures) {
      if (!seen(s.x, s.z)) continue;
      const [mx, my] = toMap(s.x, s.z);
      const special = s.kind === 'entrance' || s.kind === 'gate' || s.kind === 'caldera';
      c.fillStyle = special ? '#ffd24a' : s.kind === 'shrine' ? '#8fffd0' : '#ddd';
      c.beginPath();
      c.arc(mx, my, special ? 6 : 3.5, 0, Math.PI * 2);
      c.fill();
      if (special) {
        let name = s.name;
        if (s.kind === 'entrance') {
          const dd = DUNGEON_DEFS.find((d) => d.biome === s.biome);
          if (dd) name = dd.name + (g.bossesDone.has(dd.boss) ? ' ✓' : '');
        }
        if (s.kind === 'gate') name = `Sacktor (${g.knots.length}/4)`;
        c.fillStyle = '#000a';
        c.fillText(name, mx + 1, my - 9);
        c.fillStyle = '#fff';
        c.fillText(name, mx, my - 10);
      }
    }
    for (const b of g.wv.buildings.values()) {
      if (b.userData.type !== 'bed' && b.userData.type !== 'campfire') continue;
      const [mx, my] = toMap(b.position.x, b.position.z);
      c.fillStyle = b.userData.type === 'bed' ? '#6ab0ff' : '#ff9a40';
      c.fillRect(mx - 3, my - 3, 6, 6);
    }
    for (const r of g.remotes.values()) {
      const [mx, my] = toMap(r.rig.root.position.x, r.rig.root.position.z);
      c.fillStyle = hex(r.snap.c);
      c.beginPath();
      c.arc(mx, my, 5, 0, Math.PI * 2);
      c.fill();
    }
    if (g.zoneKind === 'island') {
      const [mx, my] = toMap(g.player.pos.x, g.player.pos.z);
      c.save();
      c.translate(mx, my);
      c.rotate(-g.player.yaw);
      c.fillStyle = '#fff';
      c.strokeStyle = '#000';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 9);
      c.lineTo(6, -6);
      c.lineTo(-6, -6);
      c.closePath();
      c.stroke();
      c.fill();
      c.restore();
    } else {
      c.fillStyle = '#fff';
      c.fillText(g.zoneKind === 'arena' ? 'Du befindest dich im Inneren des Sacks.' : 'Du befindest dich in einem Verlies.', S / 2, 24);
    }
  }

  private renderCodex(box: HTMLElement, g: Game) {
    const y = this.you;
    const found = new Set(y?.lore ?? []);
    box.innerHTML = `<h2>Kodex <small>${found.size}/${LORE.length} Seiten gefunden · Knoten: ${g.knots.length}/4 eingesetzt</small></h2>`;
    const list = el('div', 'codex');
    LORE.forEach((p, i) => {
      const d = el('div', 'page' + (found.has(i) ? '' : ' locked'));
      d.innerHTML = found.has(i) ? `<b>${esc(p.title)}</b><p>${esc(p.text)}</p>` : '<b>???</b><p>Finde Runensteine in Ruinen, Schreinen und Verliesen.</p>';
      list.appendChild(d);
    });
    box.appendChild(list);
    const bosses = el('div', 'bosslist');
    bosses.innerHTML =
      '<h3>Wächter der Knoten</h3>' +
      DUNGEON_DEFS.map((d) => `<div class="${g.bossesDone.has(d.boss) ? 'done' : ''}">${esc(d.name)} – ${g.bossesDone.has(d.boss) ? 'besiegt' : 'unbesiegt'}</div>`).join('') +
      `<div class="${g.bossesDone.has('glutkoloss') ? 'done' : ''}">Glutkoloss (geheim, Vulkankrater) – ${g.bossesDone.has('glutkoloss') ? 'besiegt' : '???'}</div>`;
    box.appendChild(bosses);
  }

  private renderPause(box: HTMLElement, g: Game) {
    box.innerHTML = `<div class="menu-card"><h2>${g.transport.local ? 'Pause' : 'Menü (das Spiel läuft weiter)'}</h2>
      <button id="presume">Weiterspielen</button>
      ${g.transport.local ? '<button id="psave">Speichern</button>' : ''}
      <button id="pset">Einstellungen</button>
      <button id="phelp" class="ghost">Steuerung</button>
      <button id="pquit" class="ghost">${g.transport.local ? 'Speichern & Hauptmenü' : 'Lobby verlassen'}</button>
      <div id="phelptxt" class="hidden help">${HELP}</div></div>`;
    $('#presume', box).onclick = () => this.close();
    const sv = box.querySelector('#psave') as HTMLElement | null;
    if (sv) sv.onclick = () => this.toast(g.save() ? 'Spiel gespeichert.' : 'Speichern nicht möglich.', 'good');
    $('#pset', box).onclick = () => this.open('settings');
    $('#phelp', box).onclick = () => $('#phelptxt', box).classList.toggle('hidden');
    $('#pquit', box).onclick = () => this.quit();
  }
  private renderSettings(box: HTMLElement) {
    box.innerHTML = '<div class="menu-card"><h2>Einstellungen</h2><div id="setform"></div><button id="sback">Zurück</button></div>';
    buildSettings($('#setform', box), this.settings, (s) => this.onSettings(s));
    $('#sback', box).onclick = () => this.open('pause');
  }

  // ---------------- pro Frame ----------------
  frame(dt: number, g: Game) {
    const y = this.you;
    this.tut.frame(dt, g);
    const P = g.player;
    if (y) {
      const st = this.stats!;
      this.bars.hp.style.width = Math.max(0, (y.hp / y.mhp) * 100) + '%';
      this.bars.hpT.textContent = `${y.hp} / ${y.mhp}`;
      this.bars.st.style.width = Math.max(0, (P.stamina / st.maxStamina) * 100) + '%';
      this.bars.stT.textContent = `${Math.max(0, Math.round(P.stamina))}`;
      this.bars.hu.style.width = Math.max(0, y.hunger) + '%';
      this.bars.huT.textContent = `Hunger ${Math.round(y.hunger)}`;
      this.bars.xp.style.width = g.xpProgress() * 100 + '%';
      $('#bars .st').classList.toggle('low', P.stamina < 15);
      $('#bars .hp').classList.toggle('low', y.hp / y.mhp < 0.25);
    }
    // Uhr / Zone
    const hours = Math.floor(((g.dayT * 24 + 6) % 24));
    const mins = Math.floor(((g.dayT * 24 * 60) % 60));
    const night = g.dayT > 0.62 && g.dayT < 0.97;
    const evName: Record<string, string> = { blutmond: 'Blutmond', sternschnuppe: 'Sternschnuppen', nebel: 'Nebel', fluestern: 'Flüstern', goldrausch: 'Goldrausch', wanderelite: 'Wanderelite' };
    $('#clock').textContent = `Tag ${g.day} · ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${night ? '☾' : '☀'}${g.worldEv ? ' · ' + (evName[g.worldEv] ?? g.worldEv) : ''}`;
    $('#zone').textContent = g.zoneKind === 'island' ? BIOMES[g.biome]?.name ?? '' : g.zoneKind === 'dungeon' ? DUNGEON_DEFS[g.dungeonId]?.name ?? 'Verlies' : 'Im Sack';
    this.frames++;
    this.fpsT += dt;
    if (this.fpsT > 0.5) {
      $('#fps').textContent = this.settings.showFps ? `${Math.round(this.frames / this.fpsT)} FPS` : '';
      this.frames = 0;
      this.fpsT = 0;
    }
    // Interaktion
    const t = g.interactTarget;
    const dm = g.demolishTarget >= 0 && !g.placeGhost ? g.wv.buildings.get(g.demolishTarget) : undefined;
    const dmTxt = dm ? `<kbd>X</kbd> ${esc(ITEMS[dm.userData.type]?.name ?? 'Bauwerk')} abbauen` : '';
    if (t && !this.anyOpen() && y?.st === 0) {
      const prog = t.type === 'revive' && g.reviveHold > 0 ? ` <i class="prog" style="width:${(g.reviveHold / 1.6) * 100}%"></i>` : '';
      this.promptEl.innerHTML = `<kbd>E</kbd> ${esc(t.label)}${prog}${dmTxt ? ' · ' + dmTxt : ''}`;
      this.promptEl.classList.add('on');
    } else if (dmTxt && !this.anyOpen() && y?.st === 0) {
      this.promptEl.innerHTML = dmTxt;
      this.promptEl.classList.add('on');
    } else if (g.placeGhost && !this.anyOpen()) {
      this.promptEl.innerHTML = `<kbd>LMB</kbd> platzieren · <kbd>R</kbd>/Mausrad drehen${g.placeOk ? '' : ' · <span style="color:#f66">hier nicht möglich</span>'}`;
      this.promptEl.classList.add('on');
    } else this.promptEl.classList.remove('on');
    // Lock-On-Markierung
    const lock = P.lockId >= 0 ? g.enemies.get(P.lockId) : undefined;
    if (lock) {
      const h = lock.boss ? lock.boss.height * 0.6 : (lock.view?.height ?? 1.5) * 0.6 * (lock.snap.sc || 1);
      const v = new THREE.Vector3(lock.root.position.x, lock.root.position.y + h, lock.root.position.z).project(g.camera);
      if (v.z < 1) {
        this.lockEl.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)`;
        this.lockEl.classList.add('on');
      } else this.lockEl.classList.remove('on');
    } else this.lockEl.classList.remove('on');
    // Gegner-Lebensbalken
    const box = $('#ebars');
    let k = 0;
    const v = new THREE.Vector3();
    for (const e of g.enemies.values()) {
      if (e.boss || e.dying >= 0 || e.s === 5 || e.hp >= 0.999 && e.d !== 'knot') continue;
      const d = e.root.position.distanceTo(g.camera.position);
      if (d > 40) continue;
      v.set(e.root.position.x, e.root.position.y + (e.view?.height ?? 1.5) * (e.snap.sc || 1) + 0.4, e.root.position.z).project(g.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      let b = this.ebars[k];
      if (!b) {
        b = el('div', 'ebar', '<i></i>');
        box.appendChild(b);
        this.ebars.push(b);
      }
      b.style.display = 'block';
      b.style.transform = `translate(${((v.x + 1) / 2) * innerWidth - 24}px, ${((1 - v.y) / 2) * innerHeight}px)`;
      (b.firstChild as HTMLElement).style.width = e.hp * 100 + '%';
      b.classList.toggle('elite', !!e.snap.el);
      k++;
    }
    for (let i = k; i < this.ebars.length; i++) this.ebars[i].style.display = 'none';
    // Timer
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.subEl.classList.remove('on');
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.bannerEl.classList.remove('on', 'boss');
    if (this.nodeHpT > 0 && (this.nodeHpT -= dt) <= 0) $('#nodehp').classList.remove('on');
    $('#vignette').style.opacity = String(Math.max(g.hurtFlash, y && y.hp / y.mhp < 0.25 ? 0.35 + Math.sin(performance.now() / 200) * 0.1 : 0));
    $('#vignette').classList.toggle('cold', !!y?.cold);
    $('#crosshair').classList.toggle('hidden', this.anyOpen());
    if (this.panel === 'map') {
      this.mapT -= dt;
      if (this.mapT <= 0) {
        this.mapT = 0.5;
        const cv = document.querySelector('.mapcv') as HTMLCanvasElement | null;
        if (cv) this.drawMap(cv, g);
      }
    }
    if (this.dead && y) this.updateDeath(y.respawnIn);
  }
}

export const HELP = `<table>
<tr><td>WASD</td><td>Bewegen</td><td>Shift</td><td>Sprinten</td></tr>
<tr><td>Leertaste</td><td>Springen</td><td>Q / Strg</td><td>Ausweichrolle (Unverwundbarkeit)</td></tr>
<tr><td>Linke Maus</td><td>Leichter Angriff / Kombo, Bogen spannen, Zauber, Essen, Platzieren</td><td>F</td><td>Schwerer Angriff / Nova</td></tr>
<tr><td>Rechte Maus</td><td>Blocken (früh = Parieren)</td><td>T / Z / Mittlere Maus</td><td>Ziel fixieren</td></tr>
<tr><td>E</td><td>Interagieren / Sammeln (halten: wiederbeleben)</td><td>1–8 / Mausrad</td><td>Schnellleiste</td></tr>
<tr><td>Tab / I</td><td>Inventar & Herstellen</td><td>K</td><td>Fähigkeiten</td></tr>
<tr><td>M</td><td>Karte</td><td>L</td><td>Kodex</td></tr>
<tr><td>G</td><td>Gegenstand fallen lassen</td><td>X</td><td>Bauwerk abreißen</td></tr>
<tr><td>R</td><td>Bauwerk drehen</td><td>Enter</td><td>Chat (Koop)</td></tr></table>`;
