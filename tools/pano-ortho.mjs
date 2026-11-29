// Reproyecta la parte de abajo de una panorámica 360° equirectangular (tomada con drone
// sobre la plaza) a una vista cenital: cada punto del suelo (x, y) se ve en la dirección
// (x, -h, y) desde la cámara. Sin calibrar: unidades = altura de vuelo (h = 1).
// Uso: node tools/pano-ortho.mjs <pano.jpg> <salida.jpg> [tamaño=1600] [alcance=2.6] [rumbo=0]
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';

const [inp, out, sizeA = '1600', rangeA = '2.6', headA = '0'] = process.argv.slice(2);
const N = +sizeA, R = +rangeA, head = (+headA * Math.PI) / 180;
const img = jpeg.decode(readFileSync(inp), { useTArray: true, maxMemoryUsageInMB: 2048 });
const W = img.width, H = img.height, d = img.data;
const o = Buffer.alloc(N * N * 4);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = ((i + 0.5) / N - 0.5) * 2 * R, y = (0.5 - (j + 0.5) / N) * 2 * R; // x este, y norte (en unidades de h)
  const lon = Math.atan2(x, y) + head;                        // rumbo
  const lat = -Math.atan2(1, Math.hypot(x, y));               // hacia abajo
  let u = (lon / (2 * Math.PI) + 0.5) % 1; if (u < 0) u += 1;
  const v = 0.5 - lat / Math.PI;
  const px = Math.min(W - 1, Math.floor(u * W)), py = Math.min(H - 1, Math.floor(v * H));
  const s = (py * W + px) * 4, t = (j * N + i) * 4;
  o[t] = d[s]; o[t + 1] = d[s + 1]; o[t + 2] = d[s + 2]; o[t + 3] = 255;
}
writeFileSync(out, jpeg.encode({ data: o, width: N, height: N }, 90).data);
console.log('ok', W, 'x', H, '->', out);
