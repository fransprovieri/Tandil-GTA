// Las manzanas del MAPA DISEÑADO armadas con el código del juego de la plaza (como el centro real), para que toda la
// ciudad se vea igual: vereda de vainillas con cordón de granito (streets.js) y edificios del catálogo (buildings.js +
// autoFacades.js: casas de las tandas de Blender estiradas al frente, kit, torres con ventanas; carga por distancia).
// Se arma un "mapa" con las manzanas del diseño (cada una = su cordón), computeLayout reparte los lotes por el borde y
// buildBuildings los llena. Las alturas salen de la zona de la manzana (centro / barrio / afueras). Todo se apoya
// sobre el relieve con deformador.js (sin deformar: sólo sube cada vértice a la altura del terreno).
import { PERFIL } from './perfil.js';
import * as THREE from 'three';
import * as G from '../../lib/geo.js';
import { computeLayout, roadWidthOf } from '../layout.js';
import { buildStreets } from '../streets.js';
import { buildBuildings } from '../buildings.js';
import { applyGrime } from '../grime.js';
import { makeMaterials } from '../materials.js';
import { crearDeformador } from './deformador.js';
import { flatPoly, merge } from '../geomutil.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// pisos por zona (como edificios.js) y qué parte del borde se construye
const ZONAS = {
  centro: { pisos: (r) => (r > 0.9 ? 8 + Math.floor((r - 0.9) * 70) : 1 + Math.floor(Math.pow(r / 0.9, 1.5) * 3)), lleno: 1 },
  barrio: { pisos: (r) => 1 + Math.floor(Math.pow(r, 1.8) * 3), lleno: 0.92 },
  afueras: { pisos: (r) => (r < 0.2 ? 2 : 1), lleno: 0.6 },
};

const LIBERADOS = ['m_b5', 'm_e2', 'm_e3', 'u_palacete'];   // casa con mansarda, torre de balcones, oficina vidriada, palacete

export async function crearBarrio(manzanas, suelo, phys, scene, renderer, cfg) {
  const kit = await fetch('kit/kit.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // configuración del juego de la plaza sin lo que va en un lugar REAL (emblemáticos, modelos fijados, torres medidas,
  // ajustes por edificio): acá las coordenadas son las del diseño
  const A = cfg.autoFacades;
  const cfgD = { ...cfg, landmarks: [], facadeModels: [], placedModels: [],
    buildings: { ...cfg.buildings, towers: [], overrides: {}, fillLots: true },
    autoFacades: { ...A, pins: [], cornerPins: [], noBuild: [], useFrontData: false,
      // todos los pisos (no sólo casas bajas): las torres también llevan modelos del catálogo (la torre de balcones es
      // apilable: sirve para cualquier alto)
      maxLevels: 12,
      // sin modelos de esquina: van uno por uno, siempre a la vista y sin carga por distancia (eran 240 dibujos por
      // cuadro); las esquinas llevan las fachadas de siempre
      corners: false,
      // carga por distancia en celdas grandes: los modelos repetidos de una celda se dibujan juntos (menos dibujos por
      // cuadro); en el celular, más cerca (perfil.js)
      streaming: { ...A.streaming, cell: 300, detailRadius: PERFIL.fachadas ? PERFIL.fachadas.detailRadius : 190, loadRadius: PERFIL.fachadas ? PERFIL.fachadas.loadRadius + 60 : 260 },
      // modelos que en el centro van sólo en su lugar real: los que no tienen cartel propio se usan en todo el mapa
      library: (A.library || []).map((m) => (m.pinOnly && LIBERADOS.some((k) => m.model.includes(k)) ? { ...m, pinOnly: false } : m)) } };
  const w = roadWidthOf(cfgD, '');
  const blocks = manzanas.map((m, i) => {
    const lote = G.ensureCCW(m.pts);
    return { id: 100000 + i, kind: 'urban', ring: G.offsetPolygon(lote, lote.map(() => -w / 2)), names: lote.map(() => ''), centroid: G.centroid(lote), zona: m.zona };
  });
  const lejos = [[-90000, -90000], [-89999, -90000], [-90000, -89999]];   // (piso base de streets.js: fuera de la vista; se borra)
  const map = { origin: { lat: -37.3286, lon: -59.1368 }, gridAngle: 0, zone: lejos, streets: [], junctions: [], blocks, buildings: [], areas: [], footways: [], points: [], pois: [] };
  const layout = computeLayout(map, cfgD);
  // alturas y huecos según la zona del diseño
  const zonaDe = new Map(blocks.map((b) => [b.id, ZONAS[b.zona] || ZONAS.barrio]));
  const B = cfgD.buildings;
  const lotes = new Map(layout.lots.map((l) => [l.id, l]));
  layout.buildings = layout.buildings.filter((b) => {
    const lot = lotes.get(b.id), Z = zonaDe.get(lot?.block) || ZONAS.barrio, r = G.rng(b.seed);
    if (r() > Z.lleno) return false;
    b.levels = Z.pisos(r()); b.height = null; b.H = b.levels * B.floorHeight + B.groundFloorExtra; b.tower = b.levels >= 6;
    // el lado que da a la calle: en los lotes generados es el primero (de front[0] a front[1]); sin esto el catálogo
    // (autoFacades) no les pone modelos y quedan con fachadas pintadas
    b.fronts = [0];
    return true;
  });

  const mats = makeMaterials(cfgD, renderer);
  const raiz = new THREE.Group(); raiz.name = 'barrios'; raiz.userData.contexto = 'barrio';
  const calleG = buildStreets(map, layout, cfgD, mats);
  // sólo veredas y cordones: el piso de las calles lo pone calles.js (y el gris de 6 km del juego de la plaza no va)
  for (const m of [...calleG.children]) {
    const bb = m.geometry && new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position);
    if (!bb || bb.max.x < -80000 || bb.max.x - bb.min.x >= 5000) calleG.remove(m);
  }
  // los edificios se arman por partes (grupos de manzanas de PARTE m de lado): el asignador de fachadas del juego de la
  // plaza compara cada edificio con todos los demás, y con los miles del mapa no terminaba nunca
  let tiempoPartes = 0;
  const PARTE = 600, partesMap = new Map(), bloqueDe = new Map(layout.blocks.map((bk) => [bk.id, bk]));
  for (const bk of layout.blocks) { const c = G.centroid(bk.lot), k = Math.floor(c[0] / PARTE) + ',' + Math.floor(c[1] / PARTE); if (!partesMap.has(k)) partesMap.set(k, new Set()); partesMap.get(k).add(bk.id); }
  const edif = new THREE.Group(); edif.name = 'edificios';
  const partes = [];
  for (const ids of partesMap.values()) {
    const sub = { ...layout, blocks: layout.blocks.filter((bk) => ids.has(bk.id)), lots: layout.lots.filter((l) => ids.has(l.block)),
      buildings: layout.buildings.filter((b) => ids.has(lotes.get(b.id)?.block)) };
    if (!sub.buildings.length) continue;
    const t0 = performance.now();
    const g = buildBuildings(sub, cfgD, renderer, mats, null, kit); edif.add(g); partes.push(g);
    { const cs = sub.blocks.map((bk) => G.centroid(bk.lot)); g.userData.c = [cs.reduce((a, q) => a + q[0], 0) / cs.length, cs.reduce((a, q) => a + q[1], 0) / cs.length]; }
    // (sin emblemáticos acá: sus grupos vacíos y la fachada de la iglesia igual se dibujaban, uno por parte)
    for (const ch of [...g.children]) if (/^(emblematicos|detalles emblematicos|iglesia)/.test(ch.name)) g.remove(ch);
    tiempoPartes += performance.now() - t0;
  }
  // juntar en una sola malla por material lo fijo de todas las partes (si no, son cientos de dibujos por cuadro); lo que
  // carga por distancia (celdas de modelos) queda en su parte
  const porMat = new Map();
  for (const pg of partes) for (const m of [...pg.children]) {
    if (!m.isMesh || m.isInstancedMesh || Array.isArray(m.material) || m.position.lengthSq() || m.rotation.y) continue;
    const k = m.material.uuid + '|' + Object.keys(m.geometry.attributes).sort().join(',') + '|' + !!m.geometry.index;
    if (!porMat.has(k)) porMat.set(k, []); porMat.get(k).push(m);
  }
  let juntadas = 0;
  for (const lista of porMat.values()) {
    if (lista.length < 2) continue;
    try {
      const geo = mergeGeometries(lista.map((m) => m.geometry)); if (!geo) continue;
      const nm = new THREE.Mesh(geo, lista[0].material); nm.name = lista[0].name; nm.castShadow = lista[0].castShadow; nm.receiveShadow = lista[0].receiveShadow;
      for (const m of lista) m.parent.remove(m);
      partes[0].add(nm); juntadas += lista.length - 1;
    } catch (e) { /* atributos distintos: quedan separadas */ }
  }
  // corazón de manzana: fondos con pasto (los lotes ocupan sólo el borde)
  const fondos = [];
  for (const bk of layout.blocks) {
    const lot = G.ensureCCW(bk.lot), adentro = G.offsetPolygon(lot, lot.map(() => B.lotDepth - 1));
    if (adentro.length >= 3 && G.signedArea(G.ensureCCW(adentro)) > 40 && G.pointInPoly(G.centroid(adentro), lot)) fondos.push(flatPoly(G.ensureCCW(adentro), cfgD.streets.curbHeight + 0.03));
  }
  const pastoM = mats.grass.clone(); pastoM.color = new THREE.Color(0xb7bf86); pastoM.polygonOffset = true; pastoM.polygonOffsetFactor = -1; pastoM.polygonOffsetUnits = -2;
  const patios = new THREE.Mesh(merge(fondos), pastoM); patios.name = 'patios'; patios.receiveShadow = true;
  raiz.add(calleG, edif, patios);
  const GR = cfgD.grime;
  if (GR) { applyGrime(edif, GR, GR.walls); applyGrime(calleG, GR, GR.ground); }
  scene.add(raiz);

  const D = crearDeformador(raiz, { altura: suelo.altura, partirMax: 24, sinSombra: true });   // (sin sombras propias: la pasada de sombras duplicaba cientos de dibujos)   // (manzanas casi planas y hundidas 0,8 m: pedazos grandes)
  const t0 = performance.now(), n0 = D.empezar();
  for (const m of calleG.children) if (m.isMesh) phys.addTrimesh(m.geometry);
  for (const pg of partes) {
    for (const m of pg.children) if (m.isMesh && !m.isInstancedMesh && !['techos', 'detalles'].includes(m.name)) phys.addTrimesh(m.geometry);
    for (const g of pg.userData.trimeshes || []) phys.addTrimesh(D.geo(g));
    for (const c of pg.userData.colliders || []) D.choque(phys, c);
  }
  // cordones, líneas rojas y costados de vereda: en celdas de CELDA_B m, que de lejos no se dibujan (no se ven y son
  // muchos triángulos); la vereda (el piso) queda siempre
  const CELDA_B = 400, BORDES_M = PERFIL.bordes, celdasB = [];
  for (const m of [...calleG.children]) {
    if (!m.isMesh || m.material === mats.sidewalk) continue;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.attributes.position, porCelda = new Map();
    for (let t = 0; t < P.count; t += 3) {
      const x = (P.getX(t) + P.getX(t + 1) + P.getX(t + 2)) / 3, z = (P.getZ(t) + P.getZ(t + 1) + P.getZ(t + 2)) / 3;
      const k = Math.floor(x / CELDA_B) + ',' + Math.floor(z / CELDA_B); if (!porCelda.has(k)) porCelda.set(k, []); porCelda.get(k).push(t);
    }
    for (const [k, tris] of porCelda) {
      const ng = new THREE.BufferGeometry();
      for (const [nombre, at] of Object.entries(g.attributes)) {
        const s_ = at.itemSize, arr = new Float32Array(tris.length * 3 * s_);
        tris.forEach((t, i) => arr.set(at.array.subarray(t * s_, (t + 3) * s_), i * 3 * s_));
        ng.setAttribute(nombre, new THREE.BufferAttribute(arr, s_));
      }
      ng.computeBoundingSphere();
      const mm = new THREE.Mesh(ng, m.material); mm.name = m.name + ' ' + k; mm.receiveShadow = true; mm.matrixAutoUpdate = false;
      const [ci, cj] = k.split(',').map(Number); mm.userData.c = [(ci + 0.5) * CELDA_B, (cj + 0.5) * CELDA_B];
      D.ignorar(mm); calleG.add(mm); celdasB.push(mm);   // (ya está apoyada en el relieve)
    }
    calleG.remove(m);
  }
  (window.__tiempos ??= {}).barrios_edificios_ms = Math.round(tiempoPartes);
  console.log(`barrios: ${blocks.length} manzanas en ${partes.length} partes (${Math.round(tiempoPartes)} ms, ${juntadas} mallas juntadas), ${layout.buildings.length} edificios, ${n0} mallas en ${(performance.now() - t0).toFixed(0)} ms`);

  let t = 0;
  return {
    grupo: raiz, deformador: D,
    actualizar(dt, camara) {
      D.procesar(); t += dt;
      if (t > 0.25) {
        t = 0; for (const pg of partes) pg.userData.update?.(camara.position);
        // en el celular las partes que quedan en la niebla no se dibujan
        if (PERFIL.nombre === 'movil') for (const pg of partes) pg.visible = Math.hypot(pg.userData.c[0] - camara.position.x, pg.userData.c[1] + camara.position.z) < PERFIL.niebla.far * 0.85 + 450;
        const x = camara.position.x, z = camara.position.z;
        for (const m of celdasB) m.visible = Math.hypot(m.userData.c[0] - x, m.userData.c[1] - z) < BORDES_M + CELDA_B * 0.71;
      }
    },
  };
}
