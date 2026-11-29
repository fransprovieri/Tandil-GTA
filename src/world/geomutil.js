import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Polígono 2D (x este, y norte) -> Shape de three
export function toShape(poly, holes = []) {
  const s = new THREE.Shape(poly.map((p) => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  return s;
}
// Pasa una geometría armada en el plano XY (z hacia arriba) al mundo (Y arriba)
export function layFlat(geo, y = 0) {
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  return geo;
}
// Superficie plana con UVs en metros
export function flatPoly(poly, y, holes = []) {
  return layFlat(new THREE.ShapeGeometry(toShape(poly, holes)), y);
}
// Losa extruida (cordón/vereda) -> { top, sides }
export function slab(poly, h, holes = [], y0 = 0) {
  const g = new THREE.ExtrudeGeometry(toShape(poly, holes), { depth: h, bevelEnabled: false, curveSegments: 1 });
  layFlat(g, y0);
  const parts = g.groups.map((gr) => extractRange(g, gr.start, gr.count));
  g.dispose();
  return { top: parts[0], sides: parts[1] };
}
function extractRange(g, start, count) {
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const arr = attr.array.slice(start * attr.itemSize, (start + count) * attr.itemSize);
    out.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize));
  }
  return out;
}
export function merge(list) {
  const geos = list.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!geos.length) return null;
  // normalizar atributos (todas deben tener los mismos)
  const names = Object.keys(geos[0].attributes);
  for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
  return mergeGeometries(geos, false);
}

// Acumulador simple de triángulos con normal, uv y color
export class MeshBuilder {
  constructor(withColor = false) { this.pos = []; this.nor = []; this.uv = []; this.col = withColor ? [] : null; }
  // quad 3D: a,b,c,d en orden antihorario visto desde el frente
  quad(a, b, c, d, n, uvs, color) {
    const tri = [[a, b, c, 0, 1, 2], [a, c, d, 0, 2, 3]];
    for (const [p, q, r, i, j, k] of tri) {
      for (const [v, ui] of [[p, i], [q, j], [r, k]]) {
        this.pos.push(v[0], v[1], v[2]); this.nor.push(n[0], n[1], n[2]);
        this.uv.push(uvs[ui][0], uvs[ui][1]);
        if (this.col) this.col.push(color.r, color.g, color.b);
      }
    }
  }
  // quad horizontal desde 4 puntos 2D (x,y norte) a altura h; uv = metros
  flatQuad(p, h) {
    const v = p.map((q) => [q[0], h, -q[1]]);
    this.quad(v[0], v[1], v[2], v[3], [0, 1, 0], p.map((q) => [q[0], q[1]]));
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
