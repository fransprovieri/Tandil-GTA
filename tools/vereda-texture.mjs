// Textura de vereda de "vainillas" (baldosas de 20 x 20 cm con 6 barras en relieve),
// generada por código: color (claro, se tiñe con el color del material), normal y rugosidad.
// Un mosaico = 1 m x 1 m (5 x 5 baldosas). Las barras van todas en la misma dirección.
// Uso: node tools/vereda-texture.mjs   -> public/textures/vereda/{color,normal,roughness}.jpg
import { writeFileSync, mkdirSync } from 'node:fs';
import jpeg from 'jpeg-js';

const TILE = 128, N = 5, S = TILE * N;           // 640 px por metro
const BARS = 6, BAR_HW = 0.042, END = 0.075, CHAMFER = 0.05, GROUT = 0.012;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const tileTone = Array.from({ length: N * N }, () => 0.96 + rnd() * 0.06);

const H = new Float32Array(S * S), A = new Float32Array(S * S);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const ti = Math.floor(x / TILE), tj = Math.floor(y / TILE);
  const u = (x % TILE + 0.5) / TILE, v = (y % TILE + 0.5) / TILE;
  let h = 0, grout = u < GROUT || u > 1 - GROUT || v < GROUT || v > 1 - GROUT;
  if (grout) h = -0.6;
  else {
    // barras a lo largo de v, con las puntas en chaflán
    const k = Math.min(BARS - 1, Math.max(0, Math.floor(u * BARS)));
    const du = Math.abs(u - (k + 0.5) / BARS);
    const ve = Math.min(v - END, 1 - END - v);                 // distancia a la punta
    const taper = ve < 0 ? 0 : Math.min(1, ve / CHAMFER);
    const hw = BAR_HW;
    if (taper > 0 && du < hw) h = Math.sqrt(1 - (du / hw) ** 2) * (0.35 + 0.65 * taper);
  }
  const n = (rnd() - 0.5) * 0.05;                               // granito del cemento
  H[y * S + x] = h;
  A[y * S + x] = (grout ? 0.62 : (0.9 + 0.08 * Math.max(0, h))) * tileTone[tj * N + ti] + n;
}
const out = (name, fn) => {
  const data = Buffer.alloc(S * S * 4);
  for (let i = 0; i < S * S; i++) { const [r, g, b] = fn(i); data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255; }
  writeFileSync(`public/textures/vereda/${name}.jpg`, jpeg.encode({ data, width: S, height: S }, 92).data);
};
mkdirSync('public/textures/vereda', { recursive: true });
const c255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
out('color', (i) => { const a = c255(A[i]); return [a, a, a]; });
const STR = 3.2, at = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
out('normal', (i) => {
  const x = i % S, y = (i / S) | 0;
  const dx = (at(x + 1, y) - at(x - 1, y)) * STR, dy = (at(x, y + 1) - at(x, y - 1)) * STR;
  const l = Math.hypot(dx, dy, 1);
  return [c255((-dx / l) * 0.5 + 0.5), c255((dy / l) * 0.5 + 0.5), c255((1 / l) * 0.5 + 0.5)];
});
out('roughness', (i) => { const r = c255(H[i] < -0.1 ? 0.95 : 0.8 - 0.1 * Math.max(0, H[i])); return [r, r, r]; });
console.log(`public/textures/vereda/ ${S}x${S} px = 1 m (${N}x${N} baldosas de 20 cm)`);
