// Calibra la vista cenital (data/ortho/plaza_ortho.jpg) contra el mapa:
// ajuste de similitud (escala + giro + traslación, con posible espejado) por mínimos
// cuadrados entre puntos marcados en la imagen y sus coordenadas en el mapa.
// Salida: data/ortho/calib.json { a, b, c, d, e, f }  (x = a*u + b*v + c ; y = d*u + e*v + f)
import { readFileSync, writeFileSync } from 'node:fs';
import * as G from '../src/lib/geo.js';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';

const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
const L = computeLayout(map, cfg);
const pb = L.plazaBlock, n = pb.ring.length;
const junction = (s1, s2) => { for (let i = 0; i < n; i++) { const a = pb.names[(i - 1 + n) % n], b = pb.names[i]; if ([a, b].includes(s1) && [a, b].includes(s2)) return pb.ring[i]; } };
const ringPath = map.footways.find((f) => f.pts.length > 8 && G.dist(f.pts[0], f.pts[f.pts.length - 1]) < 0.5 && Math.abs(G.signedArea(f.pts)) < 600);
const fountain = map.areas.find((a) => a.kind === 'fountain');

// puntos de control: [u, v] en píxeles de la vista cenital (4000 px) <-> [x, y] del mapa
const ctrl = [
  { name: 'Belgrano y Rodríguez', uv: [509, 1077], xy: junction('Belgrano', 'General Rodríguez') },
  { name: 'Belgrano y Chacabuco', uv: [3349, 1077], xy: junction('Belgrano', 'Chacabuco') },
  { name: 'Pinto y Rodríguez', uv: [500, 2986], xy: junction('General Pinto', 'General Rodríguez') },
  { name: 'Pinto y Chacabuco', uv: [3386, 2971], xy: junction('General Pinto', 'Chacabuco') },
  { name: 'obelisco', uv: [1980, 2034], xy: G.centroid(ringPath.pts) },
  { name: 'fuente', uv: [1237, 2051], xy: G.centroid(fountain.poly) },
];
// ajuste afín por mínimos cuadrados (6 parámetros)
function fit(idx) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
  for (const c of ctrl) { const r = [c.uv[0], c.uv[1], 1]; for (let i = 0; i < 3; i++) { B[i] += r[i] * c.xy[idx]; for (let k = 0; k < 3; k++) A[i][k] += r[i] * r[k]; } }
  for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) { const f = A[k][i] / A[i][i]; for (let m = i; m < 3; m++) A[k][m] -= f * A[i][m]; B[k] -= f * B[i]; }
  const x = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = B[i]; for (let k = i + 1; k < 3; k++) s -= A[i][k] * x[k]; x[i] = s / A[i][i]; }
  return x;
}
const [a, b, c] = fit(0), [d, e, f] = fit(1);
const toXY = ([u, v]) => [a * u + b * v + c, d * u + e * v + f];
for (const p of ctrl) { const q = toXY(p.uv); console.log(p.name.padEnd(22), 'error', G.dist(q, p.xy).toFixed(2), 'm'); }
const mpp = Math.sqrt(Math.abs(a * e - b * d));
console.log('escala', mpp.toFixed(4), 'm/px · giro', ((Math.atan2(d, a) * 180) / Math.PI).toFixed(1), '° · espejado', a * e - b * d > 0 ? 'sí' : 'no');
writeFileSync('data/ortho/calib.json', JSON.stringify({ a, b, c, d, e, f, mpp, size: 4000 }));
