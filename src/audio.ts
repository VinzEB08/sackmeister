// Prozedurale Soundeffekte und Musik mit der WebAudio-API – keine externen Dateien nötig.

export type MusicKind = 'menu' | 'day' | 'night' | 'dungeon' | 'boss1' | 'boss2' | 'sackmeister' | 'sackmeister2' | 'sackmeister3' | 'victory' | 'none';

export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxGain!: GainNode;
  musicGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private music: MusicKind = 'none';
  private nextNote = 0;
  private step = 0;
  private timer: number | null = null;
  volumes = { master: 0.7, music: 0.5, sfx: 0.8 };
  listener = { x: 0, y: 0, z: 0 };

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC() as AudioContext;
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.timer = window.setInterval(() => this.schedule(), 50);
  }
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.sfxGain.gain.value = this.volumes.sfx;
    this.musicGain.gain.value = this.volumes.music * 0.55;
  }

  // ---------------- Bausteine ----------------
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  private osc(type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, dest: AudioNode, attack = 0.005) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    this.env(g, t, attack, vol, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + attack + 0.05);
  }
  private noise(t: number, dur: number, vol: number, dest: AudioNode, filter: BiquadFilterType, f0: number, f1 = f0, q = 1) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, 0.004, vol, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  // ---------------- Effekte ----------------
  play(name: string, pos?: { x: number; y: number; z: number }) {
    const c = this.ctx;
    if (!c) return;
    let vol = 1;
    if (pos) {
      const d = Math.hypot(pos.x - this.listener.x, pos.y - this.listener.y, pos.z - this.listener.z);
      vol = Math.max(0, 1 - d / 60);
      if (vol <= 0.01) return;
    }
    const t = c.currentTime + 0.005;
    const o = this.sfxGain;
    const v = vol;
    switch (name) {
      case 'swing':
        this.noise(t, 0.16, 0.25 * v, o, 'bandpass', 600, 2400, 1.2);
        break;
      case 'heavy':
        this.noise(t, 0.3, 0.35 * v, o, 'bandpass', 300, 1500, 1);
        break;
      case 'hit':
        this.osc('triangle', 180, 60, t, 0.12, 0.45 * v, o);
        this.noise(t, 0.08, 0.3 * v, o, 'highpass', 1500);
        break;
      case 'crit':
        this.osc('square', 900, 300, t, 0.15, 0.2 * v, o);
        this.osc('triangle', 160, 50, t, 0.18, 0.5 * v, o);
        break;
      case 'wood':
        this.osc('triangle', 260, 180, t, 0.09, 0.4 * v, o);
        this.noise(t, 0.05, 0.2 * v, o, 'bandpass', 900);
        break;
      case 'stone':
        this.osc('square', 1200, 900, t, 0.05, 0.12 * v, o);
        this.noise(t, 0.07, 0.3 * v, o, 'highpass', 2500);
        break;
      case 'block':
        this.osc('square', 520, 480, t, 0.2, 0.15 * v, o);
        this.osc('square', 1240, 1100, t, 0.25, 0.08 * v, o);
        this.noise(t, 0.05, 0.25 * v, o, 'highpass', 3000);
        break;
      case 'parry':
        this.osc('sine', 1800, 1700, t, 0.5, 0.3 * v, o);
        this.osc('sine', 2700, 2600, t, 0.4, 0.15 * v, o);
        break;
      case 'hurt':
        this.osc('sawtooth', 220, 110, t, 0.18, 0.25 * v, o);
        break;
      case 'dodge':
        this.noise(t, 0.2, 0.15 * v, o, 'lowpass', 800, 300);
        break;
      case 'pickup':
        this.osc('sine', 660, 990, t, 0.08, 0.2 * v, o);
        break;
      case 'craft':
        this.osc('triangle', 520, 520, t, 0.08, 0.25, o);
        this.osc('triangle', 780, 780, t + 0.09, 0.12, 0.25, o);
        break;
      case 'build':
        this.osc('triangle', 200, 120, t, 0.15, 0.4 * v, o);
        this.noise(t, 0.1, 0.2 * v, o, 'bandpass', 500);
        break;
      case 'eat':
        for (let i = 0; i < 3; i++) this.noise(t + i * 0.12, 0.06, 0.2 * v, o, 'bandpass', 1200 + i * 200, 1200, 3);
        break;
      case 'level':
        [523, 659, 784, 1047].forEach((f, i) => this.osc('triangle', f, f, t + i * 0.09, 0.25, 0.25, o));
        break;
      case 'bow':
        this.osc('triangle', 300, 120, t, 0.1, 0.3 * v, o);
        this.noise(t, 0.12, 0.15 * v, o, 'bandpass', 2000, 800);
        break;
      case 'cast':
        this.osc('sine', 400, 1200, t, 0.25, 0.2 * v, o);
        this.osc('sine', 600, 1800, t, 0.25, 0.1 * v, o);
        break;
      case 'nova':
        this.osc('sine', 1200, 120, t, 0.6, 0.35 * v, o);
        this.noise(t, 0.5, 0.3 * v, o, 'bandpass', 3000, 300);
        break;
      case 'slam':
        this.osc('sine', 90, 30, t, 0.6, 0.9 * v, o);
        this.noise(t, 0.5, 0.5 * v, o, 'lowpass', 600, 80);
        break;
      case 'explode':
        this.osc('sine', 120, 30, t, 0.5, 0.6 * v, o);
        this.noise(t, 0.6, 0.5 * v, o, 'lowpass', 2000, 100);
        break;
      case 'roar': {
        const c2 = this.ctx!;
        const oo = c2.createOscillator();
        const lfo = c2.createOscillator();
        const lg = c2.createGain();
        const g = c2.createGain();
        const f = c2.createBiquadFilter();
        oo.type = 'sawtooth';
        oo.frequency.setValueAtTime(110, t);
        oo.frequency.linearRampToValueAtTime(70, t + 1.4);
        lfo.frequency.value = 22;
        lg.gain.value = 18;
        lfo.connect(lg).connect(oo.frequency);
        f.type = 'lowpass';
        f.frequency.value = 900;
        this.env(g, t, 0.1, 0.5 * Math.max(v, 0.4), 1.5);
        oo.connect(f).connect(g).connect(o);
        oo.start(t);
        lfo.start(t);
        oo.stop(t + 1.8);
        lfo.stop(t + 1.8);
        this.noise(t, 1.4, 0.3 * Math.max(v, 0.4), o, 'bandpass', 500, 200, 0.8);
        break;
      }
      case 'grunt':
        this.osc('sawtooth', 140, 90, t, 0.35, 0.3 * Math.max(v, 0.4), o);
        break;
      case 'yawn': {
        this.osc('sawtooth', 200, 80, t, 1.8, 0.35, o, 0.4);
        this.osc('sine', 300, 120, t, 1.8, 0.2, o, 0.4);
        break;
      }
      case 'stagger':
        this.osc('square', 300, 100, t, 0.4, 0.2, o);
        this.osc('sine', 80, 40, t, 0.5, 0.5, o);
        break;
      case 'knot':
        this.noise(t, 0.4, 0.5, o, 'bandpass', 1500, 200, 2);
        this.osc('sine', 600, 150, t, 0.4, 0.3, o);
        break;
      case 'coin':
        this.osc('sine', 1300, 1300, t, 0.06, 0.08 * v, o);
        this.osc('sine', 1750, 1750, t + 0.05, 0.1, 0.07 * v, o);
        break;
      case 'zap':
        this.noise(t, 0.25, 0.35, o, 'highpass', 3000, 1500);
        this.osc('square', 900, 200, t, 0.2, 0.12, o);
        break;
      case 'boom':
        this.noise(t, 0.6, 0.6, o, 'lowpass', 900, 80);
        this.osc('sine', 120, 40, t, 0.5, 0.5, o);
        break;
      case 'chest':
        this.osc('triangle', 300, 300, t, 0.1, 0.3 * v, o);
        [600, 800, 1000].forEach((f, i) => this.osc('sine', f, f, t + 0.12 + i * 0.07, 0.2, 0.15 * v, o));
        break;
      case 'door':
        this.osc('sawtooth', 60, 40, t, 1.2, 0.3, o, 0.2);
        this.noise(t, 1.2, 0.2, o, 'lowpass', 300, 100);
        break;
      case 'portal':
        this.osc('sine', 200, 800, t, 0.6, 0.25, o);
        this.osc('sine', 300, 1200, t, 0.6, 0.15, o);
        break;
      case 'death':
        this.osc('sawtooth', 300, 40, t, 1.2, 0.3, o);
        break;
      case 'ui':
        this.osc('sine', 880, 880, t, 0.04, 0.1, o);
        break;
      case 'whisper':
        this.noise(t, 2.5, 0.25, o, 'bandpass', 700, 400, 6);
        this.osc('sine', 55, 50, t, 3, 0.3, o, 0.8);
        break;
      case 'fail':
        this.osc('square', 200, 150, t, 0.12, 0.12, o);
        break;
    }
  }

  // ---------------- Musik ----------------
  setMusic(kind: MusicKind) {
    if (kind === this.music) return;
    this.music = kind;
    this.step = 0;
    if (this.ctx) this.nextNote = this.ctx.currentTime + 0.1;
  }
  get currentMusic() {
    return this.music;
  }

  private schedule() {
    const c = this.ctx;
    if (!c || this.music === 'none') return;
    while (this.nextNote < c.currentTime + 0.25) {
      this.playStep(this.nextNote, this.step);
      const bpm = this.bpm();
      this.nextNote += 60 / bpm / 4;
      this.step++;
    }
  }
  private bpm(): number {
    switch (this.music) {
      case 'boss1':
        return 138;
      case 'boss2':
        return 150;
      case 'sackmeister':
        return 112;
      case 'sackmeister2':
        return 132;
      case 'sackmeister3':
        return 156;
      case 'victory':
        return 96;
      case 'dungeon':
        return 100;
      case 'night':
        return 80;
      default:
        return 116;
    }
  }
  private hz(semi: number, base = 220) {
    return base * Math.pow(2, semi / 12);
  }
  private playStep(t: number, s: number) {
    const o = this.musicGain;
    const m = this.music;
    const bar = Math.floor(s / 16);
    const i = s % 16;
    if (m === 'menu' || m === 'day' || m === 'night') {
      // Das Sacklied: eigene Polka-Melodie, 8 Takte. Nachts als leise Spieluhr ohne Schlagzeug.
      const night = m === 'night';
      const b8 = bar % 8;
      const chord = SONG_CHORDS[b8];
      const K = 3; // Tonart C
      if (!night) {
        if (i % 8 === 0) this.osc('triangle', this.hz(K + chord[0] - 24), this.hz(K + chord[0] - 24), t, 0.22, 0.16, o); // Tuba „Umm“
        if (i % 8 === 4) this.osc('triangle', this.hz(K + chord[0] - 17), this.hz(K + chord[0] - 17), t, 0.18, 0.12, o);
        if (i % 4 === 2) for (const iv of chord) this.osc('square', this.hz(K + iv), this.hz(K + iv), t, 0.07, 0.016, o); // „Pa“
        if (i % 8 === 0) this.kick(t, 0.7);
        if (i % 8 === 4) this.noise(t, 0.06, 0.05, o, 'bandpass', 2500, 2500, 0.8);
        if (i % 2 === 0) this.noise(t, 0.02, 0.018, o, 'highpass', 8000);
      } else if (i === 0) for (const iv of chord) this.osc('sine', this.hz(K + iv - 12), this.hz(K + iv - 12), t, 3, 0.035, o, 0.6);
      if (i % 2 === 0) {
        const n = SONG_MELODY[b8 * 8 + i / 2];
        if (n !== null) {
          const f = this.hz(K + n + 12);
          if (night) this.osc('sine', f * 2, f * 2, t, 0.6, 0.045, o);
          else {
            this.osc('square', f, f, t, 0.16, 0.035, o);
            this.osc('triangle', f * 2, f * 2, t, 0.12, 0.025, o); // Pfeife eine Oktave drüber
          }
        }
      }
      if (!night && b8 === 3 && i === 14) this.osc('sine', 300, 900, t, 0.25, 0.05, o); // „Boing“
    } else if (m === 'dungeon') {
      // Schleich-Thema: gezupfter Bass auf Zehenspitzen, Holzblock, ab und zu ein Kicher-Triller
      const walk = [0, null, 3, null, 7, null, 6, null, 5, null, 3, null, 2, 3, null, null];
      const root = [0, 0, -2, 1][bar % 4];
      const n = walk[i];
      if (n !== null) this.osc('triangle', this.hz(root + n - 12, 110), this.hz(root + n - 12, 110), t, 0.12, 0.13, o);
      if (i % 4 === 0) this.noise(t, 0.03, 0.05, o, 'bandpass', 1200, 1200, 0.5);
      if (bar % 4 === 3 && i >= 8 && i % 2 === 0) this.osc('square', this.hz(root + 15 + (i % 4 ? 1 : 0)), this.hz(root + 15 + (i % 4 ? 1 : 0)), t, 0.08, 0.02, o);
      if (i === 0 && bar % 2 === 0) this.osc('sawtooth', this.hz(root - 24, 110), this.hz(root - 24, 110), t, 2.4, 0.02, o, 0.8);
    } else if (m === 'boss1' || m === 'boss2') {
      const roots = m === 'boss1' ? [0, 0, -2, -4] : [0, 1, 0, -2];
      const root = roots[bar % 4] - 12;
      if (i % 4 === 0) this.kick(t);
      if (i % 8 === 4) this.snare(t);
      if (i % 2 === 1) this.noise(t, 0.03, 0.03, o, 'highpass', 7000);
      const bass = [0, 0, 12, 0, 3, 0, 7, 5];
      this.osc('sawtooth', this.hz(root + bass[i % 8] - 12, 110), this.hz(root + bass[i % 8] - 12, 110), t, 0.12, 0.07, o);
      if (i === 0) for (const iv of [0, 3, 7]) this.osc('square', this.hz(root + iv + 12), this.hz(root + iv + 12), t, 1.6, 0.02, o, 0.05);
    } else if (m.startsWith('sackmeister')) {
      // Der Trollmarsch: schwerfällige Tuba, Chor und Pauken – mit jeder Phase schneller und härter
      const ph = m === 'sackmeister' ? 1 : m === 'sackmeister2' ? 2 : 3;
      const roots = [0, -1, -3, -5];
      const root = roots[bar % 4] - 12;
      // Oompa: Tuba auf 1 & 3, Akkord auf 2 & 4
      if (i % 8 === 0) {
        this.osc('sawtooth', this.hz(root - 12, 110), this.hz(root - 12, 110), t, 0.35, 0.16, o, 0.02);
        this.osc('sine', this.hz(root - 24, 110), this.hz(root - 24, 110), t, 0.4, 0.2, o);
        this.kick(t, 1.2);
      }
      if (i % 8 === 4) {
        for (const iv of [0, 3, 6]) this.osc('square', this.hz(root + iv), this.hz(root + iv), t, 0.15, 0.03, o);
        if (ph >= 2) this.snare(t);
      }
      // Chor (Pad)
      if (i === 0) for (const iv of [0, 3, 7, 10]) this.osc('triangle', this.hz(root + iv + 12), this.hz(root + iv + 12), t, 4.5, 0.035, o, 0.6);
      // Melodie: abfallende chromatische Figur
      const mel = [12, 11, 7, 6, 3, 2, 0, -1];
      if (i % 4 === 2 && (ph >= 2 || bar % 2 === 0)) this.osc('sawtooth', this.hz(root + mel[(s / 4) % 8 | 0] + 12), this.hz(root + mel[(s / 4) % 8 | 0] + 12), t, 0.2, 0.04, o);
      if (ph >= 2 && i % 2 === 1) this.noise(t, 0.03, 0.04, o, 'highpass', 6000);
      if (ph >= 3) {
        if (i % 4 === 2) this.kick(t, 0.8);
        if (i % 2 === 0) this.osc('square', this.hz(root - 12 + (i % 4 === 0 ? 0 : 12), 110), this.hz(root - 12, 110), t, 0.1, 0.06, o);
      }
    } else if (m === 'victory') {
      const prog = [0, 5, 7, 12];
      const root = prog[bar % 4];
      if (i === 0) for (const iv of [0, 4, 7, 12]) this.osc('triangle', this.hz(root + iv), this.hz(root + iv), t, 2.4, 0.06, o, 0.1);
      if (i % 4 === 0) this.osc('sine', this.hz(root + [12, 16, 19, 24][i / 4]), this.hz(root + [12, 16, 19, 24][i / 4]), t, 0.5, 0.06, o);
    }
  }
  private kick(t: number, v = 1) {
    this.osc('sine', 140, 40, t, 0.25, 0.35 * v, this.musicGain);
  }
  private snare(t: number) {
    this.noise(t, 0.14, 0.12, this.musicGain, 'bandpass', 1800, 1200, 0.8);
  }
}

// Akkorde (Halbtöne über C) und Melodie in Achteln (null = Pause) des Sacklieds
const SONG_CHORDS = [[0, 4, 7], [0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7], [9, 12, 16], [5, 9, 12], [0, 4, 7]];
const _ = null;
const SONG_MELODY: (number | null)[] = [
  7, _, 7, 9, 7, 4, _, 0,
  2, 4, _, 4, 2, 0, _, _,
  5, _, 5, 9, 5, 0, _, 5,
  7, _, 11, _, 14, 12, 11, _,
  12, _, 12, 11, 9, 7, _, 4,
  9, _, 9, 7, 4, 2, _, 0,
  5, 4, 5, 7, _, 7, 9, 11,
  12, _, 7, _, 12, _, _, _,
];

export const audio = new Audio();
