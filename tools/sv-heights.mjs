// Mide la altura real de cada edificio con las capturas de Street View ya bajadas:
// para puntos del frente, proyecta una línea vertical sobre la foto y sube hasta
// encontrar cielo. También toma el color de la pared.
// Uso: node tools/sv-heights.mjs   -> public/data/heights.json  { idEdificio: { H, n, color, min } }
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import * as G from '../src/lib/geo.js';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';
import { SV, SV_DIR, project } from './sv-common.mjs';

const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
map.heights = {}; // medir sin alturas previas
const layout = computeLayout(map, cfg);
const skip = new Set((cfg.landmarks || []).flatMap((l) => [l.id, ...(l.replaces || [])]));

// todas las capturas con su cámara
const cams = new Map();
for (const ch of JSON.parse(readFileSync(`${SV_DIR}/candidates.json`, 'utf8')).chunks) for (const c of ch.cands) cams.set(c.file, c.cam);
const camList = [...cams.entries()].map(([file, cam]) => ({ file, cam }));

// tareas: (edificio, punto del frente, normal) agrupadas por captura
const tasks = new Map();
let nPts = 0;
for (const b of layout.buildings) {
  if (b.source === 'lot' || skip.has(b.id)) continue;
  const poly = G.ensureCCW(b.poly);
  for (const i of b.fronts || []) {
    const a = poly[i], c = poly[(i + 1) % poly.length], L = G.dist(a, c);
    if (L < 3) continue;
    const d = G.norm(G.sub(c, a)), out = [d[1], -d[0]];
    for (const t of L > 9 ? [0.25, 0.5, 0.75] : [0.5]) {
      const p = G.lerp2(a, c, t);
      // capturas desde enfrente, cerca y lo más de frente posible
      const opts = [];
      for (const { file, cam } of camList) {
        const v = [cam.x - p[0], cam.y - p[1]], dn = G.dot(v, out), dist = G.len(v);
        if (dn < 3 || dist > 32) continue;
        const q = project(cam, p[0], 1.5, p[1]);
        if (!q || q[0] < 0.08 || q[0] > 0.92 || q[1] < 0 || q[1] > 1) continue;
        opts.push({ file, cam, score: Math.abs(G.dot(v, d)) / dn + dist / 40 });
      }
      opts.sort((x, y) => x.score - y.score);
      for (const o of opts.slice(0, 3)) {
        if (!tasks.has(o.file)) tasks.set(o.file, []);
        tasks.get(o.file).push({ id: b.id, p, cam: o.cam });
      }
      nPts++;
    }
  }
}
console.log(`${nPts} puntos de frente, ${tasks.size} capturas a revisar`);

const isSky = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return (b > r * 1.12 && b >= g * 0.98 && b > 105) || (lum > 200 && (mx - mn) / (mx || 1) < 0.1);
};
const isGreen = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return g > r * 1.05 && g >= b * 0.98 && mx > 30 && (mx - mn) / mx > 0.12; };

const results = new Map(); // id -> {hs:[], mins:[], cols:[]}
let done = 0;
for (const [file, list] of tasks) {
  let img;
  try { img = jpeg.decode(readFileSync(`${SV_DIR}/raw/${file}`), { useTArray: true }); } catch { continue; }
  const W = img.width, H = img.height, d = img.data;
  const px = (u, v) => { const x = Math.round(u * W), y = Math.round(v * H); return x < 2 || y < 2 || x >= W - 2 || y >= H - 2 ? null : (y * W + x) * 4; };
  // cielo en un vecindario chico, con poca textura (paredes lisas blancas no cuentan)
  const skyAt = (u, v) => {
    let s = 0, n = 0, edge = 0;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -3; dx <= 3; dx += 3) {
      const k = px(u + dx / W, v + dy / H); if (k === null) continue;
      n++; if (isSky(d[k], d[k + 1], d[k + 2])) s++;
      const k2 = px(u + (dx + 1) / W, v + dy / H); if (k2 !== null) edge += Math.abs(d[k] - d[k2]) + Math.abs(d[k + 2] - d[k2 + 2]);
    }
    return n > 0 && s / n > 0.7 && edge / n < 30;
  };
  for (const t of list) {
    const r = results.get(t.id) || { hs: [], mins: [], cols: [] };
    results.set(t.id, r);
    const base = project(t.cam, t.p[0], 0.5, t.p[1]);
    if (!base || base[1] > 1 || base[1] < 0) continue;
    let green = 0, steps = 0, found = null, top = null, run = 0, cr = 0, cg = 0, cb = 0, cn = 0;
    for (let h = 2.2; h <= 60; h += 0.3) {
      const q = project(t.cam, t.p[0], h, t.p[1]);
      if (!q || q[1] < 0.015) { top = h; break; }
      const k = px(q[0], q[1]); if (k === null) { top = h; break; }
      steps++;
      if (isGreen(d[k], d[k + 1], d[k + 2])) green++;
      if (skyAt(q[0], q[1])) { if (++run >= 4) { found = h - 0.9; break; } }
      else {
        run = 0;
        if (h > 3.2) { cr += d[k]; cg += d[k + 1]; cb += d[k + 2]; cn++; }
      }
    }
    if (steps < 3 || green / steps > 0.35) continue; // árbol tapando
    if (found !== null) r.hs.push(found); else if (top) r.mins.push(top);
    if (cn > 3) r.cols.push([cr / cn, cg / cn, cb / cn]);
  }
  if (++done % 200 === 0) console.log(`  ${done}/${tasks.size}`);
}

const out = {};
let measured = 0, minOnly = 0;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const [id, r] of results) {
  const e = {};
  if (r.hs.length) { e.H = Math.round(Math.max(med(r.hs), ...(r.mins.length ? [med(r.mins) * 0] : [])) * 2) / 2; e.n = r.hs.length; measured++; }
  if (r.mins.length) { e.min = Math.round(Math.max(...r.mins) * 2) / 2; if (!e.H || e.min > e.H + 3) { e.H = undefined; minOnly++; } }
  if (r.cols.length) { const c = [0, 1, 2].map((j) => Math.round(med(r.cols.map((x) => x[j])))); e.color = '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); }
  if (e.H === undefined) delete e.H;
  if (Object.keys(e).length) out[id] = e;
}
// edificios con sólo cota mínima (la foto no llegó arriba): al menos esa altura + 2 pisos
for (const e of Object.values(out)) if (!e.H && e.min) e.H = Math.round((e.min + 6) * 2) / 2, e.estimated = true;
writeFileSync('public/data/heights.json', JSON.stringify(out));
const hs = Object.values(out).filter((e) => e.H).map((e) => e.H).sort((a, b) => a - b);
console.log(`alturas: ${measured} medidas, ${minOnly} sólo cota mínima, ${Object.values(out).filter((e) => e.color).length} colores -> public/data/heights.json`);
console.log('distribución (m): p10', hs[Math.floor(hs.length * 0.1)], 'p50', hs[Math.floor(hs.length * 0.5)], 'p90', hs[Math.floor(hs.length * 0.9)], 'max', hs[hs.length - 1]);
