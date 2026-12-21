// Packt dist/ in EINE HTML-Datei, die per Doppelklick (file://) läuft – Einzelspieler, ohne Server.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

let html = readFileSync('dist/index.html', 'utf8');
const js = html.match(/<script[^>]*src="\/?(assets\/[^"]+\.js)"[^>]*><\/script>/);
const css = html.match(/<link rel="stylesheet"[^>]*href="\/?(assets\/[^"]+\.css)"[^>]*>/);
if (!js || !css) throw new Error('dist/index.html hat nicht die erwartete Form – erst "npm run build" ausführen.');
// "</script" im Bundle würde das Inline-Script vorzeitig beenden
const code = readFileSync('dist/' + js[1], 'utf8').replace(/<\/script/gi, '<\\/script');
html = html
  .replace(js[0], '')
  .replace(css[0], () => `<style>${readFileSync('dist/' + css[1], 'utf8')}</style>`)
  .replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
mkdirSync('standalone', { recursive: true });
writeFileSync('standalone/SACKMEISTER.html', html);
// dieselbe Datei als Startseite für GitHub Pages
mkdirSync('docs', { recursive: true });
writeFileSync('docs/index.html', html);
console.log(`standalone/SACKMEISTER.html (${(html.length / 1e6).toFixed(2)} MB)`);
