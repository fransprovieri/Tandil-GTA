// Paso 4 (después de revisar): junta las capturas que elegiste en atlas de
// texturas para el juego, y guarda el color de pared de cada tramo para las
// fachadas generadas.
// Uso: node tools/sv-pack.mjs   -> public/facades/atlas_N.jpg + public/facades/facades.json
import { writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV_DIR } from './sv-common.mjs';

const SIZE = 2048, PAD = 2;
const review = JSON.parse(readFileSync(`${SV_DIR}/review.json`, 'utf8'));
const selFile = process.argv.find((a) => a.startsWith('--selection='))?.split('=')[1] || `${SV_DIR}/selection.json`;
const sel = existsSync(selFile) ? JSON.parse(readFileSync(selFile, 'utf8')) : {};

// recorte de cielo calculado por sv-auto (si existe)
const auto = existsSync(`${SV_DIR}/auto.json`) ? JSON.parse(readFileSync(`${SV_DIR}/auto.json`, 'utf8')) : {};
const colors = {}, items = [];
for (const e of review) {
  const chosen = typeof sel[e.id] === 'string' ? e.cands.find((c) => c.rect === sel[e.id]) : null;
  const c = chosen || e.cands[0];
  if (c) colors[e.id] = c.color;
  if (chosen) {
    const crop = auto[e.id]?.crop?.[chosen.rect];
    items.push({ id: e.id, c: { ...chosen, cropTop: crop?.cropTop || 0, hVis: crop ? crop.hVis : chosen.hVis } });
  }
}

// empaquetado en estantes
items.sort((a, b) => (b.c.h - b.c.cropTop) - (a.c.h - a.c.cropTop));
const atlases = [];
let cur = null;
const placed = {};
function newAtlas() { cur = { data: Buffer.alloc(SIZE * SIZE * 4, 128), x: 0, y: 0, shelf: 0 }; atlases.push(cur); }
for (const it of items) {
  const full = jpeg.decode(readFileSync(`${SV_DIR}/rect/${it.c.rect}`), { useTArray: true });
  // sacar las filas de cielo de arriba
  const ct = Math.min(it.c.cropTop, full.height - 8);
  const img = { width: full.width, height: full.height - ct, data: full.data.subarray(ct * full.width * 4) };
  let w = img.width, h = img.height;
  const scale = Math.min(1, (SIZE - 2 * PAD) / w, (SIZE - 2 * PAD) / h);
  const W = Math.floor(w * scale), H = Math.floor(h * scale);
  if (!cur) newAtlas();
  if (cur.x + W + 2 * PAD > SIZE) { cur.x = 0; cur.y += cur.shelf; cur.shelf = 0; }
  if (cur.y + H + 2 * PAD > SIZE) newAtlas();
  const ox = cur.x + PAD, oy = cur.y + PAD;
  // copia con borde extendido (PAD) para evitar sangrado
  for (let j = -PAD; j < H + PAD; j++) for (let i = -PAD; i < W + PAD; i++) {
    const sx = Math.min(w - 1, Math.max(0, Math.floor((i + 0.5) / scale))), sy = Math.min(h - 1, Math.max(0, Math.floor((j + 0.5) / scale)));
    const s = (sy * w + sx) * 4, d = ((oy + j) * SIZE + (ox + i)) * 4;
    cur.data[d] = img.data[s]; cur.data[d + 1] = img.data[s + 1]; cur.data[d + 2] = img.data[s + 2]; cur.data[d + 3] = 255;
  }
  placed[it.id] = { atlas: atlases.length - 1, x: ox, y: oy, w: W, h: H, hVis: it.c.hVis };
  cur.x += W + 2 * PAD; cur.shelf = Math.max(cur.shelf, H + 2 * PAD);
}

mkdirSync('public/facades', { recursive: true });
for (const f of readdirSync('public/facades')) rmSync(`public/facades/${f}`);
atlases.forEach((a, i) => writeFileSync(`public/facades/atlas_${i}.jpg`, jpeg.encode({ data: a.data, width: SIZE, height: SIZE }, 88).data));
writeFileSync('public/facades/facades.json', JSON.stringify({ size: SIZE, atlases: atlases.length, chunks: placed, colors }));
const reviewed = Object.keys(sel).length;
console.log(`${reviewed} tramos revisados, ${items.length} con foto en ${atlases.length} atlas, ${Object.keys(colors).length} colores -> public/facades/`);
