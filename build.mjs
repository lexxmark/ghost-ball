// Bundle src/ into one self-contained page.
//   node build.mjs           -> dist/ghost-ball.html  (three.js from cdnjs)
//   node build.mjs --local   -> dist/test.html        (three.js from node_modules, test hook on)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), local = process.argv.includes('--local');
const THREE_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';

const bundle = await build({ entryPoints: [join(root, 'src/app/main.js')], bundle: true, format: 'iife', target: 'es2019', write: false, legalComments: 'none', charset: 'utf8' });
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
let html = readFileSync(join(root, 'src/index.html'), 'utf8');
function swap(from, to) {
  if (!html.includes(from)) throw new Error('src/index.html no longer contains: ' + from);
  html = html.replace(from, () => to);
}
swap('<link rel="stylesheet" href="styles.css">', '<style>\n' + readFileSync(join(root, 'src/styles.css'), 'utf8') + '</style>');
swap('<script type="module" src="app/main.js"></script>', (local ? '<script>window.__GB_DEV__ = true;</script>\n' : '') + '<script>\n' + js + '</script>');
mkdirSync(join(root, 'dist'), { recursive: true });
if (local) { copyFileSync(join(root, 'node_modules/three/build/three.min.js'), join(root, 'dist/three.min.js')); swap(THREE_CDN, 'three.min.js'); }
const out = join(root, 'dist', local ? 'test.html' : 'ghost-ball.html');
writeFileSync(out, html);
console.log(out, html.length, 'chars');
