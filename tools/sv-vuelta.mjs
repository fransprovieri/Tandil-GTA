// Lista de tramos para capturar la vuelta entera de la plaza con sv-captura.mjs: las 4 líneas de
// edificación de enfrente (borde de la manzana de la plaza corrido OFF m hacia afuera), partidas en
// tramos de STEP m, de esquina a esquina (más EXT m de cada punta para tomar las esquinas).
// Uso: node tools/sv-vuelta.mjs  ->  streetview/vuelta/lista.txt
//      node tools/sv-captura.mjs --rapido --lista=streetview/vuelta/lista.txt --go
import { writeFileSync, mkdirSync } from 'node:fs';
// borde de la manzana de la plaza (layout.plazaBlock.ring) y nombres de cada lado
const RING = [[147.23, -28.85], [74.08, 124.29], [-146.07, 14.52], [-74.64, -133.76]];
const NAMES = ['Rodriguez', 'Pinto', 'Chacabuco', 'Belgrano'];
const OFF = 8, STEP = 15, EXT = 10, H = 14;
const ctr = [0.7, -5.65];
const out = [];
for (let i = 0; i < 4; i++) {
  const p = RING[i], q = RING[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  let nOut = [t[1], -t[0]]; const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  if ((m[0] - ctr[0]) * nOut[0] + (m[1] - ctr[1]) * nOut[1] < 0) nOut = [-nOut[0], -nOut[1]];
  const n = [-nOut[0], -nOut[1]];                       // frente de los edificios: mira a la plaza
  const right = [-n[1], n[0]];                          // derecha de quien mira el frente desde la plaza
  const s = (t[0] * right[0] + t[1] * right[1]) > 0 ? 1 : -1;
  const a0 = s > 0 ? p : q, dir = [t[0] * s, t[1] * s]; // de izquierda a derecha
  const base = [a0[0] + nOut[0] * OFF - dir[0] * EXT, a0[1] + nOut[1] * OFF - dir[1] * EXT];
  const total = L + 2 * EXT, k = Math.ceil(total / STEP), st = total / k;
  for (let j = 0; j < k; j++) {
    const A = [base[0] + dir[0] * st * j, base[1] + dir[1] * st * j], C = [A[0] + dir[0] * st, A[1] + dir[1] * st];
    out.push(`${NAMES[i][0]}${String(j + 1).padStart(2, '0')}=@${[...A, ...C].map((v) => v.toFixed(2))},${n.map((v) => v.toFixed(4))},${H}  # ${NAMES[i]} ${j + 1}/${k}`);
  }
}
mkdirSync('streetview/vuelta', { recursive: true });
writeFileSync('streetview/vuelta/lista.txt', out.join('\n') + '\n');
console.log(out.length, 'tramos ->', 'streetview/vuelta/lista.txt');
