// Prüft, dass kein Bauteil der Welt in der Luft hängt: jedes Teil muss den Boden berühren
// oder ein anderes Teil schneiden/berühren. Ausgabe: Liste der freien Teile, Exitcode 1 wenn welche da sind.
import { World } from '../shared/world';
import { hashString } from '../shared/rng';

const seeds = (process.env.SEEDS || 'faust,gallery0,1234,abc').split(',');
let bad = 0;
for (const seed of seeds) {
  const w = new World(hashString(seed));
  const parts = [...w.parts, ...w.dungeons.flatMap((d) => d.parts)];
  // achsparallele Hülle (Drehung um y: größte Ausdehnung in x und z verwenden)
  const bb = parts.map((p) => {
    const rot = Math.abs(Math.sin(p.ry || 0)) > 0.01 && Math.abs(Math.cos(p.ry || 0)) > 0.01;
    const r = rot ? Math.hypot(p.w, p.d) / 2 : Math.abs(Math.sin(p.ry || 0)) > 0.5 ? p.d / 2 : p.w / 2;
    const r2 = rot ? r : Math.abs(Math.sin(p.ry || 0)) > 0.5 ? p.w / 2 : p.d / 2;
    return { minX: p.x - r, maxX: p.x + r, minZ: p.z - r2, maxZ: p.z + r2, minY: p.y - p.h / 2, maxY: p.y + p.h / 2 };
  });
  const E = 0.06;
  parts.forEach((p, i) => {
    if (p.dyn) return;
    const b = bb[i];
    const dun = w.dungeons.find((d) => d.parts.includes(p));
    // Boden unter der Unterseite: Quader an den Ecken, runde Formen auf ihrer Grundfläche, Kugeln nur in der Mitte
    const round = p.shape === 'cone' || p.shape === 'cyl';
    const pts: [number, number][] = p.shape === 'sphere' ? [[p.x, p.z]] : round
      ? Array.from({ length: 8 }, (_, q) => [p.x + Math.cos(q * 0.785) * p.w * 0.45, p.z + Math.sin(q * 0.785) * p.w * 0.45] as [number, number])
      : [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ], [p.x, p.z]];
    const ground = dun ? dun.y : Math.min(...pts.map(([x, z]) => w.groundAt(x, z)));
    if (b.minY <= ground + E) return;
    const touches = bb.some((o, j) => j !== i && o.minX <= b.maxX + E && o.maxX >= b.minX - E && o.minZ <= b.maxZ + E && o.maxZ >= b.minZ - E && o.minY <= b.maxY + E && o.maxY >= b.minY - E);
    if (touches) return;
    bad++;
    const s = w.structures.reduce((a, st) => (Math.hypot(st.x - p.x, st.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? st : a), w.structures[0]);
    console.log(`${seed}: frei ${(b.minY - ground).toFixed(2)} m über Grund – ${p.shape || 'box'} ${p.w}×${p.h}×${p.d} c=${p.c.toString(16)} ${dun ? 'Dungeon ' + dun.id : 'bei ' + s.kind}`);
  });
}
console.log(bad ? `${bad} schwebende Teile` : 'keine schwebenden Teile');
process.exit(bad ? 1 : 0);
