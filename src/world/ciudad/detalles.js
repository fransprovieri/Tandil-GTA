// Detalles de calle para que parezca juego y no maqueta (fase 4):
//  - marcas pintadas: línea blanca discontinua al medio de las calles de asfalto, doble línea amarilla en las
//    avenidas (y discontinuas blancas entre carriles), sendas peatonales (cebras) en los cruces;
//  - autos estacionados junto al cordón (con colisión), faroles en la vereda y semáforos donde cruza una avenida.
// Todo sale de red.json (los tramos con su ancho y tipo). Los autos, faroles y semáforos van en celdas de 300 m:
// sólo se dibujan las celdas cerca de la cámara (actualizar(x, z) cada cuadro).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../../lib/geo.js';

const CORDON = 0.16, SOBRE_CALLE = 0.1;
const CELDA = 300, RADIO_VISTA = 520;
const PINTADAS = new Set(['calle', 'grilla', 'avenida']);   // (el adoquín y la tierra no llevan pintura)

// número pseudoaleatorio fijo para (a, b, c)
function azar(a, b, c) {
  let h = 2166136261;
  for (const v of [a, b, c]) { h = Math.imul(h ^ (v | 0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; }
  return (h >>> 0) / 4294967296;
}

function caja(w, h, d, x = 0, y = 0, z = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }

// piezas (geometría local: +x = hacia adelante del auto / hacia la calle en faroles y semáforos)
function piezasAuto() {
  const carro = mergeGeometries([
    caja(4.2, 0.62, 1.76, 0, 0.62, 0),            // carrocería
    caja(2.25, 0.08, 1.56, -0.25, 1.47, 0),       // techo
    caja(0.9, 0.18, 1.7, 1.55, 0.98, 0),          // capot (un escalón)
  ]);
  const oscuro = mergeGeometries([
    caja(2.15, 0.52, 1.5, -0.25, 1.17, 0),        // vidrios
    ...[[1.3, 0.8], [1.3, -0.8], [-1.35, 0.8], [-1.35, -0.8]].map(([x, z]) => { const g = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10); g.rotateX(Math.PI / 2); g.translate(x, 0.33, z); return g; }),
    caja(0.06, 0.16, 1.5, 2.12, 0.5, 0),          // paragolpes
    caja(0.06, 0.16, 1.5, -2.12, 0.5, 0),
  ]);
  const luces = mergeGeometries([caja(0.04, 0.12, 0.3, 2.11, 0.78, 0.62), caja(0.04, 0.12, 0.3, 2.11, 0.78, -0.62)]);
  const traseras = mergeGeometries([caja(0.04, 0.14, 0.32, -2.11, 0.8, 0.6), caja(0.04, 0.14, 0.32, -2.11, 0.8, -0.6)]);
  return { carro, oscuro, luces, traseras };
}
function piezaFarol() {   // poste de 7 m con brazo de 1,8 m hacia la calle y la luminaria
  const poste = new THREE.CylinderGeometry(0.07, 0.11, 7, 6); poste.translate(0, 3.5, 0);
  const brazo = caja(1.8, 0.08, 0.08, 0.9, 6.9, 0);
  const cabeza = caja(0.7, 0.14, 0.32, 1.75, 6.85, 0);
  return mergeGeometries([poste, brazo, cabeza]);
}
function piezasSemaforo() {
  const poste = new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6); poste.translate(0, 1.6, 0);
  const caja_ = caja(0.32, 1.0, 0.36, 0, 3.6, 0);
  const visera = mergeGeometries([0, 1, 2].map((k) => caja(0.12, 0.06, 0.32, 0.22, 3.98 - k * 0.3, 0)));
  const rojo = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 10); rojo.rotateZ(Math.PI / 2); rojo.translate(0.18, 3.9, 0);
  const amarillo = rojo.clone(); amarillo.translate(0, -0.3, 0);
  const verde = rojo.clone(); verde.translate(0, -0.6, 0);
  return { cuerpo: mergeGeometries([poste, caja_, visera]), rojo, amarillo, verde };
}

const COLORES_AUTO = [0xf2f2ee, 0xf2f2ee, 0xe8e8e4, 0xb8bcc0, 0xb0b4b8, 0x8a8e92, 0x5c6066, 0x2a2c30, 0x1d1e22, 0x9c2a24, 0xb8322a,
  0x23385e, 0x2e4c7a, 0x6e2230, 0xcfc4a8, 0x3d5a3a, 0xd9a520, 0x4a7f9e];

export function crearDetalles(data, suelo, phys, scene, evitar = () => false, { soloPintura = false } = {}) {
  const { red } = data, PASO = red.paso, E = red.esquinas.map(([x, z]) => [x * PASO, z * PASO]);
  const { altura, nivelAgua } = suelo;
  const yCalle = (x, z) => { const h = altura(x, z), a = nivelAgua(x, z); return (a != null ? Math.max(h, a + 0.6) : h) + SOBRE_CALLE; };
  const grupo = new THREE.Group(); grupo.name = 'detalles de calle';

  // por esquina: grado, ancho máximo que llega y si llega una avenida
  const grado = new Map(), anchoMax = new Map(), avenida = new Map(), incid = new Map();
  red.tramos.forEach(([a, b, w, tipo], i) => {
    for (const k of [a, b]) {
      grado.set(k, (grado.get(k) || 0) + 1); anchoMax.set(k, Math.max(anchoMax.get(k) || 0, w));
      if (tipo === 'avenida') avenida.set(k, true);
      if (!incid.has(k)) incid.set(k, []); incid.get(k).push(i);
    }
  });
  const recorte = (k) => (grado.get(k) > 2 ? anchoMax.get(k) / 2 + 0.6 : grado.get(k) === 2 ? 0 : 1);

  // ---------- pintura ----------
  const blanco = [], amarillo = [];
  // tira pintada del largo t0..t1 a `off` del eje, ancho `an` (partida cada 6 m para seguir el relieve)
  const tira = (P, a, d, n, t0, t1, off, an) => {
    const k = Math.max(1, Math.ceil((t1 - t0) / 6));
    for (let s = 0; s < k; s++) {
      const u0 = t0 + (t1 - t0) * s / k, u1 = t0 + (t1 - t0) * (s + 1) / k;
      const c0 = G.add(a, G.add(G.mul(d, u0), G.mul(n, off))), c1 = G.add(a, G.add(G.mul(d, u1), G.mul(n, off)));
      const q = [G.add(c0, G.mul(n, an / 2)), G.add(c0, G.mul(n, -an / 2)), G.add(c1, G.mul(n, -an / 2)), G.add(c1, G.mul(n, an / 2))];
      const v = q.map(([x, z]) => [x, yCalle(x, z) + 0.025, -z]);
      for (const j of [0, 1, 2, 0, 2, 3]) P.push(...v[j]);
    }
  };
  const discontinua = (P, a, d, n, t0, t1, off, an, lleno = 3, hueco = 4) => {
    for (let t = t0; t + lleno <= t1; t += lleno + hueco) tira(P, a, d, n, t, t + lleno, off, an);
  };
  red.tramos.forEach(([ia, ib, w, tipo]) => {
    if (!PINTADAS.has(tipo) && tipo !== 'adoquin') return;   // (el adoquín sólo lleva sendas peatonales, como en el centro)
    const a = E[ia], b = E[ib], L = G.dist(a, b); if (L < 1) return;
    if (evitar(...G.lerp2(a, b, 0.5))) return;
    const d = G.norm(G.sub(b, a)), n = G.left(d);
    const ra = recorte(ia), rb = recorte(ib);
    const cebraA = grado.get(ia) > 2, cebraB = grado.get(ib) > 2;
    const t0 = ra + (cebraA ? 4.5 : 0), t1 = L - rb - (cebraB ? 4.5 : 0);
    if (nivelAgua(...G.lerp2(a, b, 0.5)) != null) return;   // (puentes: sin pintura)
    if (tipo === 'adoquin') { /* sin líneas */ }
    else if (tipo === 'avenida' && w >= 11) {
      if (t1 > t0) { tira(amarillo, a, d, n, t0, t1, 0.16, 0.13); tira(amarillo, a, d, n, t0, t1, -0.16, 0.13); }
      if (w >= 14) for (const s of [-1, 1]) discontinua(blanco, a, d, n, t0, t1, s * w / 4, 0.13);
    } else if (w >= 7 && t1 > t0) discontinua(blanco, a, d, n, t0, t1, 0, 0.12);
    // cebras: franjas de 0,5 m cada 1 m, de cordón a cordón, 3 m de largo
    for (const [cebra, r, desde] of [[cebraA, ra, true], [cebraB, rb, false]]) {
      if (!cebra || L < r + 8) continue;
      const tc = desde ? r + 0.6 : L - r - 3.6;
      for (let o = -w / 2 + 0.9; o <= w / 2 - 0.9; o += 1.0) tira(blanco, a, d, n, tc, tc + 3, o, 0.5);
    }
  });
  for (const [P, col, nombre] of [[blanco, 0xeeeee6, 'pintura blanca'], [amarillo, 0xe8b830, 'pintura amarilla']]) {
    if (!P.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
    m.name = nombre; m.receiveShadow = true; grupo.add(m);
  }

  if (soloPintura) { scene.add(grupo); return { grupo, actualizar() {}, cuenta: null }; }

  // ---------- autos, faroles y semáforos (por celdas) ----------
  const celdas = new Map();
  const celda = (x, z) => {
    const k = Math.floor(x / CELDA) + ',' + Math.floor(z / CELDA);
    if (!celdas.has(k)) celdas.set(k, { cx: (Math.floor(x / CELDA) + 0.5) * CELDA, cz: (Math.floor(z / CELDA) + 0.5) * CELDA, autos: [], faroles: [], semaforos: [] });
    return celdas.get(k);
  };
  const libre = (x, z) => nivelAgua(x, z) == null && !evitar(x, z);
  // colisión: todas las cajas juntas en UNA malla (miles de colisionadores sueltos frenan la física)
  const choque = [];
  const cajaChoque = (x, y, z, hx, hy, hz, giro) => { const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2); g.rotateY(giro); g.translate(x, y, -z); choque.push(g.toNonIndexed()); };
  let nAutos = 0, nFaroles = 0, nSemaforos = 0;
  red.tramos.forEach(([ia, ib, w, tipo], i) => {
    const a = E[ia], b = E[ib], L = G.dist(a, b); if (L < 1) return;
    const d = G.norm(G.sub(b, a)), n = G.left(d), ang = Math.atan2(d[1], d[0]);
    const ra = recorte(ia), rb = recorte(ib);
    // autos estacionados a los dos lados (en tierra angosta no)
    const dens = tipo === 'tierra' ? (w >= 7 ? 0.12 : 0) : tipo === 'avenida' ? 0.28 : tipo === 'adoquin' ? 0.45 : 0.36;
    if (dens > 0 && w >= 6.5) {
      for (const lado of [-1, 1]) {
        const off = lado * (w / 2 - 1.25);
        for (let t = ra + 7, k = 0; t <= L - rb - 7; t += 6.2, k++) {
          if (azar(i, k, lado + 5) > dens) continue;
          const tt = t + (azar(i, k, 9) - 0.5) * 0.8;
          const c = G.add(a, G.add(G.mul(d, tt), G.mul(n, off)));
          if (!libre(c[0], c[1])) continue;
          const f = G.add(c, G.mul(d, 1.9)), r = G.add(c, G.mul(d, -1.9));
          const y = yCalle(c[0], c[1]) - SOBRE_CALLE + 0.1, pitch = Math.atan2(yCalle(...f) - yCalle(...r), 3.8);
          const giro = lado < 0 ? ang : ang + Math.PI;   // (de su lado, en el sentido de la mano)
          celda(c[0], c[1]).autos.push({ x: c[0], y, z: c[1], giro, pitch: lado < 0 ? pitch : -pitch, color: COLORES_AUTO[Math.floor(azar(i, k, lado + 11) * COLORES_AUTO.length)] });
          cajaChoque(c[0], y + 0.75, c[1], 2.1, 0.75, 0.9, giro);
          nAutos++;
        }
      }
    }
    // faroles cada ~32 m, alternando de lado (no en tierra)
    if (tipo !== 'tierra') {
      for (let t = ra + 10, k = 0; t <= L - rb - 4; t += 32, k++) {
        const lado = (k + i) % 2 ? 1 : -1, c = G.add(a, G.add(G.mul(d, t), G.mul(n, lado * (w / 2 + 0.45))));
        if (!libre(c[0], c[1])) continue;
        const giro = Math.atan2(-n[1] * lado, -n[0] * lado);   // el brazo mira a la calle
        celda(c[0], c[1]).faroles.push({ x: c[0], y: altura(c[0], c[1]) + CORDON, z: c[1], giro });
        cajaChoque(c[0], altura(c[0], c[1]) + 3.5, c[1], 0.12, 3.5, 0.12, 0);
        nFaroles++;
      }
    }
  });
  // semáforos: en cada cruce (3 o más calles) donde llega una avenida, uno por calle que entra, a la derecha
  for (const [k, lista] of incid) {
    if (!avenida.get(k) || grado.get(k) < 3) continue;
    const N = E[k], r = recorte(k);
    for (const i of lista) {
      const [ia, ib, w, tipo] = red.tramos[i]; if (tipo === 'tierra') continue;
      const otro = E[ia === k ? ib : ia]; if (G.dist(N, otro) < r + 6) continue;
      const u = G.norm(G.sub(otro, N)), v = G.mul(u, -1), der = [v[1], -v[0]];   // quien llega va por -u; su derecha
      const c = G.add(N, G.add(G.mul(u, r + 0.8), G.mul(der, w / 2 + 0.55)));
      if (!libre(c[0], c[1])) continue;
      celda(c[0], c[1]).semaforos.push({ x: c[0], y: altura(c[0], c[1]) + CORDON, z: c[1], giro: Math.atan2(u[1], u[0]) });
      cajaChoque(c[0], altura(c[0], c[1]) + 1.6, c[1], 0.1, 1.6, 0.1, 0);
      nSemaforos++;
    }
  }

  if (choque.length) { const g = mergeGeometries(choque); g.deleteAttribute('normal'); g.deleteAttribute('uv'); phys.addTrimesh(g); }

  // ---------- mallas instanciadas por celda ----------
  const A = piezasAuto(), F = piezaFarol(), S = piezasSemaforo();
  const mat = {
    carro: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.4 }),
    oscuro: new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.25, metalness: 0.3 }),
    luces: new THREE.MeshStandardMaterial({ color: 0xf4f0dc, emissive: 0x605a40, roughness: 0.3 }),
    traseras: new THREE.MeshStandardMaterial({ color: 0xb01a14, emissive: 0x400806, roughness: 0.3 }),
    farol: new THREE.MeshStandardMaterial({ color: 0x8c949a, roughness: 0.5, metalness: 0.6 }),
    semaforo: new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.6 }),
    rojo: new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xc01808, emissiveIntensity: 1.2 }),
    amarillo: new THREE.MeshStandardMaterial({ color: 0x4a3a10, roughness: 0.4 }),
    verde: new THREE.MeshStandardMaterial({ color: 0x103a20, roughness: 0.4 }),
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), uno = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
  const instancias = (geo, material, items, nombre, conColor) => {
    const im = new THREE.InstancedMesh(geo, material, items.length); im.name = nombre; im.castShadow = true; im.receiveShadow = true;
    items.forEach((it, j) => {
      e.set(0, it.giro, it.pitch || 0); q.setFromEuler(e); p.set(it.x, it.y, -it.z);
      im.setMatrixAt(j, m4.compose(p, q, uno));
      if (conColor) im.setColorAt(j, col.setHex(it.color));
    });
    im.computeBoundingSphere(); return im;
  };
  const lista = [];
  for (const c of celdas.values()) {
    const g = new THREE.Group(); g.name = 'celda'; g.userData = c;
    if (c.autos.length) {
      g.add(instancias(A.carro, mat.carro, c.autos, 'autos', true), instancias(A.oscuro, mat.oscuro, c.autos, 'autos (vidrios, ruedas)'),
        instancias(A.luces, mat.luces, c.autos, 'autos (faros)'), instancias(A.traseras, mat.traseras, c.autos, 'autos (luces traseras)'));
    }
    if (c.faroles.length) g.add(instancias(F, mat.farol, c.faroles, 'faroles'));
    if (c.semaforos.length) g.add(instancias(S.cuerpo, mat.semaforo, c.semaforos, 'semáforos'), instancias(S.rojo, mat.rojo, c.semaforos, 'semáforos (rojo)'),
      instancias(S.amarillo, mat.amarillo, c.semaforos, 'semáforos (amarillo)'), instancias(S.verde, mat.verde, c.semaforos, 'semáforos (verde)'));
    // las sombras de los autos sólo cerca (el sol hace sombra en 90 m alrededor del personaje)
    grupo.add(g); lista.push(g);
  }
  scene.add(grupo);
  // sólo las celdas cerca de (x, z norte); de lejos no se ven (y ahorran triángulos)
  const actualizar = (x, z, todo = false) => {
    for (const g of lista) g.visible = todo || Math.hypot(g.userData.cx - x, g.userData.cz - z) < RADIO_VISTA;
  };
  console.log('detalles:', nAutos, 'autos,', nFaroles, 'faroles,', nSemaforos, 'semáforos,', lista.length, 'celdas');
  return { grupo, actualizar, cuenta: { autos: nAutos, faroles: nFaroles, semaforos: nSemaforos } };
}
