// La Plaza Independencia del juego de la plaza (index.html, src/world/plaza.js) traída al mapa diseñado.
// Se usa el MISMO armado (caminos de plaza-paths.json, canteros con montículo, vereda de losas con bandas de adoquín,
// fuente, glorieta y obelisco de Blender, bancos, faroles, árboles), pero sobre la manzana de plaza del diseño, que es
// más chica que la real: el trazado se ACHICA (las posiciones se escalan a lo largo y a lo ancho) y las cosas
// (fuente, glorieta, obelisco, bancos, faroles, anchos de camino) mantienen su tamaño real.
import * as THREE from 'three';
import * as G from '../../lib/geo.js';
import { computeLayout } from '../layout.js';
import { plazaFrame } from '../plazaFrame.js';
import { buildPlaza } from '../plaza.js';

// medidas reales de la plaza en el marco de plaza-paths.json (u a lo largo de Belgrano, v hacia Pinto; de cordón a cordón)
const U_REAL = 235.2, V_REAL = 157.2;

export async function crearPlazaReal(lote, suelo, mats, phys, scene, cfg, cordon = null) {
  const [map, spec] = await Promise.all([fetch('data/map.json').then((r) => r.json()), fetch('data/plaza-paths.json').then((r) => r.json())]);
  if (cfg.buildings?.useMeasuredHeights) map.heights = {};
  const real = computeLayout(map, cfg).plazaBlock, Fr = plazaFrame(real);

  // manzana del diseño: el rectángulo del lote, con el lado largo (u) en la dirección del eje x más parecida a la real
  // (con el centro real: hasta su cordón de la plaza, así no queda una vereda de más entre la plaza y la calle)
  const borde = cordon?.length >= 3 ? cordon : lote.poly;
  const xs = borde.map((p) => p[0]), ys = borde.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const este = Fr.e1[0] >= 0;
  const rect = este ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : [[x1, y1], [x0, y1], [x0, y0], [x1, y0]];
  const pb = { kind: 'plaza', curbRaw: rect, curb: rect, lot: rect, ring: rect, ramps: [], names: ['Belgrano', 'Gral. Rodríguez', 'Gral. Pinto', 'Chacabuco'] };
  const Fd = plazaFrame(pb);
  const su = (x1 - x0) / U_REAL, sv = (y1 - y0) / V_REAL, sr = Math.sqrt(su * sv);

  // trazado achicado: posiciones escaladas; anchos, márgenes y la rotonda del obelisco quedan; los círculos de tierra y
  // los canteros redondos se achican con la plaza
  const esc = (q) => (Array.isArray(q) && q.length === 2 && typeof q[0] === 'number' ? [q[0] * su, q[1] * sv] : q);
  const s = JSON.parse(JSON.stringify(spec));
  for (const k of Object.keys(s.nudos)) s.nudos[k] = esc(s.nudos[k]);
  for (const c of s.caminos || []) { c.de = esc(c.de); c.a = esc(c.a); }
  for (const e of s.explanadas || []) e.centro = esc(e.centro);
  if (s.fuente?.centro) s.fuente.centro = esc(s.fuente.centro);
  for (const e of [...(s.canteros?.explanadasTierra || []), ...(s.canteros?.redondos || [])]) { e.centro = esc(e.centro); e.radio *= sr; }

  // fuente y glorieta reales: se llevan enteras (sin deformar) a su lugar achicado, giradas como la manzana
  const giro = Math.atan2(Fd.e1[1], Fd.e1[0]) - Math.atan2(Fr.e1[1], Fr.e1[0]), cg = Math.cos(giro), sg = Math.sin(giro);
  const llevar = (poly) => {
    const c = G.centroid(poly), uv = Fr.toUV(c), cd = Fd.toXY(uv[0] * su, uv[1] * sv);
    return poly.map((p) => { const d = G.sub(p, c); return [cd[0] + d[0] * cg - d[1] * sg, cd[1] + d[0] * sg + d[1] * cg]; });
  };
  const fuentes = map.areas.filter((a) => a.kind === 'fountain' && G.pointInPoly(G.centroid(a.poly), real.lot)).map((a) => ({ ...a, poly: llevar(a.poly) }));
  const glorietas = map.buildings.filter((b) => b.tags.amenity === 'shelter' && G.pointInPoly(G.centroid(b.poly), real.lot)).map((b) => ({ ...b, poly: llevar(b.poly) }));
  const mapa = { footways: [], areas: fuentes, buildings: glorietas, points: [], plazaLayout: s };

  // armado (el mismo de la plaza real), apoyado a la altura del terreno de la manzana
  const grupo = buildPlaza(mapa, { plazaBlock: pb }, cfg, mats);
  const h = suelo.altura((x0 + x1) / 2, (y0 + y1) / 2);
  grupo.position.y = h; grupo.name = 'plaza real'; grupo.userData.contexto = 'plaza';
  scene.add(grupo); grupo.updateMatrixWorld(true);

  // física: el piso de tierra y los canteros (se camina por el montículo), fuente, árboles, bancos...; los modelos que
  // cargan después (glorieta) chocan con su propia geometría (lateColliders; ciudad.js le pasa la física)
  for (const n of ['tierra', 'canteros', 'vereda de la plaza']) {
    const m = grupo.getObjectByName(n); if (m) phys.addTrimesh(m.geometry.clone().translate(0, h, 0));
  }
  for (const c of grupo.userData.colliders) {
    if (c.type === 'cyl') phys.addCylinder(c.x, c.z, c.r, c.h, c.y0 + h);
    else phys.addBox(c.x, c.y + h, c.z, c.hx, c.hy, c.hz, c.rot || 0);
  }
  const desnivel = Math.max(...rect.map((p) => Math.abs(suelo.altura(p[0], p[1]) - h)));
  console.log(`plaza real: ${Math.round(x1 - x0)}×${Math.round(y1 - y0)} m (achicada ${su.toFixed(2)} × ${sv.toFixed(2)}), desnivel en las esquinas ${desnivel.toFixed(2)} m`);
  return grupo;
}
