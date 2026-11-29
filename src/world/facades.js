// Tramos de fachada: cada cara de edificio que da a la calle, partida en
// pedazos de hasta ~12 m. Lo usan los scripts de Street View (Node) y el render.
// OJO: los ids de los lotes generados dependen de config.buildings (semilla,
// anchos, profundidad). Si cambiás eso, las fotos elegidas dejan de coincidir.
import * as G from '../lib/geo.js';

export const MAX_CHUNK = 12; // m

export function facadeChunks(layout, cfg) {
  const S = cfg.streets;
  // aristas de línea de edificación que dan a una calle
  const fronts = [];
  for (const b of layout.blocks) {
    const n = b.lot.length;
    for (let i = 0; i < n; i++) if (!b.isZone[i]) fronts.push({ a: b.lot[i], c: b.lot[(i + 1) % n], street: b.names[i] });
  }
  const chunks = [];
  for (const b of layout.buildings) {
    const poly = G.ensureCCW(b.poly), n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c);
      if (L < 2.5) continue;
      const d = G.norm(G.sub(c, a)), out = [d[1], -d[0]];
      const mid = G.lerp2(a, c, 0.5);
      let street = null;
      if (b.source === 'lot') {
        if (!(b.front && G.dist(mid, G.lerp2(b.front[0], b.front[1], 0.5)) < 0.5)) continue;
        // calle de la línea de edificación más cercana
        let best = 1e9;
        for (const f of fronts) { const dd = G.distToSeg(mid, f.a, f.c); if (dd < best) { best = dd; street = f.street; } }
      } else {
        // OSM: la cara tiene que estar cerca de una línea de edificación, paralela y mirando a la calle
        let best = S.sidewalkWidth + 3;
        for (const f of fronts) {
          const fd = G.norm(G.sub(f.c, f.a));
          if (Math.abs(G.dot(fd, d)) < 0.9) continue;
          const dd = G.distToSeg(mid, f.a, f.c);
          // la calle queda "afuera" de la cara: la línea está del lado de la normal o casi encima
          const toward = G.dot(G.sub(G.lerp2(f.a, f.c, G.dot(G.sub(mid, f.a), fd) / G.dist(f.a, f.c)), mid), out);
          if (dd < best && toward > -1.5) { best = dd; street = f.street; }
        }
        if (!street) continue;
      }
      const k = Math.max(1, Math.ceil(L / MAX_CHUNK));
      for (let j = 0; j < k; j++) {
        chunks.push({
          id: `${b.id}_e${i}_${j}`,
          building: b.id, edge: i, part: j, parts: k,
          a: G.lerp2(a, c, j / k), c: G.lerp2(a, c, (j + 1) / k),
          H: b.H, out, street,
        });
      }
    }
  }
  return chunks;
}
