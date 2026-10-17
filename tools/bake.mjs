#!/usr/bin/env node
// Bake the real Bermuda map into data/ (run once; needs internet the first time).
//
//   npm run bake                      fetch OpenStreetMap + elevation, then bake  (cached in data/raw/)
//   npm run bake -- --refresh         ignore the cache and fetch again
//   node tools/bake.mjs --from FILE   bake from a raw bundle (.json.gz) instead of the network
//
// Map data © OpenStreetMap contributors (ODbL). Elevation: Mapzen/AWS Terrain Tiles (Terrarium).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { bakeWorld, decodeTerrarium, tileRange } from './bake-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const rawFile = path.join(dataDir, 'raw', 'bermuda-osm.json.gz');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const log = (...a) => console.log('[bake]', ...a);

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function overpass(name, query, tries = 14) {
  for (let i = 0; i < tries; i++) {
    const url = MIRRORS[i % MIRRORS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'BermudaSkies-bake/1.0 (personal flight sim; one-off map download)' },
        body: 'data=' + encodeURIComponent(query),
      });
      const text = await res.text();
      if (res.ok && text.startsWith('{')) {
        const j = JSON.parse(text);
        log(`${name}: ${j.elements.length} elements`);
        return j.elements;
      }
      log(`${name}: ${url} answered ${res.status}, retrying`);
    } catch (e) { log(`${name}: ${url} failed (${e.cause?.code || e.message}), retrying`); }
    await sleep(Math.min(30000, 3000 * (i + 1)));
  }
  throw new Error(`Overpass query "${name}" kept failing — try again later (the public servers are sometimes busy).`);
}

async function fetchRaw() {
  const S = 32.20, W = -64.95, N = 32.42, E = -64.58;
  const B = (s, w, n, e) => `(${s},${w},${n},${e})`;
  const BB = B(S, W, N, E);
  const NAT = 'wood|scrub|heath|wetland|beach|sand|bare_rock|rock|cliff|scree|grassland|water|mangrove|fell';
  const LEI = 'golf_course|park|garden|common|pitch|playground|recreation_ground';
  const HW = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
  const raw = { buildings: [], roads: [] };
  raw.coast = await overpass('coastline', `[out:json][timeout:180];way["natural"="coastline"]${BB};out geom;`);
  raw.landWays = await overpass('land cover', `[out:json][timeout:180];(way["natural"~"^(${NAT})$"]${BB};way["landuse"]${BB};way["leisure"~"^(${LEI})$"]${BB};way["amenity"="parking"]${BB};way["aeroway"="aerodrome"]${BB};);out geom;`);
  raw.landRels = await overpass('land cover relations', `[out:json][timeout:180];(rel["natural"~"^(${NAT})$"]${BB};rel["landuse"]${BB};rel["leisure"~"^(${LEI})$"]${BB};rel["amenity"="parking"]${BB};rel["aeroway"="aerodrome"]${BB};);out geom;`);
  raw.airport = await overpass('airport', '[out:json][timeout:120];(nwr["aeroway"](32.33,-64.72,32.39,-64.62);nwr["military"](32.33,-64.72,32.39,-64.62););out geom;');
  raw.landmarks = await overpass('landmarks', `[out:json][timeout:120];nwr["man_made"~"^(lighthouse|tower|mast|chimney|water_tower)$"]${BB};out center tags;`);
  const lats = [S, (S + N) / 2, N], lons = [W, W + (E - W) / 3, W + 2 * (E - W) / 3, E];
  for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
    const t = B(lats[a], lons[b], lats[a + 1], lons[b + 1]);
    raw.buildings.push(...await overpass(`buildings ${a}.${b}`, `[out:json][timeout:180];way["building"]${t};out geom qt;`));
    raw.roads.push(...await overpass(`roads ${a}.${b}`, `[out:json][timeout:180];way["highway"~"^(${HW})$"]${t};out geom qt;`));
  }
  raw.tiles = {};
  const list = [...tileRange(13, 32.22, -64.92, 32.42, -64.60), ...tileRange(10, 32.0, -65.15, 32.62, -64.40)];
  log(`elevation tiles: ${list.length}`);
  for (const { z, x, y } of list) {
    for (let i = 0; i < 5; i++) {
      try {
        const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
        if (r.ok) { raw.tiles[`${z}/${x}/${y}`] = Buffer.from(await r.arrayBuffer()).toString('base64'); break; }
      } catch { /* retry */ }
      await sleep(1500);
    }
    if (!raw.tiles[`${z}/${x}/${y}`]) throw new Error(`elevation tile ${z}/${x}/${y} failed`);
  }
  return raw;
}

function readBundle(file) {
  const buf = fs.readFileSync(file);
  const txt = file.endsWith('.gz') ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
  return JSON.parse(txt);
}

async function main() {
  fs.mkdirSync(path.join(dataDir, 'raw'), { recursive: true });
  let raw;
  const from = arg('--from');
  if (from) { log('reading bundle', from); raw = readBundle(from); }
  else if (!flag('--refresh') && fs.existsSync(rawFile)) { log('using cached raw data', rawFile); raw = readBundle(rawFile); }
  else {
    log('downloading OpenStreetMap + elevation (a few minutes the first time)…');
    raw = await fetchRaw();
    fs.writeFileSync(rawFile, zlib.gzipSync(JSON.stringify(raw), { level: 9 }));
    log('cached raw data →', path.relative(root, rawFile));
  }
  const dem = { z13: [], z10: [] };
  for (const [key, b64] of Object.entries(raw.tiles)) {
    const [z, x, y] = key.split('/').map(Number);
    const t = await decodeTerrarium(Buffer.from(b64, 'base64'));
    dem[z === 13 ? 'z13' : 'z10'].push({ z, x, y, e: t.e });
  }
  log(`decoded ${dem.z13.length} + ${dem.z10.length} elevation tiles`);
  const { meta, layers } = bakeWorld(raw, dem, { log });

  const out = (name, ta) => {
    const buf = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength);
    fs.writeFileSync(path.join(dataDir, `${name}.bin.gz`), zlib.gzipSync(buf, { level: 9 }));
  };
  for (const k of ['cls', 'road', 'roads', 'hgt', 'bathy', 'buildings']) out(k, layers[k]);
  fs.writeFileSync(path.join(dataDir, 'bermuda.json'), JSON.stringify(meta));
  fs.writeFileSync(path.join(dataDir, 'ATTRIBUTION.txt'),
    'Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) — https://www.openstreetmap.org/copyright\n' +
    'Elevation & bathymetry: Terrain Tiles (Mapzen / AWS Open Data), derived from SRTM, GEBCO and other public sources.\n');
  log('done. Land area', meta.stats.landKm2, 'km²;', meta.stats.buildings, 'buildings;', meta.stats.roads, 'road ways (' + meta.stats.roadKm + ' km)');
  log('class areas (km²):', JSON.stringify(meta.stats.classKm2));
}

main().catch((e) => { console.error('[bake] FAILED:', e.message); process.exit(1); });
