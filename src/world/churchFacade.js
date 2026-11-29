// Fachada detallada de la Parroquia Santísimo Sacramento (estilo del diseño de Meshy
// que armó el usuario): dos torres laterales y torre central con frontones, pináculos,
// tambores octogonales y cúpulas bulbosas; portal con arquivoltas, rosetón azul,
// ventanas geminadas y cornisas doradas. Todo procedural.
// Marco local: x a lo largo de la fachada, y arriba, z hacia la plaza. Ancho = 24 unidades.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

function stoneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = 'rgba(120,95,60,0.16)'; g.fillRect(0, y, 256, 2);
    const off = (y / 32) % 2 ? 0 : 48;
    for (let x = off; x < 256; x += 96) g.fillRect(x, y, 2, 32);
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${100 + Math.random() * 60},${90 + Math.random() * 50},70,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 8, 2 + Math.random() * 5); }
  return c;
}

export function buildChurchFacade(spec, renderer) {
  const col = {
    stone: new THREE.Color(spec.facade?.color ?? 0xf0dcbc),
    trim: new THREE.Color(spec.facade?.trim ?? 0xc6a35a),
    dark: new THREE.Color(0x24262b),
    dome: new THREE.Color(spec.facade?.dome ?? 0xb9bcc2),
    blue: new THREE.Color(0x2c4594),
    door: new THREE.Color(0x4e4a2e),
    gold: new THREE.Color(0xd9b65a),
    bell: new THREE.Color(0x3a3a36),
  };
  col.shade = col.stone.clone().multiplyScalar(0.88);
  const geos = [];
  const push = (geo, color, m) => {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    geos.push(g);
  };
  const box = (x0, x1, y0, y1, z0, z1, color) => push(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);
  // caras: o = esquina inferior izquierda vista desde afuera, r = derecha, n = normal hacia afuera
  const face = (o, r, n) => ({ o: new THREE.Vector3(...o), r: new THREE.Vector3(...r), n: new THREE.Vector3(...n) });
  const onFace = (f, geo, color, w = 0) => push(geo, color, new THREE.Matrix4().makeBasis(f.r, UP, f.n).setPosition(f.o.clone().addScaledVector(f.n, w)));
  const archShape = (u, v, w, h) => { const s = new THREE.Shape(); s.moveTo(u - w / 2, v); s.lineTo(u + w / 2, v); s.lineTo(u + w / 2, v + h - w / 2); s.absarc(u, v + h - w / 2, w / 2, 0, Math.PI, false); s.lineTo(u - w / 2, v); return s; };
  // abertura en arco: marco dorado/piedra y hueco oscuro
  const arch = (f, u, v, w, h, fill = col.dark, frame = col.trim, b = 0.22) => {
    const fr = archShape(u, v - b * 0.5, w + b * 2, h + b * 1.5); fr.holes.push(archShape(u, v, w, h));
    onFace(f, new THREE.ShapeGeometry(fr, 8), frame, 0.06);
    if (fill) onFace(f, new THREE.ShapeGeometry(archShape(u, v, w, h), 8), fill, 0.02);
  };
  const twin = (f, u, v, w, h) => { arch(f, u - w * 0.27, v, w * 0.42, h); arch(f, u + w * 0.27, v, w * 0.42, h); onFace(f, new THREE.BoxGeometry(0.14, h * 0.75, 0.14).translate(u, v + h * 0.37, 0), col.stone, 0.08); };
  const triple = (f, u, v, w, h) => { for (const k of [-1, 0, 1]) arch(f, u + k * w * 0.34, v, w * 0.24, h); };
  const circleWin = (f, u, v, r, fill = col.dark) => {
    const ring = new THREE.Shape(); ring.absarc(u, v, r + 0.2, 0, Math.PI * 2); const hole = new THREE.Path(); hole.absarc(u, v, r, 0, Math.PI * 2, true); ring.holes.push(hole);
    onFace(f, new THREE.ShapeGeometry(ring, 16), col.trim, 0.06);
    onFace(f, new THREE.CircleGeometry(r, 16).translate(u, v, 0), fill, 0.02);
  };
  // frontón triangular con borde dorado
  const gable = (f, u0, u1, v0, apex, depth) => {
    const s = new THREE.Shape(); s.moveTo(u0, v0); s.lineTo(u1, v0); s.lineTo((u0 + u1) / 2, apex); s.lineTo(u0, v0);
    onFace(f, new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), col.stone, -depth + 0.15);
    const t = 0.28, mid = (u0 + u1) / 2;
    for (const [a, b] of [[[u0, v0], [mid, apex]], [[mid, apex], [u1, v0]]]) {
      const d = new THREE.Vector2(b[0] - a[0], b[1] - a[1]).normalize(), nn = new THREE.Vector2(-d.y, d.x).multiplyScalar(t);
      const q = new THREE.Shape(); q.moveTo(a[0], a[1]); q.lineTo(b[0], b[1]); q.lineTo(b[0] + nn.x, b[1] + nn.y); q.lineTo(a[0] + nn.x, a[1] + nn.y); q.lineTo(a[0], a[1]);
      onFace(f, new THREE.ExtrudeGeometry(q, { depth: depth + 0.25, bevelEnabled: false }), col.trim, -depth + 0.05);
    }
  };
  const pinnacle = (x, y, z, s = 0.55, h = 2) => { box(x - s / 2, x + s / 2, y, y + 0.7, z - s / 2, z + s / 2, col.stone); push(new THREE.ConeGeometry(s * 0.62, h, 4).rotateY(Math.PI / 4).translate(x, y + 0.7 + h / 2, z), col.trim); };
  const cornice = (x0, x1, y, z0, z1, h = 0.35) => box(x0, x1, y, y + h, z0, z1, col.trim);
  const cross = (x, y, z, s = 1) => { push(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 0.5 * s, 8).translate(x, y + 0.25 * s, z), col.trim); box(x - 0.07 * s, x + 0.07 * s, y + 0.5 * s, y + 2.0 * s, z - 0.07 * s, z + 0.07 * s, col.dome.clone().multiplyScalar(0.7)); box(x - 0.45 * s, x + 0.45 * s, y + 1.45 * s, y + 1.6 * s, z - 0.07 * s, z + 0.07 * s, col.dome.clone().multiplyScalar(0.7)); };
  // tambor octogonal con arcos + cúpula bulbosa + cruz
  const drumDome = (x, y, z, r, h, domeH) => {
    push(new THREE.CylinderGeometry(r, r, h, 8).rotateY(Math.PI / 8).translate(x, y + h / 2, z), col.stone);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, nx = Math.sin(a), nz = Math.cos(a), ap = r * Math.cos(Math.PI / 8);
      const f = face([x + nx * ap - Math.cos(a) * 0, y, z + nz * ap], [Math.cos(a), 0, -Math.sin(a)], [nx, 0, nz]);
      arch(f, 0, h * 0.22, r * 0.42, h * 0.62, col.dark, col.stone, 0.12);
    }
    push(new THREE.CylinderGeometry(r + 0.35, r + 0.35, 0.35, 8).rotateY(Math.PI / 8).translate(x, y + h + 0.17, z), col.trim);
    push(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 0.35, 8).rotateY(Math.PI / 8).translate(x, y + 0.17, z), col.trim);
    const prof = [[1.0, 0], [1.08, 0.15], [1.04, 0.38], [0.85, 0.62], [0.52, 0.82], [0.18, 0.95], [0.02, 1]].map(([px, py]) => new THREE.Vector2(px * (r + 0.25), py * domeH));
    push(new THREE.LatheGeometry(prof, 8).rotateY(Math.PI / 8).translate(x, y + h + 0.35, z), col.dome);
    cross(x, y + h + 0.35 + domeH, z, r / 2.3);
  };
  // torre: bloque + 4 frontones con óculo + pináculos + tambor y cúpula
  const towerTop = (cx, cz, w, y0, blockH, gableH, drumR, drumH, domeH) => {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - w / 2, z1 = cz + w / 2, y1 = y0 + blockH;
    box(x0, x1, y0, y1, z0, z1, col.stone);
    const faces = [face([x0, y0, z1], [1, 0, 0], [0, 0, 1]), face([x1, y0, z0], [-1, 0, 0], [0, 0, -1]), face([x1, y0, z1], [0, 0, -1], [1, 0, 0]), face([x0, y0, z0], [0, 0, 1], [-1, 0, 0])];
    for (const f of faces) {
      gable(f, 0.2, w - 0.2, blockH - 0.1, blockH + gableH, w * 0.48);
      circleWin(f, w / 2, blockH + gableH * 0.38, w * 0.07);
      twin(f, w / 2, blockH * 0.18, w * 0.42, blockH * 0.62);
    }
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) pinnacle(px, y1 - 0.3, pz, w * 0.12, gableH * 0.9);
    drumDome(cx, y1 + gableH * 0.35, cz, drumR, drumH, domeH);
  };

  // ---------------- cuerpo de la fachada ----------------
  const H1 = 7, H2 = 13.5, HB = 15.5; // pisos y altura del cuerpo
  // plinto
  box(-12.3, 12.3, 0, 1.1, -6, 1.3, col.shade);
  // torres laterales
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -12 : 6, x1 = sx < 0 ? -6 : 12;
    box(x0, x1, 0, HB, -6.5, 0.7, col.stone);
    cornice(x0 - 0.2, x1 + 0.2, H1, -6.6, 0.95); cornice(x0 - 0.25, x1 + 0.25, H2, -6.7, 1.0, 0.45);
    cornice(x0 - 0.3, x1 + 0.3, HB - 0.2, -6.8, 1.05, 0.5);
    const front = face([x0, 0, 0.7], [1, 0, 0], [0, 0, 1]);
    const side = sx < 0 ? face([x0, 0, -6.5], [0, 0, 1], [-1, 0, 0]) : face([x1, 0, 0.7], [0, 0, -1], [1, 0, 0]);
    twin(front, 3, 2.4, 2.5, 3.4); twin(front, 3, 8.4, 2.6, 3.8);
    twin(side, 3.6, 2.4, 2.5, 3.4); triple(side, 3.6, 8.4, 3.2, 3.6);
    // pilastras de esquina
    for (const px of [x0, x1]) box(px - 0.3, px + 0.3, 1.1, HB, 0.5, 1.0, col.stone);
    towerTop((x0 + x1) / 2, -2.9, 5.2, HB, 3.6, 3.0, 2.0, 3.2, 3.8);
  }
  // tramos intermedios con puerta lateral y ventanas triples
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -6 : 3, x1 = sx < 0 ? -3 : 6;
    box(x0, x1, 0, H2 + 0.5, -6, 0.3, col.stone);
    const f = face([x0, 0, 0.3], [1, 0, 0], [0, 0, 1]);
    arch(f, 1.5, 1.1, 2.0, 4.6, col.door, col.trim, 0.3);
    arch(f, 1.5, 1.1 - 0.15, 2.7, 5.4, null, col.stone, 0.15);
    triple(f, 1.5, 8.2, 2.6, 3.4);
    cornice(x0, x1, H1, -6, 0.55); cornice(x0, x1, H2 + 0.5, -6, 0.6, 0.4);
  }
  // cuerpo central adelantado: portal, balcón, rosetón y frontón
  box(-3, 3, 0, HB, -6, 1.2, col.stone);
  for (const px of [-3, 3]) box(px - 0.35, px + 0.35, 1.1, HB + 0.4, 1.0, 1.6, col.stone);
  cornice(-3.4, 3.4, H1, -6, 1.5); cornice(-3.45, 3.45, HB - 0.2, -6, 1.6, 0.45);
  const fc = face([-3, 0, 1.2], [1, 0, 0], [0, 0, 1]);
  arch(fc, 3, 1.1, 2.6, 5.4, col.door, col.trim, 0.3);
  arch(fc, 3, 0.95, 3.4, 6.2, null, col.trim, 0.18);
  arch(fc, 3, 0.8, 4.2, 6.9, null, col.stone, 0.18);
  for (const ux of [-2.2, 2.2]) push(new THREE.CylinderGeometry(0.14, 0.14, 5, 8).translate(ux, 3.6, 1.45), col.stone);
  // balcón + rosetón azul con rayos
  box(-2.2, 2.2, 7.7, 8.0, 1.2, 2.0, col.trim);
  for (let x = -2; x <= 2.01; x += 0.33) box(x - 0.05, x + 0.05, 8.0, 8.7, 1.85, 1.95, col.stone);
  box(-2.2, 2.2, 8.7, 8.85, 1.75, 2.0, col.trim);
  circleWin(fc, 3, 11.0, 1.45, col.blue);
  for (let k = 0; k < 8; k++) onFace(fc, new THREE.BoxGeometry(0.08, 1.4, 0.04).translate(0, 0.7, 0).rotateZ((k / 8) * Math.PI * 2).translate(3, 11, 0), col.stone, 0.05);
  for (const u of [2.2, 3, 3.8]) arch(fc, u, 9.0, 0.55, 0.9, col.blue, col.trim, 0.08);
  gable(fc, -0.3, 6.3, HB + 0.25, HB + 4.2, 2.5);
  pinnacle(-3.3, HB + 0.2, 1.3, 0.6, 1.8); pinnacle(3.3, HB + 0.2, 1.3, 0.6, 1.8);
  // torre central (detrás del frontón): campanario con campana y estatua en nicho
  const tw = 6, tz = -3.6, ty0 = HB - 1, tyB = 26;
  box(-tw / 2, tw / 2, ty0, tyB, tz - tw / 2, tz + tw / 2, col.stone);
  const ft = face([-tw / 2, 0, tz + tw / 2], [1, 0, 0], [0, 0, 1]);
  const fsides = [ft, face([tw / 2, 0, tz - tw / 2], [-1, 0, 0], [0, 0, -1]), face([tw / 2, 0, tz + tw / 2], [0, 0, -1], [1, 0, 0]), face([-tw / 2, 0, tz - tw / 2], [0, 0, 1], [-1, 0, 0])];
  for (const f of fsides) { triple(f, 3, HB + 4.3, 4.2, 4.2); twin(f, 3, 21.4, 3.2, 3.6); }
  cornice(-tw / 2 - 0.3, tw / 2 + 0.3, 20.4, tz - tw / 2 - 0.3, tz + tw / 2 + 0.3, 0.45);
  cornice(-tw / 2 - 0.35, tw / 2 + 0.35, tyB - 0.4, tz - tw / 2 - 0.35, tz + tw / 2 + 0.35, 0.5);
  // campana y estatua dorada
  push(new THREE.LatheGeometry([[0, 0], [0.6, 0], [0.5, 0.25], [0.36, 0.8], [0.2, 1.0], [0, 1.05]].map(([a, b]) => new THREE.Vector2(a, b)), 12).translate(0, 22.2, tz + tw / 2 + 0.05), col.bell);
  push(mergeGeometries([new THREE.CylinderGeometry(0.28, 0.42, 1.6, 8).translate(0, 0.8, 0), new THREE.CylinderGeometry(0.22, 0.26, 0.6, 8).translate(0, 1.9, 0), new THREE.SphereGeometry(0.2, 8, 6).translate(0, 2.4, 0)].map((g) => g.toNonIndexed())).translate(0, HB + 4.9, tz + tw / 2 + 0.25), col.gold);
  box(-0.5, 0.5, HB + 4.3, HB + 4.9, tz + tw / 2, tz + tw / 2 + 0.7, col.stone);
  towerTop(0, tz, 5.6, tyB, 3.4, 3.2, 2.4, 3.6, 4.6);

  // ---------------- material y uvs planares ----------------
  const geo = mergeGeometries(geos);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.3, p.getY(i) * 0.3);
  const t = new THREE.CanvasTexture(stoneTexture());
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'fachada iglesia';
  // colisión aproximada en unidades locales: bloque de fachada
  return { mesh, width: 24, colliders: [{ x: 0, z: -2.6, hx: 12.3, hz: 3.9, hy: 8 }] };
}
