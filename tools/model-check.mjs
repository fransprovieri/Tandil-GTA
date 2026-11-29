// Revisa un modelo (.glb o .obj) generado con IA y cuenta los errores típicos de Meshy:
//  - huecos: aristas abiertas (de un solo triángulo), agrupadas en contornos
//  - piezas sueltas: componentes conectados chicos (basura flotando)
//  - picos/astillas: triángulos muy finos y largos (como el pico de la iglesia)
//  - triángulos degenerados (área casi cero)
//  - caras con la orientación al revés respecto de sus vecinas
// Uso: node tools/model-check.mjs <modelo> [--json salida.json]
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;

// ---- leer posiciones + índices ----
function readGLB(buf) {
  const jsonLen = buf.readUInt32LE(12), json = JSON.parse(buf.slice(20, 20 + jsonLen).toString());
  const binStart = 20 + jsonLen + 8, bin = buf.slice(binStart);
  const acc = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] * a.count;
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const stride = bv.byteStride, comp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    if (stride && stride !== comp * T.BYTES_PER_ELEMENT) {
      const out = new T(n);
      for (let k = 0; k < a.count; k++) for (let c = 0; c < comp; c++) out[k * comp + c] = new T(bin.buffer, bin.byteOffset + off + k * stride + c * T.BYTES_PER_ELEMENT, 1)[0];
      return out;
    }
    return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * T.BYTES_PER_ELEMENT));
  };
  const P = [], I = [];
  for (const m of json.meshes) for (const pr of m.primitives) {
    const pos = acc(pr.attributes.POSITION), base = P.length / 3;
    for (const v of pos) P.push(v);
    if (pr.indices !== undefined) for (const i of acc(pr.indices)) I.push(i + base);
    else for (let i = 0; i < pos.length / 3; i++) I.push(i + base);
  }
  return { P, I };
}
function readOBJ(txt) {
  const P = [], I = [];
  for (const line of txt.split('\n')) {
    if (line.startsWith('v ')) { const [, x, y, z] = line.trim().split(/\s+/); P.push(+x, +y, +z); }
    else if (line.startsWith('f ')) {
      const ids = line.trim().split(/\s+/).slice(1).map((t) => parseInt(t, 10) - 1);
      for (let k = 1; k + 1 < ids.length; k++) I.push(ids[0], ids[k], ids[k + 1]);
    }
  }
  return { P, I };
}
const { P, I } = file.endsWith('.glb') ? readGLB(readFileSync(file)) : readOBJ(readFileSync(file, 'utf8'));

// ---- soldar vértices por posición (las costuras de UV duplican vértices) ----
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], P[i + c]); mx[c] = Math.max(mx[c], P[i + c]); }
const size = mx.map((v, c) => v - mn[c]), diag = Math.hypot(...size), eps = diag * 1e-5;
const weld = new Map(), id = new Int32Array(P.length / 3);
for (let i = 0; i < P.length / 3; i++) {
  const k = `${Math.round(P[i * 3] / eps)},${Math.round(P[i * 3 + 1] / eps)},${Math.round(P[i * 3 + 2] / eps)}`;
  if (!weld.has(k)) weld.set(k, weld.size);
  id[i] = weld.get(k);
}
const V = new Float64Array(weld.size * 3);
for (let i = 0; i < id.length; i++) for (let c = 0; c < 3; c++) V[id[i] * 3 + c] = P[i * 3 + c];
const T = [];
for (let t = 0; t < I.length; t += 3) T.push([id[I[t]], id[I[t + 1]], id[I[t + 2]]]);
const nT = T.length;

// ---- geometría por triángulo ----
const vec = (a) => [V[a * 3], V[a * 3 + 1], V[a * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const area = new Float64Array(nT), maxE = new Float64Array(nT);
for (let t = 0; t < nT; t++) {
  const [a, b, c] = T[t].map(vec);
  area[t] = len(cross(sub(b, a), sub(c, a))) / 2;
  maxE[t] = Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c)));
}
const sortedE = [...maxE].sort((x, y) => x - y), medE = sortedE[Math.floor(nT / 2)];

// ---- aristas ----
const edges = new Map(); // "a,b" (a<b) -> [{t, dir}]
T.forEach((tri, t) => {
  for (let k = 0; k < 3; k++) {
    const a = tri[k], b = tri[(k + 1) % 3]; if (a === b) continue;
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ t, dir: a < b ? 1 : -1 });
  }
});
let open = 0, nonManifold = 0, flipped = 0;
const openEdges = [];
for (const [key, list] of edges) {
  if (list.length === 1) { open++; openEdges.push(key.split(',').map(Number)); }
  else if (list.length > 2) nonManifold++;
  else if (list[0].dir === list[1].dir) flipped++; // vecinas con la misma dirección = orientación invertida
}
// contornos de huecos: unir aristas abiertas que comparten vértice
const par = new Map(); const find = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
for (const [a, b] of openEdges) { if (!par.has(a)) par.set(a, a); if (!par.has(b)) par.set(b, b); par.set(find(a), find(b)); }
const loops = new Map();
for (const [a, b] of openEdges) { const r = find(a); if (!loops.has(r)) loops.set(r, { n: 0, len: 0, pts: [] }); const L = loops.get(r); L.n++; L.len += len(sub(vec(a), vec(b))); L.pts.push(vec(a)); }
const holes = [...loops.values()].map((L) => ({ edges: L.n, perimeter: +L.len.toFixed(3), center: [0, 1, 2].map((c) => +(L.pts.reduce((s, p) => s + p[c], 0) / L.pts.length).toFixed(3)) })).sort((a, b) => b.perimeter - a.perimeter);

// ---- componentes conectados ----
const cp = new Int32Array(weld.size).map((_, i) => i);
const cf = (x) => { while (cp[x] !== x) { cp[x] = cp[cp[x]]; x = cp[x]; } return x; };
for (const [a, b, c] of T) { cp[cf(a)] = cf(b); cp[cf(b)] = cf(c); }
const comps = new Map();
T.forEach((tri, t) => { const r = cf(tri[0]); if (!comps.has(r)) comps.set(r, { tris: 0, area: 0 }); comps.get(r).tris++; comps.get(r).area += area[t]; });
const compList = [...comps.values()].sort((a, b) => b.tris - a.tris);
const totalArea = area.reduce((s, a) => s + a, 0);
const tiny = compList.filter((c) => c.area < totalArea * 0.002);

// ---- picos y degenerados ----
let degenerate = 0; const spikes = [];
for (let t = 0; t < nT; t++) {
  if (area[t] < diag * diag * 1e-10) { degenerate++; continue; }
  const h = (2 * area[t]) / maxE[t]; // altura relativa al lado más largo
  if (maxE[t] > medE * 6 && h < maxE[t] * 0.04) spikes.push({ t, long: +maxE[t].toFixed(3), thin: +(h / maxE[t]).toFixed(3), at: vec(T[t][0]).map((v) => +v.toFixed(2)) });
}

const report = {
  file, triangles: nT, vertices: weld.size, size: size.map((v) => +v.toFixed(3)),
  openEdges: open, holes: holes.length, biggestHoles: holes.slice(0, 8),
  nonManifoldEdges: nonManifold, flippedNeighbours: flipped,
  components: compList.length, tinyComponents: tiny.length, tinyTris: tiny.reduce((s, c) => s + c.tris, 0),
  degenerate, spikes: spikes.length, worstSpikes: spikes.sort((a, b) => b.long - a.long).slice(0, 8),
};
console.log(JSON.stringify(report, null, 1));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 1));
