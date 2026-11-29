// Vista cenital de la plaza enderezada a la grilla de la manzana (para diseñar los
// caminos con ejes rectos). Eje u = a lo largo de Belgrano, eje v = hacia adentro de la
// plaza (de Belgrano hacia Chacabuco). Origen = esquina Belgrano / Gral. Pinto del cordón.
// Grilla: líneas finas cada 5 m, gruesas cada 25 m.
// Uso: node tools/plaza-frame.mjs [salida=data/ortho/plaza_frame.jpg] [--trace]
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import * as G from '../src/lib/geo.js';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';

import { plazaFrame } from '../src/world/plazaFrame.js';
export { plazaFrame };

if (import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const out = process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || 'data/ortho/plaza_frame.jpg';
  const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
  const pb = computeLayout(map, cfg).plazaBlock;
  const F = plazaFrame(pb);
  const uv = pb.curbRaw.map(F.toUV);
  const U = Math.max(...uv.map((p) => p[0])) + 6, V = Math.max(...uv.map((p) => p[1])) + 6;
  const RES = 0.2, W = Math.ceil((U + 6) / RES), H = Math.ceil((V + 6) / RES);
  const data = Buffer.alloc(W * H * 4);
  let sample;
  if (process.argv.includes('--trace')) {
    const t = JSON.parse(readFileSync('public/data/plaza-trace.json', 'utf8'));
    const cls = new Uint8Array(t.nx * t.ny);
    for (let i = 0, k = 0; i < t.rle.length; i += 2) { cls.fill(t.rle[i], k, k + t.rle[i + 1]); k += t.rle[i + 1]; }
    const COL = [[40, 40, 40], [70, 150, 60], [150, 90, 50], [215, 215, 210], [60, 120, 200], [30, 90, 30], [90, 90, 90], [60, 60, 80]];
    sample = (x, y) => { const i = Math.floor((x - t.x0) / t.res), j = Math.floor((y - t.y0) / t.res); return i < 0 || j < 0 || i >= t.nx || j >= t.ny ? null : COL[cls[j * t.nx + i]]; };
  } else {
    const cal = JSON.parse(readFileSync('data/ortho/calib.json', 'utf8'));
    const img = jpeg.decode(readFileSync('data/ortho/plaza_ortho.jpg'), { useTArray: true, maxMemoryUsageInMB: 2048 });
    const det = cal.a * cal.e - cal.b * cal.d;
    sample = (x, y) => {
      const X = x - cal.c, Y = y - cal.f, u = Math.round((cal.e * X - cal.b * Y) / det), v = Math.round((-cal.d * X + cal.a * Y) / det);
      if (u < 0 || v < 0 || u >= img.width || v >= img.height) return null;
      const k = (v * img.width + u) * 4; return [img.data[k], img.data[k + 1], img.data[k + 2]];
    };
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = -6 + i * RES, v = V - j * RES, [x, y] = F.toXY(u, v);
    let c = sample(x, y) || [0, 0, 0];
    const gu = ((u % 5) + 5) % 5, gv = ((v % 5) + 5) % 5, big = Math.abs(u % 25) < RES || Math.abs(v % 25) < RES;
    if (big && (gu < RES || gv < RES)) c = [255, 255, 0];
    else if (gu < RES * 0.6 || gv < RES * 0.6) c = c.map((q) => q * 0.6 + 255 * 0.4);
    const k = (j * W + i) * 4; data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; data[k + 3] = 255;
  }
  // contorno del cordón en rojo
  for (let a = 0; a < uv.length; a++) {
    const p = uv[a], q = uv[(a + 1) % uv.length], L = G.dist(p, q);
    for (let s = 0; s < L; s += RES / 2) {
      const [u, v] = G.lerp2(p, q, s / L), i = Math.round((u + 6) / RES), j = Math.round((V - v) / RES);
      for (let d = -1; d <= 1; d++) { const k = (j * W + i + d) * 4; if (k >= 0 && k < data.length) { data[k] = 255; data[k + 1] = 0; data[k + 2] = 0; } }
    }
  }
  writeFileSync(out, jpeg.encode({ data, width: W, height: H }, 88).data);
  console.log(`${out} ${W}x${H} · manzana ${uv.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' | ')}`);
}
