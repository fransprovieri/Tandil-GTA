// Una zona del mapa armada desde datos reales (public/data/ciudad/zonas/<zona>.json, de tools/mapa/zona_armar.py):
// senderos (tierra, pavimento, piedra, escaleras), estacionamientos, piletas, canchas y juegos, edificios con su planta
// real, cosas puntuales (monumentos, bancos, fuentes, carteles) y lo que se vio en Street View (bolardos, faroles,
// pircas). Las calles de autos de la zona ya vienen en la red (red.json) y los árboles (copas detectadas en la foto
// satelital) los pone verde.js con la especie que se elige acá.
// Coordenadas: celdas del diseño -> m (x este, z norte); en three.js (x, y, -z).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../../lib/geo.js';

const COL = { tierra: 0xbfae8c, paviment: 0xb9b3a8, piedra: 0x9a948b, escalera: 0xaaa499 };

export function crearZona(z, data, suelo, mats, phys, scene, lotes = []) {
  const P = data.red.paso, { altura, nivelAgua } = suelo, m = (q) => [q[0] * P, q[1] * P];
  const g = new THREE.Group(); g.name = 'zona ' + (z.nombre ?? '');
  const zona = z.zona.map(m);
  const dentro = (x, zz) => G.pointInPoly([x, zz], zona);
  const ocupa = [];   // segmentos/círculos donde no van árboles
  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, ...extra });
  const caja = (w, h, d, x, y, zz, rot = 0) => { const b = new THREE.BoxGeometry(w, h, d); b.rotateY(rot); b.translate(x, y, -zz); return b.toNonIndexed(); };
  const malla = (list, mt, nombre, sombra = true) => { if (!list.length) return; const x = new THREE.Mesh(mergeGeometries(list), mt); x.castShadow = sombra; x.receiveShadow = true; x.name = nombre; g.add(x); return x; };
  // dentro de una manzana o plaza el piso está levantado el cordón (calles.js): los senderos y áreas van encima
  const cajas = lotes.map((L) => { const xs = L.poly.map((p) => p[0]), zs = L.poly.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), L.poly]; });
  const enLote = (x, zz) => cajas.some(([x0, z0, x1, z1, poly]) => x > x0 && x < x1 && zz > z0 && zz < z1 && G.pointInPoly([x, zz], poly));
  const sobre = (x, zz, dy) => { const h = altura(x, zz), a = nivelAgua(x, zz); return (a != null ? Math.max(h, a + 0.5) : h) + dy + (enLote(x, zz) ? 0.17 : 0); };

  // ---------------------------------------------------------------- senderos (cintas sobre el piso)
  const pos = {};
  const delDique = (s) => /^Dique /.test(s.nombre ?? '');   // la pasarela del dique ya la hace dique.js
  for (const s of z.senderos) {
    if (delDique(s)) continue;
    const pts = s.pts.map(m), w = s.ancho, arr = (pos[s.tipo] ??= []);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = G.dist(a, b); if (L < 0.05) continue;
      const d = G.norm(G.sub(b, a)), n = G.left(d), k = Math.max(1, Math.ceil(L / 3)), A = G.sub(a, G.mul(d, w / 2)), LL = L + w;
      for (let j = 0; j < k; j++) {
        const p0 = G.add(A, G.mul(d, LL * j / k)), p1 = G.add(A, G.mul(d, LL * (j + 1) / k));
        const q = [G.add(p0, G.mul(n, w / 2)), G.add(p0, G.mul(n, -w / 2)), G.add(p1, G.mul(n, -w / 2)), G.add(p1, G.mul(n, w / 2))].map(([x, zz]) => [x, sobre(x, zz, 0.06), -zz]);
        for (const t of [0, 1, 2, 0, 2, 3]) arr.push(...q[t]);
      }
      ocupa.push([a, b, w / 2 + 1.5]);
    }
  }
  for (const [tipo, arr] of Object.entries(pos)) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.computeVertexNormals();
    const ms = new THREE.Mesh(geo, mat(COL[tipo] ?? 0xb9b3a8, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    ms.receiveShadow = true; ms.name = 'senderos ' + tipo; g.add(ms);
  }

  // ---------------------------------------------------------------- áreas planas (triángulos de <= 4 m que siguen el piso)
  const areaGeo = (pts, dy) => {
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, zz]) => new THREE.Vector2(x, zz)), []), out = [];
    const parte = (a, b, c, n) => {
      const mx = Math.max(G.dist(a, b), G.dist(b, c), G.dist(c, a));
      if (mx <= 4 || n > 10) { for (const [x, zz] of [a, b, c]) out.push(x, sobre(x, zz, dy), -zz); return; }
      if (mx === G.dist(a, b)) { const p = G.lerp2(a, b, 0.5); parte(a, p, c, n + 1); parte(p, b, c, n + 1); }
      else if (mx === G.dist(b, c)) { const p = G.lerp2(b, c, 0.5); parte(a, b, p, n + 1); parte(a, p, c, n + 1); }
      else { const p = G.lerp2(c, a, 0.5); parte(a, b, p, n + 1); parte(p, b, c, n + 1); }
    };
    for (const [i, j, k] of tris) { const A = pts[i], B = pts[j], C = pts[k]; (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0 ? parte(A, B, C, 0) : parte(A, C, B, 0); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); geo.computeVertexNormals(); return geo;
  };
  // (la roca no va como superficie plana: se ponen bochas de granito sueltas adentro del área, más abajo)
  const AREA = { estacionamiento: [0xa3927a, 0.08], pileta: [0x5ab8d8, 0.1], cancha: [0x6f9a48, 0.07], juegos: [0xd8c69c, 0.07], deportes: [0x8a9b6a, 0.06] };
  const porTipo = {};
  for (const a of z.areas) {
    if (!AREA[a.tipo]) continue;
    let pts = a.pts.map(m); if (G.signedArea(pts) < 0) pts = pts.reverse();
    if (pts.length > 3 && G.dist(pts[0], pts[pts.length - 1]) < 0.01) pts.pop();
    if (pts.length < 3) continue;
    let col = AREA[a.tipo][0];
    if (a.tipo === 'estacionamiento' && ['asphalt', 'paved'].includes(a.superficie)) col = 0x6d6a66;
    (porTipo[col + ':' + a.tipo] ??= []).push(areaGeo(pts, AREA[a.tipo][1]));
    if (a.tipo === 'pileta') {   // borde blanco
      const bor = [];
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], c = G.lerp2(p, q, 0.5), L = G.dist(p, q); bor.push(caja(L + 0.6, 0.3, 0.6, c[0], sobre(...c, 0.12), c[1], Math.atan2(q[1] - p[1], q[0] - p[0]))); }
      malla(bor, mat(0xeeeae2), 'pileta borde', false);
    }
    const cx = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
    ocupa.push([cx, cx, Math.max(...pts.map((p) => G.dist(p, cx))) * 0.8]);
  }
  for (const [k, list] of Object.entries(porTipo)) {
    const col = Number(k.split(':')[0]), tipo = k.split(':')[1];
    const ms = new THREE.Mesh(mergeGeometries(list), mat(col, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...(tipo === 'pileta' ? { roughness: 0.15, metalness: 0.1 } : {}) }));
    ms.receiveShadow = true; ms.name = tipo; g.add(ms);
  }

  // ---------------------------------------------------------------- edificios (planta real, techo plano o a dos aguas si es chico)
  const PAREDES = [0xe9e1d2, 0xd9cdb8, 0xc98f6b, 0xe5dccb, 0xbfb4a3], paredes = [], techos = [];
  z.edificios.forEach((e, idx) => {
    let pts = e.pts.map(m); if (pts.length > 3 && G.dist(pts[0], pts[pts.length - 1]) < 0.01) pts.pop();
    if (pts.length < 3) return; if (G.signedArea(pts) < 0) pts = pts.reverse();
    const niv = Math.max(1, Math.min(4, parseInt(e.niveles) || 1)), H = 3.1 * niv + 0.4;
    const base = Math.min(...pts.map((p) => altura(...p))) - 0.3, top = Math.max(...pts.map((p) => altura(...p))) + H;
    const sh = new THREE.Shape(pts.map(([x, zz]) => new THREE.Vector2(x, zz)));
    const ex = new THREE.ExtrudeGeometry(sh, { depth: top - base, bevelEnabled: false });
    ex.rotateX(-Math.PI / 2); ex.translate(0, base, 0);   // (la planta (x, z norte) queda en (x, ·, -z) y la altura en y)
    const geo = ex.toNonIndexed(); geo.computeVertexNormals();
    const mm = new THREE.Mesh(geo, mat(PAREDES[idx % PAREDES.length])); mm.castShadow = mm.receiveShadow = true; mm.name = 'edificio ' + (e.nombre ?? idx); g.add(mm);
    phys.addTrimesh(geo);
    const cx = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
    ocupa.push([cx, cx, Math.max(...pts.map((p) => G.dist(p, cx))) + 3]);
  });

  // ---------------------------------------------------------------- cosas puntuales
  const piedra = [], metal = [], madera = [], blanco = [], aguaJ = [], cerco = [], rojo = [], granito = [], bronce = [], dino = [];
  for (const p of z.puntos) {
    const [x, zz] = m(p.p), y = altura(x, zz), t = p.tipo, nombre = p.nombre ?? '';
    if (p.clase === 'historic' && /monument|memorial/.test(t)) {
      if (/Carreta/i.test(nombre)) { madera.push(caja(4.5, 1.4, 2.2, x, y + 1.6, zz), caja(4.8, 0.3, 2.5, x, y + 0.9, zz)); for (const s of [-1, 1]) metal.push(new THREE.CylinderGeometry(1.0, 1.0, 0.15, 14).rotateX(Math.PI / 2).translate(x + 1.2, y + 1.0, -zz + s * 1.3).toNonIndexed()); }
      else if (/Rueda/i.test(nombre)) piedra.push(new THREE.CylinderGeometry(1.3, 1.3, 0.45, 18).rotateX(Math.PI / 2).translate(x, y + 1.3, -zz).toNonIndexed());
      else if (/Fugl/i.test(nombre)) {   // peñasco de granito con escalera tallada y la estatua arriba
        const rr = G.rng(31);
        for (let k = 0; k < 9; k++) { const b = new THREE.DodecahedronGeometry(2.2 + rr() * 1.8, 0); b.scale(1.2, 0.9, 1.1); b.rotateY(rr() * 3); b.translate(x + (rr() - 0.5) * 6, y + 1 + rr() * 4.5, -zz + (rr() - 0.5) * 6); granito.push(b.toNonIndexed()); }
        for (let k = 0; k < 10; k++) granito.push(caja(2.2, 0.35, 0.8, x + 4.5 - k * 0.15, y + 0.2 + k * 0.6, zz - 4 + k * 0.6, 0.3));
        piedra.push(caja(1.4, 1.2, 1.4, x, y + 7.1, zz)); bronce.push(caja(0.8, 2.3, 0.5, x, y + 8.9, zz));
        phys.addCylinder(x, -zz, 4.5, 7, y);
      }
      else { piedra.push(caja(1.6, 1.4, 1.6, x, y + 0.7, zz)); blanco.push(caja(0.7, 2.0, 0.5, x, y + 2.4, zz)); }
      phys.addBox(x, y + 1, -zz, 1.0, 1.0, 1.0);
      ocupa.push([[x, zz], [x, zz], 4]);
    } else if (t === 'artwork' && /saur|tops|raptor|rex|odon|coatl/i.test(nombre)) {   // dinosaurios del Parque del Origen
      const k = /argentino|giganto/i.test(nombre) ? 2.6 : /tops|anky|carno|tyranno|rex/i.test(nombre) ? 1.4 : 1, rot = (x * 3.7 + zz * 1.3) % 6.28;
      const cuerpo = new THREE.SphereGeometry(1, 8, 6); cuerpo.scale(2.6 * k, 1.3 * k, 1.1 * k);
      const partes = [cuerpo.translate(0, 2.6 * k, 0)];
      const cuello = /argentino|saurus$/i.test(nombre) && !/carno|anky/i.test(nombre) ? 1 : 0.35;   // cuellilargos vs. bípedos
      partes.push(new THREE.CylinderGeometry(0.35 * k, 0.6 * k, 3.2 * k * cuello, 6).rotateZ(-0.6).translate(2.6 * k, (3.4 + 1.2 * cuello) * k, 0));
      partes.push(new THREE.BoxGeometry(1.1 * k, 0.6 * k, 0.6 * k).translate((3.2 + 1.6 * cuello) * k, (3.8 + 2.4 * cuello) * k, 0));
      partes.push(new THREE.ConeGeometry(0.6 * k, 4.5 * k, 6).rotateZ(Math.PI / 2 + 0.15).translate(-4.2 * k, 2.3 * k, 0));
      for (const [px, pz] of [[1.4, 0.6], [1.4, -0.6], [-1.3, 0.6], [-1.3, -0.6]]) partes.push(new THREE.CylinderGeometry(0.28 * k, 0.35 * k, 2.2 * k, 6).translate(px * k, 1.1 * k, pz * k));
      const din = mergeGeometries(partes.map((q) => (q.index ? q.toNonIndexed() : q))); din.rotateY(rot); din.translate(x, y, -zz);
      dino.push(din); phys.addCylinder(x, -zz, 2.2 * k, 4 * k, y);
      ocupa.push([[x, zz], [x, zz], 6 * k]);
    } else if (t === 'bench') {
      const gigante = /gigante/i.test(nombre), k = gigante ? 3.2 : 1;
      (gigante ? rojo : madera).push(caja(1.8 * k, 0.1 * k, 0.5 * k, x, y + 0.45 * k, zz), caja(1.8 * k, 0.5 * k, 0.08 * k, x, y + 0.75 * k, zz + 0.22 * k));
      if (gigante) phys.addBox(x, y + 0.6 * k, -zz, 0.9 * k, 0.6 * k, 0.3 * k);
      metal.push(caja(0.06 * k, 0.45 * k, 0.5 * k, x - 0.8 * k, y + 0.22 * k, zz), caja(0.06 * k, 0.45 * k, 0.5 * k, x + 0.8 * k, y + 0.22 * k, zz));
    } else if (t === 'fountain') {
      const enAgua = nivelAgua(x, zz);
      if (enAgua != null) {   // el géiser del lago: chorro alto
        aguaJ.push(new THREE.ConeGeometry(1.2, 22, 10, 1, true).translate(x, enAgua + 11, -zz).toNonIndexed());
        metal.push(caja(4, 0.4, 4, x, enAgua + 0.1, zz));
      } else { piedra.push(new THREE.CylinderGeometry(2.4, 2.6, 0.6, 18).translate(x, y + 0.3, -zz).toNonIndexed()); aguaJ.push(new THREE.ConeGeometry(0.4, 2.5, 8, 1, true).translate(x, y + 1.6, -zz).toNonIndexed()); }
    } else if (p.clase === 'leisure' && t === 'fitness_station') {
      metal.push(caja(0.08, 2, 0.08, x - 0.6, y + 1, zz), caja(0.08, 2, 0.08, x + 0.6, y + 1, zz), caja(1.3, 0.08, 0.08, x, y + 2, zz));
    } else if (p.clase === 'tourism' && /attraction/.test(t) && /Cartel/i.test(nombre)) {
      for (let k = 0; k < 6; k++) cerco.push(caja(1.35, 2.4, 0.7, x - 4.1 + k * 1.64, y + 1.5, zz));   // T-A-N-D-I-L de cerco verde
      piedra.push(caja(10.4, 0.5, 1.4, x, y + 0.25, zz));
      phys.addBox(x, y + 1.3, -zz, 4.8, 1.3, 0.6);
    } else if (p.clase === 'tourism' && t === 'information') {
      madera.push(caja(0.15, 2.2, 0.15, x - 0.7, y + 1.1, zz), caja(0.15, 2.2, 0.15, x + 0.7, y + 1.1, zz), caja(1.6, 1.0, 0.08, x, y + 1.7, zz));
    }
  }
  // ---------------------------------------------------------------- lo que se vio en Street View
  // (data/dique/sv/fichas*.json): bolardos blancos del lado del agua y faroles de un brazo en la costanera; faroles de
  // dos brazos en el cantero de las avenidas divididas; pircas de piedra gris a los costados de Zarini (al sur)
  const lagoLado = (p, n) => { const a = G.add(p, G.mul(n, 14)), b = G.sub(p, G.mul(n, 14)); const wa = nivelAgua(...a) != null, wb = nivelAgua(...b) != null; return wa && !wb ? 1 : wb && !wa ? -1 : altura(...a) < altura(...b) ? 1 : -1; };
  const bolardos = [], pirca = [];
  const farol = (p, y, brazos, dir) => {   // poste galvanizado de 8 m con brazo(s) curvos hacia `dir`
    metal.push(new THREE.CylinderGeometry(0.07, 0.11, 8, 6).translate(p[0], y + 4, -p[1]).toNonIndexed());
    for (const s of brazos === 2 ? [-1, 1] : [1]) {
      const q = G.add(p, G.mul(dir, 1.2 * s)), r = Math.atan2(dir[1], dir[0]);
      metal.push(caja(2.4, 0.08, 0.08, (p[0] + q[0]) / 2, y + 7.9, (p[1] + q[1]) / 2, r));
      blanco.push(caja(0.6, 0.15, 0.3, q[0], y + 7.8, q[1], r));
    }
  };
  const otrasCalles = z.calles.map((c) => c.pts.map(m));
  const cercaDeOtra = (p, propia) => otrasCalles.some((pts, i) => i !== propia && pts.some((q, j) => j + 1 < pts.length && G.distToSeg(p, q, pts[j + 1]) < 9));
  [...z.calles, ...z.senderos.filter((x) => x.costa)].forEach((c, ic) => {
    const pts = c.pts.map(m);
    const zarini = /Zarini/.test(c.nombre ?? '') && pts.every(([, zz]) => zz < -14.3 * P);
    const sl = /Saavedra Lamas/.test(c.nombre ?? '') && c.ancho <= 8;
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = G.dist(a, b); if (L < 0.5) continue;
      const d = G.norm(G.sub(b, a)), n = G.left(d), rot = Math.atan2(d[1], d[0]);
      for (let s = (8 - acc % 8) % 8; s < L; s += 4) {
        const p = G.add(a, G.mul(d, s)), k = Math.round((acc + s) / 4);
        if (c.costa) {
          const lado = lagoLado(p, n);
          if (k % 2 === 0) { const q = G.add(p, G.mul(n, lado * (c.ancho / 2 + 0.4))); if (nivelAgua(...q) == null) bolardos.push(caja(0.28, 0.6, 0.28, q[0], sobre(...q, 0.3), q[1], rot)); }
          if (k % 9 === 0) { const q = G.add(p, G.mul(n, -lado * (c.ancho / 2 + 0.8))); farol(q, altura(...q), 1, G.mul(n, lado)); }
        }
        if (sl && d[0] > 0 && k % 9 === 0) { const q = G.add(p, G.mul(n, c.ancho / 2 + 0.9)); farol(q, altura(...q), 2, n); }
        if (zarini && !cercaDeOtra(p, ic)) for (const sd of [-1, 1]) {
          const q = G.add(p, G.mul(n, sd * (c.ancho / 2 + 1.3))), y = altura(...q);
          pirca.push(caja(4.05, 0.75, 0.55, q[0], y + 0.3, q[1], rot)); phys.addBox(q[0], y + 0.3, -q[1], 2.0, 0.4, 0.28, rot);
        }
      }
      acc += L;
    }
  });
  malla(bolardos, mat(0xf0ede6), 'bolardos');
  malla(pirca, mat(0x8f8a82, { flatShading: true }), 'pircas');

  // puentes (calles y senderos marcados como puente en OSM): barandas a los dos lados y un canto de hormigón
  for (const c of [...z.calles, ...z.senderos]) {
    if (!c.puente || delDique(c)) continue;
    const pts = c.pts.map(m), w = c.ancho + 0.6;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = G.dist(a, b); if (L < 0.5) continue;
      const d = G.norm(G.sub(b, a)), n = G.left(d), rot = Math.atan2(d[1], d[0]), cc = G.lerp2(a, b, 0.5), y = sobre(...cc, 0.12);
      for (const s of [-1, 1]) {
        const q = G.add(cc, G.mul(n, s * w / 2));
        blanco.push(caja(L + 0.1, 0.9, 0.25, q[0], y + 0.45, q[1], rot));
        phys.addBox(q[0], y + 0.45, -q[1], L / 2, 0.45, 0.15, rot);
      }
      piedra.push(caja(L + 0.1, 0.8, w, cc[0], y - 0.45, cc[1], rot));
    }
  }
  // afloramientos de roca (áreas "roca" de OSM): bochas de granito sueltas, más juntas al centro
  const rb = G.rng(17);
  for (const a of z.areas) {
    if (a.tipo !== 'roca') continue;
    const pts = a.pts.map(m), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    for (let n = 0; n < 400; n++) {
      const x = Math.min(...xs) + rb() * (Math.max(...xs) - Math.min(...xs)), zz = Math.min(...zs) + rb() * (Math.max(...zs) - Math.min(...zs));
      if (!G.pointInPoly([x, zz], pts) || rb() > 0.35) continue;
      const r = 0.8 + rb() * 2.2, b = new THREE.DodecahedronGeometry(r, 0); b.scale(1.3, 0.6 + rb() * 0.4, 1); b.rotateY(rb() * 3);
      b.translate(x, altura(x, zz) + r * 0.2, -zz); granito.push(b.toNonIndexed());
      if (r > 1.5) phys.addCylinder(x, -zz, r, r, altura(x, zz));
    }
  }
  malla(piedra, mat(0x9d968a, { flatShading: true }), 'monumentos piedra');
  malla(metal, mat(0x5b5f63, { metalness: 0.5, roughness: 0.5 }), 'metal');
  malla(madera, mat(0x7a5a3c), 'madera');
  malla(blanco, mat(0xeeeae2), 'blanco');
  malla(aguaJ, mat(0xe8f3f7, { transparent: true, opacity: 0.75, roughness: 0.2 }), 'chorros', false);
  malla(cerco, mat(0x4e7a35, { flatShading: true }), 'cartel TANDIL');
  malla(rojo, mat(0xb8322a), 'banco gigante');
  malla(granito, mat(0x8d877e, { flatShading: true }), 'peñasco');
  malla(bronce, mat(0x3c3a36, { metalness: 0.4, roughness: 0.6 }), 'estatua');
  malla(dino, mat(0x8a4b2c, { flatShading: true, metalness: 0.3, roughness: 0.7 }), 'dinosaurios');   // (chapa remachada color óxido, Street View)

  scene.add(g);
  const evitar = (x, zz) => ocupa.some(([a, b, r]) => G.distToSeg([x, zz], a, b) < r);
  // especie según el lugar (lo que se vio en Street View): eucaliptos en las laderas y el bosque, álamos en lo llano
  const rr = G.rng(99);
  const pend = (x, zz) => Math.hypot(altura(x + 6, zz) - altura(x - 6, zz), altura(x, zz + 6) - altura(x, zz - 6)) / 12;
  const arboles = z.arboles.map(([x0, z0, k, dada, vereda]) => { const x = x0 * P, zz = z0 * P, pe = pend(x, zz);
    if (dada) return [x, zz, k ?? 1, dada, vereda ? 1 : 0];   // (especie ya decidida por los datos)
    // (si la zona trae "especies" {nombre: proporción}, se sortea con esas proporciones; si no, la regla del dique)
    let esp;
    if (z.especies && typeof z.especies === 'object') { let u = rr(); esp = Object.keys(z.especies).find((k) => (u -= z.especies[k]) <= 0) ?? 'frondoso'; }
    else esp = pe > 0.1 || rr() < 0.55 ? 'eucalipto' : rr() < 0.6 ? 'alamo' : 'frondoso';
    return [x, zz, (k ?? 1) * (esp === 'eucalipto' ? 1.15 : 1), esp]; });
  return { grupo: g, evitar, arboles, dentro };
}
