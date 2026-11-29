// Marco de la manzana de la plaza para diseñar con ejes rectos:
// u = a lo largo de Belgrano desde la esquina con Chacabuco, v = hacia Gral. Pinto (metros).
import * as G from '../lib/geo.js';

export function plazaFrame(pb) {
  const n = pb.curbRaw.length, iB = Math.max(0, pb.names.indexOf('Belgrano'));
  const O = pb.curbRaw[iB], e1 = G.norm(G.sub(pb.curbRaw[(iB + 1) % n], O)), e2 = G.left(e1);
  return {
    O, e1, e2,
    toUV: (p) => { const d = G.sub(p, O); return [G.dot(d, e1), G.dot(d, e2)]; },
    toXY: (u, v) => G.add(O, G.add(G.mul(e1, u), G.mul(e2, v))),
  };
}
