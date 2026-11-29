// Paso 3: recorta y "endereza" cada captura candidata al rectángulo de su tramo
// de fachada (proyección inversa de la cámara de Street View).
// Salida: streetview/rect/<tramo>__<n>.jpg y streetview/review.json (lo lee la página de revisión).
// Uso: node tools/sv-rectify.mjs [--debug]   (--debug dibuja el contorno sobre la captura original)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV, SV_DIR, project, loadWorld } from './sv-common.mjs';

const DEBUG = process.argv.includes('--debug');
const cfg = loadWorld().cfg;
const { chunks } = JSON.parse(readFileSync(`${SV_DIR}/candidates.json`, 'utf8'));
mkdirSync(`${SV_DIR}/rect`, { recursive: true });
if (DEBUG) mkdirSync(`${SV_DIR}/debug`, { recursive: true });

const cache = new Map();
function load(file) {
  if (!cache.has(file)) { if (cache.size > 40) cache.clear(); cache.set(file, jpeg.decode(readFileSync(`${SV_DIR}/raw/${file}`), { useTArray: true })); }
  return cache.get(file);
}
function sample(img, u, v, out, o) {
  const x = u * img.width - 0.5, y = v * img.height - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const W = img.width, H = img.height, d = img.data;
  const px = (xx, yy) => ((Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))) * 4);
  const i00 = px(x0, y0), i10 = px(x0 + 1, y0), i01 = px(x0, y0 + 1), i11 = px(x0 + 1, y0 + 1);
  for (let c = 0; c < 3; c++) out[o + c] = (d[i00 + c] * (1 - fx) + d[i10 + c] * fx) * (1 - fy) + (d[i01 + c] * (1 - fx) + d[i11 + c] * fx) * fy;
  out[o + 3] = 255;
}

const floorH = cfg.buildings.floorHeight;
const review = [];
let made = 0;
for (const ch of chunks) {
  const L = Math.hypot(ch.c[0] - ch.a[0], ch.c[1] - ch.a[1]);
  const entry = { id: ch.id, building: ch.building, street: ch.street, L: Math.round(L * 10) / 10, H: ch.H, a: ch.a, c: ch.c, out: ch.out, cands: [] };
  ch.cands.forEach((cd, n) => {
    if (!existsSync(`${SV_DIR}/raw/${cd.file}`)) return;
    const img = load(cd.file);
    const cam = cd.cam;
    // altura visible: la parte del tramo que entra en la imagen (redondeada a pisos)
    const mid = [(ch.a[0] + ch.c[0]) / 2, (ch.a[1] + ch.c[1]) / 2];
    let hVis = ch.H;
    for (let h = 0.5; h <= ch.H + 0.01; h += 0.25) {
      const pa = project(cam, ch.a[0], h, ch.a[1]), pc = project(cam, ch.c[0], h, ch.c[1]), pm = project(cam, mid[0], h, mid[1]);
      if (![pa, pc, pm].every((p) => p && p[1] >= 0.005)) { hVis = h - 0.25; break; }
    }
    if (hVis < ch.H - 0.01) hVis = Math.max(0, Math.floor((hVis - cfg.buildings.groundFloorExtra) / floorH) * floorH + cfg.buildings.groundFloorExtra);
    if (hVis < 2.5) return;
    const W = Math.max(8, Math.round(L * SV.pxPerMeter)), Hp = Math.max(8, Math.round(hVis * SV.pxPerMeter));
    const out = Buffer.alloc(W * Hp * 4);
    let inside = 0;
    for (let j = 0; j < Hp; j++) {
      const h = hVis * (1 - (j + 0.5) / Hp);
      for (let i = 0; i < W; i++) {
        const s = (i + 0.5) / W;
        const x = ch.a[0] + (ch.c[0] - ch.a[0]) * s, y = ch.a[1] + (ch.c[1] - ch.a[1]) * s;
        const p = project(cam, x, h, y);
        const o = (j * W + i) * 4;
        if (p && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1) { sample(img, p[0], p[1], out, o); inside++; }
        else { out[o] = 128; out[o + 1] = 128; out[o + 2] = 128; out[o + 3] = 255; }
      }
    }
    const coverage = inside / (W * Hp);
    if (coverage < SV.minCoverage) return;
    // color de pared: promedio de la mitad más clara de los píxeles (las paredes suelen ser más claras que las ventanas)
    const lum = [];
    for (let k = 0; k < out.length; k += 16) lum.push([out[k] * 0.3 + out[k + 1] * 0.59 + out[k + 2] * 0.11, k]);
    lum.sort((p, q) => q[0] - p[0]);
    let r = 0, g = 0, b = 0; const top = lum.slice(Math.floor(lum.length * 0.1), Math.floor(lum.length * 0.55));
    for (const [, k] of top) { r += out[k]; g += out[k + 1]; b += out[k + 2]; }
    const color = '#' + [r, g, b].map((v) => Math.round(v / top.length).toString(16).padStart(2, '0')).join('');
    const name = `${ch.id}__${n}.jpg`;
    writeFileSync(`${SV_DIR}/rect/${name}`, jpeg.encode({ data: out, width: W, height: Hp }, 85).data);
    entry.cands.push({ n, rect: name, raw: cd.file, date: cd.date, dist: cd.dist, hVis, w: W, h: Hp, coverage: Math.round(coverage * 100) / 100, color });
    made++;
    if (DEBUG) {
      const d = Buffer.from(img.data);
      const plot = (u, v) => { const x = Math.round(u * img.width), y = Math.round(v * img.height); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < img.width && yy < img.height) { const k = (yy * img.width + xx) * 4; d[k] = 255; d[k + 1] = 40; d[k + 2] = 200; } } };
      for (let t = 0; t <= 1; t += 0.002) {
        for (const [x, h, y] of [
          [ch.a[0] + (ch.c[0] - ch.a[0]) * t, 0, ch.a[1] + (ch.c[1] - ch.a[1]) * t],
          [ch.a[0] + (ch.c[0] - ch.a[0]) * t, hVis, ch.a[1] + (ch.c[1] - ch.a[1]) * t],
          [ch.a[0], hVis * t, ch.a[1]], [ch.c[0], hVis * t, ch.c[1]],
        ]) { const p = project(cam, x, h, y); if (p) plot(p[0], p[1]); }
      }
      writeFileSync(`${SV_DIR}/debug/${name}`, jpeg.encode({ data: d, width: img.width, height: img.height }, 85).data);
    }
  });
  review.push(entry);
}
writeFileSync(`${SV_DIR}/review.json`, JSON.stringify(review));
console.log(`${made} recortes en ${SV_DIR}/rect, ${review.filter((e) => !e.cands.length).length} tramos sin candidata -> ${SV_DIR}/review.json`);
