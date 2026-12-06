// Dique del Fuerte (data/mapa/ajustes_ciudad.json "lago.dique" -> public/data/ciudad/red.json "lago"):
// muro de hormigón gris a lo largo de la línea de la cresta. Del lado del lago, pared recta con pretil; arriba, la
// pasarela con baranda de caños y faroles de globo; del lado de afuera, ménsulas bajo la cresta y la cara que baja
// curva, con contrafuertes, hasta el pie (el terreno de ese lado ya viene bajado: tools/mapa/ciudad_terreno.py).
// Se puede caminar por arriba (rampas en las puntas si el terreno queda más bajo).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../../lib/geo.js';

const ANCHO = 4.3;   // m de pasarela

export function crearDique(data, suelo, mats, phys, scene) {
  const dq = data.red.lago?.dique; if (!dq) return { evitar: () => false };
  const P = data.red.paso, { altura, meta } = suelo;
  const pts = dq.pts.map(([x, z]) => [x * P, z * P]);
  // el lago: el espejo cuyo borde pasa más cerca de la cresta; aguas abajo = el lado contrario
  const lago = meta.agua.reduce((b, a) => (a.pts.length > b.pts.length ? a : b));
  const nivel = lago.nivel + 0.4, yc = nivel + (dq.sobre_agua ?? 2.6), pie = yc - (dq.alto ?? 16) - 2;
  const lc = lago.pts.reduce((s, p) => [s[0] + p[0] / lago.pts.length, s[1] + p[1] / lago.pts.length], [0, 0]);
  const m0 = G.lerp2(pts[0], pts[pts.length - 1], 0.5), dm = G.norm(G.sub(pts[pts.length - 1], pts[0]));
  const lm = G.left(dm), signo = lm[0] * (lc[0] - m0[0]) + lm[1] * (lc[1] - m0[1]) > 0 ? -1 : 1;
  // estaciones cada 2 m con su normal hacia aguas abajo (promediada en los quiebres)
  const est = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = G.dist(a, b), d = G.norm(G.sub(b, a)), n = G.mul(G.left(d), signo), k = Math.ceil(L / 2);
    for (let j = i ? 1 : 0; j <= k; j++) est.push({ p: G.lerp2(a, b, j / k), d, n });
  }
  for (let i = 1; i + 1 < est.length; i++) if (est[i].d !== est[i + 1].d) est[i].n = G.norm(G.add(est[i].n, est[i + 1].n));
  let s = 0; est.forEach((e, i) => { if (i) s += G.dist(e.p, est[i - 1].p); e.s = s; });
  const Ltot = s;

  // perfil (o = m hacia aguas abajo desde la cara del lago, y = altura)
  const Hf = yc - 0.5 - pie, perfil = [[-0.3, nivel - 8], [-0.3, yc + 1.05], [0.15, yc + 1.05], [0.15, yc], [ANCHO, yc], [ANCHO, yc + 0.25], [ANCHO + 0.4, yc + 0.25], [ANCHO + 0.4, yc - 0.5]];
  const cara = [];
  for (let u = 0; u <= 1.0001; u += 0.08) cara.push([ANCHO + 0.9 + 0.72 * Hf * Math.pow(u, 1.6), yc - 0.5 - Hf * u]);
  perfil.push(...cara);
  const a3 = (e, o, y) => [e.p[0] + e.n[0] * o, y, -(e.p[1] + e.n[1] * o)];
  const pos = [], uv = [];
  const largo = []; let acc = 0; perfil.forEach((q, i) => { if (i) acc += Math.hypot(q[0] - perfil[i - 1][0], q[1] - perfil[i - 1][1]); largo.push(acc); });
  for (let i = 0; i + 1 < est.length; i++) {
    const e0 = est[i], e1 = est[i + 1];
    for (let j = 0; j + 1 < perfil.length; j++) {
      const q = [a3(e0, ...perfil[j]), a3(e0, ...perfil[j + 1]), a3(e1, ...perfil[j + 1]), a3(e1, ...perfil[j])];
      const t = [[e0.s / 4, largo[j] / 4], [e0.s / 4, largo[j + 1] / 4], [e1.s / 4, largo[j + 1] / 4], [e1.s / 4, largo[j] / 4]];
      for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); uv.push(...t[k]); }
    }
  }
  // tapas de las puntas
  for (const e of [est[0], est[est.length - 1]]) {
    const c = a3(e, ANCHO, nivel - 8);
    for (let j = 0; j + 1 < perfil.length; j++) { pos.push(...c, ...a3(e, ...perfil[j]), ...a3(e, ...perfil[j + 1])); uv.push(0, 0, 0, 1, 1, 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  const horm = mats.concrete.clone(); horm.color = new THREE.Color(0xcfc9bd); horm.side = THREE.DoubleSide;
  const g = new THREE.Group(); g.name = 'dique';
  const mm = new THREE.Mesh(geo, horm); mm.castShadow = mm.receiveShadow = true; mm.name = 'dique muro'; g.add(mm);
  phys.addTrimesh(geo);

  // contrafuertes (cada 12 m sobre la cara) y ménsulas bajo la cresta (cada 3,2 m)
  const extra = [], basis = new THREE.Matrix4();
  const en = (sx) => { let i = 0; while (i + 2 < est.length && est[i + 1].s < sx) i++; const e0 = est[i], e1 = est[i + 1], t = (sx - e0.s) / (e1.s - e0.s || 1); return { p: G.lerp2(e0.p, e1.p, t), n: e0.n, d: e0.d }; };
  const sh = new THREE.Shape(); sh.moveTo(cara[0][0] - 0.2, cara[0][1]);
  for (const [o, y] of cara) sh.lineTo(o + 0.9, y);
  for (const [o, y] of cara.slice().reverse()) sh.lineTo(o - 0.2, y);
  const rib = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: false }); rib.translate(0, 0, -0.55);
  const men = new THREE.BoxGeometry(1.2, 1.3, 0.7); men.translate(ANCHO + 0.9, yc - 0.9, 0);
  const pone = (geom, e) => {
    const X = new THREE.Vector3(e.n[0], 0, -e.n[1]), Z = new THREE.Vector3(e.d[0], 0, -e.d[1]), Y = new THREE.Vector3(0, 1, 0);
    basis.makeBasis(X, Y, Z).setPosition(e.p[0], 0, -e.p[1]);
    return geom.clone().applyMatrix4(basis);
  };
  for (let sx = 8; sx < Ltot - 6; sx += 12) extra.push(pone(rib, en(sx)));
  for (let sx = 2; sx < Ltot - 1; sx += 3.2) extra.push(pone(men, en(sx)).toNonIndexed());
  const em = new THREE.Mesh(mergeGeometries(extra.map((x) => (x.index ? x.toNonIndexed() : x))), horm); em.castShadow = em.receiveShadow = true; em.name = 'dique contrafuertes'; g.add(em);

  // baranda (aguas abajo): postes cada 2,5 m y dos caños; faroles de globo del lado del lago cada 24 m
  const hierro = [], globos = [];
  for (let sx = 0; sx <= Ltot; sx += 2.5) { const e = en(Math.min(sx, Ltot - 0.01)), q = G.add(e.p, G.mul(e.n, ANCHO + 0.2)); hierro.push(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5).translate(q[0], yc + 0.75, -q[1])); }
  for (let i = 0; i + 1 < pts.length; i++) {
    const e0 = { p: pts[i], n: G.mul(G.left(G.norm(G.sub(pts[i + 1], pts[i]))), signo) };
    const a = G.add(pts[i], G.mul(e0.n, ANCHO + 0.2)), b = G.add(pts[i + 1], G.mul(e0.n, ANCHO + 0.2)), L = G.dist(a, b), c = G.lerp2(a, b, 0.5), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const h of [0.7, 1.22]) { const cg = new THREE.CylinderGeometry(0.035, 0.035, L, 5); cg.rotateZ(Math.PI / 2); cg.rotateY(ang); cg.translate(c[0], yc + h, -c[1]); hierro.push(cg); }
  }
  for (let sx = 6; sx < Ltot; sx += 24) {
    const e = en(sx), q = G.add(e.p, G.mul(e.n, 0.0));
    hierro.push(new THREE.CylinderGeometry(0.07, 0.1, 5.5, 6).translate(q[0], yc + 1.05 + 2.75, -q[1]));
    globos.push(new THREE.SphereGeometry(0.38, 10, 8).translate(q[0], yc + 1.05 + 5.8, -q[1]));
  }
  const hm = new THREE.Mesh(mergeGeometries(hierro.map((x) => x.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x6d6f72, metalness: 0.5, roughness: 0.5 }));
  hm.castShadow = true; hm.name = 'dique baranda'; g.add(hm);
  g.add(new THREE.Mesh(mergeGeometries(globos), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9a9a8a, roughness: 0.3 })));

  // rampas en las puntas si el terreno queda más bajo que la pasarela
  const rampas = [];
  for (const [e, dir] of [[est[0], G.mul(est[0].d, -1)], [est[est.length - 1], est[est.length - 1].d]]) {
    const L = 16, o0 = 0.15, o1 = ANCHO, f = G.add(e.p, G.mul(dir, L)), yf = altura(...G.add(f, G.mul(e.n, ANCHO / 2)));
    if (yf > yc - 0.3) continue;
    const q = [[...G.add(e.p, G.mul(e.n, o0)), yc], [...G.add(e.p, G.mul(e.n, o1)), yc], [...G.add(f, G.mul(e.n, o1)), yf], [...G.add(f, G.mul(e.n, o0)), yf]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const [x, z, y] = q[k]; rampas.push(x, y + 0.02, -z); }
    for (const k of [0, 3, 2, 0, 2, 1]) { const [x, z, y] = q[k]; rampas.push(x, y - 0.5, -z); }
  }
  if (rampas.length) {
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rampas, 3)); rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, horm); rm.receiveShadow = true; rm.name = 'dique rampas'; g.add(rm); phys.addTrimesh(rg);
  }
  const extras = parqueDelDique(data.red.lago, P, suelo, g, phys, pts);
  scene.add(g);
  const evitar = (x, z) => pts.some((a, i) => i + 1 < pts.length && G.distToSeg([x, z], a, pts[i + 1]) < 0.72 * Hf + 12) || extras.some(([c, r]) => G.dist([x, z], c) < r);
  return { grupo: g, evitar, largo: Ltot, cresta: yc };
}

// Al pie del dique (ajustes "lago"): la cañería (muro de salida del estanque, de ladrillo revocado naranja, con su
// boca, aleros a los costados y la baranda de postes verdes y travesaños naranjas encima) y la chimenea del Molino de
// Fugl (ladrillo, sobre su pedestal blanco con moldura verde, en una explanada de piedra). Devuelve [centro, radio]
// de lo que ocupa (para no poner árboles encima).
function parqueDelDique(lago, P, suelo, g, phys, crest) {
  const { altura, meta } = suelo, ocupa = [];
  const caja = (w, h, d, x, y, z, rot) => { const b = new THREE.BoxGeometry(w, h, d); b.rotateY(rot); b.translate(x, y, -z); return b.toNonIndexed(); };
  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...extra });
  const malla = (list, m, nombre) => { const x = new THREE.Mesh(mergeGeometries(list), m); x.castShadow = x.receiveShadow = true; x.name = nombre; g.add(x); };
  if (lago.caneria) {
    // muro de salida del arroyo bajo el camino: en `pos`, con la boca mirando a `mira` (hacia el estanque)
    const C = [lago.caneria.pos[0] * P, lago.caneria.pos[1] * P], Mi = [lago.caneria.mira[0] * P, lago.caneria.mira[1] * P];
    const v = G.norm(G.sub(Mi, C)), u = G.left(v);
    const est = meta.agua.filter((a) => a.pts.length < 60).map((a) => ({ a, d: Math.min(...a.pts.map((p) => G.dist(p, C))) })).sort((p, q) => p.d - q.d)[0];
    const rot = Math.atan2(u[1], u[0]), nivel = est ? est.a.nivel : altura(...C) - 1.5, tope = Math.max(altura(...C) + 0.5, nivel + 2.6);
    const base = nivel - 1.2, H = tope - base, L = 8, hueco = 2.8, alto = 1.9;
    const at = (s, o) => G.add(G.add(C, G.mul(u, s)), G.mul(v, o));
    const ladr = [];
    const lado = (L - hueco) / 2;
    for (const s of [-1, 1]) { const p = at(s * (hueco / 2 + lado / 2), 0); ladr.push(caja(lado, H, 0.5, p[0], base + H / 2, p[1], rot)); }
    const yb = nivel - 0.4 + alto, p0 = at(0, 0); ladr.push(caja(hueco, tope - yb, 0.5, p0[0], (tope + yb) / 2, p0[1], rot));
    // aleros: muros en diagonal hacia el estanque, con la parte de arriba en bajada
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(0, base), new THREE.Vector2(4.2, base), new THREE.Vector2(4.2, nivel + 0.6), new THREE.Vector2(0, tope)]);
      const w = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false }); w.translate(0, 0, -0.225);
      const dir = G.norm(G.add(G.mul(v, 0.8), G.mul(u, s * 0.6))), q = at(s * L / 2, 0);
      const X = new THREE.Vector3(dir[0], 0, -dir[1]), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3().crossVectors(X, Y);
      w.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(q[0], 0, -q[1]));
      ladr.push(w.toNonIndexed());
    }
    malla(ladr, mat(0xc0694c), 'cañería');
    // boca oscura y el agua que sale con espuma
    const bo = at(0, -0.6);
    malla([caja(hueco - 0.1, alto, 2.4, bo[0], nivel - 0.4 + alto / 2, bo[1], rot)], mat(0x1d1a18), 'cañería boca');
    const es = at(0, 1.2);
    const esp = new THREE.Mesh(caja(hueco + 0.6, 0.12, 2.4, es[0], nivel + 0.05, es[1], rot), mat(0xe8eef0, { transparent: true, opacity: 0.75 })); esp.name = 'espuma'; g.add(esp);
    // baranda encima (postes verdes, travesaños naranjas), corrida a los dos lados
    const post = [], trav = [];
    for (let s = -L / 2; s <= L / 2 + 0.01; s += L / 4) { const p = at(s, -0.6); post.push(caja(0.2, 1.3, 0.2, p[0], tope + 0.65, p[1], rot)); }
    for (const h of [0.55, 1.05]) { const p = at(0, -0.6); trav.push(caja(L + 0.3, 0.18, 0.06, p[0], tope + h, p[1], rot)); }
    malla(post, mat(0x4f6e4a), 'baranda postes'); malla(trav, mat(0xc0694c), 'baranda travesaños');
    phys.addBox(C[0], (base + tope) / 2, -C[1], L / 2, H / 2, 0.3, rot);
    ocupa.push([C, 10]);
  }
  if (lago.molino) {
    const M = [lago.molino[0] * P, lago.molino[1] * P], y0 = altura(...M);
    // explanada de piedra y pircas bajas a dos lados
    const plaza = new THREE.CylinderGeometry(7.5, 7.8, 0.4, 24); plaza.translate(M[0], y0 - 0.12, -M[1]);
    malla([plaza.toNonIndexed()], mat(0x9d968a), 'molino explanada');
    malla([caja(9, 0.9, 0.6, M[0], y0 + 0.45, M[1] - 5.5, 0), caja(0.6, 0.9, 7, M[0] - 5.5, y0 + 0.45, M[1] - 2, 0)], mat(0x7f776c, { flatShading: true }), 'molino pirca');
    // pedestal blanco con moldura verde
    malla([caja(3.4, 2.8, 3.4, M[0], y0 + 1.4, M[1], 0), caja(3.7, 0.25, 3.7, M[0], y0 + 0.12, M[1], 0)], mat(0xebe8df), 'molino pedestal');
    malla([caja(3.8, 0.35, 3.8, M[0], y0 + 2.95, M[1], 0)], mat(0x5d7f5e), 'molino moldura');
    // chimenea: fuste cónico de ladrillo con franjas claras y remate ensanchado
    const H = 24, y1 = y0 + 3.1;
    const fuste = new THREE.CylinderGeometry(0.78, 1.15, H, 18, 1, true); fuste.translate(M[0], y1 + H / 2, -M[1]);
    const franjas = [];
    for (let k = 1; k < 7; k++) { const t = k / 7.5, r = 1.15 + (0.78 - 1.15) * t + 0.02; franjas.push(new THREE.CylinderGeometry(r, r, 0.14, 18, 1, true).translate(M[0], y1 + H * t, -M[1]).toNonIndexed()); }
    const remate = [new THREE.CylinderGeometry(1.05, 0.82, 0.9, 18).translate(M[0], y1 + H + 0.3, -M[1]).toNonIndexed(), new THREE.CylinderGeometry(0.95, 1.05, 0.4, 18).translate(M[0], y1 + H + 0.95, -M[1]).toNonIndexed()];
    malla([fuste.toNonIndexed()], mat(0xa35a40, { side: THREE.DoubleSide }), 'molino chimenea');
    malla(franjas, mat(0xd8cdbb), 'molino franjas');
    malla(remate, mat(0x8e4c36), 'molino remate');
    phys.addBox(M[0], y0 + 1.5, -M[1], 1.7, 1.5, 1.7, 0);
    phys.addCylinder(M[0], -M[1], 1.05, H + 1, y1);
    ocupa.push([M, 11]);
  }
  for (const py of lago.playones ?? []) {   // playones de ripio (el terreno ya viene plano: ciudad_terreno.py)
    const pts = py.pts.map(([x, z]) => [x * P, z * P]);
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
    const out = [];
    const parte = (a, b, c, n) => {   // triángulos de a lo sumo 4 m, para que sigan el piso
      const ab = G.dist(a, b), bc = G.dist(b, c), ca = G.dist(c, a), mx = Math.max(ab, bc, ca);
      if (mx <= 4 || n > 9) { for (const [x, z] of [a, b, c]) out.push(x, altura(x, z) + 0.12, -z); return; }
      if (mx === ab) { const p = G.lerp2(a, b, 0.5); parte(a, p, c, n + 1); parte(p, b, c, n + 1); }
      else if (mx === bc) { const p = G.lerp2(b, c, 0.5); parte(a, b, p, n + 1); parte(a, p, c, n + 1); }
      else { const p = G.lerp2(c, a, 0.5); parte(a, b, p, n + 1); parte(p, b, c, n + 1); }
    };
    for (const [i, j, k] of tris) { const A2 = pts[i], B2 = pts[j], C2 = pts[k]; const ccw = (B2[0] - A2[0]) * (C2[1] - A2[1]) - (B2[1] - A2[1]) * (C2[0] - A2[0]) > 0; ccw ? parte(A2, B2, C2, 0) : parte(A2, C2, B2, 0); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, mat(0xa3927a, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); pm.receiveShadow = true; pm.name = 'playón'; g.add(pm);
    const cx = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
    ocupa.push([cx, Math.max(...pts.map((p) => G.dist(p, cx)))]);
  }
  if (lago.puente) {   // puente a la isla: tablero de hormigón apenas arqueado, barandas de madera y dos pilas
    const [A, B] = lago.puente.pts.map(([x, z]) => [x * P, z * P]), W = lago.puente.ancho ?? 5;
    const d = G.norm(G.sub(B, A)), n = G.left(d), L = G.dist(A, B), rot = Math.atan2(d[1], d[0]);
    const agua = suelo.nivelAgua(...G.lerp2(A, B, 0.5)) ?? Math.min(altura(...A), altura(...B)) - 1;
    const yA = Math.max(altura(...A), agua + 0.8) + 0.12, yB = Math.max(altura(...B), agua + 0.8) + 0.12;
    const yAt = (t) => yA + (yB - yA) * t + 0.9 * Math.sin(Math.PI * t);
    const top = [], lados = [], k = Math.max(4, Math.ceil(L));
    for (let i = 0; i < k; i++) {
      const t0 = i / k, t1 = (i + 1) / k, p0 = G.add(A, G.mul(d, L * t0)), p1 = G.add(A, G.mul(d, L * t1)), y0 = yAt(t0), y1 = yAt(t1);
      const q = (p, s, y) => [p[0] + n[0] * s, y, -(p[1] + n[1] * s)];
      const a = q(p0, W / 2, y0), b = q(p0, -W / 2, y0), c = q(p1, -W / 2, y1), e = q(p1, W / 2, y1);
      top.push(...a, ...b, ...c, ...a, ...c, ...e);
      for (const s of [W / 2, -W / 2]) {   // cantos del tablero (0,6 m)
        const u0 = q(p0, s, y0), u1 = q(p1, s, y1), l0 = q(p0, s, y0 - 0.6), l1 = q(p1, s, y1 - 0.6);
        lados.push(...u0, ...l0, ...l1, ...u0, ...l1, ...u1);
      }
      const fb = q(p0, W / 2, y0 - 0.6), gb = q(p0, -W / 2, y0 - 0.6), hb = q(p1, -W / 2, y1 - 0.6), ib = q(p1, W / 2, y1 - 0.6);
      lados.push(...fb, ...hb, ...gb, ...fb, ...ib, ...hb);
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); tg.computeVertexNormals();
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lados, 3)); lg.computeVertexNormals();
    const hm = mat(0xb9b2a5, { side: THREE.DoubleSide });
    const tm = new THREE.Mesh(tg, hm); tm.receiveShadow = true; tm.name = 'puente tablero'; g.add(tm);
    const lm = new THREE.Mesh(lg, hm); lm.castShadow = true; lm.name = 'puente cantos'; g.add(lm);
    phys.addTrimesh(tg);
    const madera = [], pilas = [];
    for (let s = 0; s <= L + 0.01; s += 2) for (const o of [W / 2 - 0.15, -W / 2 + 0.15]) {
      const p = G.add(G.add(A, G.mul(d, s)), G.mul(n, o)), y = yAt(s / L);
      madera.push(caja(0.14, 1.0, 0.14, p[0], y + 0.5, p[1], rot));
    }
    for (const o of [W / 2 - 0.15, -W / 2 + 0.15]) for (let i = 0; i < k; i++) {
      const t0 = i / k, t1 = (i + 1) / k, p0 = G.add(G.add(A, G.mul(d, L * t0)), G.mul(n, o)), p1 = G.add(G.add(A, G.mul(d, L * t1)), G.mul(n, o));
      const y0 = yAt(t0) + 0.95, y1 = yAt(t1) + 0.95, c = G.lerp2(p0, p1, 0.5), len = G.dist(p0, p1) + 0.02;
      const bx = new THREE.BoxGeometry(len, 0.12, 0.16); bx.rotateZ(Math.atan2(y1 - y0, len)); bx.rotateY(rot); bx.translate(c[0], (y0 + y1) / 2, -c[1]); madera.push(bx.toNonIndexed());
      phys.addBox(c[0], (y0 + y1) / 2 - 0.4, -c[1], len / 2, 0.55, 0.1, rot);
    }
    for (const t of [1 / 3, 2 / 3]) { const p = G.add(A, G.mul(d, L * t)), y = yAt(t) - 0.6; pilas.push(caja(1.2, y - (agua - 3), W - 1, p[0], (y + agua - 3) / 2, p[1], rot)); }
    malla(madera, mat(0x7a5a3c), 'puente barandas'); malla(pilas, hm, 'puente pilas');
    ocupa.push([G.lerp2(A, B, 0.5), L / 2 + 6]);
  }
  return ocupa;
}
