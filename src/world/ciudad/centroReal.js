// El CENTRO del juego de la plaza (index.html) traído al mapa diseñado: calles con adoquín y asfalto, veredas con
// cordón y rampas, edificios (fachadas del kit, tandas de Blender, emblemáticos: iglesia, Municipio, Hotel Dior...),
// carteles de esquina, mobiliario y autos estacionados. Se arma con los MISMOS módulos del juego de la plaza, en sus
// coordenadas reales, y después se DEFORMA manzana a manzana sobre la grilla del diseño:
//  - cada calle real cae sobre su calle del diseño (Chacabuco, Rodríguez, Belgrano, Pinto... ver LINEAS), y entre dos
//    calles todo se estira o se achica parejo (las manzanas reales son más grandes que las del diseño);
//  - se gira con la grilla (la real está a ~25°) y se apoya sobre el relieve del mapa;
//  - las cosas sueltas (árboles, autos, bancos, modelos instanciados) se mueven sin deformarse.
// Lo que carga después (modelos GLB, fachadas que cargan por distancia) se deforma cuando aparece (actualizar()).
import { PERFIL } from './perfil.js';
import * as THREE from 'three';
import * as G from '../../lib/geo.js';
import { computeLayout } from '../layout.js';
import { buildStreets } from '../streets.js';
import { buildBuildings } from '../buildings.js';
import { buildCars } from '../cars.js';
import { buildStreetProps } from '../streetProps.js';
import { buildStreetSigns } from '../streetSigns.js';
import { applyGrime } from '../grime.js';
import { makeMaterials } from '../materials.js';
import { buildPlaza } from '../plaza.js';
import { crearDeformador } from './deformador.js';

// Calles reales que marcan la grilla, en orden, y a cuántas cuadras del diseño caen respecto de la esquina
// Chacabuco y Belgrano (que es la esquina suroeste de la plaza del diseño). u: calles que cruzan Belgrano; v: las paralelas.
const LINEAS_U = [[['14 de Julio'], -1], [['Chacabuco'], 0], [['Fuerte Independencia', 'Yrigoyen'], 1], [['General Rodríguez'], 2], [['9 de Julio'], 3]];
const LINEAS_V = [[['Maipú'], -1], [['Belgrano'], 0], [['General Pinto'], 1], [['San Martín'], 2]];

// función lineal por tramos (con las pendientes de las puntas afuera) y su inversa
function tramos(xs, ys) {
  const f = (a, b) => (t) => {
    let i = 0; while (i < a.length - 2 && t > a[i + 1]) i++;
    return b[i] + ((t - a[i]) * (b[i + 1] - b[i])) / (a[i + 1] - a[i]);
  };
  const pend = (t) => { let i = 0; while (i < xs.length - 2 && t > xs[i + 1]) i++; return (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]); };
  return { f: f(xs, ys), inv: f(ys, xs), pend };
}

export async function crearCentroReal(loteP, PASO, suelo, mats, phys, scene, renderer, cfg) {
  const j = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [map, frentes, facades, kit, numeros, heights] = await Promise.all([j('data/map.json'), j('data/frentes.json'), j('facades/facades.json'), j('kit/kit.json'), j('data/streets-numbers.json'),
    cfg.buildings.useMeasuredHeights ? j('data/heights.json') : null]);
  if (heights) map.heights = heights;

  // ---- marco real: u a lo largo de Belgrano (hacia Rodríguez), v hacia Pinto ----
  const ga = map.gridAngle || 0;
  let e1 = [Math.cos(ga), Math.sin(ga)];
  const calle = (nombres) => map.streets.filter((s) => nombres.includes(s.name)).flatMap((s) => s.pts);
  const media = (pts, e) => pts.reduce((s, p) => s + G.dot(p, e), 0) / pts.length;
  if (media(calle(['General Rodríguez']), e1) < media(calle(['Chacabuco']), e1)) e1 = G.mul(e1, -1);
  let e2 = G.left(e1);
  if (media(calle(['General Pinto']), e2) < media(calle(['Belgrano']), e2)) e2 = G.mul(e2, -1);
  // esquina suroeste de la plaza del diseño (en la grilla) y las líneas
  const xs = loteP.poly.map((p) => p[0]), ys = loteP.poly.map((p) => p[1]);
  const X0 = Math.round(Math.min(...xs) / PASO) * PASO, Y0 = Math.round(Math.min(...ys) / PASO) * PASO;
  const linea = (L, e, base) => { const r = L.map(([n, k]) => [media(calle(n), e), base + k * PASO]).sort((a, b) => a[0] - b[0]); return tramos(r.map((q) => q[0]), r.map((q) => q[1])); };
  const FU = linea(LINEAS_U, e1, X0), FV = linea(LINEAS_V, e2, Y0);
  const u0 = media(calle(LINEAS_U[0][0]), e1), u1 = media(calle(LINEAS_U[LINEAS_U.length - 1][0]), e1);
  const v0 = media(calle(LINEAS_V[0][0]), e2), v1 = media(calle(LINEAS_V[LINEAS_V.length - 1][0]), e2);
  const deUV = (u, v) => G.add(G.mul(e1, u), G.mul(e2, v));
  const aUV = (p) => [G.dot(p, e1), G.dot(p, e2)];
  // real (x, norte) -> diseño (x, norte); e inversa
  const W = (x, n) => { const [u, v] = aUV([x, n]); return [FU.f(u), FV.f(v)]; };
  const Winv = (X, N) => deUV(FU.inv(X), FV.inv(N));
  // la zona del diseño que reemplaza: entre las calles de borde (ejes)
  const region = [[FU.f(u0), FV.f(v0)], [FU.f(u1), FV.f(v0)], [FU.f(u1), FV.f(v1)], [FU.f(u0), FV.f(v1)]];

  // ---- recorte del mapa real a las manzanas entre las calles de borde ----
  const BORDE = LINEAS_U[0][0].concat(LINEAS_U[LINEAS_U.length - 1][0], LINEAS_V[0][0], LINEAS_V[LINEAS_V.length - 1][0]);
  const adentro = (p, m = 0) => { const [u, v] = aUV(p); return u > u0 + m && u < u1 - m && v > v0 + m && v < v1 - m; };
  const recortar = (pts, m) => {   // partes de la polilínea dentro de la caja (cortando en el borde)
    const out = []; let cur = [];
    const corte = (a, b) => { let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (adentro(G.lerp2(a, b, mid), m) === adentro(a, m)) lo = mid; else hi = mid; } return G.lerp2(a, b, (lo + hi) / 2); };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], dentro = adentro(p, m);
      if (i > 0 && dentro !== adentro(pts[i - 1], m)) { const q = corte(pts[i - 1], p); cur.push(q); if (!dentro) { out.push(cur); cur = []; } }
      if (dentro) cur.push(p);
    }
    if (cur.length) out.push(cur);
    return out.filter((c) => c.length >= 2);
  };
  const calles = [];
  for (const s of map.streets) {
    if (BORDE.includes(s.name)) continue;
    const partes = recortar(s.pts, 4);
    for (const pts of partes) calles.push({ ...s, pts, aJunction: s.aJunction && G.dist(pts[0], s.pts[0]) < 0.5, bJunction: s.bJunction && G.dist(pts[pts.length - 1], s.pts[s.pts.length - 1]) < 0.5 });
  }
  map.streets = calles;
  map.blocks = map.blocks.filter((b) => adentro(b.centroid));
  map.buildings = map.buildings.filter((b) => adentro(G.centroid(b.poly)));
  map.footways = map.footways.filter((f) => f.pts.every((p) => adentro(p)));
  map.areas = map.areas.filter((a) => adentro(G.centroid(a.poly)));
  map.points = map.points.filter((p) => adentro(p.p));
  map.pois = (map.pois || []).filter((p) => adentro(p.p));
  map.junctions = (map.junctions || []).filter((q) => adentro(q.p));
  // la "zona" (piso base de las calles) = la caja; streets.js la agranda 30 m
  map.zone = [deUV(u0 + 30, v0 + 30), deUV(u1 - 30, v0 + 30), deUV(u1 - 30, v1 - 30), deUV(u0 + 30, v1 - 30)];

  // ---- armado con los módulos del juego de la plaza (en coordenadas reales) ----
  // materiales propios: la mugre (grime) los modifica y no tiene que ensuciar el resto del mapa
  mats = makeMaterials(cfg, renderer);
  const layout = computeLayout(map, cfg);
  layout.frentes = frentes;
  // la manzana de la plaza la arma plazaReal.js hasta el cordón: acá sin vereda ni árboles de vereda (sí el cordón)
  if (layout.plazaBlock) layout.plazaBlock.sinVereda = true;
  const raiz = new THREE.Group(); raiz.name = 'centro real'; raiz.userData.contexto = 'centro';
  const calleG = buildStreets(map, layout, cfg, mats);
  // (el juego de la plaza pone un piso gris de 6 km para no ver el vacío: acá está el mapa)
  for (const m of [...calleG.children]) if (m.geometry?.parameters?.width >= 1000) calleG.remove(m);
  const edif = buildBuildings(layout, cfg, renderer, mats, facades, kit);
  const autos = buildCars(map, layout, cfg);
  const props = buildStreetProps(map, layout, cfg);
  const carteles = buildStreetSigns(map, layout, numeros, cfg);
  props.add(carteles);
  // plazoletas, canchas y monumentos fuera de la plaza (lo que arma plaza.js sin la manzana de la plaza, que la hace
  // plazaReal.js) y los senderos sueltos
  const pzl = layout.plazaBlock?.ring || layout.plazaBlock?.lot;
  const fueraPlaza = (p) => !pzl || !G.pointInPoly(p, pzl);
  const otras = buildPlaza({ ...map, footways: map.footways.filter((f) => f.pts.every(fueraPlaza)), areas: map.areas.filter((a) => fueraPlaza(G.centroid(a.poly))),
    points: map.points.filter((q) => fueraPlaza(q.p)), buildings: [] }, { ...layout, plazaBlock: null }, cfg, mats);
  otras.name = 'plazoletas';
  raiz.add(calleG, edif, autos, props, otras);
  const GR = cfg.grime;
  if (GR) { applyGrime(edif, GR, GR.walls); applyGrime(props, GR, GR.props); applyGrime(autos, GR, GR.props); applyGrime(calleG, GR, GR.ground); }
  scene.add(raiz);

  // ---- deformación (deformador.js) ----
  const { altura } = suelo;
  const giro = -Math.atan2(e1[1], e1[0]);            // real -> diseño (en el plano: x este, norte)
  const D = crearDeformador(raiz, { W, giro, altura, partirMax: 16, escala: (x, n) => { const [u, v] = aUV([x, n]); return [FU.pend(u), FV.pend(v)]; } });
  const tD = performance.now(); const n0 = D.empezar(); const msD = performance.now() - tD;

  // ---- física ----
  const sinPintura = ['pintura', 'líneas rojas'];
  for (const m of calleG.children) if (m.isMesh && !sinPintura.includes(m.name)) phys.addTrimesh(m.geometry);
  for (const m of edif.children) if (m.isMesh && !m.isInstancedMesh && !['techos', 'detalles'].includes(m.name)) phys.addTrimesh(m.geometry);
  for (const g of edif.userData.trimeshes || []) phys.addTrimesh(D.geo(g));
  for (const c of [...(edif.userData.colliders || []), ...(props.userData.colliders || []), ...(carteles.userData.colliders || []), ...(otras.userData.colliders || [])]) D.choque(phys, c);
  for (const s of autos.userData.slots || []) { const [X, N] = W(s.p[0], s.p[1]); phys.addBox(X, 0.75 + altura(X, N), -N, 1.9, 0.75, 0.86, Math.atan2(s.dir[1], s.dir[0]) + giro); }

  // ---- por cuadro: lo que cargó (se deforma) y la carga de fachadas por distancia (con la cámara llevada a lo real) ----
  let t = 0;
  const cam = new THREE.Vector3();
  const AUTOS_M = PERFIL.autos, copiaAutos = new Map(); let tAutos = 1;
  const actualizar = (dt, camara) => {
    D.procesar();
    // los autos estacionados (modelo pesado: ~3000 triángulos cada uno) sólo se dibujan a menos de AUTOS_M de la cámara
    tAutos += dt;
    if (tAutos > 0.3) {
      tAutos = 0;
      const cx = camara.position.x, cz = camara.position.z;
      autos.traverse((o) => {
        if (!o.isInstancedMesh) return;
        let c = copiaAutos.get(o);
        if (!c) { c = { n: o.count, m: o.instanceMatrix.array.slice(), col: o.instanceColor?.array.slice() }; copiaAutos.set(o, c); }
        let k = 0;
        for (let i = 0; i < c.n; i++) {
          if (Math.hypot(c.m[i * 16 + 12] - cx, c.m[i * 16 + 14] - cz) > AUTOS_M) continue;
          o.instanceMatrix.array.set(c.m.subarray(i * 16, i * 16 + 16), k * 16);
          if (c.col) o.instanceColor.array.set(c.col.subarray(i * 3, i * 3 + 3), k * 3);
          k++;
        }
        o.count = k; o.instanceMatrix.needsUpdate = true; if (c.col) o.instanceColor.needsUpdate = true;
      });
    }
    t += dt;
    if (t > 0.25 && edif.userData.update) {
      t = 0; const [x, n] = Winv(camara.position.x, -camara.position.z);
      edif.userData.update(cam.set(x, camara.position.y, -n));
    }
  };
  console.log(`centro real: ${map.blocks.length} manzanas, ${layout.buildings.length} edificios, ${n0} mallas deformadas en ${msD.toFixed(0)} ms; escala u ${FU.pend((u0 + u1) / 2).toFixed(2)}, v ${FV.pend((v0 + v1) / 2).toFixed(2)}`);
  // cordón de la plaza ya llevado al diseño (x, norte): plazaReal.js ocupa hasta acá
  const plazaCordon = layout.plazaBlock ? (layout.plazaBlock.curbCut || layout.plazaBlock.curb).map((p) => W(p[0], p[1])) : null;
  return { grupo: raiz, region, actualizar, plazaCordon, deformador: D, dentro: (x, z) => G.pointInPoly([x, z], region) };
}
