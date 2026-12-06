// Monte Calvario de la CIUDAD DISEÑADA (data/mapa/ajustes_ciudad.json "calvario" -> public/data/ciudad/red.json):
//  - la escalinata recta de piedra gris desde el pie (al este) hasta la cruz, con descansos donde la loma afloja,
//    menhires de piedra y faroles de tres brazos a los costados, y cipreses detrás;
//  - la cruz con el Cristo blanco sobre su pedestal, en una explanada;
//  - la capilla Santa Gemma al pie, unida a la escalinata por un sendero, y el Vía Crucis: sale de ese sendero y
//    sube en zigzag con sus 14 estaciones hasta la cruz.
// El terreno ya viene preparado (tools/mapa/ciudad_terreno.py: rampa pareja bajo la escalinata, explanadas): se
// camina sobre él y los escalones son el dibujo encima. Devuelve `evitar(x, z)` para no poner árboles encima.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../../lib/geo.js';

const ALZADA = 0.17;   // m por escalón

function chaikin(pts, n = 3) {
  let p = pts;
  for (let k = 0; k < n; k++) {
    const q = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) q.push(G.lerp2(p[i], p[i + 1], 0.25), G.lerp2(p[i], p[i + 1], 0.75));
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

export function crearCalvario(data, suelo, mats, phys, scene) {
  const cal = data.red.calvario; if (!cal) return { evitar: () => false };
  const P = data.red.paso, { altura } = suelo, m = (q) => [q[0] * P, q[1] * P];
  const g = new THREE.Group(); g.name = 'calvario';
  const piedra = mats.concrete.clone(); piedra.color = new THREE.Color(0x9c978f);
  const roca = new THREE.MeshStandardMaterial({ color: 0x8d8174, roughness: 1, flatShading: true });
  const blanco = new THREE.MeshStandardMaterial({ color: 0xebe5d8, roughness: 0.8 });
  const hierro = new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.6, metalness: 0.5 });
  const luz = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0x8a7a50, roughness: 0.4 });
  const cipres = new THREE.MeshStandardMaterial({ color: 0x2f5128, roughness: 1, flatShading: true });
  const caja = (w, h, d, x, y, z, rot = 0) => { const b = new THREE.BoxGeometry(w, h, d); b.rotateY(rot); b.translate(x, y, -z); return b; };
  const piezas = { piedra: [], roca: [], blanco: [], hierro: [], luz: [], cipres: [] };
  const zonas = [];   // [a, b, radio] para evitar árboles

  // ---------------------------------------------------------------- escalinata
  const A = m(cal.escalinata[0]), B = m(cal.escalinata[1]), L = G.dist(A, B), d = G.norm(G.sub(B, A)), n = G.left(d);
  const rot = Math.atan2(d[1], d[0]), W = cal.ancho ?? 8;
  zonas.push([A, B, W / 2 + 7]);
  const perfil = []; let mx = -1e9;
  for (let s = 0; s <= L; s += 0.25) { const p = G.add(A, G.mul(d, s)); mx = Math.max(mx, altura(p[0], p[1])); perfil.push([s, mx]); }
  // un escalón cada vez que el perfil sube una alzada; donde la loma afloja la pisada se alarga (descanso)
  const esc = []; let h0 = perfil[0][1], s0 = 0;
  for (const [s, h] of perfil) if (h >= h0 + ALZADA && s - s0 >= 0.3) { esc.push([s0, s, h0]); s0 = s; h0 += ALZADA * Math.floor((h - h0) / ALZADA); }
  esc.push([s0, L, h0]);
  for (const [a, b, h] of esc) {
    const c = G.add(A, G.mul(d, (a + b) / 2)), base = Math.min(altura(...G.add(A, G.mul(d, a))), h) - 0.8;
    const top = h + ALZADA;
    piezas.piedra.push(caja(b - a, top - base, W, c[0], (top + base) / 2, c[1], rot));
    // pretiles de piedra a los costados
    for (const o of [-1, 1]) { const q = G.add(c, G.mul(n, o * (W / 2 + 0.3))); piezas.roca.push(caja(b - a + 0.02, top + 0.55 - base, 0.6, q[0], (top + 0.55 + base) / 2, q[1], rot)); }
  }
  // menhires, faroles y cipreses a los costados
  const r = G.rng(77);
  for (let s = 4; s < L - 2; s += 7) for (const o of [-1, 1]) {
    const q = G.add(G.add(A, G.mul(d, s + (r() - 0.5) * 2)), G.mul(n, o * (W / 2 + 1.4 + r()))), y = altura(q[0], q[1]);
    const alto = 1.6 + r() * 1.8, mg = new THREE.DodecahedronGeometry(0.5, 0);
    mg.scale(0.9 + r() * 0.5, alto, 0.6 + r() * 0.3); mg.rotateY(r() * 3); mg.translate(q[0], y + alto * 0.45, -q[1]);
    piezas.roca.push(mg);
    phys.addCylinder(q[0], -q[1], 0.5, alto, y);
  }
  for (let s = 10; s < L - 2; s += 22) for (const o of [-1, 1]) {
    const q = G.add(G.add(A, G.mul(d, s)), G.mul(n, o * (W / 2 + 2.6))), y = altura(q[0], q[1]);
    piezas.hierro.push(new THREE.CylinderGeometry(0.07, 0.11, 4.2, 6).translate(q[0], y + 2.1, -q[1]));
    piezas.hierro.push(caja(1.5, 0.08, 0.08, q[0], y + 3.6, q[1], rot + Math.PI / 2));
    for (const k of [-0.7, 0, 0.7]) {
      const l = G.add(q, G.mul(d, 0)), p = G.add(l, G.mul(n, k));
      piezas.luz.push(new THREE.CylinderGeometry(0.16, 0.12, 0.45, 6).translate(p[0], y + (k ? 3.85 : 4.4), -p[1]));
    }
  }
  for (let s = 2; s < L + 10; s += 6) for (const o of [-1, 1]) {
    const q = G.add(G.add(A, G.mul(d, s + r() * 2)), G.mul(n, o * (W / 2 + 5 + r() * 2))), y = altura(q[0], q[1]), h = 9 + r() * 5;
    piezas.cipres.push(new THREE.ConeGeometry(1.1 + r() * 0.4, h, 7).translate(q[0], y + h / 2 + 0.6, -q[1]));
    piezas.hierro.push(new THREE.CylinderGeometry(0.2, 0.25, 1.2, 5).translate(q[0], y + 0.5, -q[1]));
    phys.addCylinder(q[0], -q[1], 0.4, 3, y);
  }

  // ---------------------------------------------------------------- la cruz y su explanada
  const C = m(cal.cruz), yc = altura(C[0], C[1]);
  zonas.push([C, C, 18]);
  const disco = new THREE.CylinderGeometry(15, 15.4, 1, 28); disco.translate(C[0], yc - 0.42, -C[1]); piezas.piedra.push(disco);
  piezas.roca.push(caja(3.4, 1.6, 3.4, C[0], yc + 0.8, C[1], rot), caja(2.6, 0.5, 2.6, C[0], yc + 1.85, C[1], rot));
  const cx = (u, h, w2, hh, dd, y) => { const p = G.add(C, G.mul(n, u)); return caja(dd, hh, w2, p[0], y, p[1], rot); };
  piezas.blanco.push(cx(0, 0, 0.55, 9, 0.5, yc + 2.1 + 4.5));          // palo vertical
  piezas.blanco.push(cx(0, 0, 4.6, 0.5, 0.5, yc + 2.1 + 6.6));         // travesaño
  // Cristo (bloques): cuerpo, cabeza, brazos abiertos y piernas, un poco delante de la cruz
  const fr = G.add(C, G.mul(d, -0.4)), fx = (u, w2, hh, y) => { const p = G.add(fr, G.mul(n, u)); return caja(0.35, hh, w2, p[0], y, p[1], rot); };
  const cristo = new THREE.MeshStandardMaterial({ color: 0xf2e6c4, roughness: 0.7 });
  const cr = [fx(0, 0.7, 1.6, yc + 2.1 + 5.3), fx(0, 0.4, 0.45, yc + 2.1 + 6.45), fx(0, 3.6, 0.3, yc + 2.1 + 6.45), fx(0, 0.45, 1.5, yc + 2.1 + 3.8)];
  const crm = new THREE.Mesh(mergeGeometries(cr), cristo); crm.castShadow = true; crm.name = 'Cristo'; g.add(crm);
  phys.addBox(C[0], yc + 1, -C[1], 1.7, 1, 1.7, rot);
  phys.addBox(C[0], yc + 6, -C[1], 0.3, 5, 0.3, rot);

  // ---------------------------------------------------------------- capilla Santa Gemma (mira hacia el acceso, al este)
  const K = m(cal.capilla), yk = altura(K[0], K[1]);
  const dk = G.norm(cal.frente ?? [1, 0]), nk = G.left(dk), rk = Math.atan2(dk[1], dk[0]);
  zonas.push([K, K, 14]);
  const LK = 13, AK = 8, HK = 5.5;
  const kc = (u, v) => G.add(G.add(K, G.mul(dk, u)), G.mul(nk, v));
  const ma = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.9 });
  const nave = [caja(LK, HK + 1, AK, K[0], yk + (HK - 1) / 2, K[1], rk)];
  // frente con espadaña (campanario chico) y cruz
  const fz = kc(LK / 2 + 0.2, 0);
  nave.push(caja(0.6, 2.6, 3, fz[0], yk + HK + 2.6, fz[1], rk), caja(0.3, 1.4, 0.2, fz[0], yk + HK + 4.6, fz[1], rk), caja(0.3, 0.2, 0.9, fz[0], yk + HK + 4.8, fz[1], rk));
  const nm = new THREE.Mesh(mergeGeometries(nave), ma); nm.castShadow = nm.receiveShadow = true; nm.name = 'capilla Santa Gemma'; g.add(nm);
  // techo a dos aguas de tejas
  const techo = new THREE.BufferGeometry(), v = [];
  const t3 = (u, w, y) => { const p = kc(u, w); return [p[0], yk + y, -p[1]]; };
  const a1 = t3(-LK / 2 - 0.4, -AK / 2 - 0.6, HK), a2 = t3(LK / 2 + 0.4, -AK / 2 - 0.6, HK), b1 = t3(-LK / 2 - 0.4, 0, HK + 3), b2 = t3(LK / 2 + 0.4, 0, HK + 3);
  const c1 = t3(-LK / 2 - 0.4, AK / 2 + 0.6, HK), c2 = t3(LK / 2 + 0.4, AK / 2 + 0.6, HK);
  v.push(...a1, ...a2, ...b2, ...a1, ...b2, ...b1, ...c2, ...c1, ...b1, ...c2, ...b1, ...b2);
  techo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); techo.computeVertexNormals();
  const tm = new THREE.Mesh(techo, new THREE.MeshStandardMaterial({ color: 0xa4553a, roughness: 0.9, side: THREE.DoubleSide })); tm.castShadow = true; g.add(tm);
  // hastiales (triángulos de pared bajo el techo)
  const hv = []; for (const u of [-LK / 2, LK / 2]) hv.push(...t3(u, -AK / 2, HK), ...t3(u, AK / 2, HK), ...t3(u, 0, HK + 2.9));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hv, 3)); hg.computeVertexNormals();
  g.add(new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.9, side: THREE.DoubleSide })));
  // puerta y ventanas
  const pu = kc(LK / 2 + 0.05, 0);
  piezas.hierro.push(caja(0.15, 2.8, 1.8, pu[0], yk + 1.4, pu[1], rk));
  for (const u of [-3.5, 0, 3.5]) for (const s of [-1, 1]) { const p = kc(u, s * (AK / 2 + 0.05)); piezas.hierro.push(caja(1, 1.8, 0.12, p[0], yk + 3, p[1], rk)); }
  phys.addBox(K[0], yk + HK / 2, -K[1], LK / 2, HK / 2 + 1, AK / 2, rk);

  // ---------------------------------------------------------------- senderos: escalinata-capilla y Vía Crucis
  // (el Vía Crucis real de OSM ya viene con muchos puntos: no se suaviza)
  const vc = cal.via_crucis.length > 20 ? cal.via_crucis.map(m) : chaikin([...cal.via_crucis.map(m), G.add(C, G.mul(d, -9))]);
  const senderos = [...(cal.caminos ?? []).map((c) => [chaikin(c.map(m), 2), 3.2]), [vc, 2.8]];
  const tierra = new THREE.MeshStandardMaterial({ color: 0xbfae8c, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const [pts, w] of senderos) {
    const pos = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L2 = G.dist(a, b), k = Math.max(1, Math.ceil(L2 / 3)), dd = G.norm(G.sub(b, a)), nn = G.left(dd);
      for (let j = 0; j < k; j++) {
        const p = G.lerp2(a, b, j / k), q = G.lerp2(a, b, (j + 1) / k);
        const quad = [G.add(p, G.mul(nn, -w / 2)), G.add(q, G.mul(nn, -w / 2)), G.add(q, G.mul(nn, w / 2)), G.add(p, G.mul(nn, w / 2))].map(([x, z]) => [x, altura(x, z) + 0.07, -z]);
        for (const t of [0, 1, 2, 0, 2, 3]) pos.push(...quad[t]);
      }
      zonas.push([a, b, w / 2 + 3]);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, tierra); sm.receiveShadow = true; sm.name = 'sendero'; g.add(sm);
  }
  // 14 estaciones: pilar de piedra con su cruz, al costado del sendero
  const Lv = G.polyLength(vc);
  // (con datos reales, en el lugar de cada estación; si no, repartidas a lo largo del sendero)
  const lugares = cal.estaciones?.length ? cal.estaciones.map(m) : null;
  for (let k = 0; k < (lugares ? lugares.length : 14); k++) {
    let p, dir;
    if (lugares) {   // la estación al costado del sendero, mirándolo
      let best = 0; for (let i = 1; i < vc.length; i++) if (G.dist(vc[i], lugares[k]) < G.dist(vc[best], lugares[k])) best = i;
      p = lugares[k]; dir = G.norm(G.sub(vc[Math.min(vc.length - 1, best + 1)], vc[Math.max(0, best - 1)]));
    } else ({ p, dir } = G.sampleAt(vc, Lv * (k + 0.5) / 14));
    const q = lugares ? p : G.add(p, G.mul(G.left(dir), 2.4)), y = altura(q[0], q[1]), ro = Math.atan2(dir[1], dir[0]);
    piezas.roca.push(caja(0.8, 2.2, 0.5, q[0], y + 1.0, q[1], ro));
    piezas.blanco.push(caja(0.12, 0.9, 0.12, q[0], y + 2.5, q[1], ro), caja(0.12, 0.12, 0.55, q[0], y + 2.65, q[1], ro));
    phys.addBox(q[0], y + 1, -q[1], 0.4, 1.1, 0.25, ro);
  }

  const mat = { piedra, roca, blanco, hierro, luz, cipres };
  for (const [k, list] of Object.entries(piezas)) if (list.length) {
    const ms = new THREE.Mesh(mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)), mat[k]);
    ms.castShadow = k !== 'luz'; ms.receiveShadow = true; ms.name = 'calvario ' + k; g.add(ms);
  }
  scene.add(g);
  const evitar = (x, z) => zonas.some(([a, b, rr]) => G.distToSeg([x, z], a, b) < rr);
  return { grupo: g, evitar, escalones: esc.length };
}
