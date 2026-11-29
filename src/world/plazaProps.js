// Objetos de la plaza: fuente, glorieta, obelisco, estatuas doradas sobre pedestales
// ocres, faroles antiguos y modernos, bancos y tachos. Modelado simple low-poly.
// Cada función devuelve meshes y agrega colisionadores a `col` ({type:'cyl'|'box', ...}).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../lib/geo.js';

const W = (p, y = 0) => new THREE.Vector3(p[0], y, -p[1]);
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
function mesh(geo, mat, name, shadow = true) { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; return m; }

export function propMaterials(cfg) {
  const P = cfg.plaza;
  return {
    ochre: std(P.pedestalColor, { roughness: 0.75 }),
    gold: std(P.bronzeColor, { metalness: 0.75, roughness: 0.38 }),
    bronze: std(0x3f3a2c, { metalness: 0.6, roughness: 0.45 }),
    stone: std(0xe9e4d8, { roughness: 0.85, side: THREE.DoubleSide }),
    white: std(0xf3f0e8, { roughness: 0.7 }),
    hedge: std(0x2f5a2a, { roughness: 1, flatShading: true }),
    iron: std(0x1d1f1c, { metalness: 0.5, roughness: 0.5 }),
    water: new THREE.MeshStandardMaterial({ color: P.waterColor, roughness: 0.55, metalness: 0, envMapIntensity: 0.08 }),
    jet: new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.2, emissive: 0x334044, depthWrite: false, side: THREE.DoubleSide }),
    roof: std(P.glorietaRoofColor, { roughness: 0.5, metalness: 0.2, flatShading: true, side: THREE.DoubleSide }),
    glass: std(0xfff8e0, { emissive: 0xfff0c0, emissiveIntensity: 0.25, roughness: 0.2 }),
    grey: std(0x7b8085, { metalness: 0.5, roughness: 0.5 }),
    wood: std(0x8a5a35, { roughness: 0.8 }),
    bin: std(0x2d4a33, { roughness: 0.6 }),
  };
}

// ---------- FUENTE ----------
// Como la fuente real de la plaza: pileta redonda grande con borde ancho claro y pared
// verde grisácea, pila central (pedestal de piedra, grupo de angelitos, plato grande de
// bronce verdoso y plato chico arriba), cuatro surtidores alrededor, cerco de ligustro
// octogonal y reja negra con puntas.
export function buildFountain(poly, y0, M, col) {
  const g = new THREE.Group(); g.name = 'fuente';
  const c = G.centroid(poly), R = Math.sqrt(Math.abs(G.signedArea(poly)) / Math.PI);
  g.position.copy(W(c, y0));
  const add = (geo, mat, name, shadow = true) => { const m = mesh(geo, mat, name, shadow); g.add(m); return m; };
  const rimMat = std(0xdcd5c3, { roughness: 0.8 }), wallMat = std(0xa7b19f, { roughness: 0.85 });
  const pale = std(0xa9a69b, { roughness: 0.8 }), bronze = std(0x46564c, { metalness: 0.45, roughness: 0.45 });
  const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  // pileta: pared exterior, borde ancho arriba, pared interior y agua
  const H = 0.55, rimW = 0.45, Rin = R - rimW;
  add(new THREE.CylinderGeometry(R, R + 0.12, H, 48, 1, true).translate(0, H / 2, 0), wallMat, 'pileta pared');
  add(lathe([[Rin, H - 0.02], [Rin + 0.05, H + 0.06], [R + 0.04, H + 0.06], [R + 0.06, H - 0.02]], 48), rimMat, 'pileta borde');
  add(new THREE.CylinderGeometry(Rin, Rin, H, 48, 1, true).translate(0, H / 2, 0).scale(-1, 1, 1), wallMat, 'pileta interior');
  add(new THREE.CircleGeometry(Rin, 48).rotateX(-Math.PI / 2).translate(0, H - 0.15, 0), M.water, 'agua', false);
  // pila central
  const yW = H - 0.15;
  add(lathe([[0, yW], [2.3, yW], [2.3, yW + 0.12], [2.0, yW + 0.18], [0, yW + 0.18]], 32), pale, 'pila base');
  add(new THREE.BoxGeometry(1.5, 0.25, 1.5).translate(0, yW + 0.3, 0), pale, 'pedestal zócalo');
  add(new THREE.BoxGeometry(1.15, 0.9, 1.15).translate(0, yW + 0.85, 0), pale, 'pedestal');
  add(new THREE.BoxGeometry(1.35, 0.15, 1.35).translate(0, yW + 1.37, 0), pale, 'pedestal cornisa');
  const y1 = yW + 1.45;
  add(new THREE.CylinderGeometry(0.22, 0.3, 1.1, 12).translate(0, y1 + 0.55, 0), pale, 'columna');
  // angelitos alrededor de la columna (cuerpo, cabeza y alitas)
  const putti = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * 0.42, z = Math.sin(a) * 0.42;
    putti.push(new THREE.CylinderGeometry(0.13, 0.17, 0.55, 8).translate(x, y1 + 0.35, z));
    putti.push(new THREE.SphereGeometry(0.13, 10, 8).translate(x * 1.05, y1 + 0.75, z * 1.05));
    putti.push(new THREE.SphereGeometry(0.11, 8, 6).scale(1, 1.4, 0.4).rotateY(-a).translate(x * 0.8, y1 + 0.55, z * 0.8));
  }
  add(mergeGeometries(putti.map((p) => p.toNonIndexed())), pale, 'angelitos');
  // plato grande de bronce (borde ondulado) y plato chico arriba
  const y2 = y1 + 1.1;
  const bowl = lathe([[0.25, 0], [1.0, 0.18], [1.7, 0.34], [1.85, 0.48], [1.72, 0.5], [1.0, 0.36], [0.25, 0.3]], 40).translate(0, y2, 0);
  const bp = bowl.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z); if (r > 1.5) { const k = 1 + 0.05 * Math.cos(Math.atan2(z, x) * 12); bp.setX(i, x * k); bp.setZ(i, z * k); } }
  bowl.computeVertexNormals();
  add(bowl, bronze, 'plato grande');
  add(new THREE.CircleGeometry(1.65, 32).rotateX(-Math.PI / 2).translate(0, y2 + 0.4, 0), M.water, 'agua plato', false);
  add(lathe([[0.16, 0], [0.12, 0.55], [0.2, 0.62], [0.6, 0.72], [0.62, 0.8], [0.12, 0.78], [0.1, 1.05], [0.17, 1.15], [0, 1.35]], 20).translate(0, y2 + 0.4, 0), bronze, 'plato chico');
  // reja negra con puntas, por fuera del cerco
  const Rf = R + 2.0, N = Math.round((2 * Math.PI * Rf) / 0.14), fh = 1.05;
  const picket = mergeGeometries([new THREE.BoxGeometry(0.025, fh, 0.025).translate(0, fh / 2, 0), new THREE.ConeGeometry(0.035, 0.09, 4).translate(0, fh + 0.04, 0)].map((x) => x.toNonIndexed()));
  const fence = new THREE.InstancedMesh(picket, M.iron, N);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; m4.makeTranslation(Math.cos(a) * Rf, 0, Math.sin(a) * Rf); fence.setMatrixAt(i, m4); }
  fence.name = 'reja'; fence.castShadow = true; g.add(fence);
  for (const yy of [0.12, fh - 0.08]) add(new THREE.TorusGeometry(Rf, 0.02, 4, 96).rotateX(Math.PI / 2).translate(0, yy, 0), M.iron, 'reja baranda', false);
  const posts = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; posts.push(new THREE.CylinderGeometry(0.05, 0.06, fh + 0.1, 8).translate(Math.cos(a) * Rf, (fh + 0.1) / 2, Math.sin(a) * Rf)); }
  add(mergeGeometries(posts.map((p) => p.toNonIndexed())), M.iron, 'reja postes');
  // cerco de ligustro octogonal entre la pileta y la reja
  // (radios del octógono a la punta: los lados planos quedan por fuera de la pileta)
  const oc = Math.cos(Math.PI / 8), h0 = (R + 0.2) / oc, h1 = Rf - 0.15, hh = 0.7;
  const hedge = mergeGeometries([
    new THREE.CylinderGeometry(h1, h1, hh, 8, 1, true).translate(0, hh / 2, 0),
    new THREE.CylinderGeometry(h0, h0, hh, 8, 1, true).translate(0, hh / 2, 0).scale(-1, 1, 1),
    new THREE.RingGeometry(h0, h1, 8).rotateX(-Math.PI / 2).translate(0, hh, 0),
  ].map((x) => x.toNonIndexed()));
  const hm = add(hedge, M.hedge, 'cerco'); hm.rotation.y = Math.PI / 8;
  // surtidores: uno arriba y cuatro abanicos alrededor
  const jets = [];
  const jetGeo = new THREE.CylinderGeometry(0.06, 0.2, 1, 10, 1, true).translate(0, 0.5, 0);
  const fanGeo = new THREE.CylinderGeometry(0.75, 0.06, 1, 14, 1, true).translate(0, 0.5, 0);
  const addJet = (geo, x, y, z, h) => { const j = add(geo, M.jet, 'chorro', false); j.position.set(x, y, z); j.scale.set(1, h, 1); j.userData.h = h; jets.push(j); };
  addJet(jetGeo, 0, y2 + 1.75, 0, 0.9);
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; addJet(fanGeo, Math.cos(a) * Rin * 0.66, yW, Math.sin(a) * Rin * 0.66, 2.6); }
  g.userData.update = (t) => jets.forEach((j, i) => { j.scale.y = j.userData.h * (0.9 + 0.1 * Math.sin(t * 3 + i * 1.7)); });
  col.push({ type: 'cyl', x: c[0], z: -c[1], r: Rf + 0.05, h: 1.2, y0 });
  return g;
}

// ---------- GLORIETA ----------
export function buildGlorieta(poly, y0, M, col, H0 = 1.0) {
  const g = new THREE.Group(); g.name = 'glorieta';
  const c = G.centroid(poly), R = Math.max(4, Math.sqrt(Math.abs(G.signedArea(poly)) / Math.PI) * 1.05);
  const base = mesh(new THREE.CylinderGeometry(R, R + 0.1, H0, 8), M.white, 'basamento');
  base.position.copy(W(c, y0 + H0 / 2)); base.rotation.y = Math.PI / 8; g.add(base);
  // escalera hacia el centro de la plaza
  const dir = G.norm([-c[0], -c[1]]);
  const ang = Math.atan2(dir[0], -dir[1]); // giro en Y que lleva el +Z local hacia el centro de la plaza
  const NS = Math.max(3, Math.ceil(H0 / 0.3));
  for (let s = 0; s < NS; s++) {
    const hs = H0 * (s + 1) / NS;
    const step = mesh(new THREE.BoxGeometry(2.4, hs, 0.4), M.stone, 'escalon');
    const p = G.add(c, G.mul(dir, R + 0.2 + (NS - 1 - s) * 0.4));
    step.position.copy(W(p, y0 + hs / 2)); step.rotation.y = ang; g.add(step);
    col.push({ type: 'box', x: p[0], z: -p[1], hx: 1.2, hy: hs / 2, hz: 0.2, rot: ang, y: y0 + hs / 2 });
  }
  g.userData.center = c; g.userData.R = R; g.userData.facing = ang;
  // columnas y techo
  const colGeo = new THREE.CylinderGeometry(0.12, 0.14, 3.2, 8);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const p = [c[0] + Math.cos(a) * (R - 0.4), c[1] + Math.sin(a) * (R - 0.4)];
    const m = mesh(colGeo, M.white, 'columna'); m.position.copy(W(p, y0 + H0 + 1.6)); g.add(m);
    col.push({ type: 'cyl', x: p[0], z: -p[1], r: 0.15, h: 3.2, y0: y0 + H0 });
  }
  const rail = mesh(new THREE.CylinderGeometry(R - 0.35, R - 0.35, 0.9, 8, 1, true), M.iron, 'baranda');
  rail.material = M.iron; rail.position.copy(W(c, y0 + H0 + 0.45)); rail.rotation.y = Math.PI / 8; rail.scale.set(1, 1, 1);
  rail.material = new THREE.MeshStandardMaterial({ color: 0x1d1f1c, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  g.add(rail);
  const roof = mesh(new THREE.LatheGeometry([[R + 0.5, 0], [R + 0.5, 0.3], [R * 0.85, 1.3], [R * 0.45, 2.2], [0.01, 2.6]].map(([x, y]) => new THREE.Vector2(x, y)), 8), M.roof, 'techo');
  const ceil = mesh(new THREE.CircleGeometry(R + 0.5, 8).rotateX(Math.PI / 2), M.white, 'cielorraso', false);
  ceil.position.copy(W(c, y0 + H0 + 3.2)); ceil.rotation.y = Math.PI / 8; g.add(ceil);
  roof.position.copy(W(c, y0 + H0 + 3.2)); roof.rotation.y = Math.PI / 8; g.add(roof);
  const fin = mesh(new THREE.SphereGeometry(0.25, 8, 6), M.white, 'remate'); fin.position.copy(W(c, y0 + H0 + 3.2 + 2.7)); g.add(fin);
  col.push({ type: 'cyl', x: c[0], z: -c[1], r: R, h: H0, y0 });
  return g;
}

// ---------- OBELISCO CENTRAL ----------
export function buildObelisk(c, y0, M, col, rot = 0) {
  const g = new THREE.Group(); g.name = 'obelisco';
  // todo en coordenadas locales; el grupo se ubica en c y gira con los caminos (rot)
  g.position.copy(W(c, 0)); g.rotation.y = rot;
  const add = (geo, mat, y, name) => { const m = mesh(geo, mat, name); m.position.set(0, y0 + y, 0); g.add(m); return m; };
  add(new THREE.BoxGeometry(6.5, 0.5, 6.5), M.hedge, 0.25, 'cerco');
  add(new THREE.BoxGeometry(4.2, 0.4, 4.2), M.stone, 0.2, 'escalon');
  add(new THREE.BoxGeometry(3.2, 2.6, 3.2), M.white, 1.7, 'base');
  add(new THREE.BoxGeometry(3.5, 0.3, 3.5), M.stone, 3.1, 'cornisa');
  // fuste: pirámide truncada
  const shaft = new THREE.CylinderGeometry(0.55, 0.95, 13, 4, 1).rotateY(Math.PI / 4);
  add(shaft, M.white, 3.25 + 6.5, 'fuste');
  add(new THREE.ConeGeometry(0.78, 1.2, 4).rotateY(Math.PI / 4), M.white, 3.25 + 13 + 0.6, 'punta');
  // figura dorada arriba
  const fig = mergeGeometries([new THREE.CylinderGeometry(0.22, 0.32, 1.1, 8).translate(0, 0.55, 0), new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.25, 0)]);
  add(fig, M.gold, 3.25 + 13 + 1.1, 'figura');
  // placas doradas en la base
  for (let k = 0; k < 4; k++) {
    const p = mesh(new THREE.BoxGeometry(1.4, 0.9, 0.06), M.gold, 'placa');
    const a = (k / 4) * Math.PI * 2;
    p.position.set(Math.sin(a) * 1.62, y0 + 1.8, Math.cos(a) * 1.62); p.rotation.y = a; g.add(p);
  }
  col.push({ type: 'box', x: c[0], z: -c[1], hx: 2.1, hy: 1.6, hz: 2.1, rot, y: y0 + 1.6 });
  return g;
}

// ---------- ESTATUAS ----------
function statueGeometry(kind) {
  const parts = [];
  const cyl = (r0, r1, h, x, y, z, rx = 0, rz = 0) => parts.push(new THREE.CylinderGeometry(r0, r1, h, 8).rotateX(rx).rotateZ(rz).translate(x, y, z));
  const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1) => parts.push(new THREE.SphereGeometry(r, 8, 6).scale(sx, sy, sz).translate(x, y, z));
  const box = (w, h, d, x, y, z) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  box(1.0, 0.12, 0.8, 0, 0.06, 0); // base de la figura
  if (kind === 'mujer') { cyl(0.22, 0.42, 1.4, 0, 0.82, 0); cyl(0.2, 0.24, 0.55, 0, 1.78, 0); sph(0.15, 0, 2.2, 0); cyl(0.06, 0.07, 0.6, 0.26, 1.7, 0.05, 0, 0.35); }
  else if (kind === 'leon') { sph(0.45, 0, 0.55, 0, 1.6, 0.8, 0.9); sph(0.34, 0.62, 0.78, 0, 1, 1.15, 1.1); sph(0.18, 0.86, 0.72, 0, 1.2, 0.9, 0.9); cyl(0.07, 0.09, 0.42, 0.45, 0.27, 0.22); cyl(0.07, 0.09, 0.42, 0.45, 0.27, -0.22); cyl(0.07, 0.09, 0.42, -0.45, 0.27, 0.22); cyl(0.07, 0.09, 0.42, -0.45, 0.27, -0.22); }
  else if (kind === 'perro') { sph(0.3, 0, 0.6, 0, 1.6, 0.75, 0.75); sph(0.18, 0.5, 0.85, 0, 1.3, 1, 0.9); for (const [x, z] of [[0.3, 0.13], [0.3, -0.13], [-0.3, 0.13], [-0.3, -0.13]]) cyl(0.05, 0.05, 0.5, x, 0.3, z); cyl(0.03, 0.04, 0.45, -0.55, 0.85, 0, 0, 0.9); }
  else { /* luchadores */ sph(0.4, -0.1, 0.55, 0, 1.4, 0.8, 0.9); sph(0.35, 0.25, 0.95, 0, 1.2, 0.9, 0.8); sph(0.14, 0.6, 1.15, 0.1); sph(0.13, -0.45, 0.6, -0.2); }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
export function buildStatues(list, y0, M, col) {
  const g = new THREE.Group(); g.name = 'estatuas';
  const pedestal = mergeGeometries([new THREE.BoxGeometry(1.3, 0.25, 1.3).translate(0, 0.125, 0), new THREE.BoxGeometry(1.0, 1.3, 1.0).translate(0, 0.9, 0), new THREE.BoxGeometry(1.2, 0.2, 1.2).translate(0, 1.65, 0)]);
  const geos = {};
  for (const s of list) {
    const tall = s.kind === 'mujer' ? 1.3 : 1;
    const p = mesh(pedestal, M.ochre, 'pedestal'); p.position.copy(W(s.p, y0)); p.rotation.y = s.rot; p.scale.set(1, tall, 1); g.add(p);
    geos[s.kind] ||= statueGeometry(s.kind);
    const f = mesh(geos[s.kind], M.gold, 'estatua ' + s.kind); f.position.copy(W(s.p, y0 + 1.75 * tall)); f.rotation.y = s.rot; f.scale.setScalar(s.kind === 'mujer' ? 1.1 : 1.3); g.add(f);
    col.push({ type: 'box', x: s.p[0], z: -s.p[1], hx: 0.65, hy: 1, hz: 0.65, rot: s.rot, y: y0 + 1 });
  }
  return g;
}

// ---------- FAROLES, BANCOS, TACHOS (instanciados) ----------
export function buildFurniture(items, y0, M, col) {
  const g = new THREE.Group(); g.name = 'mobiliario';
  const by = (k) => items.filter((i) => i.kind === k);
  const inst = (geo, mat, list, name, rotate = true) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    list.forEach((it, i) => { q.setFromAxisAngle(up, rotate ? it.rot : 0); m4.compose(W(it.p, y0), q, one); im.setMatrixAt(i, m4); });
    im.name = name; im.castShadow = true; im.receiveShadow = true; g.add(im);
  };
  // farol antiguo: base ocre, columna acanalada de bronce, globo
  const fa = by('farol');
  inst(new THREE.BoxGeometry(0.75, 0.8, 0.75).translate(0, 0.4, 0), M.ochre, fa, 'farol base');
  inst(mergeGeometries([new THREE.CylinderGeometry(0.14, 0.2, 3.6, 12).translate(0, 2.6, 0), new THREE.CylinderGeometry(0.28, 0.22, 0.35, 12).translate(0, 4.5, 0), new THREE.CylinderGeometry(0.24, 0.3, 0.3, 12).translate(0, 0.95, 0)]), M.bronze, fa, 'farol columna');
  inst(new THREE.SphereGeometry(0.32, 12, 8).translate(0, 5.0, 0), M.glass, fa, 'farol globo');
  for (const f of fa) col.push({ type: 'cyl', x: f.p[0], z: -f.p[1], r: 0.35, h: 4.5, y0 });
  // poste moderno gris
  const pm = by('poste');
  inst(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.09, 6, 8).translate(0, 3, 0), new THREE.CylinderGeometry(0.28, 0.12, 0.2, 10).translate(0, 6.05, 0)]), M.grey, pm, 'poste moderno');
  for (const f of pm) col.push({ type: 'cyl', x: f.p[0], z: -f.p[1], r: 0.1, h: 6, y0 });
  // banco: listones de madera + patas de hierro
  const bn = by('banco');
  inst(mergeGeometries([new THREE.BoxGeometry(1.8, 0.07, 0.45).translate(0, 0.46, 0), new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 0.72, -0.22)]), M.wood, bn, 'bancos');
  inst(mergeGeometries([new THREE.BoxGeometry(0.06, 0.46, 0.45).translate(-0.75, 0.23, 0), new THREE.BoxGeometry(0.06, 0.46, 0.45).translate(0.75, 0.23, 0)]), M.iron, bn, 'bancos patas');
  for (const b of bn) col.push({ type: 'box', x: b.p[0], z: -b.p[1], hx: 0.9, hy: 0.45, hz: 0.25, rot: b.rot, y: y0 + 0.45 });
  // tacho
  const tc = by('tacho');
  inst(new THREE.CylinderGeometry(0.24, 0.22, 0.85, 10).translate(0, 0.425, 0), M.bin, tc, 'tachos', false);
  for (const t of tc) col.push({ type: 'cyl', x: t.p[0], z: -t.p[1], r: 0.25, h: 0.85, y0 });
  return g;
}
