// Árboles de la CIUDAD DISEÑADA: en plazas y parques (lotes tipo parque) y salpicados en el campo alrededor.
// Árbol bajo de polígonos estilo San Andreas (tronco + copa facetada), todos en dos mallas instanciadas.
import { PERFIL } from './perfil.js';
import * as THREE from 'three';
import * as G from '../../lib/geo.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeTreeGeometries, treeParts } from '../vegetation.js';

// extra: { arboles: [[x, z, escala]] puestos a mano o por datos reales, sinCampo(x, z): zonas sin árboles al azar }
export function crearVerde(data, suelo, lotes, phys, scene, evitar = () => false, extra = {}, cfg = null) {
  const { altura, nivelAgua } = suelo;
  const pts = [];
  // plazas y parques: un árbol cada ~11 m, con un poco de desorden
  for (const [k, L] of lotes.entries()) {
    if (L.tipo !== 'parque') continue;
    const r = G.rng(500 + k), xs = L.poly.map((p) => p[0]), zs = L.poly.map((p) => p[1]);
    for (let x = Math.min(...xs) + 6; x < Math.max(...xs) - 4; x += 11) for (let z = Math.min(...zs) + 6; z < Math.max(...zs) - 4; z += 11) {
      const p = [x + (r() - 0.5) * 7, z + (r() - 0.5) * 7];
      if (r() < 0.75 && !extra.sinCampo?.(p[0], p[1]) && G.pointInPoly(p, L.poly) && G.distToPoly(p, L.poly) > 3) pts.push([p[0], p[1], 0.7 + r() * 0.5]);
    }
  }
  // islas del lago: arboladas (como la del Lago del Fuerte)
  for (const a of suelo.meta.agua) for (const [k, isla] of (a.islas ?? []).entries()) {
    const r = G.rng(900 + k), xs = isla.map((p) => p[0]), zs = isla.map((p) => p[1]);
    for (let x = Math.min(...xs) + 4; x < Math.max(...xs) - 3; x += 8) for (let z = Math.min(...zs) + 4; z < Math.max(...zs) - 3; z += 8) {
      const p = [x + (r() - 0.5) * 6, z + (r() - 0.5) * 6];
      if (r() < 0.85 && G.pointInPoly(p, isla) && G.distToPoly(p, isla) > 6) pts.push([p[0], p[1], 0.9 + r() * 0.8]);
    }
  }
  // árboles de datos reales (p. ej. las copas de la foto satelital en la zona del dique)
  for (const t of extra.arboles ?? []) if (nivelAgua(t[0], t[1]) == null) pts.push(t);
  // campo de alrededor: grupitos de árboles sueltos (fuera de las manzanas y del agua)
  const { meta } = suelo, c = meta.cerca, r = G.rng(42);
  for (let n = 0; n < 900; n++) {
    const x = c.x0 + 40 + r() * (c.nx * c.paso - 80), z = c.z0 + 40 + r() * (c.ny * c.paso - 80);
    if (nivelAgua(x, z) != null || extra.sinCampo?.(x, z) || lotes.some((L) => G.pointInPoly([x, z], L.poly))) continue;
    for (let k = 0; k < 3 + Math.floor(r() * 5); k++) pts.push([x + (r() - 0.5) * 24, z + (r() - 0.5) * 24, 0.7 + r() * 0.7]);
  }
  // ningún árbol sobre una calle o camino (grilla de 50 m con los tramos que pasan por cada celda)
  const PA = data.red.paso, E = data.red.esquinas.map(([x, z]) => [x * PA, z * PA]), celdas = new Map(), C = 50;
  for (const [a, b, w] of data.red.tramos) {
    const A = E[a], B = E[b], r = w / 2 + 3;
    for (let i = Math.floor((Math.min(A[0], B[0]) - r) / C); i <= Math.floor((Math.max(A[0], B[0]) + r) / C); i++)
      for (let j = Math.floor((Math.min(A[1], B[1]) - r) / C); j <= Math.floor((Math.max(A[1], B[1]) + r) / C); j++) {
        const k = i + ',' + j; if (!celdas.has(k)) celdas.set(k, []); celdas.get(k).push([A, B, r]);
      }
  }
  const enCalle = (x, z) => (celdas.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? []).some(([A, B, r]) => G.distToSeg([x, z], A, B) < r);
  for (let i = pts.length - 1; i >= 0; i--) if (evitar(pts[i][0], pts[i][1]) || (!pts[i][4] && enCalle(pts[i][0], pts[i][1]))) pts.splice(i, 1);   // ([4] = árbol de vereda)
  // tres especies: frondoso (el de siempre), eucalipto (alto, tronco claro, copa rala arriba) y álamo (copa alta y
  // angosta). Los puntos con especie vienen como [x, z, escala, 'eucalipto' | 'alamo'].
  const copaEuc = mergeGeometries([[0.4, 11.2, 0.2, 2.3], [-0.9, 12.8, 0.5, 2.0], [0.6, 14.3, -0.6, 1.8], [-0.2, 9.6, -0.8, 1.7]].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 0).scale(1, 0.8, 1).translate(x, y, z)));
  const ESPECIES = {
    frondoso: { tronco: new THREE.CylinderGeometry(0.22, 0.32, 3, 6).translate(0, 1.5, 0), copa: new THREE.IcosahedronGeometry(2.1, 1).scale(1, 0.85, 1).translate(0, 4.4, 0),
      ct: 0x6b5138, verdes: [0x4f7a34, 0x5d8a3a, 0x6b8f3f, 0x48703a, 0x7a9446], alto: 3 },
    eucalipto: { tronco: new THREE.CylinderGeometry(0.16, 0.34, 12, 6).translate(0, 6, 0), copa: copaEuc,
      ct: 0xd8d0c0, verdes: [0x667a4e, 0x71845a, 0x5d7048, 0x7a8b60], alto: 12 },
    alamo: { tronco: new THREE.CylinderGeometry(0.15, 0.25, 3, 6).translate(0, 1.5, 0), copa: new THREE.IcosahedronGeometry(1.4, 1).scale(1, 4.2, 1).translate(0, 7.5, 0),
      ct: 0x6b5138, verdes: [0x7a8f45, 0x8a9a4c, 0x6f8640], alto: 3 },
  };
  // detalle por distancia, árbol por árbol (cada ~0,3 s, desde la cámara): a menos de CERCA m el árbol del juego de la
  // plaza (vegetation.js: racimos de hojas con textura, corteza, sombra con la forma de las hojas); hasta MEDIO, copa de
  // 20 triángulos y tronco de 3 caras; hasta LEJOS, sólo una mancha de copa (8 triángulos); más lejos no se dibuja.
  // Cada nivel es una malla instanciada que se rellena con los árboles que le tocan.
  // especie del mapa -> tipo de árbol de la plaza, y escala (las copas de la plaza son más grandes)
  const COMO_PLAZA = { frondoso: ['leafy', 0.85], eucalipto: ['big', 1.25], alamo: ['conifer', 0.9] };
  const partes = cfg ? treeParts(cfg, makeTreeGeometries(7, 1)) : null;
  // los de lejos no tienen la textura de hojas ni la de corteza: se les aplica su color promedio (medido: las hojas
  // dejan ~1/3 del color y lo corren al verde; la corteza es un marrón grisáceo) para que no desentonen
  const TEX_HOJAS = new THREE.Color().setRGB(0.32, 0.41, 0.25), CORTEZA = new THREE.Color().setRGB(0.19, 0.15, 0.1);
  const { cerca: CERCA, medio: MEDIO, lejos: LEJOS } = PERFIL.arboles;   // (perfil.js)
  const caja = (geo) => { const b = geo.clone(); b.computeBoundingBox(); const bb = b.boundingBox; return [bb.getCenter(new THREE.Vector3()), bb.getSize(new THREE.Vector3())]; };
  const g = new THREE.Group(); g.name = 'arboles';
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const especies = [];
  for (const [nombre, E] of Object.entries(ESPECIES)) {
    const lista = pts.filter((t) => (t[3] ?? 'frondoso') === nombre); if (!lista.length) continue;
    const matT = new THREE.MeshStandardMaterial({ color: cfg ? CORTEZA : E.ct, roughness: 1, flatShading: true });
    const matC = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const [cc, tt] = caja(E.copa);
    const copaMedio = new THREE.IcosahedronGeometry(0.5, 0).scale(tt.x, tt.y, tt.z).translate(cc.x, cc.y, cc.z);
    const copaLejos = new THREE.OctahedronGeometry(0.5, 0).scale(tt.x, tt.y, tt.z).translate(cc.x, cc.y, cc.z);
    const troncoMedio = new THREE.CylinderGeometry(0.2, 0.3, E.alto, 3).translate(0, E.alto / 2, 0);
    const n = lista.length, mats = new Float32Array(n * 16), cols = new Float32Array(n * 3), pos = new Float32Array(n * 2);
    const [tipo, esc] = COMO_PLAZA[nombre] ?? ['leafy', 1], matsP = new Float32Array(n * 16), colsP = new Float32Array(n * 3);
    const paleta = cfg ? (tipo === 'conifer' ? cfg.trees.coniferColors : cfg.trees.leafColors) : [0xffffff];
    const M = new THREE.Matrix4();
    lista.forEach(([x, z, kk], i) => {
      p.set(x, altura(x, z), -z); q.setFromAxisAngle(up, (x * 7.1 + z * 3.3) % 6.28); s.setScalar(kk);
      M.compose(p, q, s).toArray(mats, i * 16); pos[i * 2] = x; pos[i * 2 + 1] = z;
      s.setScalar(kk * esc); M.compose(p, q, s).toArray(matsP, i * 16);
      col.setHex(paleta[(i * 7) % paleta.length]).toArray(colsP, i * 3);
      (cfg ? col.setHex(paleta[(i * 7) % paleta.length]).multiply(TEX_HOJAS) : col.setHex(E.verdes[i % E.verdes.length])).offsetHSL(0, 0, ((i * 37) % 10) / 100 - 0.05).toArray(cols, i * 3);   // (mismos verdes que el árbol de cerca)
      if (i % 2 === 0) phys.addCylinder(x, -z, 0.35 * kk, E.alto * kk, p.y);
    });
    const im = (geo, mt, nombreM, color, sombra) => {
      const o = new THREE.InstancedMesh(geo, mt, n); o.name = nombreM; o.count = 0; o.frustumCulled = false;
      if (color) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      o.castShadow = sombra; o.receiveShadow = true; g.add(o); return o;
    };
    // de cerca: las piezas del árbol de la plaza (cada pieza con la lista de árboles que la usan)
    const cerca = partes ? partes[tipo].map(([geo, mt, nom, tinted, pick]) => {
      const usa = new Uint8Array(n); let cuantos = 0; for (let i = 0; i < n; i++) if (!pick || pick(null, i)) { usa[i] = 1; cuantos++; }
      const o = new THREE.InstancedMesh(geo, mt, Math.max(1, cuantos)); o.name = nom + ' (' + nombre + ')'; o.count = 0; o.frustumCulled = false;
      o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cuantos) * 3).fill(1), 3);
      o.castShadow = true; o.receiveShadow = true; if (mt.userData.depth) o.customDepthMaterial = mt.userData.depth;
      o.userData = { usa, tinted }; g.add(o); return o;
    }) : null;
    especies.push({ n, mats, cols, pos, matsP, colsP, cerca, niveles: [
      [im(E.tronco, matT, 'troncos ' + nombre, false, true), im(E.copa, matC, 'copas ' + nombre, true, true)],
      [im(troncoMedio, matT, 'troncos medio ' + nombre, false, false), im(copaMedio, matC, 'copas medio ' + nombre, true, false)],
      [im(copaLejos, matC, 'copas lejos ' + nombre, true, false)],
    ] });
  }
  scene.add(g);
  const actualizar = (x, z) => {
    for (const E of especies) {
      const k = [0, 0, 0], kc = E.cerca ? E.cerca.map(() => 0) : null;
      for (let i = 0; i < E.n; i++) {
        const d = Math.hypot(E.pos[i * 2] - x, E.pos[i * 2 + 1] - z);
        const nv = d < CERCA ? 0 : d < MEDIO ? 1 : d < LEJOS ? 2 : -1; if (nv < 0) continue;
        if (nv === 0 && E.cerca) {   // árbol de la plaza
          E.cerca.forEach((o, pi) => {
            if (!o.userData.usa[i]) return;
            const sl = kc[pi]++;
            o.instanceMatrix.array.set(E.matsP.subarray(i * 16, i * 16 + 16), sl * 16);
            if (o.userData.tinted) o.instanceColor.array.set(E.colsP.subarray(i * 3, i * 3 + 3), sl * 3);
          });
          continue;
        }
        const slot = k[nv]++;
        for (const o of E.niveles[nv]) {
          o.instanceMatrix.array.set(E.mats.subarray(i * 16, i * 16 + 16), slot * 16);
          if (o.instanceColor) o.instanceColor.array.set(E.cols.subarray(i * 3, i * 3 + 3), slot * 3);
        }
      }
      E.niveles.forEach((nv, j) => { for (const o of nv) { o.count = k[j]; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } });
      E.cerca?.forEach((o, pi) => { o.count = kc[pi]; o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; });
    }
  };
  return { grupo: g, cuenta: pts.length, actualizar };
}
