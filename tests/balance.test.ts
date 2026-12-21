// Balance-Messung des Sackmeister-Kampfs mit menschenähnlichen Bots (kein Gott-Modus).
// npm run test:balance
import { Sim } from '../shared/sim';
import { equipEndgame, fightSackmeister, SKILLED, AVERAGE, type BotProfile, type Attempt } from './humanbot';

const RUNS = Number(process.env.RUNS || 6);
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function series(prof: BotProfile, weapon: string, tier: number, level: number) {
  const out: Attempt[] = [];
  for (let r = 0; r < RUNS; r++) {
    const sim = new Sim(1000 + r);
    sim.addPlayer('p1', 'Bot');
    equipEndgame(sim, 'p1', weapon, tier, level);
    out.push(fightSackmeister(sim, 'p1', prof, 77 + r * 13));
  }
  const wins = out.filter((a) => a.won);
  console.log(`\n▶ ${prof.name}, ${weapon} Stufe ${tier}, Level ${level}: ${wins.length}/${out.length} Siege`);
  for (const a of out)
    console.log(
      `  ${a.won ? 'SIEG ' : 'TOT  '} ${fmt(a.seconds)}  Boss-HP übrig ${(a.bossHpLeft * 100).toFixed(0).padStart(3)} %  Phase ${a.phase + 1}  Tränke ${a.potionsUsed}  Rollen ${a.dodges}  Treffer ${a.hitsTaken}${a.won ? '' : `  besiegt durch: ${a.killedBy}`}  | meister Schaden: ${a.topDamage.map(([k, v]) => `${k} ${v}`).join(', ')}`,
    );
  return out;
}

const res: Record<string, Attempt[]> = {};
res.skilledSword = series(SKILLED, 'sword', 7, 25);
res.skilledGreat = series(SKILLED, 'greatsword', 7, 25);
res.average = series(AVERAGE, 'sword', 7, 25);
res.underGeared = series(SKILLED, 'sword', 5, 18);

// Auswertung gegen die Designziele
const won = res.skilledSword.concat(res.skilledGreat).filter((a) => a.won);
const avgWin = won.reduce((a, b) => a + b.seconds, 0) / Math.max(1, won.length);
let failed = 0;
const check = (name: string, ok: boolean, info: string) => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✔' : '  ✘'} ${name} – ${info}`);
};
console.log('\n▶ Designziele');
check('geübte Spieler können gewinnen', won.length > 0, `${won.length} Siege`);
check('Kampfdauer 5–10 Minuten (geübt, Endgame)', avgWin >= 300 && avgWin <= 600, `Ø ${fmt(avgWin)}`);
check('nicht trivial: Durchschnittsspieler verliert öfter', res.average.filter((a) => a.won).length < RUNS, `${res.average.filter((a) => a.won).length}/${RUNS} Siege`);
check('Phase III wird erreicht', res.skilledSword.some((a) => a.phase >= 2), '');
process.exit(failed ? 1 : 0);
