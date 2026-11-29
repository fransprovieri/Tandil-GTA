// Fachadas "estilo San Andreas": cada edificio se arma con módulos repetibles del
// kit (public/kit/), sacados de fotos reales de Tandil: planta baja (local o casa),
// pisos (antiguo, departamentos, torre) y remate. Más detalles 3D baratos:
// cornisas, marquesinas, toldos, tanques de agua y antenas en los techos.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { MeshBuilder } from './geomutil.js';

export function createKitFacades(kit, cfg, layout) {
  const K = cfg.facades.kit, B = cfg.buildings;
  const gH = B.floorHeight + B.groundFloorExtra, fH = B.floorHeight;
  const S = kit.size;
  const byKind = {};
  for (const m of kit.modules) (byKind[m.kind] ||= []).push(m);
  const kitMB = new MeshBuilder(true), lisoMB = new MeshBuilder(true), det = new MeshBuilder(true);
  const tanks = [], antennas = [];
  const P = (p, y) => [p[0], y, -p[1]];
  const white = new THREE.Color(1, 1, 1);

  // calles: línea de edificación de cada manzana con su nombre
  const fronts = [];
  for (const b of layout.blocks) {
    const n = b.lot.length;
    for (let i = 0; i < n; i++) if (!b.isZone[i]) fronts.push({ a: b.lot[i], c: b.lot[(i + 1) % n], street: b.names[i] });
  }
  const plaza = layout.plazaBlock;
  function streetInfo(b) {
    const c = G.centroid(b.poly);
    let best = 1e9, street = '';
    for (const f of fronts) { const d = G.distToSeg(c, f.a, f.c); if (d < best) { best = d; street = f.street; } }
    return { street, facesPlaza: plaza ? G.distToPoly(c, plaza.curb) < K.plazaDistance : false };
  }

  // módulo del tipo pedido cuyo color se parece más al de la pared real
  function pick(kind, color, r) {
    const list = byKind[kind];
    if (!list?.length) return null;
    const c = [color.r * 255, color.g * 255, color.b * 255];
    const scored = list.map((m) => [Math.hypot(m.color[0] - c[0], m.color[1] - c[1], m.color[2] - c[2]), m]).sort((x, y) => x[0] - y[0]);
    const k = Math.min(scored.length, K.colorMatchTop);
    return scored[Math.floor(r() * k)][1];
  }
  const uv = (m, f0, f1, u0 = 0, u1 = 1) => {
    const x0 = (m.x + m.w * u0) / S, x1 = (m.x + m.w * u1) / S;
    const vb = 1 - (m.y + m.h) / S, vt = 1 - m.y / S;
    const v0 = vb + (vt - vb) * f0, v1 = vb + (vt - vb) * f1;
    return [[x0, v0], [x1, v0], [x1, v1], [x0, v1]];
  };
  // banda de fachada entre y0 e y1 repitiendo el módulo m a lo ancho.
  // Si se pasa una lista (alts), cada repetición usa un módulo distinto (varios locales seguidos).
  function band(a, c, nrm, y0, y1, m, f1, tint, alts = null) {
    const L = G.dist(a, c), n = Math.max(1, Math.round(L / m.wm));
    let p0 = a;
    let acc = 0;
    const mods = Array.from({ length: n }, (_, i) => (alts && n > 1 ? alts[i % alts.length] : m));
    const total = mods.reduce((s, q) => s + q.wm, 0);
    for (const q of mods) {
      acc += q.wm;
      const p1 = G.lerp2(a, c, acc / total);
      kitMB.quad(P(p0, y0), P(p1, y0), P(p1, y1), P(p0, y1), nrm, uv(q, 0, f1), tint);
      p0 = p1;
    }
  }
  function pickMany(kind, color, r, k) {
    const out = [];
    for (let i = 0; i < k * 3 && out.length < k; i++) { const m = pick(kind, color, r); if (m && !out.includes(m)) out.push(m); }
    return out;
  }
  function lisoQuad(a, c, nrm, y0, y1, col) {
    const L = G.dist(a, c), w = kit.liso?.wm || 4, h = kit.liso?.hm || 4;
    lisoMB.quad(P(a, y0), P(c, y0), P(c, y1), P(a, y1), nrm, [[0, y0 / h], [L / w, y0 / h], [L / w, y1 / h], [0, y1 / h]], col);
  }
  // caja sobresaliente a lo largo de una pared (cornisa, marquesina)
  function ledge(a, c, out, y0, y1, depth, col) {
    const o = [out[0] * depth, out[1] * depth];
    const A = P(a, 0), C = P(c, 0);
    const a2 = G.add(a, o), c2 = G.add(c, o);
    const n3 = [out[0], 0, -out[1]];
    det.quad(P(a2, y0), P(c2, y0), P(c2, y1), P(a2, y1), n3, [[0, 0], [1, 0], [1, 1], [0, 1]], col);           // frente
    det.quad(P(a, y1), P(a2, y1), P(c2, y1), P(c, y1), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);      // arriba
    det.quad(P(a, y0), P(c, y0), P(c2, y0), P(a2, y0), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col.clone().multiplyScalar(0.7)); // abajo
    void A; void C;
  }

  // arma un edificio completo. wallCol: color de pared (de la foto real si hay)
  function building(b, poly, H, wallCol, sideCol, isFront, r) {
    const info = streetInfo(b);
    const shopP = info.facesPlaza ? K.shopChancePlaza : K.commercialStreets.includes(info.street) ? K.shopChanceCommercial : K.shopChance;
    const isShop = r() < shopP;
    const levels = Math.round((H - gH) / fH) + 1;
    const upperKind = levels >= K.towerFrom ? 'torre' : levels >= 3 ? (r() < 0.6 ? 'depto' : 'antiguo') : (r() < 0.65 ? 'antiguo' : 'depto');
    const gm = pick(isShop ? 'local' : 'casa', wallCol, r) || pick('casa', wallCol, r);
    const groundAlts = [gm, ...pickMany(isShop ? 'local' : 'casa', wallCol, r, 3).filter((m) => m !== gm)];
    const um = pick(upperKind, wallCol, r) || pick('depto', wallCol, r) || pick('antiguo', wallCol, r);
    const hasParapet = levels <= 4 && r() < K.parapetChance;
    const pm = hasParapet ? pick('remate', wallCol, r) : null;
    const pH = pm ? K.parapetHeight : 0;
    const tint = white.clone().multiplyScalar(0.94 + r() * 0.1);
    const ledgeCol = wallCol.clone().lerp(white, 0.35);
    const awning = isShop && r() < K.awningChance ? new THREE.Color(K.awningColors[Math.floor(r() * K.awningColors.length)]) : null;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c);
      if (L < 0.05) continue;
      const d = G.norm(G.sub(c, a)), out = [d[1], -d[0]], nrm = [d[1], 0, d[0]];
      if (!isFront(i, a, c)) { lisoQuad(a, c, nrm, 0, H + pH, sideCol); continue; }
      // planta baja
      const gTop = Math.min(gH, H);
      if (gm) band(a, c, nrm, 0, gTop, gm, gTop / gH, tint, groundAlts);
      // pisos
      if (um) for (let y = gH; y < H - 0.05; y += fH) { const y1 = Math.min(H, y + fH); band(a, c, nrm, y, y1, um, (y1 - y) / fH, tint); }
      // remate / pretil
      if (pm) band(a, c, nrm, H, H + pH, pm, 1, tint);
      // cornisa arriba y marquesina sobre la planta baja
      if (L > 2) {
        ledge(a, c, out, H + pH - 0.22, H + pH, K.corniceDepth, ledgeCol);
        if (H > gH + 0.5 && r() < K.marqueeChance) ledge(a, c, out, gH - 0.05, gH + 0.12, 0.45, ledgeCol.clone().multiplyScalar(0.85));
      }
      // toldo inclinado sobre locales
      if (awning && L > 3) {
        const m = Math.min(0.4, L * 0.1), p0 = G.add(a, G.mul(d, m)), p1 = G.sub(c, G.mul(d, m));
        const o = G.mul(out, K.awningDepth), y0 = gH - 0.35, y1 = gH - 1.05;
        const n3 = [out[0] * 0.6, 0.8, -out[1] * 0.6];
        det.quad(P(p0, y0), P(G.add(p0, o), y1), P(G.add(p1, o), y1), P(p1, y0), n3, [[0, 0], [1, 0], [1, 1], [0, 1]], awning);
        det.quad(P(G.add(p0, o), y1), P(G.add(p0, o), y1 - 0.3), P(G.add(p1, o), y1 - 0.3), P(G.add(p1, o), y1), [out[0], 0, -out[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], awning.clone().multiplyScalar(0.85));
      }
    }
    // techo: tanques de agua y antenas
    const area = Math.abs(G.signedArea(poly));
    if (area > 25 && r() < K.tankChance) {
      const cc = G.centroid(poly);
      const q = [cc[0] + (r() - 0.5) * 2, cc[1] + (r() - 0.5) * 2];
      if (G.pointInPoly(q, poly)) tanks.push({ x: q[0], y: H, z: -q[1], black: r() < 0.6, s: 0.8 + r() * 0.5 });
    }
    if (area > 25 && r() < K.antennaChance) {
      const cc = G.centroid(poly);
      const q = [cc[0] + (r() - 0.5) * 3, cc[1] + (r() - 0.5) * 3];
      if (G.pointInPoly(q, poly)) antennas.push({ x: q[0], y: H, z: -q[1], h: 2 + r() * 3 });
    }
  }

  function build(renderer) {
    const group = [];
    const loader = new THREE.TextureLoader();
    const t = loader.load('kit/kit.jpg');
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const kitMesh = new THREE.Mesh(kitMB.build(), new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    kitMesh.name = 'fachadas kit';
    group.push(kitMesh);
    const lt = loader.load('kit/liso.jpg');
    lt.colorSpace = THREE.SRGBColorSpace; lt.wrapS = lt.wrapT = THREE.RepeatWrapping;
    const lisoMesh = new THREE.Mesh(lisoMB.build(), new THREE.MeshStandardMaterial({ map: lt, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, color: 0xd8d8d8 }));
    lisoMesh.name = 'medianeras';
    group.push(lisoMesh);
    const detMesh = new THREE.Mesh(det.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    detMesh.name = 'detalles';
    group.push(detMesh);
    // tanques (Rotoplas negros o de fibra gris) sobre patas
    if (tanks.length) {
      const g = new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12).translate(0, 1.15, 0);
      const legs = new THREE.CylinderGeometry(0.45, 0.45, 0.6, 6, 1, true).translate(0, 0.3, 0);
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.6 }), tanks.length);
      const il = new THREE.InstancedMesh(legs, new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.9, side: THREE.DoubleSide }), tanks.length);
      const M = new THREE.Matrix4(), col = new THREE.Color();
      tanks.forEach((k, i) => {
        M.makeScale(k.s, k.s, k.s).setPosition(k.x, k.y, k.z);
        im.setMatrixAt(i, M); il.setMatrixAt(i, M);
        im.setColorAt(i, col.setHex(k.black ? 0x1f2124 : 0xb9b6ad));
      });
      im.name = 'tanques'; il.name = 'tanques patas';
      group.push(im, il);
    }
    if (antennas.length) {
      const g = new THREE.CylinderGeometry(0.03, 0.03, 1, 4).translate(0, 0.5, 0);
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.6, roughness: 0.4 }), antennas.length);
      const M = new THREE.Matrix4();
      antennas.forEach((k, i) => { M.makeScale(1, k.h, 1).setPosition(k.x, k.y, k.z); im.setMatrixAt(i, M); });
      im.name = 'antenas';
      group.push(im);
    }
    for (const m of group) { m.castShadow = true; m.receiveShadow = true; }
    return group;
  }
  return { building, build };
}
