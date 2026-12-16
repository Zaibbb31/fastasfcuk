// Bundles src/ + Three.js into one self-contained file: ScorpioRush.html
// Run: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const three = readFileSync('lib/three.module.min.js', 'utf8');
const m = three.match(/export\s*\{([^}]*)\};?\s*$/);
if (!m) throw new Error('Could not find the export list in three.module.min.js');
const body = three.slice(0, m.index);
const map = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const [local, , exported] = s.split(/\s+/);
  return `${exported ?? local}:${local}`;
});
const threeClassic = `(function(){${body}\nwindow.THREE={${map.join(',')}};})();`;

let html = readFileSync('src/index.html', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const game = readFileSync('src/game.js', 'utf8');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`);
html = html.replace(/<!--SCRIPTS-->[\s\S]*<!--\/SCRIPTS-->/, () => `<script>${threeClassic}</script>\n<script>\n${game}\n</script>`);
writeFileSync('ScorpioRush.html', html);
console.log('Built ScorpioRush.html (' + (html.length / 1024).toFixed(0) + ' KB)');
