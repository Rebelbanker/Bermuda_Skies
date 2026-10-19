// Copy the game files (only what the game loads) into app/game.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const src = process.env.SIM || new URL('../', import.meta.url).pathname, dst = new URL('./app/game/', import.meta.url).pathname;
rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
for (const f of ['index.html', 'styles.css', 'js', 'data']) cpSync(`${src}/${f}`, `${dst}/${f}`, { recursive: true });
mkdirSync(`${dst}/tools`, { recursive: true });
cpSync(`${src}/tools/bake-lib.mjs`, `${dst}/tools/bake-lib.mjs`);
mkdirSync(`${dst}/lib/three/build`, { recursive: true });
mkdirSync(`${dst}/lib/three/examples/jsm/utils`, { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) { try { cpSync(`${src}/node_modules/three/build/${f}`, `${dst}/lib/three/build/${f}`); } catch {} }
cpSync(`${src}/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js`, `${dst}/lib/three/examples/jsm/utils/BufferGeometryUtils.js`);
// electron-builder drops any folder called node_modules, so three.js ships as lib/three.
import { readFileSync, writeFileSync } from 'node:fs';
let html = readFileSync(`${dst}/index.html`, 'utf8');
html = html.replaceAll('./node_modules/three/', './lib/three/');
writeFileSync(`${dst}/index.html`, html);
console.log('staged to', dst);
