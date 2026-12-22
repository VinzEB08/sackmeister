// Prozedurale Item-Icons (Canvas, zwischengespeichert als Data-URL).
import { ITEMS, TIER_COLORS } from '../../shared/items';

const cache = new Map<string, string>();
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
/** Farbe aufhellen (f > 1) oder abdunkeln (f < 1) */
const tint = (n: number, f: number) => hex(((Math.min(255, ((n >> 16) & 255) * f + (f > 1 ? 30 : 0)) << 16) | (Math.min(255, ((n >> 8) & 255) * f + (f > 1 ? 30 : 0)) << 8) | Math.min(255, (n & 255) * f + (f > 1 ? 30 : 0))) & 0xffffff);

export function icon(id: string): string {
  const c = cache.get(id);
  if (c) return c;
  const d = ITEMS[id];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const col = hex(d?.color ?? 0xaaaaaa);
  const tier = hex(TIER_COLORS[d?.tier ?? 0] ?? 0xaaaaaa);
  const wood = '#7a5530';
  const stroke = (w: number, color: string, pts: number[]) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke();
  };
  const blob = (x: number, y: number, r: number, color: string, sy = 1) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, r, r * sy, 0, 0, Math.PI * 2);
    g.fill();
  };
  const poly = (color: string, pts: number[]) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    g.stroke();
  };
  const type = d?.weapon?.type ?? d?.tool?.type;
  if (!d) {
    blob(32, 32, 16, '#888');
  } else if (type === 'sword' || type === 'greatsword' || type === 'dagger') {
    const len = type === 'greatsword' ? 44 : type === 'dagger' ? 22 : 34;
    poly(tier, [32, 52 - len - 4, 37, 52 - len + 4, 37, 44, 27, 44, 27, 52 - len + 4]);
    stroke(4, '#d0c080', [20, 45, 44, 45]);
    stroke(5, wood, [32, 46, 32, 58]);
  } else if (type === 'axe' || type === 'pickaxe') {
    stroke(5, wood, [18, 56, 42, 12]);
    if (type === 'axe') poly(tier, [38, 10, 54, 16, 50, 32, 36, 24]);
    else stroke(6, tier, [22, 16, 36, 10, 52, 20]);
  } else if (type === 'spear') {
    stroke(4, wood, [14, 54, 46, 18]);
    poly(tier, [44, 8, 56, 8, 52, 22, 42, 20]);
  } else if (type === 'bow') {
    g.strokeStyle = tier;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(22, 32, 24, -1.1, 1.1);
    g.stroke();
    stroke(1.5, '#eee', [32, 11, 32, 53]);
  } else if (type === 'staff') {
    stroke(5, wood, [22, 58, 38, 14]);
    blob(40, 12, 8, tier);
    blob(38, 10, 3, '#fff');
  } else if (d.kind === 'armor') {
    const s = d.armor!.slot;
    if (s === 'head') poly(tier, [16, 40, 18, 20, 32, 12, 46, 20, 48, 40, 40, 40, 40, 30, 24, 30, 24, 40]);
    else if (s === 'chest') poly(tier, [16, 14, 26, 10, 32, 16, 38, 10, 48, 14, 50, 30, 44, 30, 44, 54, 20, 54, 20, 30, 14, 30]);
    else poly(tier, [20, 10, 44, 10, 46, 54, 36, 54, 32, 26, 28, 54, 18, 54]);
  } else if (d.kind === 'food') {
    if (id.includes('potion')) {
      poly('#cfe8f0', [26, 10, 38, 10, 38, 22, 48, 40, 42, 56, 22, 56, 16, 40, 26, 22]);
      blob(32, 44, 11, col);
    } else if (id.includes('stew')) {
      poly('#6a4a30', [12, 30, 52, 30, 46, 50, 18, 50]);
      blob(32, 30, 20, col, 0.25);
    } else if (id.includes('meat')) {
      blob(30, 34, 16, col, 0.75);
      stroke(5, '#eee', [42, 40, 54, 50]);
    } else if (id.includes('mushroom')) {
      blob(32, 26, 18, col, 0.6);
      g.fillStyle = '#eee';
      g.fillRect(27, 28, 10, 22);
    } else if (id === 'berries') {
      blob(24, 36, 9, col);
      blob(38, 34, 9, col);
      blob(31, 24, 9, col);
    } else blob(32, 34, 16, col, 0.9);
  } else if (d.kind === 'placeable') {
    // jedes Bauteil mit eigener Silhouette, damit man sie im Inventar auseinanderhält
    const dark = 'rgba(0,0,0,0.3)';
    if (id === 'workbench') {
      poly('#9b6a3c', [8, 24, 56, 24, 56, 32, 8, 32]); // Platte
      poly('#7a5530', [12, 32, 18, 32, 18, 56, 12, 56]);
      poly('#7a5530', [46, 32, 52, 32, 52, 56, 46, 56]);
      poly('#7a5530', [18, 42, 46, 42, 46, 46, 18, 46]);
      stroke(4, wood, [22, 20, 34, 10]); // Hammer auf der Bank
      poly('#8a8a92', [30, 6, 40, 8, 38, 16, 28, 13]);
    } else if (id === 'torch') {
      stroke(6, wood, [32, 58, 32, 26]);
      poly('#3a2a1a', [26, 24, 38, 24, 36, 30, 28, 30]);
      poly('#ff8a2a', [32, 4, 42, 18, 38, 26, 26, 26, 22, 18]);
      poly('#ffe070', [32, 12, 36, 20, 34, 25, 30, 25, 28, 20]);
    } else if (id === 'campfire') {
      stroke(6, '#6a4424', [12, 54, 52, 44]);
      stroke(6, '#7a5530', [12, 44, 52, 54]);
      poly('#ff7a2a', [32, 8, 44, 30, 40, 46, 24, 46, 20, 30]);
      poly('#ffe070', [32, 22, 38, 34, 35, 44, 29, 44, 26, 34]);
    } else if (id === 'furnace') {
      poly('#80807a', [14, 20, 50, 20, 54, 56, 10, 56]);
      poly('#6a6a66', [24, 8, 40, 8, 40, 20, 24, 20]);
      poly('#2a1a10', [22, 34, 42, 34, 42, 52, 22, 52]);
      poly('#ff8a2a', [24, 44, 40, 44, 40, 52, 24, 52]);
    } else if (id === 'anvil') {
      poly('#5a6068', [8, 20, 50, 20, 56, 26, 44, 30, 40, 30, 40, 40, 24, 40, 24, 30, 16, 30]);
      poly('#3a4048', [18, 40, 46, 40, 50, 54, 14, 54]);
    } else if (id === 'arcane_table') {
      poly('#5a3a7a', [10, 34, 54, 34, 54, 40, 10, 40]);
      poly('#4a2a6a', [14, 40, 20, 40, 20, 56, 14, 56]);
      poly('#4a2a6a', [44, 40, 50, 40, 50, 56, 44, 56]);
      poly('#c8a0ff', [32, 6, 42, 20, 32, 32, 22, 20]);
      blob(30, 16, 3, '#fff');
    } else if (id === 'wood_wall' || id === 'stone_wall') {
      const c2 = id === 'wood_wall' ? '#6a4424' : '#6a6c70';
      for (let i = 0; i < 4; i++) poly(i % 2 ? col : c2, [8, 12 + i * 11, 56, 12 + i * 11, 56, 22 + i * 11, 8, 22 + i * 11]);
      if (id === 'wood_wall') for (const x of [18, 32, 46]) poly(c2, [x - 3, 6, x + 3, 6, x + 3, 12, x - 3, 12]);
    } else if (id === 'spikes') {
      poly('#5a4030', [6, 48, 58, 48, 58, 56, 6, 56]);
      for (const x of [14, 26, 38, 50]) poly('#c8c8d0', [x - 5, 48, x, 14, x + 5, 48]);
    } else if (id === 'ballista') {
      poly('#6a4a2a', [20, 40, 44, 40, 50, 56, 14, 56]);
      stroke(5, '#7a5530', [10, 30, 32, 22, 54, 30]);
      stroke(4, '#d0d0d8', [12, 26, 52, 26]);
      poly('#d0d0d8', [52, 20, 60, 26, 52, 32]);
    } else if (id === 'bed') {
      poly('#7a5530', [6, 36, 58, 36, 58, 48, 6, 48]);
      poly('#b04040', [18, 28, 58, 28, 58, 38, 18, 38]);
      poly('#eeeae0', [8, 26, 20, 26, 20, 36, 8, 36]);
      stroke(5, '#5a3a20', [8, 48, 8, 56]);
      stroke(5, '#5a3a20', [56, 48, 56, 56]);
    } else {
      poly(col, [12, 30, 32, 14, 52, 30, 52, 54, 12, 54]);
      g.fillStyle = dark;
      g.fillRect(26, 38, 12, 16);
    }
  } else if (d.kind === 'ammo') {
    stroke(3, wood, [14, 50, 48, 16]);
    poly('#ccc', [48, 10, 54, 18, 44, 20]);
    stroke(3, '#e8e8e8', [14, 50, 20, 52]);
  } else if (d.kind === 'key') {
    g.strokeStyle = col;
    g.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc(32 + Math.cos(i * 2.1) * 8, 32 + Math.sin(i * 2.1) * 8, 11, 0, Math.PI * 2);
      g.stroke();
    }
  } else if (d.kind === 'trinket') {
    stroke(2, '#d0c080', [20, 10, 32, 26, 44, 10]);
    poly(col, [32, 22, 46, 36, 32, 56, 18, 36]);
    blob(30, 34, 3, 'rgba(255,255,255,0.7)');
  } else {
    // Material
    if (id.includes('bar') || id === 'fold_steel') {
      poly(col, [10, 40, 22, 26, 54, 26, 44, 40]);
      poly(col, [10, 40, 44, 40, 44, 48, 10, 48]);
    } else if (id === 'wood' || id === 'crystal_wood') {
      for (let i = 0; i < 3; i++) {
        g.fillStyle = col;
        g.fillRect(10, 18 + i * 12, 44, 9);
        blob(54, 22.5 + i * 12, 4.5, '#c8a070');
      }
    } else if (id === 'fiber' || id === 'soul_thread') {
      for (let i = 0; i < 4; i++) stroke(3, col, [16 + i * 6, 54, 24 + i * 6, 12]);
    } else if (id.includes('ore') || id === 'stone' || id === 'flint' || id === 'coal' || id === 'obsidian') {
      // kantiger Brocken mit heller Oberseite und dunkler Unterseite
      const base = d.color ?? 0x888888;
      poly(col, [10, 42, 18, 20, 38, 10, 54, 26, 50, 48, 26, 56]);
      poly(tint(base, 1.35), [18, 20, 38, 10, 54, 26, 34, 30]);
      poly(tint(base, 0.6), [34, 30, 54, 26, 50, 48, 26, 56]);
      if (id.includes('ore')) {
        poly('#fff', [24, 34, 30, 30, 32, 38]);
        poly('#fffc', [40, 40, 46, 36, 46, 44]);
      }
    } else if (id === 'hide') {
      // ausgebreitetes Fell mit vier Zipfeln
      poly(col, [20, 10, 44, 10, 48, 20, 58, 18, 52, 32, 58, 48, 46, 46, 42, 56, 22, 56, 18, 46, 6, 48, 12, 32, 6, 18, 16, 20]);
      poly(tint(d.color ?? 0x8a6a40, 0.7), [26, 22, 38, 22, 40, 44, 24, 44]);
    } else if (id === 'bone') {
      stroke(8, col, [18, 46, 46, 18]);
      for (const [x, y] of [[14, 44], [20, 50], [44, 14], [50, 20]]) blob(x, y, 6, col);
    } else if (id === 'ember_core') {
      blob(32, 32, 20, col);
      blob(32, 32, 12, '#ffd040');
      blob(27, 26, 5, '#fff');
    } else if (id.includes('crystal') || id.includes('shard') || id === 'arcanite' || id === 'amber') {
      poly(col, [32, 6, 44, 30, 32, 58, 20, 30]);
      blob(30, 24, 3, '#fff');
    } else blob(32, 34, 16, col);
  }
  const url = pixelate(cv).toDataURL();
  cache.set(id, url);
  return url;
}

const PX = 16; // Auflösung der Pixel-Icons
/** Retro-Look: auf 16×16 verkleinern, Alpha hart schneiden, Farben stufen, dunkle Kontur, dann ohne Glättung hochskalieren */
function pixelate(src: HTMLCanvasElement): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = s.height = PX;
  const g = s.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, PX, PX);
  const img = g.getImageData(0, 0, PX, PX);
  const d = img.data;
  const solid = new Uint8Array(PX * PX);
  for (let i = 0; i < PX * PX; i++) {
    const a = d[i * 4 + 3];
    if (a < 90) continue;
    solid[i] = 1;
    // halbtransparente Randpixel auf volle Farbe bringen, dann in 8er-Stufen
    for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.min(255, Math.round((d[i * 4 + c] * 255) / a / 32) * 32);
    d[i * 4 + 3] = 255;
  }
  for (let i = 0; i < PX * PX; i++) {
    if (solid[i]) continue;
    const x = i % PX, y = (i / PX) | 0;
    const near = (x > 0 && solid[i - 1]) || (x < PX - 1 && solid[i + 1]) || (y > 0 && solid[i - PX]) || (y < PX - 1 && solid[i + PX]);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 20;
    d[i * 4 + 3] = near ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = out.height = 64;
  const o = out.getContext('2d')!;
  o.imageSmoothingEnabled = false;
  o.drawImage(s, 0, 0, 64, 64);
  return out;
}
