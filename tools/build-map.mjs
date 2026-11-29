// Procesa data/osm-raw.json -> public/data/map.json (coordenadas locales en metros)
// Uso:  node tools/build-map.mjs
//
// Qué hace:
//  - proyecta todo a metros con origen en el centro de la plaza Independencia
//  - recorta a una "zona" rectangular alineada a la cuadrícula de calles
//  - arma el grafo de calles y encuentra las manzanas (caras del grafo)
//  - extrae edificios, plaza (senderos, fuente, parques), paradas, semáforos, POIs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import * as G from '../src/lib/geo.js';

// ---- Zona a recortar (metros, alineada a la calle Pinto) -------------------
// U = a lo largo de Pinto/Belgrano, V = a lo largo de Chacabuco/Rodríguez.
// Con estos valores entra la plaza, el anillo de manzanas de enfrente
// (hasta 9 de Julio, Yrigoyen, Fuerte Independencia...) y ~media manzana más.
// Si los agrandás, agrandá también BBOX en fetch-osm.mjs y volvé a bajar.
const ZONE_HALF_U = 320;
const ZONE_HALF_V = 300;

const STREET_TYPES = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);

const raw = JSON.parse(readFileSync('data/osm-raw.json', 'utf8'));
const nodes = new Map(), ways = [], rels = [];
for (const e of raw.elements) {
  if (e.type === 'node') nodes.set(e.id, e);
  else if (e.type === 'way') ways.push(e);
  else rels.push(e);
}
const wayById = new Map(ways.map((w) => [w.id, w]));

// --- origen: centroide del polígono de la plaza ---
const plazaWay = ways.find((w) => w.tags?.leisure === 'park' && w.tags?.name === 'Plaza Independencia');
const lat0 = plazaWay.nodes.reduce((s, id) => s + nodes.get(id).lat, 0) / plazaWay.nodes.length;
const lon0 = plazaWay.nodes.reduce((s, id) => s + nodes.get(id).lon, 0) / plazaWay.nodes.length;
const P = G.makeProjector(lat0, lon0);
const xy = new Map();
for (const n of nodes.values()) xy.set(n.id, P.toXY(n.lat, n.lon));
const wayPts = (w) => w.nodes.map((id) => xy.get(id)).filter(Boolean);

// --- orientación de la cuadrícula: dirección dominante de General Pinto ---
let best = null;
for (const w of ways) if (w.tags?.name === 'General Pinto') {
  const p = wayPts(w);
  for (let i = 0; i + 1 < p.length; i++) {
    const d = G.sub(p[i + 1], p[i]), l = G.len(d);
    if (!best || l > best.l) best = { l, d };
  }
}
let gridAngle = Math.atan2(best.d[1], best.d[0]);
const U = [Math.cos(gridAngle), Math.sin(gridAngle)], V = G.left(U);
const zone = [
  G.add(G.mul(U, -ZONE_HALF_U), G.mul(V, -ZONE_HALF_V)),
  G.add(G.mul(U, ZONE_HALF_U), G.mul(V, -ZONE_HALF_V)),
  G.add(G.mul(U, ZONE_HALF_U), G.mul(V, ZONE_HALF_V)),
  G.add(G.mul(U, -ZONE_HALF_U), G.mul(V, ZONE_HALF_V)),
];
const inZone = (p) => G.pointInPoly(p, zone);
const perimLen = 4 * (ZONE_HALF_U + ZONE_HALF_V);
// parámetro a lo largo del perímetro de la zona (para ordenar cruces)
function perimParam(p) {
  let best = { d: Infinity, s: 0 }, acc = 0;
  for (let i = 0; i < 4; i++) {
    const a = zone[i], b = zone[(i + 1) % 4], ab = G.sub(b, a), L = G.len(ab);
    const t = Math.max(0, Math.min(1, G.dot(G.sub(p, a), ab) / (L * L)));
    const d = G.dist(p, G.add(a, G.mul(ab, t)));
    if (d < best.d) best = { d, s: acc + t * L };
    acc += L;
  }
  return best.s;
}

// --- recorte Cyrus-Beck de un segmento contra la zona convexa (CCW) ---
function clipSeg(a, b) {
  let t0 = 0, t1 = 1;
  const d = G.sub(b, a);
  for (let i = 0; i < 4; i++) {
    const e0 = zone[i], e1 = zone[(i + 1) % 4], nIn = G.left(G.norm(G.sub(e1, e0)));
    const num = G.dot(nIn, G.sub(a, e0)), den = G.dot(nIn, d);
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

// ---- Grafo de calles -------------------------------------------------------
const gNodes = new Map(); // key -> {p, boundary, s}
const gEdges = []; // {a, b, name, surface, wayId, lanes, oneway}
const adj = new Map();
const addNode = (key, p, boundary = false) => { if (!gNodes.has(key)) gNodes.set(key, { key, p, boundary, s: boundary ? perimParam(p) : 0 }); return key; };
let bCount = 0;
function addEdge(a, b, info) {
  if (a === b) return;
  const e = { a, b, ...info };
  gEdges.push(e);
  for (const k of [a, b]) { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(e); }
}

for (const w of ways) {
  if (!w.tags || !STREET_TYPES.has(w.tags.highway)) continue;
  if (w.tags.area === 'yes') continue;
  const info = { name: w.tags.name || '', surface: w.tags.surface || '', wayId: w.id, oneway: w.tags.oneway || '', lanes: +w.tags.lanes || 0, highway: w.tags.highway };
  for (let i = 0; i + 1 < w.nodes.length; i++) {
    const ia = w.nodes[i], ib = w.nodes[i + 1];
    const a = xy.get(ia), b = xy.get(ib);
    if (!a || !b) continue;
    const c = clipSeg(a, b);
    if (!c) continue;
    const [t0, t1] = c;
    const ka = t0 <= 1e-9 ? addNode('n' + ia, a) : addNode('b' + bCount++, G.lerp2(a, b, t0), true);
    const kb = t1 >= 1 - 1e-9 ? addNode('n' + ib, b) : addNode('b' + bCount++, G.lerp2(a, b, t1), true);
    addEdge(ka, kb, info);
  }
}
// Quitar callejones sin salida (nodos de grado 1 que no tocan el borde)
let changed = true;
while (changed) {
  changed = false;
  for (const [k, list] of adj) {
    const nd = gNodes.get(k);
    if (list.length === 1 && !nd.boundary) {
      const e = list[0];
      const o = e.a === k ? e.b : e.a;
      adj.set(o, adj.get(o).filter((x) => x !== e));
      adj.delete(k);
      gEdges.splice(gEdges.indexOf(e), 1);
      changed = true;
    }
  }
}
// --- Calles en tramos entre intersecciones (para pintura y autos) ---
const deg = (k) => (adj.get(k) || []).length;
const isJunction = (k) => deg(k) !== 2 || gNodes.get(k).boundary;
const used = new Set();
const streets = [];
for (const e0 of gEdges) {
  if (used.has(e0)) continue;
  // caminar hacia atrás hasta un cruce
  let start = e0.a, e = e0;
  let guard = 0;
  while (!isJunction(start) && guard++ < 1000) {
    const prev = adj.get(start).find((x) => x !== e && x.name === e0.name);
    if (!prev) break;
    start = prev.a === start ? prev.b : prev.a; e = prev;
  }
  // caminar hacia adelante desde start
  const pts = [gNodes.get(start).p];
  let cur = start, ce = e; const keys = [start];
  // fwd: el orden de pts sigue el sentido del way de OSM (importa para oneway)
  const fwd = ce.a === start;
  guard = 0;
  while (guard++ < 1000) {
    used.add(ce);
    cur = ce.a === cur ? ce.b : ce.a;
    pts.push(gNodes.get(cur).p); keys.push(cur);
    if (isJunction(cur)) break;
    const nx = adj.get(cur).find((x) => x !== ce && !used.has(x));
    if (!nx) break;
    ce = nx;
  }
  streets.push({ name: e0.name, surface: e0.surface, oneway: e0.oneway, lanes: e0.lanes, highway: e0.highway, fwd, a: keys[0], b: keys[keys.length - 1], pts });
}

// --- Perímetro de la zona como aristas especiales ---
const bnodes = [...gNodes.values()].filter((n) => n.boundary).sort((a, b) => a.s - b.s);
const corners = zone.map((p, i) => addNode('z' + i, p, true));
const perim = [...bnodes.map((n) => n.key), ...corners].map((k) => gNodes.get(k)).sort((a, b) => a.s - b.s);
for (let i = 0; i < perim.length; i++) addEdge(perim[i].key, perim[(i + 1) % perim.length].key, { name: '__zone' });

// ---- Caras del grafo = manzanas --------------------------------------------
// orden angular de las aristas salientes de cada nodo
const out = new Map();
for (const [k, list] of adj) {
  const p = gNodes.get(k).p;
  const arr = list.map((e) => { const o = e.a === k ? e.b : e.a; const q = gNodes.get(o).p; return { e, o, ang: Math.atan2(q[1] - p[1], q[0] - p[0]) }; });
  arr.sort((x, y) => x.ang - y.ang);
  out.set(k, arr);
}
const visited = new Set();
const faces = [];
for (const [k, arr] of out) for (const h of arr) {
  const hk = k + '>' + h.o + '#' + gEdges.indexOf(h.e);
  if (visited.has(hk)) continue;
  const ring = [], names = [];
  let u = k, cur = h, guard = 0;
  while (guard++ < 5000) {
    const key = u + '>' + cur.o + '#' + gEdges.indexOf(cur.e);
    if (visited.has(key)) break;
    visited.add(key);
    ring.push(gNodes.get(u).p); names.push(cur.e.name);
    const v = cur.o;
    // en v, tomar la siguiente arista en sentido horario respecto de la que vuelve a u => cara a la izquierda (CCW)
    const lst = out.get(v);
    const back = lst.findIndex((x) => x.e === cur.e && x.o === u);
    const nxt = lst[(back - 1 + lst.length) % lst.length];
    u = v; cur = nxt;
  }
  if (ring.length >= 3) faces.push({ ring, names });
}
// quedarse con caras CCW (las manzanas); la cara exterior queda CW
let blocks = faces.filter((f) => G.signedArea(f.ring) > 50);

// simplificar vértices casi alineados conservando el nombre de calle de cada arista
function simplifyFace(f) {
  let ring = f.ring.slice(), names = f.names.slice();
  let again = true;
  while (again && ring.length > 3) {
    again = false;
    for (let i = 0; i < ring.length; i++) {
      const n = ring.length, p0 = ring[(i - 1 + n) % n], p = ring[i], p1 = ring[(i + 1) % n];
      const d0 = G.norm(G.sub(p, p0)), d1 = G.norm(G.sub(p1, p));
      const nameA = names[(i - 1 + n) % n], nameB = names[i];
      const straight = Math.abs(G.cross(d0, d1)) < Math.sin((10 * Math.PI) / 180) && G.dot(d0, d1) > 0;
      const tiny = G.dist(p0, p) < 0.5 || G.dist(p, p1) < 0.5;
      if ((straight && (nameA === nameB || G.dist(p, p1) < 3 || G.dist(p0, p) < 3)) || tiny) {
        const keep = G.dist(p0, p) >= G.dist(p, p1) ? nameA : nameB;
        ring.splice(i, 1); names.splice(i, 1);
        names[(i - 1 + ring.length) % ring.length] = keep;
        again = true; break;
      }
    }
  }
  return { ring, names };
}
blocks = blocks.map(simplifyFace).map((f, i) => {
  const c = G.centroid(f.ring);
  return { id: i, ring: f.ring, names: f.names, centroid: c, area: G.signedArea(f.ring), kind: G.pointInPoly([0, 0], f.ring) ? 'plaza' : 'urban' };
});

// ---- Edificios ---------------------------------------------------------------
const buildings = [];
const pickTags = (t, keys) => Object.fromEntries(keys.filter((k) => t[k] != null).map((k) => [k, t[k]]));
const BKEYS = ['building', 'building:levels', 'height', 'min_height', 'building:min_level', 'roof:shape', 'roof:levels', 'name', 'amenity', 'man_made', 'tower:type', 'building:colour', 'roof:colour', 'addr:street', 'addr:housenumber'];
for (const w of ways) {
  if (!w.tags?.building || w.tags.building === 'no') continue;
  const pts = wayPts(w).slice(0, -1);
  if (pts.length < 3) continue;
  const c = G.centroid(pts);
  if (!inZone(c)) continue;
  buildings.push({ id: 'w' + w.id, poly: G.ensureCCW(pts), tags: pickTags(w.tags, BKEYS) });
}
for (const r of rels) {
  if (!r.tags?.building) continue;
  for (const m of r.members.filter((m) => m.type === 'way' && m.role === 'outer')) {
    const w = wayById.get(m.ref); if (!w) continue;
    const pts = wayPts(w).slice(0, -1);
    if (pts.length < 3 || !inZone(G.centroid(pts))) continue;
    buildings.push({ id: 'r' + r.id + '_' + w.id, poly: G.ensureCCW(pts), tags: pickTags(r.tags, BKEYS) });
  }
}

// ---- Edificios detectados por satélite (Google Open Buildings vía Overture) ----
// Bajar con: python -m overturemaps download --bbox=<oeste,sur,este,norte> -f geojson --type=building -o data/overture-buildings.geojson
// OSM tiene prioridad: se descartan los que se superponen con un edificio de OSM.
let satCount = 0;
if (existsSync('data/overture-buildings.geojson')) {
  const gj = JSON.parse(readFileSync('data/overture-buildings.geojson', 'utf8'));
  const osmPolys = buildings.map((b) => b.poly);
  for (const f of gj.features) {
    const src = f.properties.sources?.[0]?.dataset || '';
    if (src === 'OpenStreetMap' || f.geometry.type !== 'Polygon') continue;
    const pts = f.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => P.toXY(lat, lon));
    if (pts.length < 3) continue;
    const c = G.centroid(pts), area = Math.abs(G.signedArea(pts));
    if (area < 12 || !inZone(c)) continue;                       // galpones/casillas muy chicos fuera
    if (osmPolys.some((op) => G.pointInPoly(c, op) || G.pointInPoly(G.centroid(op), pts))) continue;
    const gid = String(f.id ?? f.properties.id ?? G.hashStr(JSON.stringify(f.geometry.coordinates[0][0]))).replace(/-/g, '').slice(0, 14);
    buildings.push({ id: 'g' + gid, poly: G.ensureCCW(pts), tags: { building: 'yes', source: 'google' } });
    satCount++;
  }
}

// ---- Áreas (plaza, parques, fuente, estacionamientos) ------------------------
const areas = [];
for (const w of ways) {
  const t = w.tags; if (!t) continue;
  let kind = null;
  if (t.leisure === 'park' || t.leisure === 'garden') kind = 'park';
  else if (t.amenity === 'fountain') kind = 'fountain';
  else if (t.amenity === 'parking') kind = 'parking';
  else if (t.leisure === 'pitch') kind = 'pitch';
  else if (t.leisure === 'swimming_pool') kind = 'pool';
  else if (t.landuse === 'grass' || t.landuse === 'flowerbed') kind = 'grass';
  if (!kind || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
  const pts = wayPts(w).slice(0, -1);
  if (!inZone(G.centroid(pts))) continue;
  areas.push({ id: w.id, kind, name: t.name || '', poly: G.ensureCCW(pts) });
}
// senderos peatonales (plaza y pasajes)
const footways = [];
for (const w of ways) {
  if (!w.tags || !['footway', 'path', 'pedestrian'].includes(w.tags.highway)) continue;
  const pts = wayPts(w);
  if (!pts.some(inZone)) continue;
  footways.push({ id: w.id, name: w.tags.name || '', pts, width: +w.tags.width || 0, surface: w.tags.surface || '' });
}

// ---- Nodos puntuales -------------------------------------------------------
const points = [];
const POINT_KINDS = [
  ['natural', 'tree', 'tree'], ['highway', 'bus_stop', 'bus_stop'], ['highway', 'traffic_signals', 'traffic_signals'],
  ['highway', 'street_lamp', 'street_lamp'], ['amenity', 'bench', 'bench'], ['amenity', 'waste_basket', 'waste_basket'],
  ['historic', '*', 'monument'], ['amenity', 'fountain', 'fountain'], ['amenity', 'drinking_water', 'drinking_water'],
  ['leisure', 'bandstand', 'bandstand'], ['building', 'pavilion', 'bandstand'], ['man_made', 'surveillance', 'camera'],
];
const pois = [];
for (const n of nodes.values()) {
  if (!n.tags) continue;
  const p = xy.get(n.id);
  if (!inZone(p)) continue;
  for (const [k, v, kind] of POINT_KINDS) if (n.tags[k] && (v === '*' || n.tags[k] === v)) { points.push({ kind, p, name: n.tags.name || '', id: n.id }); break; }
  if (n.tags.name && (n.tags.amenity || n.tags.shop || n.tags.tourism)) pois.push({ name: n.tags.name, kind: n.tags.amenity || n.tags.shop || n.tags.tourism, p });
}

const r2 = (v) => Math.round(v * 100) / 100;
const R = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r2(v) : v)));

const map = R({
  attribution: '© OpenStreetMap contributors (ODbL)',
  generated: new Date().toISOString(),
  origin: { lat: lat0, lon: lon0 },
  gridAngle,
  zone,
  streets: streets.map(({ a, b, ...s }) => ({ ...s, a, b, aJunction: deg(a) >= 3, bJunction: deg(b) >= 3 })),
  junctions: [...gNodes.values()].filter((n) => !n.boundary && deg(n.key) >= 3).map((n) => ({ key: n.key, p: n.p })),
  blocks,
  buildings,
  areas,
  footways,
  points,
  pois,
});
// el origen no se redondea
map.origin = { lat: lat0, lon: lon0 }; map.gridAngle = gridAngle;
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/map.json', JSON.stringify(map));
console.log(`map.json: ${streets.length} tramos de calle, ${blocks.length} manzanas (${blocks.filter((b) => b.kind === 'plaza').length} plaza), ${buildings.length} edificios OSM, ${areas.length} áreas, ${footways.length} senderos, ${points.length} puntos`);
console.log(`edificios de satélite (Google Open Buildings): ${satCount}`);
console.log('ángulo de la grilla:', ((gridAngle * 180) / Math.PI).toFixed(1), '°');
for (const b of blocks) console.log(`  manzana ${b.id} ${b.kind} area=${Math.round(b.area)} m² calles=${[...new Set(b.names)].join(' / ')}`);
console.log('puntos:', points.reduce((m, p) => ((m[p.kind] = (m[p.kind] || 0) + 1), m), {}));
