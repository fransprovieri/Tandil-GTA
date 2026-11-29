// Paso 2: para cada tramo de fachada elige los mejores panoramas (enfrente,
// lo más perpendicular posible, sin edificios en el medio) y baja la imagen
// apuntando a ese tramo. Guarda en streetview/raw/ y streetview/candidates.json.
// Uso: node tools/sv-fetch.mjs            (simulación: cuenta cuántas imágenes haría falta)
//      node tools/sv-fetch.mjs --go       (descarga; las ya bajadas no se vuelven a pedir)
import { writeFileSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import * as G from '../src/lib/geo.js';
import { SV, SV_DIR, apiKey, loadWorld, pool, bearing } from './sv-common.mjs';

const GO = process.argv.includes('--go');
// prueba chica: --street="General Pinto" --limit=6
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const { layout, chunks: allChunks } = loadWorld();
let chunks = allChunks;
if (arg('street')) chunks = chunks.filter((c) => c.street === arg('street'));
if (arg('limit')) chunks = chunks.slice(0, +arg('limit'));
const panos = Object.values(JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8')).panos);
const polys = layout.buildings.map((b) => ({ id: b.id, poly: b.poly, bb: bbox(b.poly) }));
const deg = (r) => (r * 180) / Math.PI;

function bbox(p) { let a = [1e9, 1e9, -1e9, -1e9]; for (const q of p) { a = [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])]; } return a; }
function segX(p1, p2, p3, p4) {
  const d = G.cross(G.sub(p2, p1), G.sub(p4, p3));
  if (Math.abs(d) < 1e-9) return false;
  const t = G.cross(G.sub(p3, p1), G.sub(p4, p3)) / d, u = G.cross(G.sub(p3, p1), G.sub(p2, p1)) / d;
  return t > 0.02 && t < 0.98 && u >= 0 && u <= 1;
}
function blocked(a, b, ownId) {
  const bb = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  for (const P of polys) {
    if (P.id === ownId || P.bb[2] < bb[0] || P.bb[0] > bb[2] || P.bb[3] < bb[1] || P.bb[1] > bb[3]) continue;
    const n = P.poly.length;
    for (let i = 0; i < n; i++) if (segX(a, b, P.poly[i], P.poly[(i + 1) % n])) return true;
  }
  return false;
}

const requests = new Map(); // archivo -> parámetros
const out = [];
let noCand = 0;
for (const ch of chunks) {
  const m = G.lerp2(ch.a, ch.c, 0.5), t = G.norm(G.sub(ch.c, ch.a)), L = G.dist(ch.a, ch.c);
  const scored = [];
  for (const p of panos) {
    const v = [p.x - m[0], p.y - m[1]];
    const dn = G.dot(v, ch.out), lat = G.dot(v, t);
    if (dn < 3 || dn > 35 || Math.abs(lat) > dn * 0.75 + L / 2) continue;
    // las dos puntas y el centro del tramo tienen que verse
    if (blocked([p.x, p.y], m, ch.building) || blocked([p.x, p.y], G.lerp2(ch.a, ch.c, 0.1), ch.building) || blocked([p.x, p.y], G.lerp2(ch.a, ch.c, 0.9), ch.building)) continue;
    const year = +p.date.slice(0, 4) || 2000;
    const score = (Math.abs(lat) / dn) * 2 + Math.abs(dn - SV.idealDist) / SV.idealDist + (year < 2020 ? 1.5 : 0);
    scored.push({ p, score, dn, lat });
  }
  scored.sort((x, y) => x.score - y.score);
  const cands = [];
  for (const s of scored.slice(0, SV.candidates)) {
    const p = s.p, cam = { x: p.x, y: p.y, h: SV.camHeight };
    cam.heading = bearing(m[0] - p.x, m[1] - p.y);
    const dist = G.dist([p.x, p.y], m);
    // ancho angular del tramo
    const angOf = (q) => { let a = bearing(q[0] - p.x, q[1] - p.y) - cam.heading; a = ((a + 540) % 360) - 180; return a; };
    const hSpan = 2 * Math.max(Math.abs(angOf(ch.a)), Math.abs(angOf(ch.c)));
    const a0 = deg(Math.atan2(0 - SV.camHeight, s.dn)), a1 = deg(Math.atan2(ch.H - SV.camHeight, s.dn));
    let fov = Math.min(SV.maxFov, Math.max(SV.minFov, hSpan * 1.12, (a1 - a0) * 1.12));
    let pitch = (a0 + a1) / 2;
    if ((a1 - a0) * 1.12 > fov) pitch = a0 - fov * 0.05 + fov / 2; // edificio alto: priorizar desde el piso
    cam.fov = Math.round(fov); cam.pitch = Math.round(pitch * 10) / 10; cam.heading = Math.round(cam.heading * 10) / 10;
    const file = `${p.id}_${cam.heading}_${cam.pitch}_${cam.fov}.jpg`;
    requests.set(file, { pano: p.id, ...cam });
    cands.push({ file, pano: p.id, date: p.date, cam, dist: Math.round(dist * 10) / 10 });
  }
  if (!cands.length) noCand++;
  out.push({ id: ch.id, building: ch.building, street: ch.street, a: ch.a, c: ch.c, H: ch.H, out: ch.out, cands });
}
console.log(`${chunks.length} tramos, ${noCand} sin panorama útil, ${requests.size} imágenes a pedir`);
mkdirSync(`${SV_DIR}/raw`, { recursive: true });
writeFileSync(`${SV_DIR}/candidates.json`, JSON.stringify({ sv: SV, chunks: out }));

if (!GO) {
  const have = [...requests.keys()].filter((f) => existsSync(`${SV_DIR}/raw/${f}`)).length;
  console.log(`ya bajadas: ${have}. Para descargar el resto: node tools/sv-fetch.mjs --go`);
  process.exit(0);
}
const key = apiKey();
let n = 0, fails = 0;
const list = [...requests.entries()].filter(([f]) => !(existsSync(`${SV_DIR}/raw/${f}`) && statSync(`${SV_DIR}/raw/${f}`).size > 1000));
console.log(`descargando ${list.length}...`);
await pool(list, 6, async ([file, r]) => {
  const url = `https://maps.googleapis.com/maps/api/streetview?size=${SV.size}x${SV.size}&pano=${r.pano}&heading=${r.heading}&pitch=${r.pitch}&fov=${r.fov}&return_error_code=true&key=${key}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    writeFileSync(`${SV_DIR}/raw/${file}`, Buffer.from(await res.arrayBuffer()));
  } catch (e) { if (++fails < 5) console.warn('  falló', file, e.message); }
  if (++n % 100 === 0) console.log(`  ${n}/${list.length}`);
});
console.log(`listo: ${n - fails} ok, ${fails} fallidas`);
