// Kit de fachadas, paso 1: corta franjas candidatas de las mejores capturas
// (de frente, sin árboles ni cielo): planta baja, un piso y remate (cornisa).
// Salida: streetview/kit_cand/<tipo>_<n>.jpg + streetview/kit_cand/index.json
import { writeFileSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import jpeg from 'jpeg-js';
import cfg from '../src/config.js';
import { SV, SV_DIR } from './sv-common.mjs';

const OUT = `${SV_DIR}/kit_cand`;
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
const ppm = SV.pxPerMeter;
const gH = cfg.buildings.floorHeight + cfg.buildings.groundFloorExtra, fH = cfg.buildings.floorHeight;
const auto = JSON.parse(readFileSync(`${SV_DIR}/auto.json`, 'utf8'));
const review = new Map(JSON.parse(readFileSync(`${SV_DIR}/review.json`, 'utf8')).map((e) => [e.id, e]));

// mejores capturas: de frente, limpias y que cubran el tramo completo
const good = [];
for (const [id, a] of Object.entries(auto)) {
  for (const s of a.scores) {
    const e = review.get(id), c = e.cands.find((x) => x.rect === s.rect);
    if (s.ang <= 22 && s.green <= 4 && s.sky <= 6 && c.coverage >= 0.97 && e.L >= 5) good.push({ id, s, c, e });
  }
}
good.sort((x, y) => x.s.score - y.s.score);
const seenB = new Set();
const pool = good.filter((g) => (seenB.has(g.e.building) ? false : seenB.add(g.e.building)));
console.log(pool.length, 'capturas buenas (una por edificio)');

const index = [];
const cut = (img, y0, y1) => {
  const W = img.width, a = Math.max(0, Math.round(y0)), b = Math.min(img.height, Math.round(y1));
  if (b - a < 10) return null;
  return { data: img.data.subarray(a * W * 4, b * W * 4), width: W, height: b - a };
};
let n = 0;
for (const g of pool) {
  const img = jpeg.decode(readFileSync(`${SV_DIR}/rect/${g.c.rect}`), { useTArray: true });
  const H = img.height, top = g.s.cropTop || 0;               // fila donde termina el cielo
  const hPx = (m) => H - m * ppm;                              // altura en metros -> fila
  const realTop = top > 0 ? (H - top) / ppm : null;            // altura real del edificio si se vio el cielo
  const save = (kind, part) => {
    if (!part) return;
    const name = `${kind}_${n++}.jpg`;
    writeFileSync(`${OUT}/${name}`, jpeg.encode({ ...part, data: Buffer.from(part.data) }, 90).data);
    index.push({ name, kind, src: g.c.rect, chunk: g.id, w: part.width / ppm, h: part.height / ppm, color: g.c.color, score: g.s.score });
  };
  save('planta', cut(img, hPx(gH), hPx(0)));
  if (g.c.hVis - top / ppm >= gH + fH) save('piso', cut(img, hPx(gH + fH), hPx(gH)));
  if (realTop && realTop > 2.5) save('remate', cut(img, top, top + 1.4 * ppm));
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
const by = index.reduce((m, i) => ((m[i.kind] = (m[i.kind] || 0) + 1), m), {});
console.log(index.length, 'recortes', by);
