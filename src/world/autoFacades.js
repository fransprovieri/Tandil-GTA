// Asignador automático de fachadas 3D (cfg.autoFacades): a cada edificio con frente a la
// calle le elige casas del catálogo (modelos de Meshy) según la cantidad de pisos y el ancho
// del frente, las pega a la línea de vereda y recorta la franja de adelante del volumen
// generado (el resto queda con paredes lisas y techo). Todas las copias de un mismo modelo se
// dibujan juntas (instancias), así 100 casas iguales cuestan casi lo mismo que una.
import { TEX_MAX } from './ciudad/perfil.js';
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { loadModel, saStyleTextures, frontWallZ } from './modelLoader.js';
import { buildFillers } from './fillerBuilding.js';

function clipHalfPlane(poly, origin, n) {
  const out = [], side = (p) => G.dot(G.sub(p, origin), n);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) out.push(G.lerp2(a, b, sa / (sa - sb)));
  }
  return out;
}

// Corta una geometría (no indexada) entre las alturas y0 y y1: los triángulos que cruzan el
// corte se recortan con el plano (interpolando posición, normal, uv y color), así las franjas
// apiladas encajan sin huecos. Se usa para el apilado de pisos de los edificios altos.
function sliceY(geo, y0, y1) {
  const names = Object.keys(geo.attributes), A = names.map((n) => geo.attributes[n]);
  const out = names.map(() => []);
  const vert = (i) => A.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]));
  const pi = names.indexOf('position');
  const lerpV = (p, q, t) => p.map((arr, j) => arr.map((v, k) => v + (q[j][k] - v) * t));
  const clip = (poly, y, keepAbove) => {
    const res = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], sp = keepAbove ? p[pi][1] - y : y - p[pi][1], sq = keepAbove ? q[pi][1] - y : y - q[pi][1];
      if (sp >= 0) res.push(p);
      if ((sp >= 0) !== (sq >= 0)) res.push(lerpV(p, q, sp / (sp - sq)));
    }
    return res;
  };
  const n = geo.attributes.position.count;
  for (let t = 0; t < n; t += 3) {
    let poly = [vert(t), vert(t + 1), vert(t + 2)];
    const ys = poly.map((v) => v[pi][1]);
    if (Math.max(...ys) <= y0 || Math.min(...ys) >= y1) continue;
    poly = clip(clip(poly, y0, true), y1, false);
    for (let k = 1; k + 1 < poly.length; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) v.forEach((arr, j) => out[j].push(...arr));
  }
  const g = new THREE.BufferGeometry();
  names.forEach((nm, j) => g.setAttribute(nm, new THREE.Float32BufferAttribute(out[j], A[j].itemSize)));
  return g;
}

// envolvente convexa 2D (cadena monótona)
function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}

// copia de la geometría con el orden de los triángulos invertido (para las copias espejadas)
const flipped = new WeakMap();
function flipWinding(geo) {
  if (flipped.has(geo)) return flipped.get(geo);
  const g = geo.clone();
  if (g.index) {
    const ix = g.index.array;
    for (let i = 0; i + 2 < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.index.needsUpdate = true;
  } else {
    for (const attr of Object.values(g.attributes)) {
      const a = attr.array, s = attr.itemSize;
      for (let v = 0; v + 2 < attr.count; v += 3) for (let c = 0; c < s; c++) { const t = a[(v + 1) * s + c]; a[(v + 1) * s + c] = a[(v + 2) * s + c]; a[(v + 2) * s + c] = t; }
      attr.needsUpdate = true;
    }
  }
  flipped.set(geo, g);
  return g;
}

// Variante de color de una textura: repinta la pared (el color que más se repite, entre los
// poco saturados) y la carpintería de madera (tonos marrón-naranja) respetando las luces y
// sombras de la textura original. wall / wood: THREE.Color.
function recolorTexture(img, wall, wood) {
  // (en el celular, más chica: ver perfil.js TEX_MAX)
  const k = TEX_MAX ? Math.min(1, TEX_MAX / Math.max(img.width, img.height)) : 1;
  const W = Math.max(1, Math.round(img.width * k)), H = Math.max(1, Math.round(img.height * k)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H), p = d.data;
  // color de pared de referencia: el balde más poblado entre píxeles claros y poco saturados
  const hist = new Map();
  for (let i = 0; i < p.length; i += 16) {
    const r = p[i], gg = p[i + 1], b = p[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2;
    if (l < 90 || l > 245 || (mx - mn) > 0.38 * 255) continue;
    const k = ((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4), e = hist.get(k) || [0, 0, 0, 0];
    e[0]++; e[1] += r; e[2] += gg; e[3] += b; hist.set(k, e);
  }
  let best = null; for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
  if (!best) return null;
  const ref = [best[1] / best[0], best[2] / best[0], best[3] / best[0]], refL = (ref[0] + ref[1] + ref[2]) / 3;
  const refC = ref.map((v) => v - refL);
  const wl = [wall.r * 255, wall.g * 255, wall.b * 255], wlL = (wl[0] + wl[1] + wl[2]) / 3;
  const hsl = { h: 0, s: 0, l: 0 }, woodHSL = wood.getHSL({ h: 0, s: 0, l: 0 }), tmp = new THREE.Color();
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], gg = p[i + 1], b = p[i + 2], L = (r + gg + b) / 3;
    const dc = Math.hypot(r - L - refC[0], gg - L - refC[1], b - L - refC[2]);
    if (dc < 22 && L > refL * 0.45 && L < refL * 1.35) {
      // pared: mismo sombreado, color nuevo (mezcla suave en el borde de la tolerancia)
      const k = L / refL, t = Math.min(1, (22 - dc) / 8);
      for (let c = 0; c < 3; c++) p[i + c] = p[i + c] * (1 - t) + Math.min(255, wl[c] * k) * t;
      void wlL;
      continue;
    }
    tmp.setRGB(r / 255, gg / 255, b / 255).getHSL(hsl);
    if (hsl.h > 0.02 && hsl.h < 0.13 && hsl.s > 0.3 && hsl.l > 0.08 && hsl.l < 0.75) {
      // madera / carpintería: tono y saturación del color nuevo, misma luminosidad
      tmp.setHSL(woodHSL.h, Math.min(1, woodHSL.s * (0.6 + hsl.s * 0.6)), hsl.l * (0.55 + woodHSL.l));
      p[i] = tmp.r * 255; p[i + 1] = tmp.g * 255; p[i + 2] = tmp.b * 255;
    }
  }
  g.putImageData(d, 0, 0);
  return cv;
}

// Saca la "losa de vereda" que Meshy a veces modela delante de la fachada: triángulos que
// están enteros por debajo de yMax y delante del plano de la pared (z > zMin), en coordenadas
// del objeto. Se hace sobre una copia de la geometría (el original queda para otros usos).
function trimFrontSlab(object, zMin, yMax) {
  const v = new THREE.Vector3();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const pos = g.attributes.position, keep = [];
    for (let t = 0; t < pos.count; t += 3) {
      let low = true, front = true;
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, t + k).applyMatrix4(o.matrixWorld); if (v.y > yMax) low = false; if (v.z < zMin) front = false; }
      if (!(low && front)) keep.push(t);
    }
    if (keep.length * 3 === pos.count) return;
    const out = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const s = attr.itemSize, arr = new attr.array.constructor(keep.length * 3 * s);
      keep.forEach((t, i) => arr.set(attr.array.subarray(t * s, (t + 3) * s), i * 3 * s));
      out.setAttribute(name, new THREE.BufferAttribute(arr, s));
    }
    o.geometry = out;
  });
}

export function createAutoFacades(cfg, layout, claimed) {
  const A = cfg.autoFacades;
  const none = { clip: () => null, build: () => [], placements: [] };
  if (!A?.enabled || !A.library?.length) return none;
  const lib = A.library.map((m, k) => ({ ...m, k }));
  // pinOnly: modelo de un edificio puntual (con su cartel): sólo va donde lo fija un pin
  const free = lib.filter((m) => !m.pinOnly);
  const floorsIn = [...new Set(free.filter((m) => !m.corner && !m.stack).map((m) => m.floors))].sort((a, b) => a - b);
  // edificios altos: modelos con 'stack' (planta baja + piso tipo que se repite + remate)
  const tallLib = lib.filter((m) => m.stack);
  const tallFrom = A.tallFrom ?? 3; // desde cuántos pisos se usan los altos
  const center = layout.plazaBlock ? G.centroid(layout.plazaBlock.curbRaw) : [0, 0];
  const levelsOf = (b) => b.levels ?? Math.max(1, Math.round((b.H - 0.8) / 3));

  // distancia del frente a la línea de edificación: negativa = está detrás (se adelanta hasta la
  // línea), positiva = se pasó a la vereda (se lo lleva atrás). Se toma la línea paralela más cercana.
  function snapOffset(mid, d, out) {
    let best = null;
    for (const bk of layout.blocks) for (let i = 0; i < bk.lot.length; i++) {
      if (bk.isZone[i]) continue;
      const p = bk.lot[i], q = bk.lot[(i + 1) % bk.lot.length], e = G.norm(G.sub(q, p));
      if (Math.abs(G.dot(e, d)) < 0.97) continue;
      const off = G.dot(G.sub(mid, p), out);
      if (Math.abs(off) < (A.maxSnap ?? 6) && G.distToSeg(mid, p, q) < 12 && (best === null || Math.abs(off) < Math.abs(best))) best = off;
    }
    return best ?? 0;
  }
  // fondo real de cada pieza (para recortar el edificio viejo hasta ahí)
  const depthOf = (p) => (p.filler ? A.clipDepth ?? 2.5 : Math.max(A.clipDepth ?? 2.5, (A.modelDepths?.[p.m.model.split('/').slice(-2, -1)[0]] ?? 0) + 0.3));
  const rawDepth = (m) => A.modelDepths?.[m.model.split('/').slice(-2, -1)[0]] ?? (A.clipDepth ?? 2.5);
  // para ver si un modelo se mete en la fachada de la otra calle alcanza con su frente: los modelos de
  // Blender son cajas de 6-12 m de fondo y con el fondo entero casi nunca entraban (quedaban moldeables)
  const crossD = (m) => Math.min(rawDepth(m), A.crossDepth ?? 1.5);
  // planta (ancho x fondo) de una pieza y choque con piezas que miran hacia otra calle (esquinas):
  // un modelo hondo en una calle no puede atravesar la fachada de la otra
  const rectOf = (pa, pc, o, D) => [pa, pc, G.sub(pc, G.mul(o, D)), G.sub(pa, G.mul(o, D))];
  const separated = (P, Q) => {
    for (const poly of [P, Q]) for (let i = 0; i < poly.length; i++) {
      const e = G.sub(poly[(i + 1) % poly.length], poly[i]), ax = [-e[1], e[0]];
      const a = P.map((p) => G.dot(p, ax)), b = Q.map((p) => G.dot(p, ax)), l = Math.hypot(...ax) * 0.1;
      if (Math.max(...a) <= Math.min(...b) + l || Math.max(...b) <= Math.min(...a) + l) return true;
    }
    return false;
  };
  const crossesOther = (rect, o, others) => others.concat(cornerRects()).some((q) => (q.always || G.dot(q.out, o) < 0.7) && !separated(rect, rectOf(q.a, q.c, q.out, q.dep ?? (A.clipDepth ?? 2.5))));
  // los modelos de esquina ocupan su rectángulo entero (los dos frentes)
  const cornerRects = () => cornerPlacements.map((p) => ({ a: p.q, c: G.add(p.q, G.mul(p.ePrev, p.wA)), out: G.mul(p.eNext, -1), dep: p.wB, always: true }))
    .concat(placedRects.map((r) => ({ a: r[0], c: r[1], out: G.norm(G.sub(r[0], r[3])), dep: G.dist(r[0], r[3]), always: true })));
  // control final: el frente de la casa tiene que quedar dentro de la línea de edificación de una manzana
  const insideLots = (pt) => layout.blocks.some((bk) => G.pointInPoly(pt, bk.lot));
  const curbDist = (pt) => Math.min(...layout.blocks.map((bk) => G.distToPoly(pt, bk.curb)));

  // color de pared de cada casa: el medido en Street View para ese edificio (o uno de la paleta),
  // mezclado con blanco según 'tint' para teñir el modelo sin oscurecerlo
  const pal = (cfg.buildings.facadeColors || [0xe8dcc8]).map((h) => new THREE.Color(h));
  function tintOf(b, r, f = 1) {
    const s = (A.tint ?? 0.35) * f;
    if (!s) return null;
    const c = b.wallColor ? new THREE.Color(b.wallColor) : pal[Math.floor(r() * pal.length)].clone();
    const mx = Math.max(c.r, c.g, c.b, 0.01);
    c.multiplyScalar(1 / mx);                      // mismo tono, sin oscurecer
    return new THREE.Color(1, 1, 1).lerp(c, s).multiplyScalar(0.97 + r() * 0.06);
  }
  // alto que se VE de cada pieza: los modelos de escala fija tienen su alto real (aunque el lote pida más)
  const realH = (p) => (p.filler || !p.m || p.m.stack ? p.H : (A.fixedScale !== false && p.m.height ? Math.min(p.H || 1e9, p.m.height) : p.H)) || 0;
  // vuelta de la plaza: frentes a menos de ringBand m de la plaza. Ahí no van moldeables (todo con
  // modelos reales, estirados si hace falta) y los huecos chicos se cierran estirando al vecino
  const ringPoly = layout.plazaBlock?.ring;
  const nearRing = (pt) => !!ringPoly && A.ringNoFillers !== false && G.distToPoly(pt, ringPoly) < (A.ringBand ?? 16);
  const ringModel = (w, H, pool) => (pool || []).filter((m) => !m.corner && !m.stack && !m.pinOnly && m.width)
    .map((m) => ({ m, s: Math.abs(Math.log(w / m.width)) * 3 + (H ? Math.abs(Math.log(H / (m.height || H))) : 0) }))
    .sort((x, y) => x.s - y.s)[0]?.m;
  // tramos de las fachadas de facadeModels (con línea): ocupan el frente
  const facadeSegs = (cfg.facadeModels || []).filter((m) => m.line).map((m) => {
    const d0 = G.norm(G.sub(m.line.c, m.line.a));
    return [G.add(m.line.a, G.mul(d0, m.from ?? 0)), G.add(m.line.a, G.mul(d0, m.to ?? G.dist(m.line.a, m.line.c)))];
  });
  const placements = [], clips = new Map(), caps = new Map(); // caps: alto máximo del edificio viejo que queda detrás de sus casas nuevas
  const skipLog = []; // por qué quedó un edificio sin reemplazar (para revisar)
  const cornerDone = new Set(); // esquinas resueltas con un modelo de esquina
  const stats = { buildings: 0, skipped: 0 };
  let last = -1;
  // esquinas: frente a dos calles o frente que llega a la esquina de la manzana (hasta tener
  // modelos de esquina con ochava, ahí quedan raras las casas armadas: se dejan como estaban)
  const blockCorners = layout.blocks.filter((bk) => bk.kind !== 'plaza').flatMap((bk) => bk.lot.filter((_, i) => !bk.isZone[i] && !bk.isZone[(i - 1 + bk.lot.length) % bk.lot.length]));
  const isCorner = (b) => {
    if (b.fronts.length > 1) return true;
    const poly = G.ensureCCW(b.poly), i = b.fronts[0];
    return [poly[i], poly[(i + 1) % poly.length]].some((p) => blockCorners.some((q) => G.dist(p, q) < (A.cornerDistance ?? 6)));
  };
  // modelos sueltos ubicados a mano (config.placedModels, p. ej. Casa de la Cultura): su planta es
  // intocable (ni casas sobre los edificios que tapa, ni rellenos delante)
  const placedRects = (cfg.placedModels || []).map((s) => {
    // at: { lat, lon } o directamente { x, y } en metros (antes sólo lat/lon: los de x/y daban NaN y su
    // rectángulo "chocaba" con todo, así que casi ningún modelo entraba en el mapa)
    const p = s.at.x !== undefined ? [s.at.x, s.at.y] : layout.P.toXY(s.at.lat, s.at.lon), beta = (s.facing * Math.PI) / 180;
    const front = [Math.sin(beta), Math.cos(beta)], right = [-front[1], front[0]], [w, dd] = s.footprint;
    const fl = G.sub(p, G.mul(right, w));
    return G.ensureCCW([p, fl, G.sub(fl, G.mul(front, dd)), G.sub(p, G.mul(front, dd))]);
  });
  const underPlaced = (b) => placedRects.some((r) => G.pointInPoly(G.centroid(b.poly), r) || b.poly.filter((q) => G.pointInPoly(q, r)).length >= 2);
  const levelOk = (b) => levelsOf(b) <= (A.maxLevels ?? 2) || (tallLib.length && levelsOf(b) >= tallFrom && levelsOf(b) <= (A.maxTallLevels ?? 14));
  const near = (b) => b.fronts?.length && !claimed(b) && !underPlaced(b) && levelOk(b) && G.dist(G.centroid(b.poly), center) <= (A.radius ?? 1e9);

  // ---- esquinas: un modelo de esquina (edificio entero: dos frentes + ochava) por edificio ----
  const cornerLib = lib.filter((m) => m.corner);
  const cornerPlacements = [];
  function cornerOf(b) {
    let best = null;
    for (const bk of layout.blocks) {
      if (bk.kind === 'plaza') continue;
      const n = bk.lot.length;
      for (let i = 0; i < n; i++) {
        if (bk.isZone[i] || bk.isZone[(i - 1 + n) % n]) continue;
        const q = bk.lot[i], d = Math.min(...b.poly.map((p) => G.dist(p, q)));
        if (!best || d < best.d) best = { d, q, bk, i };
      }
    }
    if (!best || best.d > (A.cornerDistance ?? 6)) return null;
    const { bk, i, q } = best, n = bk.lot.length;
    const ePrev = G.norm(G.sub(bk.lot[(i - 1 + n) % n], q)), eNext = G.norm(G.sub(bk.lot[(i + 1) % n], q));
    const ext = (e) => Math.max(...b.poly.map((p) => G.dot(G.sub(p, q), e)));
    return { q, ePrev, eNext, wPrev: ext(ePrev), wNext: ext(eNext) };
  }
  // ¿algún pin (modelo fijado a mano) cae sobre un frente de este edificio?
  const pinOnSeg = (p, a, c) => { const L = G.dist(a, c), d = G.norm(G.sub(c, a)), v = G.sub(p.at, a), u = G.dot(v, d); return u > 0.5 && u < L - 0.5 && Math.abs(v[0] * d[1] - v[1] * d[0]) < (p.r ?? 4); };
  const pinOn = (b) => (A.pins || []).some((p) => b.fronts?.some((i) => pinOnSeg(p, b.poly[i], b.poly[(i + 1) % b.poly.length])));
  if (A.corners && cornerLib.length) {
    // modelos de esquina sólo para esquinas bajas (los que hay son de 1-2 pisos); las altas o las
    // que no encajan se llenan como cualquier frente (modelos + moldeables en cada calle)
    const pinnedCorner = (b) => (A.cornerPins || []).some((p) => b.poly.some((q) => G.dist(q, p.at) < (p.r ?? 10)));
    for (const b of layout.buildings.filter((x) => near(x) && isCorner(x) && (levelsOf(x) <= (A.cornerMaxLevels ?? 2) || pinnedCorner(x)))) {
      if (clips.has(b.id)) continue;
      if (pinOn(b)) continue; // tiene un modelo fijado (pin): va como frente común, no como esquina
      const c = cornerOf(b);
      if (!c) continue;
      cornerDone.add(b.id);
      const wA = Math.min(Math.max(c.wPrev, 6), A.cornerMaxWidth ?? 22), wB = Math.min(Math.max(c.wNext, 6), A.cornerMaxWidth ?? 22);
      const lv = levelsOf(b), r = G.rng((b.seed || 1) * 104729 + 3);
      const fl = [...new Set(cornerLib.filter((m) => !m.pinOnly).map((m) => m.floors))].reduce((p, f) => (Math.abs(f - lv) < Math.abs(p - lv) ? f : p), cornerLib[0].floors);
      // esquina fijada a mano (config.autoFacades.cornerPins: { model, at: [x, y] } cerca del cruce real)
      const cpin = (A.cornerPins || []).find((p) => G.dist(p.at, c.q) < (p.r ?? 10) && cornerLib.some((m) => m.model === p.model));
      const pool = cornerLib.filter((m) => m.floors === fl && !m.pinOnly);
      const nearC = cornerPlacements.filter((p) => G.dist(p.q, c.q) < (A.repeatRadius ?? 30) * 2);
      const pick = cpin ? cornerLib.find((m) => m.model === cpin.model)
        : (pool.length ? pool : cornerLib.filter((m) => !m.pinOnly)).map((m) => ({ m, s: nearC.filter((p) => p.m.k === m.k).length * 2 + r() })).sort((x, y) => x.s - y.s)[0].m;
      const nv = pick.variants ?? A.variants ?? 1;
      cornerPlacements.push({ m: pick, q: c.q, ePrev: c.ePrev, eNext: c.eNext, wA, wB, variant: !cpin && nv > 1 ? Math.floor(r() * nv * 0.999) : 0, tint: cpin ? new THREE.Color(1, 1, 1) : tintOf(b, r, nv > 1 ? 0.4 : 1) });
      // se reemplaza el edificio entero (y los superpuestos que caen dentro del modelo)
      clips.set(b.id, 'hide');
      const inside = (p) => { const d = G.sub(p, c.q), u = G.dot(d, c.ePrev), v = G.dot(d, c.eNext); return u > 0.5 && v > 0.5 && u < wA - 0.5 && v < wB - 0.5; };
      for (const o of layout.buildings) if (o !== b && !claimed(o) && !clips.has(o.id) && inside(G.centroid(o.poly))) clips.set(o.id, 'hide');
      stats.buildings++;
    }
  }

  // los que tienen un modelo fijado van primero: así ningún vecino al azar les ocupa el lugar
  const cands = layout.buildings.filter((b) => near(b) && !cornerDone.has(b.id)).sort((x, y) => pinOn(y) - pinOn(x));
  const usedPins = new Set(); // cada modelo fijado va una sola vez (el mapa a veces tiene edificios encimados)
  // atrio de cada emblemático: la franja entre su fachada (el lado más cercano a la línea de
  // edificación) y la calle. Lo que el mapa tenga parado ahí no existe en la realidad.
  const atria = [];
  // zonas sin construir marcadas a mano (config.autoFacades.noBuild: [{ at: [x, y], r }] en metros del mapa)
  const inNoBuild = (pt) => (A.noBuild || []).some((z) => G.dist(pt, z.at) < z.r);
  for (const pl0 of [...layout.buildings.filter((b) => claimed(b)).map((b) => b.poly), ...placedRects]) {
    const pl = G.ensureCCW(pl0), c0 = G.centroid(pl), bk = layout.blocks.find((k) => G.pointInPoly(c0, k.lot));
    if (!bk) continue;
    // sólo el lado más cercano a la línea (la fachada principal); los casos raros van en noBuild
    let best = null;
    for (let i = 0; i < pl.length; i++) {
      const a = pl[i], c = pl[(i + 1) % pl.length]; if (G.dist(a, c) < 4) continue;
      const d = G.norm(G.sub(c, a)), o = [d[1], -d[0]], D = G.distToPoly(G.lerp2(a, c, 0.5), bk.lot);
      if (!best || D < best.D) best = { a, c, o, D };
    }
    if (best && best.D > 3) atria.push([best.a, best.c, G.add(best.c, G.mul(best.o, best.D + 1)), G.add(best.a, G.mul(best.o, best.D + 1))]);
  }
  for (const b of cands) {
    if (clips.has(b.id)) continue; // ya quedó detrás de casas de otro edificio superpuesto
    // edificio parado sobre el atrio de un emblemático (el emblemático queda justo detrás de su
    // frente): en la realidad ahí no hay nada, se saca
    if (inNoBuild(G.centroid(b.poly))) { clips.set(b.id, 'hide'); skipLog.push({ id: b.id, why: 'zona sin construir (noBuild)', at: G.centroid(b.poly) }); continue; }
    if (atria.some((r) => G.pointInPoly(G.centroid(b.poly), r))) { clips.set(b.id, 'hide'); skipLog.push({ id: b.id, why: 'sobre el atrio de un emblemático', at: G.centroid(b.poly) }); continue; }
    const lv = levelsOf(b), floors = floorsIn.reduce((p, f) => (Math.abs(f - lv) < Math.abs(p - lv) ? f : p), floorsIn[0]);
    const tall = tallLib.length && lv >= tallFrom;
    // altos: los apilables (cualquier altura) + los de altura fija que estén a ±1 piso
    const pool = tall ? free.filter((m) => !m.corner && (m.stack || (m.floors >= tallFrom && Math.abs(m.floors - lv) <= (m.exactFloors ? 0 : 1))))
      : free.filter((m) => m.floors === floors && !m.corner && !m.stack);
    const poly = G.ensureCCW(b.poly), n = poly.length, r = G.rng((b.seed || 1) * 7919 + 17);
    const mine = [], cutEdges = [];
    let ok = true, vacant = false;
    for (const i of b.fronts) {
      const a0 = poly[i], c0 = poly[(i + 1) % n], L0 = G.dist(a0, c0);
      if (L0 < (A.minFront ?? 1.5)) continue;
      // ficha del frente (Street View + satélite + mapa), si está clasificado
      const fr = A.useFrontData !== false ? layout.frentes?.[`${b.id}:${i}`] : null;
      if (fr?.tipo === 'emblematico') continue;
      if (fr?.tipo === 'baldio') vacant = true; // terreno vacío: se saca el edificio del mapa entero
      const lvF = fr ? Math.max(1, fr.pisos || 1) : lv;
      const tallF = fr ? fr.tipo === 'edificio' && lvF >= tallFrom && tallLib.length : tall;
      const floorsF = floorsIn.reduce((p, f) => (Math.abs(f - lvF) < Math.abs(p - lvF) ? f : p), floorsIn[0]);
      const poolF = !fr ? pool : fr.tipo === 'baldio' ? []
        : tallF ? free.filter((m) => !m.corner && (m.stack || (m.floors >= tallFrom && Math.abs(m.floors - lvF) <= (m.exactFloors ? 0 : 1))))
          : free.filter((m) => m.floors === floorsF && !m.corner && !m.stack);
      const HF = fr?.alto ?? b.H;
      // cuánto se parece un modelo a lo real (estilo y local en planta baja)
      const tagOf = (m) => A.modelTags?.[m.model.split('/').slice(-2, -1)[0]];
      const mismatch = (m) => { if (!fr) return 0; const t = tagOf(m); if (!t) return 1; const st = fr.estilo === 'racionalista' ? 'moderna' : fr.estilo; return (t[0] !== st ? 2.5 : 0) + (t[1] !== !!fr.local ? 2 : 0); };
      const d = G.norm(G.sub(c0, a0)), out = [d[1], -d[0]]; // derecha del borde = afuera (polígono antihorario)
      const sh = G.mul(out, -snapOffset(G.lerp2(a0, c0, 0.5), d, out));
      // sólo el tramo del frente que queda dentro de la línea de edificación (en las esquinas la
      // punta del edificio se mete en la ochava: esa parte se recorta y queda vereda)
      const okAt = (t) => { const pt = G.add(G.add(G.lerp2(a0, c0, t), sh), G.mul(out, -0.3)); return insideLots(pt) || (G.pointInPoly(pt, b.poly) && curbDist(G.add(G.lerp2(a0, c0, t), sh)) >= 2); };
      const steps = Math.max(2, Math.ceil(L0 / 0.5)); let run = null, best = null;
      for (let s = 0; s <= steps; s++) { const t = s / steps; if (okAt(t)) { run = run ? [run[0], t] : [t, t]; if (!best || run[1] - run[0] > best[1] - best[0]) best = [...run]; } else run = null; }
      if (!best || (best[1] - best[0]) * L0 < (A.minFront ?? 1.5)) continue;
      const a = G.lerp2(a0, c0, best[0]), c = G.lerp2(a0, c0, best[1]), L = G.dist(a, c);
      const R = A.repeatRadius ?? 30, minS = A.minScale ?? 0.85, maxS = A.maxScale ?? 1.2;
      // 1) empaquetar: modelos a su ancho real, uno al lado del otro (variedad: no repetir cerca)
      const seq = []; let rem = L; const m0 = mine.length;
      const nearAt = (u) => { const pt = G.add(G.lerp2(a, c, Math.min(1, u / L)), sh); return [...placements, ...mine].filter((p) => G.dist(G.lerp2(p.a, p.c, 0.5), pt) < R); };
      // modelo fijado a mano en su lugar real (config.autoFacades.pins: { model, at: [x, y] } sobre
      // el frente): va a su ancho, centrado en 'at'; lo que sobra del frente lleva moldeables
      const onFront = (p) => { const v = G.sub(p.at, G.add(a, sh)), u = G.dot(v, d); return u > 0.5 && u < L - 0.5 && Math.abs(G.dot(v, out)) < (p.r ?? 4); };
      // (puede haber varios en el mismo frente: van en orden, con moldeables entre medio)
      const pins = (A.pins || []).filter((p) => !usedPins.has(p) && onFront(p) && lib.some((m) => m.model === p.model))
        .map((p) => ({ p, m: lib.find((m) => m.model === p.model), u: G.dot(G.sub(p.at, G.add(a, sh)), d) })).sort((x, y) => x.u - y.u);
      const pm = pins.length > 0, pin = pins[0]?.p;
      if (pm) {
        let cur = 0;
        pins.forEach(({ p, m, u }, k) => {
          usedPins.add(p);
          const left = L - cur, w = Math.min(m.width, left);
          if (w < 1) return;
          const u0 = Math.max(cur, Math.min(L - w, u - w / 2));
          const gap = u0 - cur;
          if (gap > 0.3) seq.push({ filler: true, w: gap });
          seq.push({ m, w: gap > 0.3 ? w : w + gap, pinned: true, H: p.H });  // un hueco chico se lo come el modelo
          cur = u0 + w;
        });
        if (L - cur > 0.3) seq.push({ filler: true, w: L - cur }); else if (seq.length) seq.at(-1).w += L - cur;
        rem = 0;
      }
      // un edificio del mapa = una pieza: si el frente no es muy largo va UN modelo que entre en el
      // ancho (estirado dentro del margen) o, si ninguno entra, UN moldeable del ancho entero.
      // Sólo los frentes largos (varios edificios juntos en el mapa) se arman con varias piezas.
      if (!pm && A.onePiece !== false && L <= (A.singleMax ?? 20)) {
        const pa0 = G.add(a, sh), others = [...placements, ...mine], nb = nearAt(L / 2);
        const single = poolF.filter((m) => L / m.width >= minS && L / m.width <= (A.singleStretch ?? 1.35))
          .filter((m) => !crossesOther(rectOf(pa0, G.add(pa0, G.mul(d, L)), out, crossD(m)), out, others))
          .map((m) => ({ m, s: Math.abs(Math.log(L / m.width)) * 3 + nb.filter((p) => p.m?.k === m.k).length * 1.5 + (m.k === last ? 2 : 0) + (m.rare ?? 0) + mismatch(m) + r() * 0.8 }))
          .sort((x, y) => x.s - y.s)[0];
        // con ficha que dice estilo/local distinto al modelo, mejor el moldeable a medida
        if (single && (!fr || mismatch(single.m) < 2)) { seq.push({ m: single.m, w: L }); last = single.m.k; } else seq.push({ filler: true, w: L });
        rem = 0;
      }
      for (let guard = 0; rem > 0.05 && guard < 60; guard++) {
        const fits = poolF.filter((m) => m.width * minS <= rem + 1e-6);
        if (!fits.length) break;
        const nb = nearAt(L - rem + 4);
        const ranked = fits.map((m) => ({ m, s: nb.filter((p) => p.m?.k === m.k).length * 1.5 + (m.k === last ? 2 : 0) + (seq.at(-1)?.m === m ? 3 : 0) + (m.rare ?? 0) + mismatch(m) + r() * 1.2 }))
          .sort((x, y) => x.s - y.s).map((x) => x.m);
        // el primero que no se meta en la fachada de la otra calle (esquinas); si ninguno entra,
        // ese pedazo va con un moldeable (que se recorta al fondo que haya)
        const pa0 = G.add(G.add(a, G.mul(d, L - rem)), sh), others = [...placements, ...mine];
        const m = ranked.find((mm) => { const wm = Math.min(mm.width, rem); return !crossesOther(rectOf(pa0, G.add(pa0, G.mul(d, wm)), out, crossD(mm)), out, others); });
        if (!m) { const wf = Math.min(rem, 4); seq.push({ filler: true, w: wf }); rem -= wf; continue; }
        last = m.k;
        const wm = Math.min(m.width, rem); seq.push({ m, w: wm }); rem -= wm;
      }
      // 2) lo que sobra: si es poco se estiran un poco los modelos; si no, va un edificio
      //    moldeable (hecho por código) en un hueco al azar entre ellos
      if (rem > 0.05) {
        const S = seq.reduce((s, x) => s + x.w, 0), f = S ? (S + rem) / S : 0;
        if (seq.length && rem < (A.stretchMax ?? 1.5) && seq.every((x) => x.m && (x.w * f) / x.m.width <= maxS)) seq.forEach((x) => (x.w *= f));
        else if (A.fillers !== false) seq.splice(Math.floor(r() * (seq.length + 1)), 0, { filler: true, w: rem });
      }
      // vuelta de la plaza: sin moldeables. Su ancho se lo come el modelo de al lado (mejor uno no
      // fijado); si el frente queda sin ningún modelo, va el modelo de la biblioteca que mejor entre
      // (con A.noFillers vale para todo el mapa: los moldeables sólo quedan donde no entra ningún modelo)
      if ((A.noFillers || nearRing(G.add(G.lerp2(a, c, 0.5), sh))) && seq.some((x) => x.filler)) {
        if (!seq.some((x) => x.m)) { const mm = ringModel(L, b.H, poolF); if (mm) seq.splice(0, seq.length, { m: mm, w: L }); }
        for (let i = 0; i < seq.length; i++) {
          if (!seq[i].filler) continue;
          const nb = [seq[i - 1], seq[i + 1]].filter((x) => x && x.m);
          const to = nb.find((x) => !x.pinned) || nb[0];
          if (!to) continue;
          to.w += seq[i].w; seq.splice(i, 1); i--;
        }
      }
      // alto del moldeable: el de las casas de al lado (o el del edificio si es alto)
      const hs = seq.filter((x) => x.m?.height).map((x) => x.m.height);
      const fillH = fr ? fr.alto : tall ? b.H : hs.length ? hs.reduce((s, h) => s + h, 0) / hs.length : Math.min(9, Math.max(5, b.H));
      // 3) ubicar en orden a lo largo del frente
      let u = 0;
      for (const sq of seq) {
        const w = sq.w, t0 = u / L, t1 = (u + w) / L; u += w;
        const pa = G.add(G.lerp2(a, c, t0), sh), pc = G.add(G.lerp2(a, c, t1), sh), mid = G.lerp2(pa, pc, 0.5);
        // no pasarse de la vereda: dentro de la línea de edificación, o (si el lote del mapa está
        // corrido) dentro del propio edificio y a 2 m o más del cordón
        const inn = G.add(mid, G.mul(out, -0.3));
        if (!insideLots(inn) && !(G.pointInPoly(inn, b.poly) && curbDist(mid) >= 2)) continue; // (seguridad: ya no debería pasar)
        // no encimar: si ya hay una casa sobre esta misma línea en este lugar (edificios del mapa
        // superpuestos), este pedazo se saltea
        const overlaps = [...placements, ...mine].some((q) => {
          if (G.dot(q.out, out) < 0.9) return false;
          const v = G.sub(mid, G.lerp2(q.a, q.c, 0.5));
          // mismo tramo de calle y a menos de 12 m adelante/atrás (un edificio detrás de otro
          // no tiene frente propio a la calle: no lleva fachada)
          return Math.abs(G.dot(v, out)) < 12 && Math.abs(G.dot(v, d)) < (w + q.w) / 2 - 0.6;
        });
        if (overlaps) continue;
        if (sq.filler) {
          const wv = A.fillerPalette || A.variantWalls || [0xe8dfcf];
          // versión del moldeable según el alto del hueco (pesos en config: fillerStyles)
          const FS = A.fillerStyles || {};
          const table = tallF ? FS.tall || { moderna: 0.6, local: 0.25, antigua: 0.15 }
            : fillH <= 6.6 ? FS.low || { casa: 0.45, local: 0.4, antigua: 0.15 } : FS.mid || { antigua: 0.4, local: 0.35, moderna: 0.25 };
          let x = r() * Object.values(table).reduce((s, v) => s + v, 0), style = Object.keys(table)[0];
          for (const [k, v] of Object.entries(table)) { if ((x -= v) <= 0) { style = k; break; } }
          // con ficha: la versión y el color salen de lo que se ve en Street View
          if (fr) style = { casa: 'casa', local: 'local', baldio: 'muro' }[fr.tipo] || (fr.estilo === 'antigua' ? 'antigua' : 'moderna');
          const wall = fr ? new THREE.Color(fr.color).lerp(new THREE.Color(0xd8d0c0), 0.25).getHex() : wv[Math.floor(r() * wv.length)];
          mine.push({ filler: true, a: pa, c: pc, out, w, H: fillH, seed: (b.seed || 1) * 31 + Math.round(u * 10), style, wall });
          continue;
        }
        const pick = sq.m;
        const nv = pick.variants ?? A.variants ?? 1;
        const variant = nv > 1 ? Math.floor(r() * nv * 0.999) : 0;
        // con variantes de color el teñido por edificio va más suave (si no, se pisan)
        // con ficha: alto real y un toque del color real de la fachada
        const tint = fr ? new THREE.Color(1, 1, 1).lerp(new THREE.Color(fr.color).multiplyScalar(1 / Math.max(0.01, ...new THREE.Color(fr.color).toArray())), 0.3) : tintOf(b, r, nv > 1 ? 0.4 : 1);
        if (sq.pinned) { mine.push({ m: pick, a: pa, c: pc, out, w, H: sq.H ?? HF, dep: rawDepth(pick), mirror: false, variant: 0, tint: new THREE.Color(1, 1, 1), pinned: true }); continue; }
        mine.push({ m: pick, a: pa, c: pc, out, w, H: HF, dep: rawDepth(pick), mirror: (pick.mirror ?? A.mirror ?? true) && r() < 0.5, variant, tint });
      }
      if (!ok) break;
      // recorte del edificio viejo tan profundo como el modelo más hondo de este frente
      const eDepth = Math.max(A.clipDepth ?? 2.5, ...mine.slice(m0).map(depthOf));
      // moldeables: tan hondos como el frente, pero sin atravesar la fachada de la otra calle
      const others = [...placements, ...mine.slice(0, m0)];
      mine.slice(m0).forEach((p) => {
        if (!p.filler) return;
        let D = eDepth;
        while (D > 1.2 && crossesOther(rectOf(p.a, p.c, p.out, D), p.out, others)) D -= 0.5;
        p.depth = D; p.dep = D;
      });
      cutEdges.push({ a, out, depth: eDepth });
    }
    if (!ok || !mine.length) { stats.skipped++; skipLog.push({ id: b.id, why: !ok ? 'fuera de la línea de edificación' : 'sin piezas (frentes cortos o encimados)', at: G.centroid(b.poly), lv: levelsOf(b) }); continue; }
    placements.push(...mine);
    const addClip = (id, e) => { if (clips.get(id) === 'hide') return; if (!clips.has(id)) clips.set(id, []); clips.get(id).push(e); };
    if (vacant) clips.set(b.id, 'hide'); else for (const e of cutEdges) addClip(b.id, e);
    // lo que queda del edificio viejo detrás de sus casas nuevas no asoma por encima de ellas (si no se ve
    // "doble": la fachada nueva y arriba/atrás el volumen viejo con su fachada pintada)
    if (!vacant && A.capOld !== false) caps.set(b.id, Math.max(caps.get(b.id) || 0, ...mine.map(realH)));
    // otros edificios superpuestos detrás de estas casas (OSM + planta satelital + relleno):
    // se recortan con el mismo corte, si no su pared se ve a través de la fachada nueva
    for (const p of mine) { const dp = depthOf(p); for (let t = 0.15; t <= 0.85; t += 0.35) for (const back of [0.5, 1.5, dp * 0.5, dp - 0.4]) {
      const q = G.add(G.lerp2(p.a, p.c, t), G.mul(p.out, -back));
      for (const o of layout.buildings) if (o !== b && !claimed(o) && G.pointInPoly(q, o.poly) && clips.get(o.id) !== 'hide' && !(clips.get(o.id) || []).some((e) => e.src === p)) { addClip(o.id, { a: p.a, out: p.out, src: p, depth: dp }); if (A.capOld !== false && back <= 3) caps.set(o.id, Math.max(caps.get(o.id) || 0, realH(p))); }
    }
    }
    stats.buildings++;
  }
  // ---- huecos del frente: tramos de la línea de edificación sin ningún edificio (lotes vacíos o
  // que no están en el mapa). Se llenan con moldeables: alto de los vecinos, fondo libre ----
  let gapCount = 0;
  if (A.fillGaps !== false) {
    const GP = A.gaps || {};
    const gr = G.rng(9173);
    // huellas de los emblemáticos (modelos propios) y de lo que esté reemplazado por un modelo manual
    // sólo los emblemáticos de verdad frenan el relleno; los edificios ocultos por una fachada nueva
    // (facadeModels) no se dibujan: su frente se rellena, salvo el tramo que ocupa la fachada
    const landmarkIds = new Set((cfg.landmarks || []).flatMap((l) => [l.id, ...(l.replaces || [])]));
    const hiddenIds = new Set(layout.buildings.filter((b) => claimed(b) && !landmarkIds.has(b.id)).map((b) => b.id));
    const landmarkPolys = [...layout.buildings.filter((b) => claimed(b) && landmarkIds.has(b.id)).map((b) => b.poly), ...placedRects];
    for (const bk of layout.blocks) {
      if (bk.kind === 'plaza') continue;
      const lot = bk.lot, nL = lot.length, sgn = G.signedArea(lot) > 0 ? 1 : -1;
      if (G.dist(G.centroid(lot), center) > (A.radius ?? 1e9)) continue;
      for (let i = 0; i < nL; i++) {
        if (bk.isZone[i]) continue;
        const a = lot[i], c = lot[(i + 1) % nL], Le = G.dist(a, c);
        if (Le < (GP.minEdge ?? 4)) continue; // ochavas y bordes chiquitos
        const d = G.norm(G.sub(c, a)), out = sgn > 0 ? [d[1], -d[0]] : [-d[1], d[0]];
        const U = (p) => G.dot(G.sub(p, a), d), V = (p) => G.dot(G.sub(p, a), out);
        const iv = [];
        // lo ya cubierto: casas/moldeables sobre esta línea, modelos de esquina y cualquier edificio que llegue a la línea
        for (const p of placements) if (G.dot(p.out, out) > 0.9 && Math.abs(V(G.lerp2(p.a, p.c, 0.5))) < 4) iv.push([U(p.a), U(p.c)].sort((x, y) => x - y));
        for (const p of cornerPlacements) for (const [e, w] of [[p.ePrev, p.wA], [p.eNext, p.wB]]) { const q2 = G.add(p.q, G.mul(e, w)); if (Math.abs(V(p.q)) < 4 && Math.abs(V(q2)) < 4) iv.push([U(p.q), U(q2)].sort((x, y) => x - y)); }
        for (const [p0, p1] of facadeSegs) if (Math.abs(V(p0)) < 4 && Math.abs(V(p1)) < 4) iv.push([U(p0), U(p1)].sort((x, y) => x - y));
        for (const b of layout.buildings) {
          if (claimed(b)) continue; // los ocultos/reemplazados no ocupan el frente (ahí puede ir un pin)
          const near = b.poly.filter((p) => Math.abs(V(p)) < (GP.touch ?? 3) && U(p) > -2 && U(p) < Le + 2);
          if (near.length >= 2) iv.push([Math.min(...near.map(U)), Math.max(...near.map(U))]);
        }
        iv.sort((x, y) => x[0] - y[0]);
        // huecos = lo que queda libre entre 0 y el largo del borde
        const gaps = []; let cur = 0;
        for (const [u0, u1] of iv) { if (u0 > cur) gaps.push([cur, Math.min(u0, Le)]); cur = Math.max(cur, u1); if (cur >= Le) break; }
        if (cur < Le) gaps.push([cur, Le]);
        // modelos fijados (pins) que caen en un hueco: van a su ancho y el resto del hueco sigue como hueco
        for (let gi = 0; gi < gaps.length; gi++) {
          const [g0, g1] = gaps[gi];
          const pin = (A.pins || []).find((p) => !usedPins.has(p) && Math.abs(V(p.at)) < (p.r ?? 4) && U(p.at) > g0 + 0.5 && U(p.at) < g1 - 0.5);
          const pm = pin && lib.find((m) => m.model === pin.model);
          if (!pm) continue;
          usedPins.add(pin);
          const w = Math.min(pm.width, g1 - g0), u0 = Math.max(g0, Math.min(g1 - w, U(pin.at) - w / 2));
          const pa = G.add(a, G.mul(d, u0)), pc = G.add(a, G.mul(d, u0 + w));
          const nbH = placements.filter((p) => G.dist(G.lerp2(p.a, p.c, 0.5), pin.at) < 25 && G.dot(p.out, out) > 0.9).map((p) => p.H);
          const Hp = pin.H ?? pm.height ?? (nbH.length ? Math.max(...nbH) : 9);
          placements.push({ m: pm, a: pa, c: pc, out, w, H: Hp, dep: rawDepth(pm), mirror: false, variant: 0, tint: new THREE.Color(1, 1, 1), pinned: true });
          gaps.splice(gi, 1, [g0, u0], [u0 + w, g1]); gi++;
        }
        for (let [g0, g1] of gaps) {
          g0 = Math.max(0, g0); g1 = Math.min(Le, g1);
          const Lg = g1 - g0;
          if (Lg < (GP.minGap ?? 2.5)) continue;
          // alto: el de las piezas vecinas sobre esta calle (o uno bajo de casa/local)
          const mid = G.add(a, G.mul(d, (g0 + g1) / 2));
          const nb = placements.filter((p) => G.dist(G.lerp2(p.a, p.c, 0.5), mid) < 25 && G.dot(p.out, out) > 0.9);
          const H = nb.length ? nb.reduce((s, p) => s + p.H, 0) / nb.length : (GP.defaultHeight ?? 6.5);
          // partes de ancho variado (~6-9 m)
          const k = Math.max(1, Math.round(Lg / (GP.pieceWidth ?? 7.5))), ws = Array.from({ length: k }, () => 0.75 + gr() * 0.5), sw = ws.reduce((s, x) => s + x, 0);
          let u = g0;
          for (const wk of ws) {
            const w = (Lg * wk) / sw, pa = G.add(a, G.mul(d, u)), pc = G.add(a, G.mul(d, u + w)); u += w;
            // delante de un emblemático (atrio, explanada, retiro): no se tapa
            // (en la vuelta de la plaza sin el margen de 2 m a los costados: los lotes pegados a un
            // emblemático, como los vecinos del Hotel Dior, también se llenan)
            const ringG = nearRing(G.lerp2(pa, pc, 0.5)), mg = ringG ? -0.3 : 2;
            const deep = rectOf(G.sub(pa, G.mul(d, mg)), G.add(pc, G.mul(d, mg)), out, GP.landmarkDepth ?? 30);
            if (landmarkPolys.some((pl) => pl.some((p) => G.pointInPoly(p, deep)) || deep.some((p) => G.pointInPoly(p, pl)))) continue;
            // ni sobre el atrio de un emblemático (franja entre su fachada y la calle, aunque esté corrido)
            const piece = rectOf(pa, pc, out, 4);
            if (atria.some((at) => !separated(piece, at)) || inNoBuild(G.lerp2(pa, pc, 0.5))) continue;
            // fondo: lo más hondo posible (hasta 10 m) sin meterse en otro edificio ni en la otra calle
            const free = (D) => {
              const rect = rectOf(pa, pc, out, D);
              if (crossesOther(rect, out, placements)) return false;
              return !layout.buildings.some((b) => !hiddenIds.has(b.id) && (b.poly.some((p) => G.pointInPoly(p, rect)) || rect.some((p) => G.pointInPoly(G.lerp2(p, G.lerp2(pa, pc, 0.5), 0.05), b.poly))));
            };
            let D = GP.maxDepth ?? 10; while (D > 2 && !free(D)) D -= 1;
            if (D <= 2) continue;
            const FS = A.fillerStyles || {}, tallG = H > 10.5;
            const table = tallG ? FS.tall || { moderna: 0.6, local: 0.25, antigua: 0.15 } : H <= 6.6 ? FS.low || { casa: 0.45, local: 0.4, antigua: 0.15 } : FS.mid || { antigua: 0.4, local: 0.35, moderna: 0.25 };
            let x = gr() * Object.values(table).reduce((s, v) => s + v, 0), style = Object.keys(table)[0];
            for (const [kk, v] of Object.entries(table)) { if ((x -= v) <= 0) { style = kk; break; } }
            const wv = A.fillerPalette || [0xe8dfcf];
            // huecos con modelos reales (no moldeables): se sortea entre los que mejor entran por ancho y
            // alto, sin repetir el mismo cerca (config.autoFacades.gapModels: false = moldeables como antes)
            let rm = null;
            if (ringG || A.gapModels !== false) {
              const tallH = H > 10.5, nearP = placements.filter((p) => p.m && G.dist(G.lerp2(p.a, p.c, 0.5), mid) < (A.repeatRadius ?? 30));
              rm = lib.filter((mm) => !mm.pinOnly && !mm.corner && mm.width && (tallH ? (mm.stack || (mm.height || 0) > 9) : !mm.stack))
                .map((mm) => ({ mm, s: Math.abs(Math.log(w / mm.width)) * 3 + (mm.stack ? 0 : Math.abs(Math.log(H / (mm.height || H)))) + nearP.filter((p) => p.m.k === mm.k).length * 1.5 + (mm.rare ?? 0) + gr() * 1.2 }))
                .sort((x, y) => x.s - y.s)[0]?.mm || null;
            }
            if (rm) {
              const nv = rm.variants ?? A.variants ?? 1;
              placements.push({ m: rm, a: pa, c: pc, out, w, H: rm.stack ? H : rm.height || H, dep: Math.min(D, rawDepth(rm)), mirror: (rm.mirror ?? A.mirror ?? true) && gr() < 0.5, variant: nv > 1 ? Math.floor(gr() * nv * 0.999) : 0, tint: new THREE.Color(1, 1, 1), gap: true });
              gapCount++; continue;
            }
            placements.push({ filler: true, gap: true, a: pa, c: pc, out, w, H, depth: D, dep: D, seed: Math.round(mid[0] * 13 + mid[1] * 7 + u * 3), style, wall: wv[Math.floor(gr() * wv.length)] });
            gapCount++;
          }
        }
      }
    }
  }
  // vuelta de la plaza: huecos chicos (callejones de 1-4 m entre casas, que en la realidad no existen)
  // se cierran estirando la pieza de la izquierda hasta la siguiente
  if (ringPoly && A.ringNoFillers !== false) {
    const ring = placements.filter((p) => nearRing(G.lerp2(p.a, p.c, 0.5)));
    const lim = A.ringCloseGap ?? 4.5;
    // tope = cualquier otra cosa sobre la línea: casas vecinas, fachadas de facadeModels, modelos
    // ubicados, esquinas y emblemáticos (sus vértices)
    const lmIds = new Set((cfg.landmarks || []).flatMap((l) => [l.id, ...(l.replaces || [])]));
    const stops = [...facadeSegs.flat(), ...placedRects.flat(),
      ...cornerPlacements.flatMap((cp) => [cp.q, G.add(cp.q, G.mul(cp.ePrev, cp.wA)), G.add(cp.q, G.mul(cp.eNext, cp.wB))]),
      ...layout.buildings.filter((b) => lmIds.has(b.id)).flatMap((b) => b.poly)];
    for (const p of ring) {
      const d = G.norm(G.sub(p.c, p.a));
      let fwd = null, back = null;
      for (const q of ring) {
        if (q === p || G.dot(q.out, p.out) < 0.95) continue;
        const v = G.sub(q.a, p.c), along = G.dot(v, d);
        if (along > 0.05 && along < lim && Math.abs(G.dot(v, p.out)) < 1.5 && (!fwd || along < fwd)) fwd = along;
        const vb = G.sub(p.a, q.c), ab = G.dot(vb, d);
        if (ab > -0.3 && ab < lim + 0.5 && Math.abs(G.dot(vb, p.out)) < 1.5) back = -1; // ya hay vecino atrás: lo cierra él
      }
      for (const s of stops) {
        const v = G.sub(s, p.c), along = G.dot(v, d), side = Math.abs(G.dot(v, p.out));
        if (side < 2.5 && along > 0.05 && along < lim && (!fwd || along < fwd)) fwd = along;
        const vb = G.sub(p.a, s), ab = G.dot(vb, d), sb = Math.abs(G.dot(vb, p.out));
        if (back !== -1 && sb < 2.5 && ab > 0.05 && ab < lim && (!back || ab < back)) back = ab;
      }
      if (fwd) p.c = G.add(p.c, G.mul(d, fwd));
      if (back && back > 0) p.a = G.sub(p.a, G.mul(d, back));
      p.w = G.dist(p.a, p.c);
    }
  }
  console.log(`fachadas automáticas: ${stats.buildings} edificios, ${placements.length} casas (${stats.skipped} sin modelo que encaje), ${gapCount} huecos rellenados`);

  // recorte del volumen generado: se saca la franja de adelante que ocupa el modelo
  function clip(b, poly) {
    const list = clips.get(b.id);
    if (!list) return null;
    if (list === 'hide') return 'hide';
    let p = poly;
    for (const e of list) p = clipHalfPlane(p, G.add(e.a, G.mul(e.out, -(e.depth ?? A.clipDepth ?? 2.5))), G.mul(e.out, -1));
    return p.length >= 3 && Math.abs(G.signedArea(p)) > 4 ? p : 'hide';
  }

  function build() {
    const out = [], boxes = [];
    // ---------- carga por distancia ----------
    // El mapa se parte en celdas. Cerca de la cámara: modelos de Meshy y moldeables pintados (se
    // cargan la primera vez que te acercás). Lejos: cajas simples del color de cada fachada con
    // ventanas de textura (LOD), que no dejan huecos y casi no cuestan.
    const ST = A.streaming || {}, CELL = ST.cell ?? 120, SHOW = ST.detailRadius ?? 260, LOAD = ST.loadRadius ?? 300;
    const cellKey = (p) => { const m = G.lerp2(p.a, p.c, 0.5); return Math.floor(m[0] / CELL) + ',' + Math.floor(m[1] / CELL); };
    const cells = new Map();
    const cellOf = (key) => {
      if (!cells.has(key)) {
        const [i, j] = key.split(',').map(Number);
        const detail = new THREE.Group(); detail.name = 'celda ' + key; detail.visible = false;
        cells.set(key, { key, center: [(i + 0.5) * CELL, (j + 0.5) * CELL], detail, models: new Map(), fillers: [], all: [], state: 'lejos', lod: null });
      }
      return cells.get(key);
    };
    for (const p of placements) {
      const c = cellOf(cellKey(p)); c.all.push(p);
      if (p.filler) c.fillers.push(p);
      else { if (!c.models.has(p.m.k)) c.models.set(p.m.k, []); c.models.get(p.m.k).push(p); }
    }
    // colisiones de todo el mapa desde el principio (no dependen de lo cargado)
    for (const p of placements) {
      const mid = G.lerp2(p.a, p.c, 0.5), o3 = [p.out[0], -p.out[1]], rot = Math.atan2(o3[0], o3[1]);
      const depth = p.filler ? (p.depth ?? A.clipDepth ?? 2.5) : 3, lz = -depth / 2, cs = Math.cos(rot), sn = Math.sin(rot);
      const hh = (p.filler || p.m.stack ? p.H : p.m.height || p.m.width * 0.8) / 2;
      boxes.push({ type: 'box', x: mid[0] + lz * sn, z: -mid[1] + lz * cs, y: hh, hx: p.w / 2, hy: hh, hz: depth / 2, rot });
    }

    // modelo preparado UNA sola vez (estilo SA, recorte de vereda, variantes de color, cortes de pisos)
    const prepCache = new Map();
    const prepare = (k) => {
      if (prepCache.has(k)) return prepCache.get(k);
      const m = lib[k];
      const pr = loadModel(m.model).then(({ object }) => {
        if (m.saStyle ?? A.saStyle) saStyleTextures(object, m.saStyle ?? A.saStyle);
        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        // plano de la pared de adelante como referencia del frente
        const wallZ = frontWallZ(object);
        trimFrontSlab(object, wallZ + size.z * 0.02, box.min.y + size.y * 0.035);
        const N = new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -wallZ);
        const Hn = m.height || (m.width * size.y) / size.x; // alto real del modelo
        const meshes = []; object.traverse((o) => { if (o.isMesh) meshes.push(o); });
        // variantes de color: un material por variante (textura repintada: pared y carpintería)
        const walls = (A.variantWalls || []).map((h) => new THREE.Color(h)), woods = (A.variantWoods || []).map((h) => new THREE.Color(h));
        const matFor = new Map();
        const variantMat = (mesh, v) => {
          const key = mesh.uuid + '|' + v;
          if (matFor.has(key)) return matFor.get(key);
          let mat = mesh.material;
          if (v > 0 && mat.map?.image && walls.length && woods.length) {
            const wall = walls[(v * 3 + k) % walls.length], wood = woods[(v * 2 + k * 5) % woods.length];
            const cv = recolorTexture(mat.map.image, wall, wood);
            if (cv) { mat = mat.clone(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = mesh.material.map.flipY; t.anisotropy = 4; mat.map = t; }
          }
          matFor.set(key, mat);
          return mat;
        };
        // cortes de los altos (planta baja / piso tipo / remate), una vez por malla
        const pieceCache = new Map();
        const piecesOf = (mesh) => {
          if (pieceCache.has(mesh)) return pieceCache.get(mesh);
          const St = m.stack, gy = St.ground * size.y, ty = St.top * size.y, fh = (ty - gy) / St.floors;
          const base = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(new THREE.Matrix4().copy(N).multiply(mesh.matrixWorld));
          const pcs = [sliceY(base, -1e9, gy), sliceY(base, gy, gy + fh), sliceY(base, ty, 1e9)];
          pieceCache.set(mesh, pcs); return pcs;
        };
        return { m, k, size, N, Hn, front: m.front ?? 0.05, meshes, variantMat, piecesOf };
      });
      prepCache.set(k, pr);
      return pr;
    };

    // copias de un modelo para una lista de lugares (las de una celda)
    const instantiate = (P, list, group) => {
      const { m, size, N, Hn, front, meshes, variantMat } = P;
      const T = new THREE.Matrix4(), R = new THREE.Matrix4(), S = new THREE.Matrix4(), M = new THREE.Matrix4();
      const nv = m.variants ?? A.variants ?? 1;
      // juegos de instancias por malla: (variante, normal/espejado); el espejado usa la
      // geometría con los triángulos al revés (la escala negativa los deja mirando afuera)
      const sets = [];
      for (let v = 0; v < nv; v++) for (const mir of [false, true]) sets.push({ v, mir, list: list.filter((p) => (p.variant || 0) === v && !!p.mirror === mir) });
      if (m.stack) {
        const St = m.stack, gy = St.ground * size.y, ty = St.top * size.y, fh = (ty - gy) / St.floors, topH = size.y - ty;
        // escala fija en metros: piso tipo = floorHeight, parte de abajo = groundHeight
        const sF = St.floorHeight ? St.floorHeight / fh : null, sG = St.groundHeight ? St.groundHeight / gy : sF;
        for (const mesh of meshes) {
          const pieces = P.piecesOf(mesh);
          sets.forEach(({ v, mir, list: set }) => {
            if (!set.length) return;
            const per = set.map((p) => {
              if (sF) {
                const Hg = gy * sG, Hf = fh * sF, Ht = topH * sF;
                const n = Math.max(1, Math.round((p.H - Hg - Ht) / Hf));
                return { p, sx: p.w / size.x, sz: sF, n, fixed: { Hg, Hf } };
              }
              const s = p.w / size.x, n = Math.max(1, Math.round((p.H / s - gy - topH) / fh));
              const sy = Math.min(1.2, Math.max(0.85, p.H / s / (gy + n * fh + topH))) * s;
              return { p, s, sy, n };
            });
            const counts = [per.length, per.reduce((a, q) => a + q.n, 0), per.length];
            pieces.forEach((geo, pi) => {
              if (!geo.attributes.position.count) return;
              const im = new THREE.InstancedMesh(mir ? flipWinding(geo) : geo, variantMat(mesh, v), counts[pi]);
              let i = 0;
              for (const { p, s, sy, n, sx, sz, fixed } of per) {
                const mid = G.lerp2(p.a, p.c, 0.5), rot = Math.atan2(p.out[0], -p.out[1]);
                T.makeTranslation(mid[0] + p.out[0] * front, 0, -(mid[1] + p.out[1] * front)); R.makeRotationY(rot);
                let mats;
                if (fixed) {
                  const sv = pi === 0 ? sG : sF, from = [0, gy, ty][pi];
                  const ys = pi === 0 ? [0] : pi === 1 ? Array.from({ length: n }, (_, q) => fixed.Hg + q * fixed.Hf) : [fixed.Hg + n * fixed.Hf];
                  S.makeScale(p.mirror ? -sx : sx, sv, sz);
                  mats = ys.map((y) => new THREE.Matrix4().makeTranslation(0, y, 0).multiply(S).multiply(new THREE.Matrix4().makeTranslation(0, -from, 0)));
                } else {
                  S.makeScale(p.mirror ? -s : s, sy, s);
                  const offs = pi === 0 ? [0] : pi === 1 ? Array.from({ length: n }, (_, q) => q * fh) : [gy + n * fh - ty];
                  mats = offs.map((dy) => S.clone().multiply(new THREE.Matrix4().makeTranslation(0, dy, 0)));
                }
                for (const L of mats) { M.copy(T).multiply(R).multiply(L); im.setMatrixAt(i, M); if (p.tint) im.setColorAt(i, p.tint); i++; }
              }
              if (im.instanceColor) im.instanceColor.needsUpdate = true;
              im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
              group.add(im);
            });
          });
        }
        return;
      }
      for (const mesh of meshes) {
        sets.forEach(({ v, mir, list: set }) => {
          if (!set.length) return;
          const im = new THREE.InstancedMesh(mir ? flipWinding(mesh.geometry) : mesh.geometry, variantMat(mesh, v), set.length);
          set.forEach((p, i) => {
            const mid = G.lerp2(p.a, p.c, 0.5), o3 = [p.out[0], -p.out[1]], rot = Math.atan2(o3[0], o3[1]);
            // escala fija (alto y fondo siempre iguales para cada modelo); sólo el ancho se estira
            const f = p.w / m.width, hs = A.fixedScale === false ? Math.min(1.12, Math.max(0.9, f)) : 1;
            const sx = p.w / size.x, sy = (Hn * hs) / size.y, sz = sy;
            T.makeTranslation(mid[0] + p.out[0] * front, 0, -(mid[1] + p.out[1] * front)); R.makeRotationY(rot); S.makeScale(p.mirror ? -sx : sx, sy, sz);
            M.copy(T).multiply(R).multiply(S).multiply(N).multiply(mesh.matrixWorld);
            im.setMatrixAt(i, M);
            if (p.tint) im.setColorAt(i, p.tint);
          });
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
          group.add(im);
        });
      }
    };

    // LOD lejano: cajas simples (frente con ventanas de textura) de todas las piezas de una celda
    const lodTex = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#5a6470'; g.fillRect(9, 6, 14, 16); g.fillStyle = '#d8d4cc'; g.fillRect(8, 23, 16, 2);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    const lodMat = new THREE.MeshStandardMaterial({ map: lodTex, vertexColors: true, roughness: 0.95 });
    const heightOf = (p) => (p.filler || p.m.stack ? p.H : p.m.height || p.m.width * 0.8);
    const colorOf = (p) => new THREE.Color(p.filler ? p.wall : 0xd9d0c0).multiply(p.tint || new THREE.Color(1, 1, 1));
    const buildLod = (cell) => {
      const pos = [], uv = [], col = [], nor = [];
      const quad = (P4, n, U, c) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P4[i]); nor.push(...n); uv.push(...U[i]); col.push(c.r, c.g, c.b); } };
      for (const p of cell.all) {
        const d = G.norm(G.sub(p.c, p.a)), o = p.out, H = heightOf(p), D = Math.min(6, depthOf(p)), w = p.w, c = colorOf(p), cs = c.clone().multiplyScalar(0.8);
        const P = (u, v, n) => [p.a[0] + d[0] * u + o[0] * n, v, -(p.a[1] + d[1] * u + o[1] * n)];
        const wall = [[0.02, 0.02], [0.02, 0.02], [0.02, 0.02], [0.02, 0.02]]; // zona sin ventana del dibujito
        quad([P(0, 0, 0), P(w, 0, 0), P(w, H, 0), P(0, H, 0)], [o[0], 0, -o[1]], [[0, 0], [w / 3, 0], [w / 3, H / 3], [0, H / 3]], c);
        quad([P(0, H, 0), P(w, H, 0), P(w, H, -D), P(0, H, -D)], [0, 1, 0], wall, cs);
        quad([P(0, 0, -D), P(0, 0, 0), P(0, H, 0), P(0, H, -D)], [-d[0], 0, d[1]], wall, cs);
        quad([P(w, 0, 0), P(w, 0, -D), P(w, H, -D), P(w, H, 0)], [d[0], 0, -d[1]], wall, cs);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(g, lodMat); mesh.name = 'lejos ' + cell.key; mesh.receiveShadow = true;
      return mesh;
    };

    // cargar el detalle de una celda (modelos + moldeables pintados)
    const ensure = (cell) => {
      if (cell.state !== 'lejos') return;
      cell.state = 'cargando';
      const jobs = [];
      for (const [k, list] of cell.models) {
        const m = lib[k];
        const g = new THREE.Group(); g.name = 'fachadas auto ' + m.model.split('/').slice(-2, -1)[0];
        g.userData.placements = list.map((p) => ({ mid: G.lerp2(p.a, p.c, 0.5), out: p.out, w: p.w, variant: p.variant, mirror: p.mirror }));
        cell.detail.add(g);
        jobs.push(prepare(k).then((P) => instantiate(P, list, g)).catch((e) => console.warn('fachadas automáticas: no se pudo cargar', m.model, e?.message || e)));
      }
      if (cell.fillers.length) {
        const res = buildFillers(cell.fillers.map((p) => ({ a: p.a, c: p.c, out: p.out, H: p.H, depth: (p.depth ?? A.clipDepth ?? 2.5) + 0.1, style: p.style, wall: p.wall, seed: p.seed, dirt: A.fillerDirt ?? 1 })));
        const g = new THREE.Group(); g.name = 'relleno moldeable';
        g.userData.placements = cell.fillers.map((p) => ({ mid: G.lerp2(p.a, p.c, 0.5), out: p.out, w: p.w, style: p.style }));
        for (const mm of res.meshes) g.add(mm);
        cell.detail.add(g);
      }
      Promise.all(jobs).then(() => { cell.state = 'listo'; });
    };

    for (const cell of cells.values()) { cell.lod = buildLod(cell); out.push(cell.detail, cell.lod); }
    // se llama seguido desde el loop con la posición de la cámara; carga como mucho una celda
    // nueva por llamada (sin tirones) y cambia detalle <-> caja según la distancia
    const update = (pos) => {
      const here = [pos.x, -pos.z];
      let loaded = false;
      const sorted = [...cells.values()].map((c) => ({ c, d: G.dist(here, c.center) })).sort((a, b) => a.d - b.d);
      for (const { c, d } of sorted) {
        if (d < LOAD && c.state === 'lejos' && !loaded) { ensure(c); loaded = true; }
        const near = c.state === 'listo' && (c.detail.visible ? d < SHOW + 25 : d < SHOW);
        c.detail.visible = near; c.lod.visible = !near;
      }
    };
    out.update = update;
    out.cells = cells;
    // ---- modelos de esquina ----
    const byCorner = new Map();
    for (const p of cornerPlacements) { if (!byCorner.has(p.m.k)) byCorner.set(p.m.k, []); byCorner.get(p.m.k).push(p); }
    const V3 = (e) => new THREE.Vector3(e[0], 0, -e[1]);
    for (const [k, list] of byCorner) {
      const m = lib[k];
      const group = new THREE.Group(); group.name = 'esquinas auto ' + m.model.split('/').slice(-2, -1)[0];
      group.userData.placements = list.map((p) => ({ mid: G.add(p.q, G.add(G.mul(p.ePrev, p.wA / 2), G.mul(p.eNext, p.wB / 2))), out: G.norm(G.mul(G.add(p.ePrev, p.eNext), -1)), variant: p.variant }));
      out.push(group);
      for (const p of list) {
        const c = G.add(p.q, G.add(G.mul(p.ePrev, p.wA / 2), G.mul(p.eNext, p.wB / 2))), rot = Math.atan2(-p.ePrev[1], p.ePrev[0]);
        boxes.push({ type: 'box', x: c[0], z: -c[1], y: 3.5, hx: p.wA / 2, hy: 3.5, hz: p.wB / 2, rot: -rot });
      }
      loadModel(m.model).then(({ object }) => {
        if (m.saStyle ?? A.saStyle) saStyleTextures(object, m.saStyle ?? A.saStyle);
        object.updateMatrixWorld(true);
        // orientación de las paredes: ángulo dominante (módulo 90°) de los bordes de la planta
        const pts = [], v = new THREE.Vector3();
        object.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position, st = Math.max(1, Math.floor(pa.count / 4000)); for (let i = 0; i < pa.count; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); pts.push([v.x, v.z]); } });
        const hull = convexHull(pts), bins = new Float64Array(90);
        for (let i = 0; i < hull.length; i++) {
          const a = hull[i], b = hull[(i + 1) % hull.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const ang = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 360) % 90;
          bins[Math.round(ang) % 90] += L;
        }
        let th = 0; for (let i = 1; i < 90; i++) if (bins[i] > bins[th]) th = i;
        const R0 = new THREE.Matrix4().makeRotationY((th * Math.PI) / 180);
        // caja alineada y esquina que mira a la cámara de Meshy (+Z original)
        const box = new THREE.Box3(), w = new THREE.Vector3();
        object.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) box.expandByPoint(w.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld).applyMatrix4(R0)); });
        const f = new THREE.Vector3(0, 0, 1).applyMatrix4(R0), ctr = box.getCenter(new THREE.Vector3());
        const corners = [[box.min.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.min.z], [box.max.x, box.max.z]];
        const [cx, cz] = corners.sort((a, b) => ((b[0] - ctr.x) * f.x + (b[1] - ctr.z) * f.z) - ((a[0] - ctr.x) * f.x + (a[1] - ctr.z) * f.z))[0];
        const sX = Math.sign(cx - ctr.x) || 1, sZ = Math.sign(cz - ctr.z) || 1;
        const exX = box.max.x - box.min.x, exZ = box.max.z - box.min.z, exY = box.max.y - box.min.y;
        const meshes = []; object.traverse((o) => { if (o.isMesh) meshes.push(o); });
        const nv = m.variants ?? A.variants ?? 1, walls = (A.variantWalls || []).map((h) => new THREE.Color(h)), woods = (A.variantWoods || []).map((h) => new THREE.Color(h));
        const matFor = new Map();
        const variantMat = (mesh, vi) => {
          const key = mesh.uuid + '|' + vi; if (matFor.has(key)) return matFor.get(key);
          let mat = mesh.material;
          if (vi > 0 && mat.map?.image && walls.length && woods.length) {
            const cv = recolorTexture(mat.map.image, walls[(vi * 3 + k) % walls.length], woods[(vi * 2 + k * 5) % woods.length]);
            if (cv) { mat = mat.clone(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = mesh.material.map.flipY; t.anisotropy = 4; mat.map = t; }
          }
          matFor.set(key, mat); return mat;
        };
        // matriz de cada copia: esquina del modelo -> esquina real; cada frente a lo largo de su calle
        const mats = list.map((p) => {
          const a1 = { X: p.ePrev, Z: p.eNext, su: p.wA / exX, sv: p.wB / exZ }, a2 = { X: p.eNext, Z: p.ePrev, su: p.wB / exX, sv: p.wA / exZ };
          const as = Math.abs(Math.log(a1.su / a1.sv)) <= Math.abs(Math.log(a2.su / a2.sv)) ? a1 : a2;
          const sy = m.height ? m.height / exY : (as.su + as.sv) / 2;
          const c0 = V3(as.X).multiplyScalar(-sX * as.su), c1 = new THREE.Vector3(0, sy, 0), c2 = V3(as.Z).multiplyScalar(-sZ * as.sv);
          const t = V3(p.q).sub(c0.clone().multiplyScalar(cx)).sub(c1.clone().multiplyScalar(box.min.y)).sub(c2.clone().multiplyScalar(cz));
          const Mb = new THREE.Matrix4().makeBasis(c0, c1, c2).setPosition(t);
          return { p, M: Mb.multiply(R0), flip: new THREE.Matrix3().setFromMatrix4(Mb).determinant() < 0 };
        });
        // una malla por zona del mapa (si no, su esfera cubre todo y nunca se descarta al no estar en cámara)
        const zone = (x) => Math.floor(x.p.q[0] / CELL) + ',' + Math.floor(x.p.q[1] / CELL);
        const zones = [...new Set(mats.map(zone))];
        for (const mesh of meshes) for (let vi = 0; vi < nv; vi++) for (const fl of [false, true]) for (const zk of zones) {
          const set = mats.filter((x) => (x.p.variant || 0) === vi && x.flip === fl && zone(x) === zk);
          if (!set.length) continue;
          const im = new THREE.InstancedMesh(fl ? flipWinding(mesh.geometry) : mesh.geometry, variantMat(mesh, vi), set.length);
          const M = new THREE.Matrix4();
          set.forEach((x, i) => { M.copy(x.M).multiply(mesh.matrixWorld); im.setMatrixAt(i, M); if (x.p.tint) im.setColorAt(i, x.p.tint); });
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); // sólo se dibuja si está en cámara
          group.add(im);
        }
      }).catch((e) => console.warn('esquinas automáticas: no se pudo cargar', m.model, e?.message || e));
    }
    out.boxes = boxes;
    return out;
  }
  // edificios con frente que ni siquiera entraron (pisos de más, emblemáticos)
  for (const b of layout.buildings) if (b.fronts?.length && !near(b)) skipLog.push({ id: b.id, why: claimed(b) ? 'emblemático' : 'pisos fuera de rango (' + levelsOf(b) + ')', at: G.centroid(b.poly), lv: levelsOf(b) });
  return { clip, capOf: (id) => caps.get(id) ?? null, build, placements, cornerPlacements, skipLog };
}
