// Helpers geométricos 2D compartidos entre el script de build (Node) y el navegador.
// Coordenadas locales en metros: x = este, y = norte. (En three.js: X = x, Z = -y)

export const R_LAT = 110574; // m por grado de latitud (aprox.)

export function makeProjector(lat0, lon0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  return {
    toXY: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * R_LAT],
    toLatLon: (x, y) => [lat0 + y / R_LAT, lon0 + x / kx],
  };
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// normal izquierda de una dirección
export const left = (d) => [-d[1], d[0]];

export function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
export function centroid(poly) {
  let cx = 0, cy = 0, A = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], f = a[0] * b[1] - b[0] * a[1];
    cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f; A += f;
  }
  if (Math.abs(A) < 1e-9) { const n = poly.length; return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n]; }
  return [cx / (3 * A), cy / (3 * A)];
}
export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function ensureCCW(poly) { return signedArea(poly) < 0 ? poly.slice().reverse() : poly; }

// distancia punto-segmento
export function distToSeg(p, a, b) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return dist(p, add(a, mul(ab, t)));
}
export function distToPoly(p, poly) {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) m = Math.min(m, distToSeg(p, poly[i], poly[(i + 1) % poly.length]));
  return m;
}

// intersección de rectas p + t*d, q + s*e
export function lineIntersect(p, d, q, e) {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}

// Desplaza un polígono CCW hacia adentro; offsets[i] = distancia para la arista i (de v[i] a v[i+1]).
export function offsetPolygon(poly, offsets) {
  const n = poly.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], d = norm(sub(b, a));
    lines.push([add(a, mul(left(d), offsets[i])), d]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const L0 = lines[(i - 1 + n) % n], L1 = lines[i];
    const p = lineIntersect(L0[0], L0[1], L1[0], L1[1]);
    out.push(p || L1[0]);
  }
  return out;
}

// Redondea las esquinas convexas de un polígono CCW con radio r (número o array por vértice).
export function filletPolygon(poly, radius, seg = 6) {
  const n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const r = Array.isArray(radius) ? radius[i] : radius;
    const p0 = poly[(i - 1 + n) % n], p = poly[i], p1 = poly[(i + 1) % n];
    const d0 = norm(sub(p, p0)), d1 = norm(sub(p1, p));
    const turn = cross(d0, d1);
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(d0, d1)))); // ángulo de giro
    if (turn <= 0.05 || r <= 0) { out.push(p); continue; } // cóncava o casi recta
    let t = r * Math.tan(ang / 2);
    const maxT = 0.45 * Math.min(dist(p, p0), dist(p, p1));
    const rr = t > maxT ? (maxT / Math.tan(ang / 2)) : r; t = Math.min(t, maxT);
    const a = sub(p, mul(d0, t));
    const c = add(a, mul(left(d0), rr));
    for (let k = 0; k <= seg; k++) {
      const th = (k / seg) * ang;
      // rota el vector (a - c) alrededor de c
      const v = sub(a, c), cs = Math.cos(th), sn = Math.sin(th);
      out.push(add(c, [v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs]));
    }
  }
  return out;
}

// --- polilíneas ---
export function polyLength(pts) { let s = 0; for (let i = 0; i + 1 < pts.length; i++) s += dist(pts[i], pts[i + 1]); return s; }
// punto y dirección a distancia d desde el inicio
export function sampleAt(pts, d) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const L = dist(pts[i], pts[i + 1]);
    if (d <= L || i + 2 === pts.length) {
      const t = L > 0 ? Math.max(0, Math.min(1, d / L)) : 0;
      return { p: lerp2(pts[i], pts[i + 1], t), dir: norm(sub(pts[i + 1], pts[i])) };
    }
    d -= L;
  }
  return { p: pts[0], dir: [1, 0] };
}
// sub-polilínea entre distancias d0 y d1
export function slice(pts, d0, d1) {
  const out = [sampleAt(pts, d0).p];
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    acc += dist(pts[i], pts[i + 1]);
    if (acc > d0 && acc < d1) out.push(pts[i + 1]);
  }
  out.push(sampleAt(pts, d1).p);
  return out;
}
// contorno izquierdo/derecho de una polilínea con ancho w (uniones a inglete)
export function stripEdges(pts, w) {
  const L = [], R = [], h = w / 2;
  for (let i = 0; i < pts.length; i++) {
    const dPrev = i > 0 ? norm(sub(pts[i], pts[i - 1])) : null;
    const dNext = i + 1 < pts.length ? norm(sub(pts[i + 1], pts[i])) : null;
    let n, s = 1;
    if (dPrev && dNext) {
      const m = norm(add(left(dPrev), left(dNext)));
      n = m; s = 1 / Math.max(0.35, dot(m, left(dNext)));
    } else n = left(dPrev || dNext);
    L.push(add(pts[i], mul(n, h * s))); R.push(sub(pts[i], mul(n, h * s)));
  }
  return { L, R };
}

// Generador pseudoaleatorio con semilla (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
