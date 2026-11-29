// Carteles de esquina de Tandil, hechos por código (sin modelos bajados).
// Caño a franjas azul/blanco con base y tapón; por cada calle una "bandera": placa del
// nombre a un lado del caño y placa cuadrada con la flecha del otro, en el mismo plano,
// con grosor real y ménsulas al caño. Las dos banderas van a 90° y a distinta altura.
// Caños, bases, cuerpos de placa y ménsulas instanciados; las caras impresas (canvas)
// se comparten entre carteles iguales.
// Numeración: public/data/streets-numbers.json (aproximada, se corrige a mano).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../lib/geo.js';

export function buildStreetSigns(map, layout, numbers, cfg) {
  const C = cfg.streetSigns, S = cfg.streets;
  const group = new THREE.Group(); group.name = 'carteles';
  const colliders = [], signs = [];
  group.userData.colliders = colliders; group.userData.signs = signs;
  if (!C?.enabled) return group;
  const y0 = S.curbHeight;

  // ---- esquinas: vértice del cordón entre dos calles con distinto nombre ----
  const corners = [];
  for (const b of layout.blocks) {
    const ring = b.curbRaw, n = ring.length;
    for (let i = 0; i < n; i++) {
      const ip = (i - 1 + n) % n;
      const A = b.names[ip], B = b.names[i];
      if (b.isZone[ip] || b.isZone[i] || !A || !B || A === B) continue;
      corners.push({ b, V: ring[i], A, B, d1: G.norm(G.sub(ring[i], ring[ip])), d2: G.norm(G.sub(ring[(i + 1) % n], ring[i])) });
    }
  }
  const pc = layout.plazaBlock ? G.centroid(layout.plazaBlock.ring) : [0, 0];
  let list = corners.filter((c) => G.dist(c.V, pc) <= (C.radius ?? 1e9));
  // un solo cartel por cruce: en la esquina de donde vienen los autos (aguas arriba de las dos calles;
  // si una es doble mano manda la otra). Las 4 esquinas de un cruce = mismo par de nombres y a < 30 m
  if (C.onePerCrossing !== false) {
    const groups = [];
    for (const c of list) {
      const key = [c.A, c.B].sort().join('|');
      const g = groups.find((x) => x.key === key && G.dist(x.items[0].V, c.V) < 30);
      if (g) g.items.push(c); else groups.push({ key, items: [c] });
    }
    list = groups.map((g) => {
      const X = g.items.reduce((s, c) => G.add(s, G.mul(c.V, 1 / g.items.length)), [0, 0]);
      const dA = trafficDir(g.items[0].A, X), dB = trafficDir(g.items[0].B, X);
      const score = (c) => { const v = G.sub(c.V, X); return (dA ? G.dot(v, dA) : 0) + (dB ? G.dot(v, dB) : 0); };
      return g.items.slice().sort((x, y) => score(x) - score(y))[0];
    });
  }
  if (C.testOnly) {
    const want = new Set(C.testCorner);
    const match = corners.filter((c) => want.has(c.A) && want.has(c.B));
    list = [match.find((c) => c.b.kind === 'plaza') || match[0]].filter(Boolean);
  }

  // ---- datos por calle: sentido de circulación y cuadras ----
  function trafficDir(name, P) {
    let best = null;
    for (const s of map.streets) {
      if (s.name !== name) continue;
      for (let k = 0; k + 1 < s.pts.length; k++) {
        const d = G.distToSeg(P, s.pts[k], s.pts[k + 1]);
        if (!best || d < best.d) best = { d, s, dir: G.norm(G.sub(s.pts[k + 1], s.pts[k])) };
      }
    }
    if (!best) return null;
    const ow = best.s.oneway;
    if (!(ow === 'yes' || ow === '1' || ow === 'true' || ow === '-1')) return null; // doble mano
    return G.mul(best.dir, (best.s.fwd === false ? -1 : 1) * (ow === '-1' ? -1 : 1));
  }
  function blockNumbers(name, P) {
    const cs = numbers?.[name]?.cuadras || [];
    let J = null, bd = 14;
    for (const q of cs) for (const e of q.extremos || []) { const d = G.dist(e, P); if (d < bd) { bd = d; J = e; } }
    if (!J) return { J: P, list: [] };
    return { J, list: cs.filter((q) => (q.extremos || []).some((e) => G.dist(e, J) < 3)) };
  }

  // ---- caras impresas (canvas) ----
  const H = C.plateHeight, PX = 2048;               // px por metro
  const label = (name) => {
    let s = name;
    for (const [k, v] of Object.entries(C.abbreviations || {})) s = s.split(k).join(v);
    return C.upperCase ? s.toUpperCase() : s;
  };
  function canvasPlate(Wm) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(Wm * PX); cv.height = Math.round(H * PX);
    const g = cv.getContext('2d'), W = cv.width, Hc = cv.height;
    g.fillStyle = C.plateColor; g.fillRect(0, 0, W, Hc);
    // borde blanco fino, redondeado, un poco adentro del canto
    const m = 0.011 * PX, r = C.plateCorner * 0.8 * PX;
    g.strokeStyle = C.textColor; g.lineWidth = C.borderWidth * PX;
    g.beginPath(); g.roundRect(m, m, W - 2 * m, Hc - 2 * m, r); g.stroke();
    g.fillStyle = C.textColor;
    return { cv, g, W, Hc };
  }
  const fitText = (g, txt, px, cx, cy, maxW, align) => {
    g.font = `bold ${px}px ${C.font}`; g.textBaseline = 'alphabetic'; g.textAlign = align;
    const w = g.measureText(txt).width, k = Math.min(1, maxW / Math.max(1, w));
    g.save(); g.translate(cx, cy); g.scale(k, 1); g.fillText(txt, 0, 0); g.restore();
  };
  const matCache = new Map();
  const toMat = (key, cv) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.05 });
    matCache.set(key, mat); return mat;
  };
  function nameFace(name, numL, numR) {
    const key = ['n', name, numL, numR].join('|');
    if (matCache.has(key)) return matCache.get(key);
    const { cv, g, W, Hc } = canvasPlate(C.nameWidth);
    const pad = 0.028 * PX;
    fitText(g, label(name), Hc * 0.29, W / 2, Hc * 0.43, W - 2 * pad, 'center');
    const np = Hc * 0.27, ny = Hc * 0.85;
    if (numL !== '') fitText(g, String(numL), np, pad, ny, W * 0.4, 'left');
    if (numR !== '') fitText(g, String(numR), np, W - pad, ny, W * 0.4, 'right');
    return toMat(key, cv);
  }
  function arrowFace(dir) {                          // 1 derecha, -1 izquierda, 2 doble
    const key = 'a|' + dir;
    if (matCache.has(key)) return matCache.get(key);
    const { cv, g, W, Hc } = canvasPlate(C.arrowWidth);
    g.save(); g.translate(W / 2, Hc / 2);
    const L = W * 0.34, hl = W * 0.3, hw = Hc * 0.3, sh = Hc * 0.085;
    g.beginPath();
    if (dir === 2) {
      const L2 = W * 0.38, hl2 = W * 0.22, hw2 = Hc * 0.24, sh2 = Hc * 0.065;
      g.moveTo(-L2, 0); g.lineTo(-L2 + hl2, -hw2); g.lineTo(-L2 + hl2, -sh2); g.lineTo(L2 - hl2, -sh2); g.lineTo(L2 - hl2, -hw2);
      g.lineTo(L2, 0); g.lineTo(L2 - hl2, hw2); g.lineTo(L2 - hl2, sh2); g.lineTo(-L2 + hl2, sh2); g.lineTo(-L2 + hl2, hw2);
    } else {
      g.scale(dir, 1);
      g.moveTo(-L, -sh); g.lineTo(L - hl, -sh); g.lineTo(L - hl, -hw); g.lineTo(L, 0); g.lineTo(L - hl, hw); g.lineTo(L - hl, sh); g.lineTo(-L, sh);
    }
    g.closePath(); g.fill(); g.restore();
    return toMat(key, cv);
  }

  // ---- geometrías (en coordenadas de la bandera: x = a lo largo, y = arriba, z = normal) ----
  const T = C.plateThickness, R = C.poleRadius, gap = C.plateGapToPole;
  const shape = (w) => {
    const s = new THREE.Shape(), r = C.plateCorner, x = -w / 2, y = -H / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + H - r); s.quadraticCurveTo(x + w, y + H, x + w - r, y + H);
    s.lineTo(x + r, y + H); s.quadraticCurveTo(x, y + H, x, y + H - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  const body = (w) => new THREE.ExtrudeGeometry(shape(w), { depth: T, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -T / 2);
  const face = (w, back) => {
    const g = new THREE.ShapeGeometry(shape(w), 4);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / H + 0.5);
    if (back) g.rotateY(Math.PI);
    return g.translate(0, 0, (back ? -1 : 1) * (T / 2 + 0.0006));
  };
  const xName = R + gap + C.nameWidth / 2, xArrow = -(R + gap + C.arrowWidth / 2);
  const geo = {
    nameBody: body(C.nameWidth).translate(xName, 0, 0), arrowBody: body(C.arrowWidth).translate(xArrow, 0, 0),
    nameF: face(C.nameWidth, false).translate(xName, 0, 0), nameB: face(C.nameWidth, true).translate(xName, 0, 0),
    arrowF: face(C.arrowWidth, false).translate(xArrow, 0, 0), arrowB: face(C.arrowWidth, true).translate(xArrow, 0, 0),
  };
  // ménsulas: una arriba y otra abajo de cada placa (planchuela que abraza el canto) +
  // abrazadera alrededor del caño a esa altura
  const hw = [];
  for (const yy of [H / 2 - 0.045, -H / 2 + 0.045]) {
    hw.push(new THREE.CylinderGeometry(R + 0.006, R + 0.006, 0.03, 12).translate(0, yy, 0));
    for (const sgn of [1, -1]) {
      const len = gap + 0.035;
      hw.push(new THREE.BoxGeometry(len, 0.026, T + 0.008).translate(sgn * (R + len / 2), yy, 0));
      hw.push(new THREE.CylinderGeometry(0.006, 0.006, T + 0.014, 6).rotateX(Math.PI / 2).translate(sgn * (R + gap + 0.018), yy, 0)); // bulón
    }
  }
  const hardwareGeo = mergeGeometries(hw.map((g) => g.toNonIndexed()));

  // ---- armado ----
  const flags = [];                                  // matrices de cada bandera
  const faceMeshes = new Map();                      // material -> [geometría, matrices]
  const addFace = (g, mat, M) => {
    const k = g.uuid + mat.uuid;
    if (!faceMeshes.has(k)) faceMeshes.set(k, { g, mat, list: [] });
    faceMeshes.get(k).list.push(M);
  };
  const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
  // bandera de una calle: el nombre sale hacia w (sobre la vereda), la flecha del otro lado
  function addFlag(P, w, name, height) {
    const { J, list: cs } = blockNumbers(name, P);
    const t = trafficDir(name, P);
    // la flecha siempre apunta hacia afuera del caño: su placa va del lado hacia donde
    // circula el tránsito y el nombre del lado contrario (doble mano: queda como venía)
    if (t && G.dot(t, w) > 0) w = G.mul(w, -1);
    Q.setFromAxisAngle(UP, Math.atan2(w[1], w[0]));
    const M = new THREE.Matrix4().compose(new THREE.Vector3(P[0], y0 + height, -P[1]), Q, ONE);
    flags.push(M);
    const sideOf = (sign) => {                        // cara +z (sign 1): la derecha de quien mira es w
      const Rv = G.mul(w, sign);
      let L = '', Rn = '';
      for (const q of cs) { if (G.dot(G.sub(q.centro, J), Rv) > 0) Rn = q.numero; else L = q.numero; }
      const ad = t ? (G.dot(t, Rv) > 0 ? 1 : -1) : (C.twoWayArrow === 'double' ? 2 : 0);
      return { L, Rn, ad };
    };
    for (const [sign, gN, gA] of [[1, geo.nameF, geo.arrowF], [-1, geo.nameB, geo.arrowB]]) {
      const s = sideOf(sign);
      addFace(gN, nameFace(name, s.L, s.Rn), M);
      if (s.ad) addFace(gA, arrowFace(s.ad), M);
    }
  }

  const r = S.curbCornerRadius;
  for (const c of list) {
    const n1 = G.left(c.d1), n2 = G.left(c.d2);
    const k = 1 + G.dot(n1, n2);
    if (k < 0.2) continue;
    const center = G.add(c.V, G.mul(G.add(n1, n2), r / k)); // centro del arco del cordón
    const u = G.norm(G.sub(c.V, center));
    const P = G.add(center, G.mul(u, r - C.cornerOffset));
    signs.push({ p: P, A: c.A, B: c.B });
    // nameOverSidewalk: la placa del nombre sale hacia la vereda de la cuadra (si no, hacia la calle)
    const f = C.nameOverSidewalk ? 1 : -1;
    addFlag(P, G.mul(c.d1, -f), c.A, C.plateTop);
    addFlag(P, G.mul(c.d2, f), c.B, C.plateTop - C.plateGap);
    colliders.push({ type: 'cyl', x: P[0], z: -P[1], r: Math.max(0.08, R * 2), h: C.poleHeight, y0 });
  }
  if (!signs.length) return group;

  const inst = (g, mat, mats, name) => {
    const im = new THREE.InstancedMesh(g, mat, mats.length);
    mats.forEach((M, i) => im.setMatrixAt(i, M));
    im.castShadow = im.receiveShadow = true; im.name = name; group.add(im);
    return im;
  };
  const blue = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.plateColor), roughness: 0.5, metalness: 0.25 });
  const metal = new THREE.MeshStandardMaterial({ color: C.bracketColor, roughness: 0.45, metalness: 0.6 });
  inst(geo.nameBody, blue, flags, 'placas nombre');
  inst(geo.arrowBody, blue, flags, 'placas flecha');
  inst(hardwareGeo, metal, flags, 'ménsulas');
  for (const { g, mat, list: L } of faceMeshes.values()) { const im = inst(g, mat, L, 'cara cartel'); im.castShadow = false; }

  // caño: franjas desde el piso y tramo claro arriba (textura a lo alto del caño)
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 1024;
  const g = cv.getContext('2d'), hex = (c) => '#' + new THREE.Color(c).getHexString();
  g.fillStyle = hex(C.poleTopColor); g.fillRect(0, 0, 4, 1024);
  for (let i = 0; i < C.stripeCount; i++) {
    const yA = 1024 * (1 - (i * C.stripeHeight) / C.poleHeight), yB = 1024 * (1 - ((i + 1) * C.stripeHeight) / C.poleHeight);
    g.fillStyle = hex(i % 2 ? C.poleColorB : C.poleColorA); g.fillRect(0, yB, 4, yA - yB);
  }
  const st = new THREE.CanvasTexture(cv);
  st.colorSpace = THREE.SRGBColorSpace;
  const poleMats = signs.map((s) => new THREE.Matrix4().makeTranslation(s.p[0], y0, -s.p[1]));
  inst(new THREE.CylinderGeometry(R, R, C.poleHeight, 16).translate(0, C.poleHeight / 2, 0),
    new THREE.MeshStandardMaterial({ map: st, roughness: 0.38, metalness: 0.3 }), poleMats, 'caños carteles');
  inst(new THREE.BoxGeometry(C.baseSize, C.baseHeight, C.baseSize).translate(0, C.baseHeight / 2, 0),
    new THREE.MeshStandardMaterial({ color: C.baseColor, roughness: 0.7, metalness: 0.4 }), poleMats, 'bases carteles');
  inst(mergeGeometries([
    new THREE.CylinderGeometry(R + 0.004, R + 0.004, 0.025, 16).translate(0, C.poleHeight + 0.0125, 0),
    new THREE.SphereGeometry(R + 0.004, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, C.poleHeight + 0.025, 0),
  ].map((x) => x.toNonIndexed())), new THREE.MeshStandardMaterial({ color: C.capColor, roughness: 0.4 }), poleMats, 'tapones carteles');
  return group;
}
