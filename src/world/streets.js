import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { flatPoly, slab, merge, MeshBuilder } from './geomutil.js';
import { roadWidthOf } from './layout.js';

export function buildStreets(map, layout, cfg, mats) {
  const S = cfg.streets, M = S.markings;
  const group = new THREE.Group();
  group.name = 'calles';

  // --- calzada: todo el piso de la zona es asfalto ---
  const zoneBig = G.offsetPolygon(G.ensureCCW(map.zone), [-30, -30, -30, -30]);
  const road = new THREE.Mesh(flatPoly(zoneBig, 0), mats.asphalt);
  road.receiveShadow = true;
  group.add(road);
  // suelo lejano para que no se vea el vacío
  const far = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: 0x8a8273, roughness: 1 }));
  far.receiveShadow = true;
  group.add(far);

  // adoquines opcionales según OSM
  if (S.surface === 'osm') {
    const mb = new MeshBuilder();
    for (const st of map.streets) {
      if (!['cobblestone', 'sett', 'unhewn_cobblestone'].includes(st.surface)) continue;
      const { L, R } = G.stripEdges(st.pts, roadWidthOf(cfg, st.name));
      for (let i = 0; i + 1 < st.pts.length; i++) mb.flatQuad([R[i], R[i + 1], L[i + 1], L[i]], 0.004);
    }
    const m = new THREE.Mesh(mb.build(), mats.cobble);
    m.receiveShadow = true;
    group.add(m);
  }

  // --- veredas elevadas con cordón ---
  const tops = [], sides = [];
  for (const b of layout.blocks) {
    const holes = b.kind === 'plaza' ? [b.lot] : [];
    const s = slab(b.curbCut || b.curb, S.curbHeight, holes);
    tops.push(s.top); sides.push(s.sides);
  }
  // las vainillas siguen la grilla de las calles (todas las cuadras tienen el mismo ángulo)
  const ga = map.gridAngle || 0; // radianes
  for (const t of [mats.sidewalk.map, mats.sidewalk.normalMap, mats.sidewalk.roughnessMap]) if (t) t.rotation = ga;
  // cordón de granito: la cara vertical y una faja arriba sobre el borde (también en la plaza)
  const granite = mats.concrete.clone(); granite.color.set(S.curbColor ?? 0x74777c);
  const top = new THREE.Mesh(merge(tops), mats.sidewalk);
  const side = new THREE.Mesh(merge(sides), granite);
  top.receiveShadow = side.receiveShadow = true;
  group.add(top, side);
  const cw = S.curbWidth ?? 0.15, bb = new MeshBuilder();
  for (const b of layout.blocks) {
    const c = b.curbCut || b.curb, o = G.offsetPolygon(c, c.map(() => cw));
    for (let i = 0; i < c.length; i++) { const j = (i + 1) % c.length; bb.flatQuad([c[i], c[j], o[j], o[i]], S.curbHeight + 0.006); }
  }
  const graniteTop = granite.clone(); graniteTop.polygonOffset = true; graniteTop.polygonOffsetFactor = -8; graniteTop.polygonOffsetUnits = -32;
  const band = new THREE.Mesh(bb.build(), graniteTop);
  band.receiveShadow = true; band.name = 'cordones'; group.add(band);

  // rampas con vainillas amarillas en cada punta de senda peatonal
  const ramps = layout.blocks.flatMap((b) => b.ramps || []);
  if (ramps.length) {
    const yellow = mats.sidewalk.clone(); yellow.color.set(S.ramps.color ?? 0xe0b54a);
    const rc = new THREE.Mesh(rampGeometry(ramps, S.curbHeight, 'center'), yellow);
    const rf = new THREE.Mesh(rampGeometry(ramps, S.curbHeight, 'flare'), granite);
    rc.receiveShadow = rf.receiveShadow = true; rc.name = 'rampas'; rf.name = 'rampas alas';
    group.add(rc, rf);
  }

  // líneas de vainillas rojas paralelas al cordón (siguen también la curva de la esquina)
  // (por tramos: se corta donde hay una rampa)
  const sb = new MeshBuilder();
  const rw = S.ramps?.width ?? 1.3, rf = S.ramps?.flare ?? 0.5;
  for (const b of layout.blocks) {
    if (b.kind === 'plaza') continue;
    const rc = (b.ramps || []).map((r) => G.lerp2(r.Bs, r.Cs, 0.5));
    for (const s of S.sidewalkStripes || []) {
      const base = s.fromLot ? b.lot : b.curb, sg = s.fromLot ? -1 : 1;
      const o1 = G.offsetPolygon(base, base.map(() => sg * s.offset)), o2 = G.offsetPolygon(base, base.map(() => sg * (s.offset + s.width)));
      for (let i = 0; i < base.length; i++) {
        const j = (i + 1) % base.length, mid = G.lerp2(base[i], base[j], 0.5);
        if (!s.fromLot && rc.some((c) => G.dist(c, mid) < rw / 2 + rf + 0.5)) continue;
        sb.flatQuad(sg > 0 ? [o1[i], o1[j], o2[j], o2[i]] : [o2[i], o2[j], o1[j], o1[i]], S.curbHeight + 0.003);
      }
    }
  }
  const sgeo = sb.build();
  if (sgeo.attributes.position?.count) {
    const red = mats.sidewalk.clone();
    red.color.set(S.stripeColor); red.polygonOffset = true; red.polygonOffsetFactor = -2; red.polygonOffsetUnits = -8;
    const m = new THREE.Mesh(sgeo, red);
    m.receiveShadow = true; m.name = 'líneas rojas'; group.add(m);
  }

  // relleno del interior de las manzanas (patios), a nivel vereda
  const inner = [];
  for (const b of layout.blocks) if (b.kind !== 'plaza') inner.push(flatPoly(b.lot, S.curbHeight + 0.002));
  const innerMesh = new THREE.Mesh(merge(inner), mats.concrete);
  innerMesh.receiveShadow = true;
  group.add(innerMesh);

  // --- pintura ---
  if (M.enabled) group.add(buildMarkings(map, cfg, mats));
  return group;
}

// Rampas: superficie inclinada (centro) y alas laterales, desde la calzada (yr) hasta la vereda (h)
export function rampGeometry(ramps, h, part = 'center', yr = 0.015) {
  const pos = [];
  const tri = (a, b, c) => {
    const cr = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    for (const q of cr < 0 ? [a, b, c] : [a, c, b]) pos.push(q[0], q[1], q[2]); // normal hacia arriba
  };
  const V = (p, y) => [p[0], y, -p[1]];
  for (const r of ramps) {
    if (part === 'center') { tri(V(r.Bs, yr), V(r.Cs, yr), V(r.C, h)); tri(V(r.Bs, yr), V(r.C, h), V(r.B, h)); }
    else { tri(V(r.A, h), V(r.Bs, yr), V(r.B, h)); tri(V(r.Cs, yr), V(r.Dd, h), V(r.C, h)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = pos.length / 3, uv = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) { uv[k * 2] = pos[k * 3]; uv[k * 2 + 1] = -pos[k * 3 + 2]; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function buildMarkings(map, cfg, mats) {
  const S = cfg.streets, M = S.markings;
  const mb = new MeshBuilder();
  const y = 0.012;
  // rectángulo orientado: a lo largo [d0,d1], lateral [o0,o1]
  const rect = (pts, d0, d1, o0, o1) => {
    const a = G.sampleAt(pts, d0), b = G.sampleAt(pts, d1);
    const n = G.left(G.norm(G.sub(b.p, a.p)));
    mb.flatQuad([G.add(a.p, G.mul(n, o0)), G.add(b.p, G.mul(n, o0)), G.add(b.p, G.mul(n, o1)), G.add(a.p, G.mul(n, o1))], y);
  };
  for (const st of map.streets) {
    const pts = st.pts, L = G.polyLength(pts), w = roadWidthOf(cfg, st.name);
    if (L < 8) continue;
    const crossHalf = S.roadWidth / 2;
    const cwStart = crossHalf + 0.8, cwEnd = cwStart + M.crosswalkDepth;
    const startTrim = st.aJunction ? cwEnd + 1.5 : 0;
    const endTrim = st.bJunction ? cwEnd + 1.5 : 0;
    // sendas peatonales
    if (M.crosswalks) {
      const stripes = (d0, d1) => {
        for (let o = -w / 2 + 0.6; o + M.stripeWidth <= w / 2 - 0.5; o += M.stripeWidth + M.stripeGap) rect(pts, d0, d1, o, o + M.stripeWidth);
      };
      if (st.aJunction && L > cwEnd * 2) stripes(cwStart, cwEnd);
      if (st.bJunction && L > cwEnd * 2) stripes(L - cwEnd, L - cwStart);
    }
    // línea central discontinua
    if (M.centerDash) {
      for (let d = startTrim; d + M.dashLength < L - endTrim; d += M.dashLength + M.dashGap) {
        rect(pts, d, d + M.dashLength, -M.lineWidth / 2, M.lineWidth / 2);
      }
    }
  }
  const mesh = new THREE.Mesh(mb.build(), mats.paint);
  mesh.receiveShadow = true;
  mesh.name = 'pintura';
  return mesh;
}
