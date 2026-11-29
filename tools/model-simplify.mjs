// Simplifica un OBJ muy pesado (p. ej. "image to 3D" de Meshy) para usarlo en el juego.
// Uso: node tools/model-simplify.mjs <entrada.obj> <carpeta-salida> [triangulos=40000]
// Salida: <carpeta>/model.obj (posiciones + uv). La textura se reduce aparte (ffmpeg).
import { createReadStream, writeFileSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { MeshoptSimplifier } from 'meshoptimizer';

const [inp, outDir, target = '40000'] = process.argv.slice(2);
const grow = (a, n) => { if (n <= a.length) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };
let V = new Float32Array(3 << 20), nV = 0, T = new Float32Array(2 << 20), nT = 0;
let pos = new Float32Array(3 << 20), uv = new Float32Array(2 << 20), nU = 0;
let idx = new Uint32Array(3 << 20), nI = 0;
const key = new Map(); // "v/vt" -> vértice único
const vert = (tok) => {
  let k = key.get(tok);
  if (k !== undefined) return k;
  const [vs, ts] = tok.split('/');
  const v = (+vs > 0 ? +vs - 1 : nV / 3 + +vs), t = ts ? (+ts > 0 ? +ts - 1 : nT / 2 + +ts) : -1;
  pos = grow(pos, (nU + 1) * 3); uv = grow(uv, (nU + 1) * 2);
  pos.set(V.subarray(v * 3, v * 3 + 3), nU * 3);
  if (t >= 0) uv.set(T.subarray(t * 2, t * 2 + 2), nU * 2);
  key.set(tok, nU);
  return nU++;
};
const rl = createInterface({ input: createReadStream(inp), crlfDelay: Infinity });
for await (const line of rl) {
  if (line.startsWith('v ')) { const p = line.split(/\s+/); V = grow(V, nV + 3); V[nV++] = +p[1]; V[nV++] = +p[2]; V[nV++] = +p[3]; }
  else if (line.startsWith('vt ')) { const p = line.split(/\s+/); T = grow(T, nT + 2); T[nT++] = +p[1]; T[nT++] = +p[2]; }
  else if (line.startsWith('f ')) {
    const p = line.trim().split(/\s+/).slice(1).map(vert);
    for (let i = 1; i + 1 < p.length; i++) { idx = grow(idx, nI + 3); idx[nI++] = p[0]; idx[nI++] = p[i]; idx[nI++] = p[i + 1]; }
  }
}
key.clear();
console.log(`entrada: ${nV / 3} posiciones, ${nU} vértices con uv, ${nI / 3} triángulos`);
await MeshoptSimplifier.ready;
const P = pos.subarray(0, nU * 3), I = idx.subarray(0, nI);
const want = Math.min(nI, +target * 3);
let [out, err] = MeshoptSimplifier.simplify(I, P, 3, want, 0.02);
console.log(`simplify: ${out.length / 3} triángulos (error ${err.toFixed(4)})`);
if (out.length > want * 1.5 && typeof MeshoptSimplifier.simplifySloppy === 'function') { [out, err] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, want, 0.02); console.log(`simplifySloppy: ${out.length / 3} triángulos`); }
// compactar vértices usados y escribir OBJ
const remap = new Int32Array(nU).fill(-1); let n = 0; const lines = ['# simplificado con meshoptimizer'];
for (const i of out) if (remap[i] < 0) { remap[i] = n++; lines.push(`v ${P[i * 3].toFixed(5)} ${P[i * 3 + 1].toFixed(5)} ${P[i * 3 + 2].toFixed(5)}`); }
const order = new Int32Array(n); for (let i = 0; i < nU; i++) if (remap[i] >= 0) order[remap[i]] = i;
for (let j = 0; j < n; j++) { const i = order[j]; lines.push(`vt ${uv[i * 2].toFixed(5)} ${uv[i * 2 + 1].toFixed(5)}`); }
for (let k = 0; k < out.length; k += 3) { const a = remap[out[k]] + 1, b = remap[out[k + 1]] + 1, c = remap[out[k + 2]] + 1; lines.push(`f ${a}/${a} ${b}/${b} ${c}/${c}`); }
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/model.obj`, lines.join('\n'));
console.log(`salida: ${n} vértices, ${out.length / 3} triángulos -> ${outDir}/model.obj`);
