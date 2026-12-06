// Calles, veredas y manzanas de la CIUDAD DISEÑADA, apoyadas sobre el relieve (suelo.js).
//  - calles: cada tramo de red.json es una cinta de asfalto de su ancho, que sigue el terreno (y no se hunde en el agua);
//  - manzanas: el área entre calles (red.json) achicada medio ancho de calle de cada lado = el terreno de la manzana,
//    levantado un cordón (vereda); las de tipo parque van con pasto. Devuelve los lotes para poner edificios y árboles.
import * as THREE from 'three';
import * as G from '../../lib/geo.js';

const CORDON = 0.16;        // m de alto de la vereda
const SOBRE_CALLE = 0.1;    // la calle apenas arriba del piso

// partir triángulos hasta que ningún lado pase `max` m (para que sigan el relieve)
function subdividir(tris, max) {
  const out = [];
  const go = (a, b, c, n) => {
    const ab = G.dist(a, b), bc = G.dist(b, c), ca = G.dist(c, a), m = Math.max(ab, bc, ca);
    if (m <= max || n > 7) { out.push(a, b, c); return; }
    if (m === ab) { const p = G.lerp2(a, b, 0.5); go(a, p, c, n + 1); go(p, b, c, n + 1); }
    else if (m === bc) { const p = G.lerp2(b, c, 0.5); go(a, b, p, n + 1); go(a, p, c, n + 1); }
    else { const p = G.lerp2(c, a, 0.5); go(a, b, p, n + 1); go(p, b, c, n + 1); }
  };
  for (let i = 0; i < tris.length; i += 3) go(tris[i], tris[i + 1], tris[i + 2], 0);
  return out;
}
// adoquines grises en hileras trabadas (canvas 256 px = 2 m; la UV de las calles está en metros)
function adoquines() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = "#4c4f52"; g.fillRect(0, 0, 256, 256);
  const filas = 16, h = 256 / filas, w = 26;
  for (let f = 0; f < filas; f++) for (let x = -w; x < 256 + w; x += w) {
    const ox = (f % 2) * w / 2, v = 112 + ((f * 7 + Math.floor(x / w) * 13) % 5) * 9 - 18;
    g.fillStyle = `rgb(${v - 4},${v},${v + 4})`; g.fillRect(x + ox + 1.5, f * h + 1.5, w - 3, h - 3);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function geometria(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}

export function crearCalles(data, suelo, mats, phys, scene, opciones = {}) {
  const { red } = data, PASO = red.paso, E = red.esquinas.map(([x, z]) => [x * PASO, z * PASO]);
  const { altura, nivelAgua } = suelo;
  const yCalle = (x, z) => { const h = altura(x, z), a = nivelAgua(x, z); return (a != null ? Math.max(h, a + 0.6) : h) + SOBRE_CALLE; };
  const grupo = new THREE.Group(); grupo.name = 'calles y manzanas';

  // ---------- calles ----------
  const anchoEnEsquina = new Map();   // la cinta se estira en cada punta medio ancho de la calle más ancha que llega
  const anchoTramo = new Map();       // "i,j" -> ancho (para las veredas)
  for (const [a, b, w] of red.tramos) {
    anchoEnEsquina.set(a, Math.max(anchoEnEsquina.get(a) || 0, w)); anchoEnEsquina.set(b, Math.max(anchoEnEsquina.get(b) || 0, w));
    anchoTramo.set(a + ',' + b, w); anchoTramo.set(b + ',' + a, w);
  }
  const grado = new Map(); for (const [a, b] of red.tramos) { grado.set(a, (grado.get(a) || 0) + 1); grado.set(b, (grado.get(b) || 0) + 1); }
  const pos = [], uv = [], posAv = [], uvAv = [], posT = [], uvT = [], posA = [], uvA = [];
  for (const [ia, ib, w, tipo] of red.tramos) {
    const a = E[ia], b = E[ib], L = G.dist(a, b); if (L < 0.01) continue;
    if (opciones.saltarTramo?.(a, b)) continue;   // (calles que arma otro módulo: el centro real)
    const d = G.norm(G.sub(b, a)), n = G.left(d), h = w / 2 + 0.3;   // (un poco por debajo del cordón)
    // estirar en las puntas (cruces y quiebres) para cubrir la esquina
    const ea = grado.get(ia) > 1 ? (anchoEnEsquina.get(ia) || w) / 2 : 0, eb = grado.get(ib) > 1 ? (anchoEnEsquina.get(ib) || w) / 2 : 0;
    const A = G.sub(a, G.mul(d, ea)), LL = L + ea + eb, k = Math.max(1, Math.ceil(LL / 6));
    const P = tipo === 'avenida' ? posAv : tipo === 'tierra' ? posT : tipo === 'adoquin' ? posA : pos, U = tipo === 'avenida' ? uvAv : tipo === 'tierra' ? uvT : tipo === 'adoquin' ? uvA : uv;
    for (let s = 0; s < k; s++) {
      const t0 = (s / k) * LL, t1 = ((s + 1) / k) * LL;
      const p0 = G.add(A, G.mul(d, t0)), p1 = G.add(A, G.mul(d, t1));
      const q = [G.add(p0, G.mul(n, h)), G.add(p0, G.mul(n, -h)), G.add(p1, G.mul(n, -h)), G.add(p1, G.mul(n, h))];
      const v3 = q.map(([x, z]) => [x, yCalle(x, z), -z]);
      for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...v3[i]); U.push(q[i][0], q[i][1]); }
    }
  }
  // asfalto y adoquín como en el juego de la plaza (streets.js: mismo material y la textura de adoquín de las calles reales)
  const calleMat = mats.asphalt.clone(); calleMat.polygonOffset = true; calleMat.polygonOffsetFactor = -1; calleMat.polygonOffsetUnits = -2;
  const avMat = calleMat.clone(); avMat.color = new THREE.Color(mats.asphalt.color).multiplyScalar(0.9); avMat.polygonOffsetUnits = -3;
  // caminos de tierra: ripio claro, sin textura de asfalto
  const tierraMat = new THREE.MeshStandardMaterial({ color: 0xb09a76, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // adoquín de granito (calles del centro, según Street View): textura hecha acá, ~2 m por repetición
  const CB = opciones.cfg?.streets?.cobbles;
  const adoTex = CB ? new THREE.TextureLoader().load(CB.texture || 'textures/adoquin/color.jpg') : adoquines();
  if (CB) { adoTex.wrapS = adoTex.wrapT = THREE.RepeatWrapping; adoTex.repeat.set(1 / CB.tile, 1 / CB.tile); adoTex.colorSpace = THREE.SRGBColorSpace; adoTex.anisotropy = 8; }
  const adoMat = new THREE.MeshStandardMaterial({ map: adoTex, color: CB?.tint ?? 0xffffff, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  for (const [p, u, m, nombre] of [[pos, uv, calleMat, 'calles'], [posAv, uvAv, avMat, 'avenidas'], [posT, uvT, tierraMat, 'caminos de tierra'], [posA, uvA, adoMat, 'calles de adoquín']]) {
    if (!p.length) continue;
    const geo = geometria(p, u); const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.name = nombre; grupo.add(mesh);
    phys.addTrimesh(geo);
    opciones.ensuciar?.(mesh);   // (la mugre del juego de la plaza, config.grime.ground)
  }

  // ---------- manzanas (lotes) ----------
  // vienen ya calculadas (tools/mapa/ciudad_manzanas.py): ciudad menos calles, sin las caras raras del diseño
  const lotes = [];
  const top = { vereda: [[], []], pasto: [[], []], patio: [[], []] }, lados = [];
  for (const m of data.manzanas) {
    if (opciones.saltar?.(m)) continue;           // (manzanas que arma otro módulo: el centro real)
    let lote = m.pts.map((p) => p.slice());
    if (G.signedArea(lote) < 0) lote.reverse();
    // lados casi alineados se juntan en uno (que no queden en pedacitos donde no entra un lote)
    for (let cambio = true; cambio && lote.length > 3;) {
      cambio = false;
      for (let i = 0; i < lote.length && lote.length > 3; i++) {
        const n = lote.length, a = lote[(i - 1 + n) % n], b = lote[i], c = lote[(i + 1) % n];
        if (G.dist(a, b) < 0.5 || G.dot(G.norm(G.sub(b, a)), G.norm(G.sub(c, b))) > 0.985) { lote.splice(i, 1); cambio = true; break; }
      }
    }
    const A1 = G.signedArea(lote);
    lotes.push({ poly: lote, tipo: m.tipo, zona: m.zona, area: A1, perim: lote.reduce((s, p, i) => s + G.dist(p, lote[(i + 1) % lote.length]), 0) });
    // tapa: triangular y partir para seguir el relieve. Manzana de ciudad: vereda de 3 m alrededor y el corazón
    // de manzana con pasto (patios); plaza o parque: todo pasto.
    const V2 = (pp) => pp.map((p) => new THREE.Vector2(p[0], p[1]));
    const tapa = (cont, agujero, [P, U]) => {
      const tri = THREE.ShapeUtils.triangulateShape(V2(cont), agujero ? [V2(agujero)] : []), all = agujero ? cont.concat(agujero) : cont;
      const flat = []; for (const t of tri) flat.push(all[t[0]], all[t[1]], all[t[2]]);
      // (con agujero earcut puede devolver triángulos en cualquier sentido: se ponen todos mirando arriba)
      const sub = subdividir(flat, 9);
      for (let i = 0; i < sub.length; i += 3) {
        const tr = G.cross(G.sub(sub[i + 1], sub[i]), G.sub(sub[i + 2], sub[i])) < 0 ? [sub[i], sub[i + 2], sub[i + 1]] : [sub[i], sub[i + 1], sub[i + 2]];
        for (const p of tr) { P.push(p[0], altura(p[0], p[1]) + CORDON, -p[1]); U.push(p[0], p[1]); }
      }
    };
    const patio = m.tipo === 'parque' ? null : G.offsetPolygon(lote, lote.map(() => 3));
    const armada = opciones.armada?.(m);   // (veredas, cordón y edificios los arma barrioDiseno.js)
    if (armada) lotes[lotes.length - 1].armado = true;
    if (armada) continue;
    if (opciones.sinTapa?.(m)) lotes[lotes.length - 1].tipo = 'plaza_real';   // (la arma otro módulo; el cordón va igual)
    else if (patio && G.signedArea(patio) > 0.15 * A1 && !patio.some((p, i) => G.dist(p, lote[i]) > 12)) {
      tapa(lote, patio, top.vereda); tapa(patio, null, top.patio);
    } else tapa(lote, null, m.tipo === 'parque' ? top.pasto : top.vereda);
    // cordón: pared del borde, de la vereda hasta abajo del piso
    for (let i = 0; i < lote.length; i++) {
      const a = lote[i], b = lote[(i + 1) % lote.length], L = G.dist(a, b), k = Math.max(1, Math.ceil(L / 5));
      for (let s = 0; s < k; s++) {
        const p0 = G.lerp2(a, b, s / k), p1 = G.lerp2(a, b, (s + 1) / k);
        const t0 = altura(p0[0], p0[1]) + CORDON, t1 = altura(p1[0], p1[1]) + CORDON;
        const v = [[p0[0], t0 - 1.2, -p0[1]], [p1[0], t1 - 1.2, -p1[1]], [p1[0], t1, -p1[1]], [p0[0], t0, -p0[1]]];
        for (const j of [0, 1, 2, 0, 2, 3]) lados.push(...v[j]);
      }
    }
  }
  const pastoMat = mats.grass.clone(); pastoMat.color = new THREE.Color(0xd2e49a);
  const patioMat = mats.grass.clone(); patioMat.color = new THREE.Color(0xc4c58c);
  for (const [[P, U], m, nombre] of [[top.vereda, mats.sidewalk, 'veredas'], [top.pasto, pastoMat, 'plazas'], [top.patio, patioMat, 'patios']]) {
    if (!P.length) continue;
    const geo = geometria(P, U); const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.name = nombre; grupo.add(mesh);
    phys.addTrimesh(geo);
  }
  const ladosGeo = geometria(lados, null); ladosGeo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(lados.length / 3 * 2), 2));
  const ladosMesh = new THREE.Mesh(ladosGeo, mats.concrete); ladosMesh.name = 'cordones'; ladosMesh.receiveShadow = true; grupo.add(ladosMesh);
  phys.addTrimesh(ladosGeo);
  scene.add(grupo);
  const cintas = red.tramos.map(([a, b, w]) => [E[a], E[b], w]);
  return { grupo, lotes, cintas };
}
