// Captura de Street View de EDIFICIOS DE ESQUINA para hacer modelos de esquina con Meshy:
// toma en diagonal desde el cruce, mirando a la esquina, con los dos frentes y la ochava.
// Sin argumentos lista candidatos (esquinas de hasta N pisos cerca de la plaza).
// Uso: node tools/sv-corner.mjs [--list] [--max-levels=2] [--radius=320]
//      node tools/sv-corner.mjs <código>=<id edificio> ... [--go]
// Salida: streetview/corner/<código>.jpg + .json (medidas de los dos frentes y alto)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import * as G from '../src/lib/geo.js';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';
import { SV, SV_DIR, apiKey, bearing } from './sv-common.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? +a.split('=')[1] : d; };
const GO = process.argv.includes('--go');
const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
map.heights = JSON.parse(readFileSync('public/data/heights.json', 'utf8'));
const L = computeLayout(map, cfg);
const { panos } = JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8'));
const center = G.centroid(L.plazaBlock.curbRaw);

// esquina de la manzana más cercana a un edificio con frente a dos calles
function cornerOf(b) {
  let best = null;
  for (const bk of L.blocks) {
    if (bk.kind === 'plaza') continue;
    const n = bk.lot.length;
    for (let i = 0; i < n; i++) {
      if (bk.isZone[i] || bk.isZone[(i - 1 + n) % n]) continue;
      const q = bk.lot[i], d = Math.min(...b.poly.map((p) => G.dist(p, q)));
      if (!best || d < best.d) best = { d, q, bk, i };
    }
  }
  if (!best || best.d > 4) return null;
  const { bk, i, q } = best, n = bk.lot.length;
  const ePrev = G.norm(G.sub(bk.lot[(i - 1 + n) % n], q)), eNext = G.norm(G.sub(bk.lot[(i + 1) % n], q));
  const u = G.norm(G.mul(G.add(ePrev, eNext), -1)); // hacia el cruce
  // largo de cada frente del edificio sobre las dos líneas
  const ext = (e) => Math.max(...b.poly.map((p) => G.dot(G.sub(p, q), e)));
  return { q, u, ePrev, eNext, wPrev: ext(ePrev), wNext: ext(eNext), streets: [bk.names[(i - 1 + n) % n], bk.names[i]] };
}

const levelsOf = (b) => b.levels ?? Math.max(1, Math.round((b.H - 0.8) / 3));
const specs = process.argv.slice(2).filter((a) => a.includes('='));
if (!specs.length) {
  const list = L.buildings.filter((b) => b.fronts?.length > 1 && levelsOf(b) <= arg('max-levels', 2) && G.dist(G.centroid(b.poly), center) < arg('radius', 320))
    .map((b) => ({ b, c: cornerOf(b) })).filter((x) => x.c && x.c.wPrev > 5 && x.c.wNext > 5)
    .sort((x, y) => G.dist(G.centroid(x.b.poly), center) - G.dist(G.centroid(y.b.poly), center));
  for (const { b, c } of list) console.log(`${b.id.padEnd(14)} ${levelsOf(b)} pisos · ${c.streets.join(' y ')} · frentes ${c.wPrev.toFixed(1)} / ${c.wNext.toFixed(1)} m · alto ${b.H.toFixed(1)}`);
  process.exit(0);
}
mkdirSync(`${SV_DIR}/corner`, { recursive: true });
const key = GO ? apiKey() : '';
for (const s of specs) {
  const [code, id] = s.split('=');
  const b = L.buildings.find((x) => x.id === id), c = b && cornerOf(b);
  if (!c) { console.log(code, 'no es esquina:', id); continue; }
  // punto de vista ideal: en el cruce, a ~15 m de la esquina en diagonal
  const ideal = G.add(c.q, G.mul(c.u, Math.max(13, b.H * 1.3)));
  const p = Object.values(panos).sort((x, y) => G.dist([x.x, x.y], ideal) - G.dist([y.x, y.y], ideal))[0];
  const dist = G.dist([p.x, p.y], c.q);
  // mirar al centro de la esquina construida (un poco hacia adentro de la ochava)
  const aim = G.add(c.q, G.mul(c.u, -Math.min(c.wPrev, c.wNext) * 0.25));
  const heading = +bearing(aim[0] - p.x, aim[1] - p.y).toFixed(1);
  const vTop = (Math.atan2(b.H + 1 - SV.camHeight, dist) * 180) / Math.PI, vBot = (Math.atan2(-SV.camHeight, dist) * 180) / Math.PI;
  const fov = Math.min(110, Math.max(75, (vTop - vBot) * 1.25)), pitch = +((vTop + vBot) / 2).toFixed(1);
  console.log(`${code} ${id} · ${c.streets.join(' y ')} · frentes ${c.wPrev.toFixed(1)} / ${c.wNext.toFixed(1)} m · alto ${b.H.toFixed(1)} · panorama ${p.id} ${p.date} a ${dist.toFixed(1)} m · heading ${heading} pitch ${pitch} fov ${fov.toFixed(0)}`);
  if (!GO) continue;
  const file = `${SV_DIR}/corner/${code}.jpg`;
  const url = `https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=${p.id}&heading=${heading}&pitch=${pitch}&fov=${fov.toFixed(0)}&return_error_code=true&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) { console.log('  error', res.status); continue; }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  writeFileSync(`${SV_DIR}/corner/${code}.json`, JSON.stringify({ code, building: id, streets: c.streets, corner: c.q, toCrossing: c.u, ePrev: c.ePrev, eNext: c.eNext, wPrev: c.wPrev, wNext: c.wNext, height: b.H, levels: levelsOf(b), pano: p.id }, null, 1));
  void existsSync;
}
