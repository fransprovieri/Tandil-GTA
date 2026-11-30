// Plaza Independencia (fase 4): suelo de tierra rojiza con canteros de pasto,
// senderos de hormigón con bandas de adoquines, fuente, glorieta, obelisco central,
// estatuas, faroles, bancos, tachos y muchos árboles.
// Las posiciones salen de OSM (senderos, fuente, glorieta) y del config.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { flatPoly, merge, MeshBuilder } from './geomutil.js';
import { addLateTrimesh, addLateShape, modelCollider } from './lateColliders.js';
import { propMaterials, buildFountain, buildGlorieta, buildObelisk, buildStatues, buildFurniture } from './plazaProps.js';
import { makeTreeGeometries, buildTrees, treeTint } from './vegetation.js';
import { loadModel } from './modelLoader.js';
import { plazaFrame } from './plazaFrame.js';

export function buildPlaza(map, layout, cfg, mats) {
  const S = cfg.streets, PZ = cfg.plaza;
  const group = new THREE.Group(); group.name = 'plaza';
  const colliders = [];
  group.userData.colliders = colliders;
  const y0 = S.curbHeight;
  const pb = layout.plazaBlock;
  const rand = G.rng(PZ.seed);
  const M = propMaterials(cfg);

  // ---- senderos dentro y fuera de la plaza ----
  let plazaPaths = [];
  const otherPaths = [];
  for (const f of map.footways) (pb && f.pts.some((p) => G.pointInPoly(p, pb.lot)) ? plazaPaths : otherPaths).push(f);
  // trazado limpio (public/data/plaza-paths.json): reemplaza los senderos de OSM y el calco
  const LP = PZ.useLayoutPaths && map.plazaLayout && pb ? layoutPaths(map.plazaLayout, pb, PZ.edge) : null;
  if (LP) plazaPaths = LP.paths;
  const pathW = (f) => f.width || PZ.pathWidth;
  const distPath = (p) => {
    let m = Infinity;
    for (const f of plazaPaths) { const h = pathW(f) / 2; for (let i = 0; i + 1 < f.pts.length; i++) m = Math.min(m, G.distToSeg(p, f.pts[i], f.pts[i + 1]) - h); }
    return m;
  };

  // puntos especiales
  let fountains = map.areas.filter((a) => a.kind === 'fountain' && pb && G.pointInPoly(G.centroid(a.poly), pb.lot));
  // trazado limpio: la fuente se puede correr (plaza-paths.json -> fuente.centro) para que no pise los caminos
  const fc = LP && map.plazaLayout.fuente?.centro;
  if (fc && fountains[0]) {
    const to = LP.toXY(...fc), from = G.centroid(fountains[0].poly), d = G.sub(to, from);
    fountains = [{ ...fountains[0], poly: fountains[0].poly.map((p) => G.add(p, d)) }];
  }
  const glorietas = map.buildings.filter((b) => b.tags.amenity === 'shelter' && pb && G.pointInPoly(G.centroid(b.poly), pb.lot));
  // rotonda central: el sendero cerrado chico
  const ring = LP ? {} : plazaPaths.find((f) => f.pts.length > 8 && G.dist(f.pts[0], f.pts[f.pts.length - 1]) < 0.5 && Math.abs(G.signedArea(f.pts)) < 600);
  const center = LP ? LP.center : ring ? G.centroid(ring.pts) : [0, 0];
  const fountainC = fountains[0] ? G.centroid(fountains[0].poly) : null;
  const fountainR = fountains[0] ? Math.sqrt(Math.abs(G.signedArea(fountains[0].poly)) / Math.PI) : 0;
  // cantero redondo con estatua: simétrico a la fuente respecto del centro
  const roundBed = fountainC ? [2 * center[0] - fountainC[0], 2 * center[1] - fountainC[1]] : null;
  const glorietaC = glorietas[0] ? G.centroid(glorietas[0].poly) : null;

  // calco de la vista cenital (tools/ortho-trace.mjs): suelo y árboles reales
  const trace = !LP && PZ.useTrace && map.plazaTrace ? decodeTrace(map.plazaTrace) : null;
  // trazado limpio: hormigón liso (losas con juntas); si no, el adoquinado claro de antes
  const pathMat = (LP ? mats.concrete : mats.path).clone(); pathMat.color.set(LP ? PZ.edge.pavement?.color ?? PZ.pathColor : PZ.pathColor);
  let moundAt = null; // altura del pasto en un punto (canteros con montículo)
  if (LP) {
    // tierra en toda la manzana (la franja junto al cordón queda de tierra), vereda
    // perimetral de losas, caminos rectos (cruzan la franja hasta el cordón) y canteros
    // capas casi coplanares: polygonOffset fija el orden (si no, se pelean de lejos)
    const layer = (m, k) => { m = m.clone(); m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -4 * k; return m; };
    const dirtMat = layer(mats.dirt, 1); dirtMat.color.set(PZ.dirtColor);
    const dirt = new THREE.Mesh(flatPoly(pb.curbCut || pb.curb, y0 + 0.005), dirtMat);
    dirt.receiveShadow = true; dirt.name = 'tierra'; group.add(dirt);
    const lp = layer(pathMat, 3);
    const walk = new THREE.Mesh(flatPoly(LP.walkOuter, y0 + 0.02, [LP.inner]), lp);
    walk.receiveShadow = true; walk.name = 'vereda de la plaza'; group.add(walk);
    // lomita: el pasto sube suave desde el borde hasta mound.height (m) a mound.ramp metros adentro
    // + montículo: sigue subiendo hacia el medio del cantero (dome, en domeRamp metros) y
    // ondulaciones suaves (bumps, de ~bumpSize m) para que tenga relieve como en la realidad
    const MD = PZ.grassMound || { height: 0, ramp: 1 };
    const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const hsh = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = ss(x - i), fy = ss(y - j);
      const a = hsh(i, j), b = hsh(i + 1, j), c = hsh(i, j + 1), d = hsh(i + 1, j + 1);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
    const mound = (p) => {
      const f = LP.grassField(p), t = ss(f / MD.ramp);
      const dome = (MD.dome || 0) * ss(f / (MD.domeRamp || 8));
      const bump = (MD.bumps || 0) * (vnoise(p[0] / (MD.bumpSize || 4), p[1] / (MD.bumpSize || 4)) - 0.35) * ss(f / 2);
      return Math.max(0, MD.height * t + dome + bump);
    };
    moundAt = (p) => y0 + 0.02 + (MD.height ? mound(p) : 0);
    // grilla de 0,5 m: el relieve se ve igual y son 4 veces menos triángulos (dibujo y física)
    const gm = new THREE.Mesh(marchingSquares(LP.inner, LP.grassField, PZ.grassGrid ?? 0.5, y0 + 0.02, MD.height ? mound : null), layer(mats.grass, 2));
    gm.receiveShadow = true; gm.name = 'canteros'; group.add(gm);
    const pm = new THREE.Mesh(polysGeometry(LP.polys, y0 + 0.04), layer(pathMat, 4));
    pm.receiveShadow = true; pm.name = 'senderos'; group.add(pm);
    const PV = PZ.edge.pavement || {};
    const bandMat = layer(mats.cobble, 5); bandMat.color.set(PV.bandColor ?? 0x8c929c);
    const bm = new THREE.Mesh(polysGeometry(LP.bands, y0 + 0.045, true), bandMat);
    bm.receiveShadow = true; bm.name = 'bandas de adoquín'; group.add(bm);
    const jm = new THREE.Mesh(polysGeometry(LP.joints, y0 + 0.045), new THREE.MeshStandardMaterial({ color: PV.jointColor ?? 0x8f8b84, roughness: 1, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 }));
    jm.receiveShadow = true; jm.name = 'juntas'; group.add(jm);
  }
  if (pb && trace) {
    const C = map.plazaTrace.classes;
    const dirtMat = mats.dirt.clone(); dirtMat.color.set(PZ.dirtColor);
    const inCurb = (p) => G.pointInPoly(p, pb.curbRaw);
    const dirt = new THREE.Mesh(flatPoly(pb.curbRaw, y0 + 0.004), dirtMat);
    dirt.receiveShadow = true; dirt.name = 'tierra'; group.add(dirt);
    const field = (c, th) => (p) => (inCurb(p) ? trace.field(p, c, th) : -1);
    const pathGeo = marchingSquares(pb.curbRaw, field(C.path, PZ.tracePathThreshold), PZ.traceMeshResolution, y0 + 0.02);
    const pm = new THREE.Mesh(pathGeo, pathMat); pm.receiveShadow = true; pm.name = 'senderos (foto)'; group.add(pm);
    const grassGeo = marchingSquares(pb.curbRaw, field(C.grass), PZ.traceMeshResolution, y0 + 0.028);
    const gm = new THREE.Mesh(grassGeo, mats.grass); gm.receiveShadow = true; gm.name = 'canteros (foto)'; group.add(gm);
  }
  if (pb && !trace && !LP) {
    // ---- suelo: tierra rojiza en toda la plaza ----
    const dirtMat = mats.dirt.clone(); dirtMat.color.set(PZ.dirtColor);
    const dirt = new THREE.Mesh(flatPoly(pb.lot, y0), dirtMat);
    dirt.receiveShadow = true; dirt.name = 'tierra'; group.add(dirt);

    // ---- canteros de pasto: contorno suave (marching squares) donde el campo F > 0 ----
    const F = (p) => {
      let f = Math.min(distPath(p) - PZ.grassMarginPath, G.distToPoly(p, pb.lot) - PZ.grassMarginEdge);
      if (fountainC) f = Math.min(f, G.dist(p, fountainC) - (fountainR + 5));
      if (glorietaC) f = Math.min(f, G.dist(p, glorietaC) - 8);
      if (!G.pointInPoly(p, pb.lot)) f = -1;
      if (roundBed) f = Math.max(f, PZ.roundBedRadius - G.dist(p, roundBed));
      // ondulación para que los bordes no sean rectos
      f += Math.sin(p[0] * 0.21) * Math.cos(p[1] * 0.17) * 0.6;
      return f;
    };
    const grass = marchingSquares(pb.lot, F, PZ.grassResolution, y0 + 0.025);
    const gm = new THREE.Mesh(grass, mats.grass); gm.receiveShadow = true; gm.name = 'canteros'; group.add(gm);
  }

  // ---- senderos de hormigón ----
  const mb = new MeshBuilder();
  const drawPath = (f, y) => {
    const w = pathW(f);
    const { L, R } = G.stripEdges(f.pts, w);
    for (let i = 0; i + 1 < f.pts.length; i++) mb.flatQuad([R[i], R[i + 1], L[i + 1], L[i]], y);
    for (const p of [f.pts[0], f.pts[f.pts.length - 1]]) disc(mb, p, w / 2, y - 0.001);
  };
  if (!trace && !LP) {
    for (const f of plazaPaths) drawPath(f, y0 + 0.04);
    // explanadas: rotonda central, alrededor de la fuente y de la glorieta
    if (ring) disc(mb, center, 9.5, y0 + 0.035);
    if (fountainC) disc(mb, fountainC, fountainR + 4.2, y0 + 0.035);
    if (glorietaC) disc(mb, glorietaC, 7.5, y0 + 0.035);
  }
  for (const f of otherPaths) drawPath(f, y0 + 0.01);
  const paths = new THREE.Mesh(mb.build(), pathMat);
  paths.receiveShadow = true; paths.name = 'senderos'; group.add(paths);

  // ---- bandas de adoquines en los cruces ----
  const cb = new MeshBuilder();
  const nodeCount = new Map();
  for (const f of plazaPaths) for (const p of [f.pts[0], f.pts[f.pts.length - 1]]) { const k = p.map((v) => v.toFixed(0)).join(','); nodeCount.set(k, (nodeCount.get(k) || 0) + 1); }
  for (const f of trace || LP ? [] : plazaPaths) {
    const Lp = G.polyLength(f.pts), w = pathW(f);
    for (const [end, d] of [[f.pts[0], 0], [f.pts[f.pts.length - 1], Lp]]) {
      const k = end.map((v) => v.toFixed(0)).join(',');
      if ((nodeCount.get(k) || 0) < 2 && !(ring && G.dist(end, center) < 12)) continue;
      const along = d === 0 ? w / 2 + 1.6 : Lp - w / 2 - 1.6;
      if (along < 1 || along > Lp - 1) continue;
      const s0 = G.sampleAt(f.pts, along - 0.35), s1 = G.sampleAt(f.pts, along + 0.35);
      const n0 = G.left(s0.dir), h = w / 2;
      cb.flatQuad([G.sub(s0.p, G.mul(n0, h)), G.sub(s1.p, G.mul(n0, h)), G.add(s1.p, G.mul(n0, h)), G.add(s0.p, G.mul(n0, h))], y0 + 0.05);
    }
    // bandas cada ~14 m a lo largo (como las juntas de adoquín del video)
    for (let d = 10; d < Lp - 10; d += PZ.cobbleBandEvery) {
      const s0 = G.sampleAt(f.pts, d - 0.3), s1 = G.sampleAt(f.pts, d + 0.3), n0 = G.left(s0.dir), h = w / 2;
      cb.flatQuad([G.sub(s0.p, G.mul(n0, h)), G.sub(s1.p, G.mul(n0, h)), G.add(s1.p, G.mul(n0, h)), G.add(s0.p, G.mul(n0, h))], y0 + 0.05);
    }
  }
  const cobble = new THREE.Mesh(cb.build(), mats.cobble); cobble.receiveShadow = true; cobble.name = 'adoquines'; group.add(cobble);

  // ---- parques/plazoletas en otras manzanas ----
  const parks = map.areas.filter((a) => a.kind === 'park' && !(pb && G.pointInPoly(G.centroid(a.poly), pb.ring)));
  if (parks.length) { const m = new THREE.Mesh(merge(parks.map((a) => flatPoly(a.poly, y0 + 0.006))), mats.grass); m.receiveShadow = true; group.add(m); }

  // ---- fuente, glorieta, obelisco ----
  const updaters = [];
  for (const f of fountains) { const g = buildFountain(f.poly, y0, M, colliders); group.add(g); updaters.push(g.userData.update); }
  for (const b of glorietas) {
    const n0 = colliders.length;
    const g = buildGlorieta(b.poly, y0, M, colliders, PZ.glorietaModel ? PZ.glorietaPlinth : 1.0);
    group.add(g);
    // modelo propio: reemplaza lo generado; choca con su propia geometría (las colisiones generadas
    // quedaban corridas respecto del modelo, sobre todo la escalera). Si no carga, vuelven las generadas.
    const genCol = PZ.glorietaModel ? colliders.splice(n0) : [];
    if (PZ.glorietaModel) loadModel(PZ.glorietaModel).then(({ object }) => {
      const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
      const k = ((2 * g.userData.R + 0.8) / Math.max(size.x, size.z)) * (PZ.glorietaModelScale || 1);
      object.scale.setScalar(k);
      const bx = new THREE.Box3().setFromObject(object), cc = bx.getCenter(new THREE.Vector3());
      object.position.sub(new THREE.Vector3(cc.x, bx.min.y, cc.z));
      const holder = new THREE.Group();
      holder.position.set(g.userData.center[0], y0, -g.userData.center[1]);
      holder.rotation.y = g.userData.facing; // la escalera del modelo (+Z) mira al centro de la plaza
      holder.add(object);
      g.children.forEach((ch) => (ch.visible = false));
      g.add(holder);
      addLateTrimesh(modelCollider(holder));
    }).catch((e) => { console.warn('glorieta: no se pudo cargar el modelo, queda la generada', e?.message || e); genCol.forEach(addLateShape); });
  }
  if (ring) {
    const og = buildObelisk(center, y0, M, colliders, LP ? LP.angle : 0); // base paralela a los caminos
    group.add(og);
    if (PZ.propModels?.obelisco) loadModel(PZ.propModels.obelisco).then(({ object }) => {
      object.position.y = y0;
      object.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); // (el modelo no traía sombra)
      og.children.forEach((c) => (c.visible = false));
      og.add(object);
    }).catch((e) => console.warn('plaza: no se pudo cargar el obelisco', e?.message || e));
  }
  // ---- estatuas de Blender en su lugar real (config.plaza.statueModels): chocan con su propia geometría ----
  for (const st of PZ.statueModelsEnabled === false ? [] : PZ.statueModels || []) {
    loadModel(st.model).then(({ object }) => {
      const holder = new THREE.Group(); holder.name = 'estatua ' + st.model.split('/').pop();
      holder.position.set(st.at[0], y0, -st.at[1]);
      holder.rotation.y = Math.atan2(st.face[0], -st.face[1]);          // +Z del modelo (su frente) hacia 'face'
      object.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      holder.add(object); group.add(holder);
      addLateTrimesh(modelCollider(holder, 0.2, 2.4));
    }).catch((e) => console.warn('plaza: no se pudo cargar', st.model, e?.message || e));
  }
  group.userData.update = (t) => updaters.forEach((u) => u(t));

  // ---- estatuas sobre pedestales a lo largo de los senderos ----
  const statues = [];
  const kinds = PZ.statueKinds;
  const taken = [];
  const free = (p, r) => taken.every((q) => G.dist(p, q.p) > q.r + r);
  if (roundBed) { statues.push({ p: roundBed, kind: 'mujer', rot: Math.atan2(center[0] - roundBed[0], center[1] - roundBed[1]) }); taken.push({ p: roundBed, r: 3 }); }
  if (ring) taken.push({ p: center, r: 9 });
  if (fountainC) taken.push({ p: fountainC, r: fountainR + 4 });
  if (glorietaC) taken.push({ p: glorietaC, r: 7.5 });
  let si = 0;
  for (const f of plazaPaths) {
    const Lp = G.polyLength(f.pts);
    for (let d = 14; d < Lp - 10 && statues.length < PZ.statueCount; d += PZ.statueEvery) {
      const s = G.sampleAt(f.pts, d), side = si % 2 ? 1 : -1, n = G.left(s.dir);
      const p = G.add(s.p, G.mul(n, side * (pathW(f) / 2 + 1.4)));
      if (!free(p, 3) || (pb && G.distToPoly(p, pb.lot) < 3)) continue;
      statues.push({ p, kind: kinds[si % kinds.length], rot: Math.atan2(-n[0] * side, -n[1] * side) });
      taken.push({ p, r: 3 }); si++;
    }
  }
  if (PZ.statues !== false) group.add(buildStatues(statues, y0, M, colliders));

  // ---- faroles, bancos y tachos ----
  const furn = [];
  for (const f of plazaPaths) {
    const Lp = G.polyLength(f.pts), w = pathW(f);
    let k = 0;
    for (let d = 6; d < Lp - 4; d += PZ.furnitureEvery, k++) {
      const s = G.sampleAt(f.pts, d), n = G.left(s.dir), side = k % 2 ? 1 : -1;
      const edge = G.add(s.p, G.mul(n, side * (w / 2 + 0.55)));
      if (!free(edge, 1.2)) continue;
      // mirando al sendero: el +Z local del banco (el asiento) apunta a -n*side; un giro θ en Y
      // lleva +Z local a (sen θ, -cos θ) en el plano del mapa
      const faceRot = Math.atan2(-n[0] * side, n[1] * side);
      const kind = k % 3 === 0 ? (rand() < PZ.antiqueLampShare ? 'farol' : 'poste') : k % 3 === 1 ? 'banco' : 'tacho';
      if (PZ.lamps === false && (kind === 'farol' || kind === 'poste')) continue;
      furn.push({ kind, p: kind === 'banco' ? G.add(s.p, G.mul(n, side * (w / 2 + 0.6))) : edge, rot: faceRot });
      taken.push({ p: edge, r: kind === 'banco' ? 1.2 : 0.6 });
    }
  }
  const furnG = buildFurniture(furn, y0, M, colliders);
  group.add(furnG);
  // modelos propios hechos en Blender (tools/blender/plaza_props.py): reemplazan al banco y al farol
  // generados; se instancian en los mismos lugares (las colisiones quedan las de siempre)
  const PM = PZ.propModels || {};
  const instFrom = (url, list, hide) => {
    if (!url || !list.length) return;
    loadModel(url).then(({ object }) => {
      object.updateMatrixWorld(true);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
      object.traverse((o) => {
        if (!o.isMesh) return;
        const im = new THREE.InstancedMesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material, list.length);
        list.forEach((it, i) => { q.setFromAxisAngle(up, it.rot); m4.compose(v.set(it.p[0], y0, -it.p[1]), q, one); im.setMatrixAt(i, m4); });
        im.castShadow = true; im.receiveShadow = true; im.name = 'modelo ' + url.split('/').pop(); furnG.add(im);
      });
      furnG.children.forEach((c) => { if (hide.includes(c.name)) c.visible = false; });
    }).catch((e) => console.warn('plaza: no se pudo cargar', url, e?.message || e));
  };
  instFrom(PM.banco, furn.filter((f) => f.kind === 'banco'), ['bancos', 'bancos patas']);
  instFrom(PM.farol, furn.filter((f) => f.kind === 'farol'), ['farol base', 'farol columna', 'farol globo']);

  // ---- árboles ----
  if (pb && PZ.showTrees !== false) {
    const trees = [];
    const T = cfg.trees;
    // con el trazado limpio: sólo dentro de los canteros de pasto (a 2 m del borde como mínimo)
    const inGrass = (p) => !LP || LP.grassField(p) > 2;
    const okTree = (p, r) => G.pointInPoly(p, pb.lot) && G.distToPoly(p, pb.lot) > 1.5 && distPath(p) > 1.4 && inGrass(p) && free(p, r) && trees.every((t) => G.dist([t.x, -t.z], p) > (t.r + r) * 0.75);
    const addTree = (p, kind, r) => {
      const T2 = cfg.trees;
      const s = kind === 'palm' ? 0.85 + rand() * 0.35 : kind === 'conifer' ? 0.9 + rand() * 0.5 : T2.leafyScale[0] + rand() * (T2.leafyScale[1] - T2.leafyScale[0]);
      trees.push({ x: p[0], y: moundAt ? moundAt(p) - 0.05 : y0, z: -p[1], kind, s, rot: rand() * Math.PI * 2, tint: treeTint(kind, rand, cfg), r });
    };
    if (trace) {
      // árboles reales detectados en la vista cenital (posición y tamaño de copa)
      const C = map.plazaTrace.classes;
      const near = (p) => taken.some((q) => G.dist(p, q.p) < q.r * 0.8);
      const list = map.plazaTrace.trees.filter((t) => !near([t.x, t.y]));
      // las más oscuras = coníferas; copas chicas sobre pasto = palmeras
      const lum = (hex) => { const c = new THREE.Color(hex); return c.r + c.g + c.b; };
      const byDark = [...list].sort((a, b) => lum(a.color) - lum(b.color));
      const conifers = new Set(byDark.slice(0, cfg.trees.conifers));
      const palmCand = list.filter((t) => !conifers.has(t) && t.r < 2.4 && trace.classAt([t.x, t.y]) === C.grass);
      const palms = new Set();
      for (const t of palmCand) { // repartidas: al menos 18 m entre palmeras
        if (palms.size >= cfg.trees.palms) break;
        if ([...palms].every((q) => G.dist([q.x, q.y], [t.x, t.y]) > 18)) palms.add(t);
      }
      for (const t of list) {
        const kind = conifers.has(t) ? 'conifer' : palms.has(t) ? 'palm' : 'leafy';
        const s = kind === 'palm' ? 0.85 + rand() * 0.35 : Math.min(PZ.traceTreeMaxScale, Math.max(0.75, (t.r * PZ.traceCrownFactor) / 3.0));
        const tint = kind === 'leafy' && PZ.traceTreeColors ? new THREE.Color(t.color).lerp(new THREE.Color(treeTint(kind, rand, cfg)), 0.35).getHex() : treeTint(kind, rand, cfg);
        trees.push({ x: t.x, y: y0, z: -t.y, kind, s, rot: rand() * Math.PI * 2, tint, r: t.r });
      }
    }
    // hileras a los lados de los senderos (como en el video)
    for (const f of trace || LP ? [] : plazaPaths) {
      const Lp = G.polyLength(f.pts);
      for (const side of [1, -1]) for (let d = 5 + rand() * 4; d < Lp - 3; d += PZ.alleySpacing + rand() * 3) {
        const s = G.sampleAt(f.pts, d), p = G.add(s.p, G.mul(G.left(s.dir), side * (pathW(f) / 2 + 2.4 + rand() * 0.8)));
        if (okTree(p, 3.2)) addTree(p, 'leafy', 3.2);
      }
    }
    // palmeras y coníferas en los canteros, y más árboles sueltos
    const bb = pb.lot.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
    const tryN = (n, kind, r) => { for (let i = 0, k = 0; i < n * 40 && k < n; i++) { const p = [bb[0] + rand() * (bb[2] - bb[0]), bb[1] + rand() * (bb[3] - bb[1])]; if (okTree(p, r) && distPath(p) > 4) { addTree(p, kind, r); k++; } } };
    if (!trace) {
      tryN(T.palms, 'palm', 4.5);
      tryN(T.conifers, 'conifer', 3.5);
      tryN(T.extraLeafy, 'leafy', 3.5);
    }
    // hilera perimetral: un árbol cada ringSpacing m sobre la franja de tierra entre la vereda de
    // la plaza y los canteros (a ringInset m del borde interior de la vereda); deja libres los
    // caminos y lo que ya esté ocupado (fuente, glorieta)
    const RT = PZ.ringTrees;
    if (LP && RT?.enabled !== false && RT) {
      const ed = PZ.edge || {}, inset = (ed.vergeWidth ?? 1.6) + (ed.walkWidth ?? 4.4) + (RT.inset ?? 4);
      const ring = G.ensureCCW(G.offsetPolygon(pb.curbRaw, pb.curbRaw.map(() => inset)));
      const onPath = (p) => LP.polys.some((pl) => G.pointInPoly(p, pl) || G.distToPoly(p, pl) < (RT.pathClear ?? 1.8));
      // árboles grandes y frondosos, con separación despareja (6, 7, 8, 10 m...)
      const gap = () => { const g = RT.gaps || [6, 7, 8, 8, 9, 10]; return g[Math.floor(rand() * g.length)]; };
      const plant = (p) => {
        if (onPath(p) || !free(p, 2.5) || trees.some((t) => Math.hypot(t.x - p[0], -t.z - p[1]) < 4.5)) return;
        const sc = RT.scale ? RT.scale[0] + rand() * (RT.scale[1] - RT.scale[0]) : 1.8 + rand() * 0.4;
        trees.push({ x: p[0], y: y0, z: -p[1], kind: 'big', s: sc, rot: rand() * Math.PI * 2, tint: treeTint('leafy', rand, cfg), r: 3 });
      };
      const row = (pts) => { const L = G.polyLength(pts); for (let s = gap() / 2; s < L; s += gap()) plant(G.sampleAt(pts, s).p); };
      // 1) alrededor de la plaza
      row([...ring, ring[0]]);
      // 2) a los dos lados de cada camino, en el medio de la franja de tierra entre el camino y el
      //    pasto; empiezan después de la rotonda del centro y terminan antes de la hilera perimetral
      if (RT.alongPaths !== false) {
        const margin = map.plazaLayout?.canteros?.margenCaminos ?? 8.5;
        const ringPoly = G.ensureCCW(G.offsetPolygon(pb.curbRaw, pb.curbRaw.map(() => inset + 3)));
        for (const pth of LP.paths) {
          const [a, b] = pth.pts, d = G.norm(G.sub(b, a)), off = (pth.width / 2 + margin) / 2;
          for (const side of [1, -1]) {
            const n = G.mul(G.left(d), side * off);
            const pts = [G.add(a, n), G.add(b, n)].map((p) => p);
            const L = G.dist(pts[0], pts[1]);
            for (let s = gap() / 2; s < L; s += gap()) {
              const p = G.lerp2(pts[0], pts[1], s / L);
              if (!G.pointInPoly(p, ringPoly)) continue;            // ya está la hilera perimetral
              if (G.dist(p, LP.center) < (RT.centerClear ?? 13)) continue; // rotonda del centro
              plant(p);
            }
          }
        }
      }
    }
    group.add(buildTrees(trees, cfg, makeTreeGeometries(7, cfg.runtime?.quality.treeDetail ?? 1)));
    for (const t of trees) colliders.push({ type: 'cyl', x: t.x, z: t.z, r: t.kind === 'palm' ? 0.55 * t.s : 0.35 * t.s, h: 4, y0 });
    group.userData.trees = trees;
  }

  // monumentos fuera de la plaza (p. ej. René Lavand en la plazoleta): pedestal + figura
  const outside = map.points.filter((x) => x.kind === 'monument' && !(pb && G.pointInPoly(x.p, pb.lot)));
  if (outside.length) group.add(buildStatues(outside.map((m) => ({ p: m.p, kind: 'mujer', rot: 0 })), y0, M, colliders));
  return group;
}

// grilla de suelo calcada (RLE) -> consultas por punto y campo suave por clase
function decodeTrace(t) {
  const cls = new Uint8Array(t.nx * t.ny);
  for (let i = 0, k = 0; i < t.rle.length; i += 2) { cls.fill(t.rle[i], k, k + t.rle[i + 1]); k += t.rle[i + 1]; }
  const idx = (p) => { const i = Math.floor((p[0] - t.x0) / t.res), j = Math.floor((p[1] - t.y0) / t.res); return i < 0 || j < 0 || i >= t.nx || j >= t.ny ? -1 : j * t.nx + i; };
  const blurred = new Map();
  const blur = (c) => { // indicador suavizado 5x5
    if (blurred.has(c)) return blurred.get(c);
    const a = new Float32Array(t.nx * t.ny);
    for (let j = 2; j < t.ny - 2; j++) for (let i = 2; i < t.nx - 2; i++) {
      let s = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += cls[(j + dy) * t.nx + i + dx] === c ? 1 : 0;
      a[j * t.nx + i] = s / 25;
    }
    blurred.set(c, a); return a;
  };
  return {
    classAt: (p) => { const k = idx(p); return k < 0 ? 0 : cls[k]; },
    field: (p, c, th = 0.5) => { const k = idx(p); return k < 0 ? -1 : blur(c)[k] - th; },
  };
}

// Trazado limpio: caminos rectos de ancho fijo (con remate redondo en los nudos) y
// explanadas circulares, definidos en el marco de la manzana y recortados al borde
// interior de la vereda. Devuelve los polígonos y los ejes (para bancos, faroles, estatuas).
function layoutPaths(spec, pb, edge = {}) {
  const F = plazaFrame(pb), curb = G.ensureCCW(pb.curb);
  const verge = edge.vergeWidth ?? 1.6, walkW = edge.walkWidth ?? 4.4;
  const walkOuter = G.ensureCCW(G.offsetPolygon(pb.curbRaw, pb.curbRaw.map(() => verge)));
  const inner = G.ensureCCW(G.offsetPolygon(pb.curbRaw, pb.curbRaw.map(() => verge + walkW)));
  const pt = (q) => (typeof q === 'string' ? spec.nudos[q] : q);
  const circle = (c, r, seg) => Array.from({ length: seg }, (_, k) => { const a = (k / seg) * Math.PI * 2; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });
  const polys = [], paths = [], segsUV = [];
  for (const c of spec.caminos || []) {
    const a = F.toXY(...pt(c.de)), b = F.toXY(...pt(c.a)), w = c.ancho;
    const d = G.norm(G.sub(b, a)), n = G.mul(G.left(d), w / 2);
    polys.push([G.sub(a, n), G.sub(b, n), G.add(b, n), G.add(a, n)]);
    for (const e of [a, b]) polys.push(circle(e, w / 2, 24));
    const s = clipSegConvex(a, b, inner); // ejes dentro de la plaza (bancos, tachos)
    if (s) paths.push({ pts: s, width: w, name: c.nombre });
    segsUV.push({ a: pt(c.de), b: pt(c.a), h: w / 2 });
  }
  for (const e of spec.explanadas || []) polys.push(circle(F.toXY(...pt(e.centro)), e.radio, 48));
  // recortar al cordón y dejar libres las rampas de las esquinas (se corta por la línea de
  // fondo de cada rampa cercana; el polígono sigue siendo convexo)
  const halfPlane = (poly, A, B) => {
    const inside = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= 0, out = [];
    for (let k = 0; k < poly.length; k++) {
      const P = poly[k], Q = poly[(k + 1) % poly.length], pi = inside(P), qi = inside(Q);
      if (pi) out.push(P);
      if (pi !== qi) { const r = G.lineIntersect(P, G.sub(Q, P), A, G.sub(B, A)); if (r) out.push(r); }
    }
    return out;
  };
  const out = polys.map((p) => {
    let q = clipConvex(G.ensureCCW(p), curb);
    for (const r of pb.ramps || []) {
      const c = G.lerp2(r.Bs, r.Cs, 0.5);
      if (q.length >= 3 && q.some((v) => G.dist(v, c) < 2.5) ) q = halfPlane(q, G.add(r.B, G.mul(G.norm(G.sub(r.B, r.C)), 2)), G.add(r.C, G.mul(G.norm(G.sub(r.C, r.B)), 2)));
    }
    return q;
  }).filter((p) => p.length >= 3);

  // canteros de pasto: campo de distancias en el marco de la manzana (bordes rectos,
  // esquinas redondeadas con un mínimo suave)
  const K = spec.canteros || {}, mP = K.margenCaminos ?? 3, mB = K.margenVereda ?? 3, k = K.redondeo ?? 5;
  const innerUV = inner.map(F.toUV);
  const smin = (a, b) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; };
  const dirtC = (K.explanadasTierra || []).map((e) => ({ c: pt(e.centro), r: e.radio }));
  for (const e of spec.explanadas || []) dirtC.push({ c: pt(e.centro), r: e.radio + mP });
  const beds = (K.redondos || []).map((e) => ({ c: pt(e.centro), r: e.radio }));
  for (const b of beds) dirtC.push({ c: b.c, r: b.r + (K.anilloRedondos ?? 2.5) }); // anillo de tierra alrededor del cantero redondo
  const grassField = (p) => {
    const q = F.toUV(p);
    let f = G.pointInPoly(q, innerUV) ? G.distToPoly(q, innerUV) - mB : -1;
    for (const s of segsUV) f = smin(f, G.distToSeg(q, s.a, s.b) - s.h - mP);
    for (const d of dirtC) f = smin(f, G.dist(q, d.c) - d.r);
    for (const b of beds) f = Math.max(f, b.r - G.dist(q, b.c));
    return f;
  };
  // ---- hormigón: bandas de adoquines cada tanto y juntas entre losas ----
  const P = edge.pavement || {}, E = P.bandEvery ?? 6, BW = P.bandWidth ?? 0.42, JW = P.jointWidth ?? 0.035;
  const bands = [], joints = [];
  const rect = (c, d, along, across) => {
    const n = G.left(d), a = G.mul(d, along / 2), b = G.mul(n, across / 2);
    return [G.sub(G.sub(c, a), b), G.sub(G.add(c, a), b), G.add(G.add(c, a), b), G.add(G.sub(c, a), b)];
  };
  const strips = (spec.caminos || []).map((c) => ({ a: F.toXY(...pt(c.de)), b: F.toXY(...pt(c.a)), h: c.ancho / 2 }));
  const circles = (spec.explanadas || []).map((e) => ({ c: F.toXY(...pt(e.centro)), r: e.radio }));
  const inPaved = (p, skip) => strips.some((s) => s !== skip && G.distToSeg(p, s.a, s.b) < s.h + 0.15) || circles.some((c) => G.dist(p, c.c) < c.r + 0.15);
  const insideInner = (p) => G.pointInPoly(p, inner);
  // en los caminos: banda cruzando todo el ancho cada E metros, junta transversal en el medio
  // y junta longitudinal al centro en los caminos anchos
  strips.forEach((s) => {
    const L = G.dist(s.a, s.b), d = G.norm(G.sub(s.b, s.a)), w = s.h * 2;
    for (let t = E / 2; t < L; t += E / 2) {
      const c = G.add(s.a, G.mul(d, t)), isBand = Math.round(t / (E / 2)) % 2 === 1;
      const q = rect(c, d, isBand ? BW : JW, w - 0.02);
      if (q.every((p) => insideInner(p) && !inPaved(p, s))) (isBand ? bands : joints).push(q);
    }
    if (w >= 4.5) for (let t = 0; t + E / 2 <= L; t += E / 2) {
      const c = G.add(s.a, G.mul(d, t + E / 4)), q = rect(c, d, E / 2, JW);
      if (q.every((p) => insideInner(p) && !inPaved(p, s))) joints.push(q);
    }
  });
  // en la vereda perimetral: bandas cruzándola y junta longitudinal al medio
  for (let i = 0; i < inner.length; i++) {
    const A = inner[i], B = inner[(i + 1) % inner.length], L = G.dist(A, B), d = G.norm(G.sub(B, A)), out = G.mul(G.left(d), -1);
    for (let t = walkW; t < L - walkW; t += E / 2) {
      const isBand = Math.round(t / (E / 2)) % 2 === 1, c = G.add(G.add(A, G.mul(d, t)), G.mul(out, walkW / 2));
      const q = rect(c, d, isBand ? BW : JW, walkW - 0.02);
      if (q.every((p) => !inPaved(p))) (isBand ? bands : joints).push(q);
      const qj = rect(G.add(c, G.mul(d, E / 4)), d, E / 2, JW);
      if (t + E / 2 < L - walkW && qj.every((p) => !inPaved(p))) joints.push(qj);
    }
  }
  return { toXY: F.toXY, polys: out, paths, center: F.toXY(...spec.nudos.centro), walkOuter, inner, grassField, angle: Math.atan2(F.e1[1], F.e1[0]), bands, joints };
}
// Sutherland-Hodgman contra un polígono convexo (antihorario)
function clipConvex(poly, clip) {
  let out = poly;
  for (let i = 0; i < clip.length && out.length; i++) {
    const A = clip[i], B = clip[(i + 1) % clip.length], inside = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= 0;
    const inp = out; out = [];
    for (let k = 0; k < inp.length; k++) {
      const P = inp[k], Q = inp[(k + 1) % inp.length], pi = inside(P), qi = inside(Q);
      if (pi) out.push(P);
      if (pi !== qi) { const r = G.lineIntersect(P, G.sub(Q, P), A, G.sub(B, A)); if (r) out.push(r); }
    }
  }
  return out;
}
function clipSegConvex(a, b, clip) {
  let t0 = 0, t1 = 1; const d = G.sub(b, a);
  for (let i = 0; i < clip.length; i++) {
    const A = clip[i], B = clip[(i + 1) % clip.length], e = G.sub(B, A), nIn = [-e[1], e[0]];
    const den = G.dot(nIn, d), num = G.dot(nIn, G.sub(a, A));
    if (Math.abs(den) < 1e-9) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 - t0 > 1e-3 ? [G.add(a, G.mul(d, t0)), G.add(a, G.mul(d, t1))] : null;
}
// polígonos convexos planos -> una geometría (uv en metros, como el resto del piso)
// local = true: la textura sigue los ejes de cada polígono (su primer lado), no los del mapa: las
// bandas de adoquines quedan con las piedras paralelas/perpendiculares al camino
function polysGeometry(polys, y, local = false) {
  const pos = [], uvl = [];
  for (const p of polys) {
    const d = local ? G.norm(G.sub(p[1], p[0])) : [1, 0], n = [-d[1], d[0]], o = local ? p[0] : [0, 0];
    for (let k = 1; k + 1 < p.length; k++) for (const q of [p[0], p[k], p[k + 1]]) {
      pos.push(q[0], y, -q[1]);
      const v = G.sub(q, o); uvl.push(G.dot(v, d), G.dot(v, n));
    }
  }
  const g = new THREE.BufferGeometry(), n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(uvl);
  for (let k = 0; k < n; k++) nor[k * 3 + 1] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function disc(mb, c, r, y, seg = 20) {
  const ring = [];
  for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; ring.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
  for (let k = 1; k + 1 < seg; k++) mb.flatQuad([ring[0], ring[k], ring[k + 1], ring[k + 1]], y);
}

// Recorta una grilla por el campo F > 0 con interpolación lineal (contornos suaves).
function marchingSquares(poly, F, res, y, yFn = null) {
  const bb = poly.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  const nx = Math.ceil((bb[2] - bb[0]) / res) + 1, ny = Math.ceil((bb[3] - bb[1]) / res) + 1;
  const val = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[j * nx + i] = F([bb[0] + i * res, bb[1] + j * res]);
  const pos = [];
  const P = (i, j) => [bb[0] + i * res, bb[1] + j * res];
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const v = c.map(([a, b]) => val[b * nx + a]);
    if (v.every((x) => x <= 0)) continue;
    const out = [];
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], va = v[k], vb = v[(k + 1) % 4];
      if (va > 0) out.push(P(...a));
      if ((va > 0) !== (vb > 0)) { const t = va / (va - vb); out.push(G.lerp2(P(...a), P(...b), t)); }
    }
    for (let k = 1; k + 1 < out.length; k++) for (const q of [out[0], out[k], out[k + 1]]) pos.push(q[0], yFn ? y + yFn(q) : y, -q[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) { nor[k * 3 + 1] = 1; uv[k * 2] = pos[k * 3]; uv[k * 2 + 1] = -pos[k * 3 + 2]; }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (yFn) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
  return g;
}
