// Lleva al mapa diseñado lo que arman los módulos del juego de la plaza (src/world/*.js), que trabajan en un mundo plano:
//  - cada malla: sus vértices pasan por W (x, norte) -> (x, norte) del diseño y se apoyan sobre el relieve (altura);
//    los pisos grandes se parten antes en triángulos de 8 m para seguir el terreno;
//  - las mallas instanciadas (árboles, autos, bancos, modelos) se mueven enteras, sin deformarse;
//  - lo que se agrega después (modelos GLB que terminan de cargar, celdas de fachadas que cargan por distancia) se
//    anota con el evento 'childadded' y se deforma en procesar(), antes de dibujar el cuadro.
// Opciones: W, giro (rad, del mundo de origen al diseño), escala(x, n) -> [su, sv] (estiramiento local), altura(x, n),
// partirMax (m: lado máximo de los triángulos de piso).
import * as THREE from 'three';

function partir(g, max) {   // triángulos de piso de más de `max` m -> más chicos (con todos sus atributos)
  if (g.index) g = g.toNonIndexed();
  const attrs = Object.entries(g.attributes), pos = g.attributes.position, out = attrs.map(() => []);
  const iPos = attrs.findIndex(([n]) => n === 'position');
  if (iPos !== 0) { const t = attrs[0]; attrs[0] = attrs[iPos]; attrs[iPos] = t; }
  const get = (k, i) => { const a = attrs[k][1], r = []; for (let c = 0; c < a.itemSize; c++) r.push(a.array[i * a.itemSize + c]); return r; };
  const mid = (A, B) => A.map((a, k) => a.map((x, c) => (x + B[k][c]) / 2));
  const go = (A, B, C, n) => {
    const d = (P, Q) => Math.hypot(P[0][0] - Q[0][0], P[0][2] - Q[0][2]);
    const ab = d(A, B), bc = d(B, C), ca = d(C, A), m = Math.max(ab, bc, ca);
    if (m <= max || n > 9) { for (const V of [A, B, C]) V.forEach((a, k) => out[k].push(...a)); return; }
    if (m === ab) { const M = mid(A, B); go(A, M, C, n + 1); go(M, B, C, n + 1); }
    else if (m === bc) { const M = mid(B, C); go(A, B, M, n + 1); go(A, M, C, n + 1); }
    else { const M = mid(C, A); go(A, B, M, n + 1); go(M, B, C, n + 1); }
  };
  for (let i = 0; i < pos.count; i += 3) go(...[i, i + 1, i + 2].map((v) => attrs.map((_, k) => get(k, v))), 0);
  const ng = new THREE.BufferGeometry();
  attrs.forEach(([n, a], k) => ng.setAttribute(n, new THREE.Float32BufferAttribute(out[k], a.itemSize, a.normalized)));
  return ng;
}

export function crearDeformador(raiz, { W = (x, n) => [x, n], giro = 0, escala = () => [1, 1], altura, partirMax = 8, sinSombra = false }) {
  const qGiro = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), giro);
  const cg = Math.cos(giro), sg = Math.sin(giro);
  const hecho = new WeakSet();
  const v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), inv = new THREE.Matrix4();
  // un punto del mundo de origen (three: x, y, z = -norte) -> diseño apoyado en el relieve
  const punto = (v) => { const [X, N] = W(v.x, -v.z); v.set(X, v.y + altura(X, N), -N); return v; };
  const malla = (m) => {
    m.updateWorldMatrix(true, false);
    let g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld);
    g.computeBoundingBox();
    const bb = g.boundingBox;
    if (!Array.isArray(m.material) && bb.max.y - bb.min.y < 1.2 && (bb.max.x - bb.min.x > 12 || bb.max.z - bb.min.z > 12)) g = partir(g, partirMax);   // piso
    const P = g.attributes.position, Nn = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v3.fromBufferAttribute(P, i);
      if (Nn) {   // normal: giro y la inversa del estiramiento local
        const [su, sv] = escala(v3.x, -v3.z); n3.fromBufferAttribute(Nn, i);
        const hx = n3.x, hn = -n3.z, rx = hx * cg - hn * sg, rn = hx * sg + hn * cg;
        n3.set(rx / su, n3.y, -rn / sv).normalize(); Nn.setXYZ(i, n3.x, n3.y, n3.z);
      }
      punto(v3); P.setXYZ(i, v3.x, v3.y, v3.z);
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    m.geometry = g;
    m.matrixAutoUpdate = false; m.matrix.copy(inv.copy(m.parent.matrixWorld).invert()); m.matrixWorldNeedsUpdate = true;
  };
  const instancias = (m) => {
    m.updateWorldMatrix(true, false);
    const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M); M.premultiply(m.matrixWorld); M.decompose(p, q, s);
      punto(p); q.premultiply(qGiro); M.compose(p, q, s); m.setMatrixAt(i, M);
    }
    m.instanceMatrix.needsUpdate = true;
    m.matrixAutoUpdate = false; m.matrix.copy(inv.copy(m.parent.matrixWorld).invert()); m.matrixWorldNeedsUpdate = true;
    m.computeBoundingSphere(); m.computeBoundingBox?.();
  };
  const deformar = (desde = raiz) => {
    desde.updateWorldMatrix(true, true);
    const nuevos = [];
    desde.traverse((o) => { if ((o.isMesh || o.isLine || o.isPoints) && !hecho.has(o)) nuevos.push(o); });
    for (const o of nuevos) { hecho.add(o); if (o.isInstancedMesh) instancias(o); else malla(o); if (sinSombra) o.castShadow = false; }
    return nuevos.length;
  };
  const cola = [], vigilado = new WeakSet();
  const vigilar = (r) => r.traverse((o) => {
    if (vigilado.has(o)) return; vigilado.add(o);
    o.addEventListener('childadded', (e) => { cola.push(e.child); vigilar(e.child); });
  });
  return {
    punto,
    // para mallas que se agregan ya apoyadas en el relieve (no se vuelven a deformar)
    ignorar(o) { hecho.add(o); },
    // deforma todo lo que hay y empieza a vigilar lo que se agregue
    empezar() { const n = deformar(); vigilar(raiz); return n; },
    // cada cuadro, antes de dibujar
    procesar() { let n = 0; while (cola.length) { const o = cola.pop(); if (o.parent) n += deformar(o); } return n; },
    geo(g) { g = g.clone(); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { punto(v3.fromBufferAttribute(P, i)); P.setXYZ(i, v3.x, v3.y, v3.z); } return g; },
    // colisionador {type:'cyl', x, z, r, h, y0} o caja {x, y, z, hx, hy, hz, rot} en coordenadas de origen -> física
    choque(phys, c) {
      const [X, N] = W(c.x, -c.z), h = altura(X, N);
      if (c.type === 'cyl') phys.addCylinder(X, -N, c.r, c.h, (c.y0 || 0) + h);
      else { const [su, sv] = escala(c.x, -c.z); phys.addBox(X, c.y + h, -N, c.hx * su, c.hy, c.hz * sv, (c.rot || 0) + giro); }
    },
  };
}
