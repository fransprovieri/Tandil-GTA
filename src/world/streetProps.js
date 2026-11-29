// Mobiliario de calle: postes de luz, árboles de vereda con su cantero y paradas
// de colectivo (en los puntos de parada de OSM). Todo instanciado.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../lib/geo.js';
import { treeTint, buildTrees, makeTreeGeometries } from './vegetation.js';

export function buildStreetProps(map, layout, cfg) {
  const SP = cfg.streetProps, S = cfg.streets;
  const group = new THREE.Group(); group.name = 'calle mobiliario';
  const colliders = [];
  group.userData.colliders = colliders;
  const rand = G.rng(SP.seed);
  const y0 = S.curbHeight;
  const lamps = [], trees = [], stops = [];
  const taken = [];
  const free = (p, r) => taken.every((t) => G.dist(p, t.p) > t.r + r);
  const plazaC = layout.plazaBlock ? G.centroid(layout.plazaBlock.ring) : [0, 0];

  // paradas de colectivo: punto de OSM -> vereda más cercana, mirando a la calle
  const edges = [];
  for (const b of layout.blocks) {
    const n = b.curbRaw.length;
    for (let i = 0; i < n; i++) {
      if (b.isZone[i]) continue;
      const a = b.curbRaw[i], c = b.curbRaw[(i + 1) % n];
      edges.push({ a, c, d: G.norm(G.sub(c, a)), L: G.dist(a, c), plaza: b.kind === 'plaza', street: b.names[i] });
    }
  }
  if (SP.busStops) for (const p of map.points.filter((x) => x.kind === 'bus_stop')) {
    let best = null;
    for (const e of edges) { const d = G.distToSeg(p.p, e.a, e.c); if (!best || d < best.d) best = { d, e }; }
    if (!best || best.d > 12) continue;
    const e = best.e, t = Math.max(4, Math.min(e.L - 4, G.dot(G.sub(p.p, e.a), e.d)));
    const q = G.add(G.add(e.a, G.mul(e.d, t)), G.mul(G.left(e.d), 1.6));
    const inw = G.left(e.d);
    stops.push({ p: q, rot: Math.atan2(inw[0], -inw[1]), dir: e.d }); // fondo (vidrio) hacia los edificios
    taken.push({ p: q, r: 3 });
  }

  // a lo largo de cada cordón: postes y árboles (lejos de las esquinas)
  for (const e of edges) {
    const corner = SP.cornerClearance;
    if (e.L < corner * 2 + 2) continue;
    const inward = G.left(e.d);
    let k = 0;
    for (let t = corner; t < e.L - corner; t += SP.lampSpacing, k++) {
      const p = G.add(G.add(e.a, G.mul(e.d, t)), G.mul(inward, 0.55));
      if (!free(p, 1)) continue;
      lamps.push({ p, rot: Math.atan2(inward[0], -inward[1]) }); // brazo hacia la calle
      taken.push({ p, r: 1 });
    }
    if (e.plaza && map.plazaTrace) continue; // la vereda de la plaza ya trae sus árboles reales (calco)
    // sólo las calles relevadas con árboles (config.streetProps.treeStreets), cerca de la plaza
    const TS = SP.treeStreets, ts = TS ? TS[e.street] : null;
    if (!e.plaza && TS && (!ts || G.dist(G.lerp2(e.a, e.c, 0.5), plazaC) > (SP.treeStreetsRadius ?? 280))) continue;
    const spacing = ts?.spacing ?? (e.plaza ? SP.treeSpacingPlaza : SP.treeSpacing), sc = ts?.scale ?? SP.treeScale;
    for (let t = corner + spacing / 2; t < e.L - corner; t += spacing) {
      if (rand() > (e.plaza ? 0.95 : ts ? 0.97 : SP.treeChance)) continue;
      const p = G.add(G.add(e.a, G.mul(e.d, t + (rand() - 0.5) * (ts ? 0.8 : 2))), G.mul(inward, 0.95));
      if (!free(p, 1.6)) continue;
      // pit: giro del cantero cuadrado, alineado con el cordón
      trees.push({ x: p[0], y: y0, z: -p[1], kind: 'leafy', s: sc[0] + rand() * (sc[1] - sc[0]), sx: 0.85, rot: rand() * 6.28, tint: treeTint('leafy', rand, cfg), r: 1.6, pit: Math.atan2(e.d[1], e.d[0]) });
      taken.push({ p, r: 1.6 });
    }
  }

  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  const inst = (geo, mat, list, name) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { Q.setFromAxisAngle(UP, it.rot); M4.compose(V.set(it.p[0], y0, -it.p[1]), Q, ONE); im.setMatrixAt(i, M4); });
    im.name = name; im.castShadow = true; im.receiveShadow = true; group.add(im);
  };
  // poste de luz: columna gris + brazo + luminaria (mira hacia la calle = -z local)
  const grey = new THREE.MeshStandardMaterial({ color: 0x6f747a, metalness: 0.55, roughness: 0.45 });
  const head = new THREE.MeshStandardMaterial({ color: 0xf2efe6, emissive: 0xffe7b0, emissiveIntensity: SP.lampGlow, roughness: 0.3 });
  // columna cónica + pescante curvo (sale de la punta y se dobla hacia la calle) + luminaria tipo cobra
  const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 7.0, 0), new THREE.Vector3(0, 7.75, -0.25), new THREE.Vector3(0, 8.05, -0.95), new THREE.Vector3(0, 8.1, -1.75)]);
  const shell = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.24, 0.13, 0.5).translate(0, 8.04, -2.05);
  inst(mergeGeometries([
    new THREE.CylinderGeometry(0.065, 0.12, 7.1, 8).translate(0, 3.55, 0),
    new THREE.CylinderGeometry(0.16, 0.16, 0.5, 8).translate(0, 0.25, 0),          // base
    new THREE.TubeGeometry(arm, 12, 0.045, 6, false),
    shell,
  ]), grey, lamps, 'postes de luz');
  inst(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 10).scale(1, 1, 2.0).translate(0, 8.02, -2.05), head, lamps, 'luminarias');
  for (const l of lamps) colliders.push({ type: 'cyl', x: l.p[0], z: -l.p[1], r: 0.12, h: 7.5, y0 });

  // árboles sueltos (config.streetProps.extraTrees): sin cantero de vereda
  for (const t of SP.extraTrees || []) {
    trees.push({ x: t.at[0], y: y0, z: -t.at[1], kind: t.kind || 'leafy', s: t.s ?? 1, sx: t.kind === 'palm' ? 1 : 0.85, rot: rand() * 6.28, tint: treeTint(t.kind || 'leafy', rand, cfg), r: 1.6, pit: null });
  }
  // árboles de vereda + cantero
  if (trees.length) {
    group.userData.trees = trees;
    group.add(buildTrees(trees, cfg, makeTreeGeometries(13, cfg.runtime?.quality.treeDetail ?? 1)));
    const pits = trees.filter((t) => t.pit !== null).map((t) => ({ p: [t.x, -t.z], rot: t.pit ?? 0 }));
    inst(new THREE.BoxGeometry(1.1, 0.06, 1.1).translate(0, 0.02, 0), new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 1 }), pits, 'canteros vereda');
    for (const t of trees) colliders.push({ type: 'cyl', x: t.x, z: t.z, r: 0.3 * t.s, h: 4, y0 });
  }

  // parada de colectivo: techo, vidrio trasero, banco y cartel
  if (stops.length) {
    const frame = new THREE.MeshStandardMaterial({ color: 0x2f3b44, metalness: 0.5, roughness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fc0cc, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide });
    const sign = new THREE.MeshStandardMaterial({ color: SP.busStopColor, roughness: 0.5 });
    inst(mergeGeometries([
      new THREE.BoxGeometry(3.6, 0.12, 1.7).translate(0, 2.55, 0.1),
      ...[[-1.7, -0.6], [1.7, -0.6], [-1.7, 0.8], [1.7, 0.8]].map(([x, z]) => new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(x, 1.25, z)),
      new THREE.BoxGeometry(2.6, 0.06, 0.4).translate(0, 0.48, 0.55),
    ]), frame, stops, 'paradas estructura');
    inst(new THREE.BoxGeometry(3.4, 1.9, 0.03).translate(0, 1.35, 0.8), glass, stops, 'paradas vidrio');
    inst(mergeGeometries([new THREE.CylinderGeometry(0.04, 0.04, 2.8, 6).translate(2.2, 1.4, -0.7), new THREE.BoxGeometry(0.5, 0.6, 0.05).translate(2.2, 2.6, -0.7)]), sign, stops, 'paradas cartel');
    for (const s of stops) colliders.push({ type: 'box', x: s.p[0], z: -s.p[1], y: y0 + 1.3, hx: 1.8, hy: 1.3, hz: 0.15, rot: s.rot });
  }
  return group;
}
