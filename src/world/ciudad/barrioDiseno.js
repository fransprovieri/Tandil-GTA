// Las manzanas del MAPA DISEÑADO armadas con el código del juego de la plaza (como el centro real), para que toda la
// ciudad se vea igual: vereda de vainillas con cordón de granito (streets.js) y edificios del catálogo (buildings.js +
// autoFacades.js: casas de las tandas de Blender estiradas al frente, kit, torres con ventanas; carga por distancia).
// Se arma un "mapa" con las manzanas del diseño (cada una = su cordón), computeLayout reparte los lotes por el borde y
// buildBuildings los llena. Las alturas salen de la zona de la manzana (centro / barrio / afueras). Todo se apoya
// sobre el relieve con deformador.js (sin deformar: sólo sube cada vértice a la altura del terreno).
import * as THREE from 'three';
import * as G from '../../lib/geo.js';
import { computeLayout, roadWidthOf } from '../layout.js';
import { buildStreets } from '../streets.js';
import { buildBuildings } from '../buildings.js';
import { applyGrime } from '../grime.js';
import { makeMaterials } from '../materials.js';
import { crearDeformador } from './deformador.js';
import { flatPoly, merge } from '../geomutil.js';

// pisos por zona (como edificios.js) y qué parte del borde se construye
const ZONAS = {
  centro: { pisos: (r) => (r > 0.9 ? 8 + Math.floor((r - 0.9) * 70) : 1 + Math.floor(Math.pow(r / 0.9, 1.5) * 3)), lleno: 1 },
  barrio: { pisos: (r) => 1 + Math.floor(Math.pow(r, 1.8) * 3), lleno: 0.92 },
  afueras: { pisos: (r) => (r < 0.2 ? 2 : 1), lleno: 0.6 },
};

export async function crearBarrio(manzanas, suelo, phys, scene, renderer, cfg) {
  const kit = await fetch('kit/kit.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // configuración del juego de la plaza sin lo que va en un lugar REAL (emblemáticos, modelos fijados, torres medidas,
  // ajustes por edificio): acá las coordenadas son las del diseño
  const A = cfg.autoFacades;
  const cfgD = { ...cfg, landmarks: [], facadeModels: [], placedModels: [],
    buildings: { ...cfg.buildings, towers: [], overrides: {}, fillLots: true },
    autoFacades: { ...A, pins: [], cornerPins: [], noBuild: [], useFrontData: false } };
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
  const edif = buildBuildings(layout, cfgD, renderer, mats, null, kit);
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

  const D = crearDeformador(raiz, { altura: suelo.altura, partirMax: 24 });   // (manzanas casi planas y hundidas 0,8 m: pedazos grandes)
  const t0 = performance.now(), n0 = D.empezar();
  for (const m of calleG.children) if (m.isMesh) phys.addTrimesh(m.geometry);
  for (const m of edif.children) if (m.isMesh && !m.isInstancedMesh && !['techos', 'detalles'].includes(m.name)) phys.addTrimesh(m.geometry);
  for (const g of edif.userData.trimeshes || []) phys.addTrimesh(D.geo(g));
  for (const c of edif.userData.colliders || []) D.choque(phys, c);
  // cordones, líneas rojas y costados de vereda: en celdas de CELDA_B m, que de lejos no se dibujan (no se ven y son
  // muchos triángulos); la vereda (el piso) queda siempre
  const CELDA_B = 400, BORDES_M = 420, celdasB = [];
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
  console.log(`barrios: ${blocks.length} manzanas, ${layout.buildings.length} edificios, ${n0} mallas en ${(performance.now() - t0).toFixed(0)} ms`);

  let t = 0;
  return {
    grupo: raiz, deformador: D,
    actualizar(dt, camara) {
      D.procesar(); t += dt;
      if (t > 0.25) {
        t = 0; edif.userData.update?.(camara.position);
        const x = camara.position.x, z = camara.position.z;
        for (const m of celdasB) m.visible = Math.hypot(m.userData.c[0] - x, m.userData.c[1] - z) < BORDES_M + CELDA_B * 0.71;
      }
    },
  };
}
