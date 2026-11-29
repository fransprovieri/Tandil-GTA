// Numeración de cuadras para los carteles de esquina (OSM no la trae).
// Genera public/data/streets-numbers.json con valores APROXIMADOS (100 por cuadra,
// empezando en 0, creciendo hacia el este/norte) para corregir a mano.
// Uso: node tools/street-numbers.mjs [--force]   (sin --force no pisa un archivo existente)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const OUT = 'public/data/streets-numbers.json';
if (existsSync(OUT) && !process.argv.includes('--force')) {
  console.log(`${OUT} ya existe (no lo piso; usá --force para regenerarlo)`);
  process.exit(0);
}
const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
const named = map.streets.filter((s) => s.name && s.name !== '__zone');

// nombres de calles que llegan a cada cruce
const at = new Map();
for (const s of named) for (const k of [s.a, s.b]) { if (!at.has(k)) at.set(k, new Set()); at.get(k).add(s.name); }
const cross = (k, self) => [...(at.get(k) || [])].filter((n) => n !== self)[0] || '';

const r = (v) => Math.round(v * 10) / 10;
const out = {
  _nota: 'Numeración aproximada generada por tools/street-numbers.mjs: corregí "numero" de cada cuadra a mano. ' +
    '"entre" = calles de cada punta, "extremos"/"centro" = posición local en metros (no tocar).',
};
const byName = new Map();
for (const s of named) { if (!byName.has(s.name)) byName.set(s.name, []); byName.get(s.name).push(s); }
for (const [name, segs] of [...byName].sort((a, b) => a[0].localeCompare(b[0]))) {
  // dirección general de la calle (tramo más largo), orientada hacia el este/norte
  const len = (s) => Math.hypot(s.pts.at(-1)[0] - s.pts[0][0], s.pts.at(-1)[1] - s.pts[0][1]);
  const L = segs.reduce((m, s) => (len(s) > len(m) ? s : m));
  let d = [L.pts.at(-1)[0] - L.pts[0][0], L.pts.at(-1)[1] - L.pts[0][1]];
  if (d[0] + d[1] < 0) d = [-d[0], -d[1]];
  const cuadras = segs.filter((s) => len(s) > 15).map((s) => {
    const a = s.pts[0], b = s.pts.at(-1), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return { s, c, t: c[0] * d[0] + c[1] * d[1] };
  }).sort((x, y) => x.t - y.t);
  out[name] = {
    cuadras: cuadras.map(({ s, c }, i) => ({
      numero: i * 100,
      entre: [cross(s.a, name), cross(s.b, name)],
      centro: [r(c[0]), r(c[1])],
      extremos: [[r(s.pts[0][0]), r(s.pts[0][1])], [r(s.pts.at(-1)[0]), r(s.pts.at(-1)[1])]],
    })),
  };
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
for (const [n, v] of Object.entries(out)) if (v.cuadras) console.log(n.padEnd(22), v.cuadras.map((q) => `${q.numero} (${q.entre.join(' / ')})`).join(' · '));
console.log(`→ ${OUT}`);
