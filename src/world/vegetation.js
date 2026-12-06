// Árboles low-poly instanciados: plátano/fresno (copa redonda), palmera canaria y conífera.
// Todo con InstancedMesh para que sean cientos sin costo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../lib/geo.js';

function colorize(geo, color, jitter, rand) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3), base = new THREE.Color(color);
  for (let i = 0; i < n; i += 3) { // por cara (no indexada): variación tipo "facetado"
    const k = 1 + (rand() - 0.5) * jitter;
    for (let j = 0; j < 3; j++) { c[(i + j) * 3] = base.r * k; c[(i + j) * 3 + 1] = base.g * k; c[(i + j) * 3 + 2] = base.b * k; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);

// --- geometrías (una sola vez) ---
export function makeTreeGeometries(seed = 1, detail = 1) {
  const rand = G.rng(seed);
  // copa: varias esferas facetadas
  const blobs = [];
  for (const [x, y, z, r] of [[0, 5.6, 0, 2.6], [1.5, 5.0, 0.4, 1.9], [-1.4, 5.2, -0.5, 2.0], [0.3, 6.7, -0.9, 1.8], [-0.4, 5.0, 1.5, 1.8]]) {
    const g = nonIdx(new THREE.IcosahedronGeometry(r, detail));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (rand() - 0.5) * 0.18) + x, p.getY(i) * 0.85 * (1 + (rand() - 0.5) * 0.18) + y, p.getZ(i) * (1 + (rand() - 0.5) * 0.18) + z);
    blobs.push(colorize(g, 0xffffff, 0.35, rand));
  }
  const canopy = mergeGeometries(blobs); canopy.computeVertexNormals();
  const trunk = nonIdx(new THREE.CylinderGeometry(0.2, 0.34, 4.6, 7).translate(0, 2.3, 0));
  const branch1 = nonIdx(new THREE.CylinderGeometry(0.08, 0.16, 2.2, 5).rotateZ(0.7).translate(0.7, 4.3, 0));
  const branch2 = nonIdx(new THREE.CylinderGeometry(0.08, 0.16, 2.0, 5).rotateZ(-0.65).rotateY(1.2).translate(-0.4, 4.2, 0.4));
  const wood = mergeGeometries([trunk, branch1, branch2].map((g) => colorize(g, 0xffffff, 0.25, rand)));

  // palmera canaria: tronco grueso con "piña" arriba y abanico de hojas arqueadas
  const pTrunk = colorize(nonIdx(new THREE.CylinderGeometry(0.42, 0.55, 8, 9, 6).translate(0, 4, 0)), 0xffffff, 0.3, rand);
  const pp = pTrunk.attributes.position;
  for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); pp.setX(i, pp.getX(i) * (1 + 0.08 * Math.sin(y * 3))); pp.setZ(i, pp.getZ(i) * (1 + 0.08 * Math.sin(y * 3))); }
  pTrunk.computeVertexNormals();
  const fronds = [];
  const NF = 16;
  for (let f = 0; f < NF; f++) {
    const ang = (f / NF) * Math.PI * 2 + rand() * 0.2, up = 0.35 + rand() * 0.5, len = 4.2 + rand() * 1.2;
    const pts = [];
    for (let s = 0; s <= 5; s++) { const t = s / 5; pts.push([t * len, 8 + Math.sin(up) * t * len - 2.6 * t * t * len / 4, (1 - t) * 0.55 + 0.05]); }
    const pos = [];
    for (let s = 0; s < 5; s++) {
      const [x0, y0, w0] = pts[s], [x1, y1, w1] = pts[s + 1];
      const q = [[x0, y0, -w0], [x1, y1, -w1], [x1, y1, w1], [x0, y0, w0]];
      pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.rotateY(ang); g.computeVertexNormals();
    fronds.push(colorize(g, 0xffffff, 0.3, rand));
  }
  const crown = mergeGeometries(fronds);
  const pine = colorize(nonIdx(new THREE.SphereGeometry(0.75, 8, 6).scale(1, 1.2, 1).translate(0, 8, 0)), 0xffffff, 0.3, rand);

  // conífera (cedro): conos apilados
  const cones = [];
  for (const [y, r, h] of [[2.5, 2.6, 4.5], [4.6, 2.1, 4], [6.6, 1.5, 3.4], [8.4, 0.9, 2.6]]) cones.push(colorize(nonIdx(new THREE.ConeGeometry(r, h, 9).translate(0, y, 0)), 0xffffff, 0.3, rand));
  const conifer = mergeGeometries(cones);
  const cTrunk = colorize(nonIdx(new THREE.CylinderGeometry(0.18, 0.3, 2.5, 6).translate(0, 1.25, 0)), 0xffffff, 0.2, rand);

  return { canopy, wood, pTrunk, crown, pine, conifer, cTrunk };
}

// ---------- estilo San Andreas: follaje en planos cruzados con transparencia ----------
// Texturas pintadas por código (propias): racimo de hojas recortado y corteza.
let foliageTex = null, barkTex = null;
export function foliageTexture() {
  if (foliageTex) return foliageTex;
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rand = G.rng(11);
  // borde irregular del racimo: varios "lóbulos"
  const lobes = Array.from({ length: 9 }, () => [S / 2 + (rand() - 0.5) * S * 0.45, S / 2 + (rand() - 0.5) * S * 0.45, S * (0.16 + rand() * 0.12)]);
  const inside = (x, y) => lobes.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * S, y = rand() * S;
    if (!inside(x, y)) continue;
    // luz desde arriba a la izquierda: hojas de abajo/derecha más oscuras (volumen pintado)
    const shade = 0.45 + 0.55 * Math.min(1, Math.max(0, 1 - (y / S) * 0.7 - (x / S) * 0.25 + (rand() - 0.5) * 0.5));
    const hi = shade > 0.8;
    const r = Math.round(255 * shade * (hi ? 1.0 : 0.86)), gg = Math.round(255 * shade), b = Math.round(255 * shade * (hi ? 0.72 : 0.84));
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.save(); g.translate(x, y); g.rotate(rand() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 3 + rand() * 4, 1.6 + rand() * 2, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // huecos oscuros entre hojas
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(20,30,15,0.35)'; g.beginPath(); g.arc(rand() * S, rand() * S, 1.5 + rand() * 3, 0, Math.PI * 2); g.fill(); }
  foliageTex = new THREE.CanvasTexture(cv);
  foliageTex.colorSpace = THREE.SRGBColorSpace; foliageTex.anisotropy = 4;
  return foliageTex;
}
export function barkTexture() {
  if (barkTex) return barkTex;
  const W = 64, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), rand = G.rng(5);
  g.fillStyle = '#867664'; g.fillRect(0, 0, W, H);
  // corteza de plátano: placas suaves (manchas redondeadas, poco contraste) + grietas finas
  const blob = (x, y, rx, ry, c) => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { g.fillStyle = c; g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, Math.PI * 2); g.fill(); } };
  for (let i = 0; i < 90; i++) { const v = 110 + rand() * 55; blob(rand() * W, rand() * H, 3 + rand() * 7, 5 + rand() * 12, `rgba(${v + 12},${v + 4},${v - 12},0.55)`); }
  for (let i = 0; i < 26; i++) { const x = rand() * W, y = rand() * H, L = 10 + rand() * 30; g.strokeStyle = 'rgba(45,36,28,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 4, y + L); g.stroke(); }
  barkTex = new THREE.CanvasTexture(cv);
  barkTex.colorSpace = THREE.SRGBColorSpace; barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  return barkTex;
}

// copa de racimos: 3 planos grandes cruzados + racimos sueltos alrededor de un elipsoide.
// Las normales apuntan hacia afuera del centro de la copa: se ilumina como una bola blanda.
export function makeCardCanopy(seed = 1, { center = [0, 5.7, 0], rx = 2.9, ry = 2.3, clusters = 24 } = {}) {
  const rand = G.rng(seed), pos = [], nor = [], uv = [], col = [], cn = [];
  const C = new THREE.Vector3(...center), V = new THREE.Vector3(), Nn = new THREE.Vector3(), Pn = new THREE.Vector3();
  const quad = (o, ax, ay, dark) => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    Pn.crossVectors(ax, ay).normalize(); // normal real del plano (para esconderlo cuando se ve de canto)
    for (const [a, b] of corners) {
      cn.push(Pn.x, Pn.y, Pn.z);
      V.copy(o).addScaledVector(ax, a).addScaledVector(ay, b);
      pos.push(V.x, V.y, V.z);
      Nn.copy(V).sub(C); Nn.y = Nn.y * 0.7 + Math.abs(rx) * 0.35; Nn.normalize(); // un poco hacia arriba
      nor.push(Nn.x, Nn.y, Nn.z);
      uv.push((a + 1) / 2, (b + 1) / 2);
      const k = dark * (0.9 + (b + 1) * 0.06); // más claro arriba
      col.push(k, k, k);
    }
  };
  // dos planos centrales chicos (relleno del medio, oscuro como el interior de la copa)
  for (let i = 0; i < 2; i++) {
    const t = (i / 2) * Math.PI + 0.4 + rand() * 0.3;
    quad(C, new THREE.Vector3(Math.cos(t) * rx * 0.7, 0, Math.sin(t) * rx * 0.7), new THREE.Vector3(0, ry * 0.75, 0), 0.62);
  }
  // horizontal (se ve desde abajo y desde arriba)
  quad(C.clone().add(new THREE.Vector3(0, ry * 0.1, 0)), new THREE.Vector3(rx * 0.85, 0, 0), new THREE.Vector3(0, 0, rx * 0.85), 0.7);
  // copa despareja: cada árbol tiene 2-3 "brazos" hacia donde se estira
  const arms = Array.from({ length: 2 + Math.floor(rand() * 2) }, () => rand() * Math.PI * 2);
  for (let i = 0; i < clusters; i++) {
    const th = rand() < 0.55 ? arms[Math.floor(rand() * arms.length)] + (rand() - 0.5) * 0.9 : rand() * Math.PI * 2;
    const ph = Math.acos(1 - 2 * (0.1 + rand() * 0.8));
    const d = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
    const reach = 0.45 + rand() * 0.5;
    const o = C.clone().add(new THREE.Vector3(d.x * rx * reach, d.y * ry * reach - (d.y < -0.2 ? 0.4 : 0), d.z * rx * reach));
    const s = 0.85 + rand() * 0.9;
    // racimo mirando más o menos hacia afuera, girado al azar sobre su eje
    const n = d.clone().lerp(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5), 0.3).normalize();
    const a = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0.01)).normalize();
    const b = new THREE.Vector3().crossVectors(a, n).normalize();
    const r = rand() * Math.PI; const ax = a.clone().multiplyScalar(Math.cos(r)).addScaledVector(b, Math.sin(r)), ay = b.clone().multiplyScalar(Math.cos(r)).addScaledVector(a, -Math.sin(r));
    quad(o, ax.multiplyScalar(s), ay.multiplyScalar(s), 0.82 + 0.18 * (d.y * 0.5 + 0.5));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('cardN', new THREE.Float32BufferAttribute(cn, 3));
  return g;
}
// los racimos vistos de canto se recortan (si no, quedan como rayas finitas)
function edgeFade(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec3 cardN;\nvarying float vEdge;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec3 cN = cardN;
      #ifdef USE_INSTANCING
        cN = mat3(instanceMatrix) * cN;
      #endif
      vEdge = abs(dot(normalize(normalMatrix * cN), normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = 'varying float vEdge;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', `diffuseColor.a *= smoothstep(0.12, 0.4, vEdge);
      #include <alphatest_fragment>`);
  };
  m.customProgramCacheKey = () => 'edgeFade';
}
// tronco con UV para la corteza (cilindros con ramas)
// rama que nace en el eje del tronco a la altura y0 y sube inclinada (tilt desde la vertical)
// hacia adentro de la copa: así no queda "pegada" de costado ni flotando
function limb(len, r0, r1, tilt, yaw, y0) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 7, 3, false).translate(0, len / 2, 0);
  const p = g.attributes.position; // leve curva hacia arriba
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len; p.setX(i, p.getX(i) - Math.sin(t * Math.PI) * 0.12 * len * 0.3); }
  g.rotateZ(-tilt).rotateY(yaw).translate(0, y0, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * len / 1.6);
  return g;
}
function barkWood(rand) {
  const trunk = new THREE.CylinderGeometry(0.19, 0.3, 5.2, 9, 4, false).translate(0, 2.6, 0);
  const tp = trunk.attributes.position; // tronco no perfectamente recto
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + Math.sin(y * 0.9) * 0.06); tp.setZ(i, tp.getZ(i) + Math.cos(y * 0.7) * 0.05); }
  { const uv = trunk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 3.2); }
  const parts = [trunk];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * Math.PI * 2 + rand() * 0.8;
    parts.push(limb(2.0 + rand() * 0.7, 0.13, 0.05, 0.5 + rand() * 0.25, yaw, 3.3 + rand() * 0.6));
  }
  const g = mergeGeometries(parts); // indexados: normales suaves (no facetadas)
  g.computeVertexNormals();
  return colorize(g.toNonIndexed(), 0xffffff, 0.06, rand);
}

// ---------- palmera canaria y cedro estilo San Andreas (texturas propias por código) ----------
const texCache = {};
function canvasTex(key, w, h, draw, repeat = false) {
  if (texCache[key]) return texCache[key];
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (texCache[key] = t);
}
// hoja de palmera: nervio central y foliolos finos hacia la punta (base abajo, punta arriba)
const frondTexture = () => canvasTex('frond', 64, 256, (g, W, H) => {
  const rand = G.rng(21);
  g.strokeStyle = 'rgb(150,140,90)'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 4); g.stroke();
  // foliolos separados (se ve el cielo entre ellos), cada lado alternado
  for (let y = H - 14, n = 0; y > 6; y -= 4.2, n++) {
    const t = 1 - y / H, L = (W / 2 - 3) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.55);
    for (const s of [-1, 1]) {
      const k = 0.75 + rand() * 0.25, yy = y + (s > 0 ? 2 : 0);
      g.strokeStyle = `rgb(${Math.round(215 * k)},${Math.round(240 * k)},${Math.round(160 * k)})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(W / 2, yy); g.quadraticCurveTo(W / 2 + s * L * 0.5, yy - L * 0.2, W / 2 + s * L * (0.8 + rand() * 0.2), yy - L * 0.85 + rand() * 4); g.stroke();
    }
  }
});
// tronco de palmera canaria: escamas en rombo (cicatrices de las hojas viejas)
const palmBarkTexture = () => canvasTex('palmBark', 64, 128, (g, W, H) => {
  const rand = G.rng(8);
  g.fillStyle = '#7d6a52'; g.fillRect(0, 0, W, H);
  // escamas despareja y de poco contraste (no un patrón perfecto)
  for (let r = 0; r < 12; r++) for (let c = 0; c < 5; c++) {
    const x = c * 16 + (r % 2) * 8 + (rand() - 0.5) * 3, y = r * 11 + (rand() - 0.5) * 2, v = 95 + rand() * 35, w = 6 + rand() * 3;
    g.fillStyle = `rgb(${v + 20},${v + 6},${v - 18})`;
    g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + w, y); g.lineTo(x, y + 5); g.lineTo(x - w, y); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(40,30,20,0.35)'; g.lineWidth = 1; g.stroke();
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '60,48,35' : '150,135,110'},0.25)`; g.fillRect(rand() * W, rand() * H, 2 + rand() * 6, 2 + rand() * 4); }
}, true);
// rama de cedro: abanico de agujas oscuro (base a la izquierda, punta a la derecha)
const needleTexture = () => canvasTex('needles', 128, 128, (g, W, H) => {
  const rand = G.rng(33);
  for (let i = 0; i < 900; i++) {
    const t = rand(), x = 6 + t * (W - 12), spread = (1 - t * 0.75) * H * 0.42;
    const y = H / 2 + (rand() - 0.5) * 2 * spread * Math.sqrt(rand());
    const k = 0.55 + rand() * 0.45 + (y < H / 2 ? 0.1 : -0.1);
    g.strokeStyle = `rgb(${Math.round(170 * k)},${Math.round(215 * k)},${Math.round(175 * k)})`; g.lineWidth = 1.4;
    const a = (rand() - 0.5) * 1.2, l = 3 + rand() * 5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.strokeStyle = 'rgb(90,70,50)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W * 0.8, H / 2); g.stroke();
});

// acumulador de geometría con posición, normal, uv y color
function geoAcc() {
  const pos = [], nor = [], uv = [], col = [];
  return {
    tri(a, b, c) { for (const v of [a, b, c]) { pos.push(...v.p); nor.push(...v.n); uv.push(...v.uv); col.push(v.c, v.c, v.c); } },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    },
  };
}
// copa de palmera: ~20 hojas arqueadas con un pliegue en V; las de abajo cuelgan (más oscuras)
function makePalmCards(seed = 5, top = 8) {
  const rand = G.rng(seed), A = geoAcc(), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const fronds = [];
  for (let i = 0; i < 18; i++) fronds.push({ ang: (i / 18) * Math.PI * 2 + rand() * 0.3, up: 0.25 + rand() * 0.6, len: 4.4 + rand() * 1.2, dark: 1.05 + rand() * 0.2 });
  for (let i = 0; i < 7; i++) fronds.push({ ang: rand() * Math.PI * 2, up: -0.5 - rand() * 0.4, len: 3.6 + rand(), dark: 0.75 }); // colgantes
  for (const f of fronds) {
    const dir = V3(Math.cos(f.ang), 0, Math.sin(f.ang)), side = V3(-dir.z, 0, dir.x), Wd = 0.75, N = 6;
    const pt = (t) => V3(0, top, 0).addScaledVector(dir, 0.3 + t * f.len).add(V3(0, Math.sin(f.up) * t * f.len - 1.6 * t * t * (f.len / 4.5), 0));
    for (let s = 0; s < N; s++) {
      const t0 = s / N, t1 = (s + 1) / N, p0 = pt(t0), p1 = pt(t1);
      const fold = 0.22; // nervio más alto que los bordes: pliegue en V
      const mk = (p, t, u) => { const off = (u - 0.5) * 2 * Wd; const q = p.clone().addScaledVector(side, off); if (u === 0.5) q.y += fold * Wd;
        const n = V3(0, 1, 0).addScaledVector(dir, 0.35).normalize(); return { p: q.toArray(), n: n.toArray(), uv: [u, t], c: f.dark * (0.8 + 0.2 * (1 - t)) }; };
      for (const [ua, ub] of [[0, 0.5], [0.5, 1]]) {
        const a = mk(p0, t0, ua), b = mk(p0, t0, ub), c = mk(p1, t1, ub), d = mk(p1, t1, ua);
        A.tri(a, b, c); A.tri(a, c, d);
      }
    }
  }
  return A.build();
}
// tronco de palmera canaria con textura de escamas + "piña" arriba
function makePalmTrunk() {
  const t = new THREE.CylinderGeometry(0.42, 0.55, 8, 12, 8, false).translate(0, 4, 0);
  const p = t.attributes.position, uv = t.attributes.uv;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.07 * Math.sin(y * 2.6); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 7); }
  const pine = new THREE.SphereGeometry(0.75, 12, 8).scale(1, 1.25, 1).translate(0, 8, 0);
  const g = mergeGeometries([t, pine]); g.computeVertexNormals();
  const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// cedro: pisos de ramas (abanicos de agujas) que bajan en punta, más angostos hacia arriba
function makeConiferCards(seed = 9) {
  const rand = G.rng(seed), A = geoAcc(), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const tiers = 12, step = 0.66, y0 = 1.2;
  for (let i = 0; i < tiers; i++) {
    const y = y0 + i * step, r = 0.45 + 2.6 * Math.pow(1 - i / tiers, 1.0), n = 8;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.47 + rand() * 0.3, dir = V3(Math.cos(a), 0, Math.sin(a)), side = V3(-dir.z, 0, dir.x);
      const wd = Math.max(0.55, r * 0.78), droop = 0.55 + rand() * 0.25;
      const base = V3(0, y + 0.35, 0).addScaledVector(dir, 0.05), tip = V3(0, y + 0.35 - droop * r * 0.55, 0).addScaledVector(dir, r);
      const up = tip.clone().sub(base).normalize(), nrm = new THREE.Vector3().crossVectors(side, up).normalize(); if (nrm.y < 0) nrm.negate();
      const nn = nrm.clone().addScaledVector(dir, 0.6).normalize().toArray(), dk = 0.7 + 0.3 * (i / tiers);
      const v = (p, u, w) => ({ p: p.toArray(), n: nn, uv: [u, w], c: dk });
      const a0 = v(base.clone().addScaledVector(side, -wd), 0, 0), a1 = v(base.clone().addScaledVector(side, wd), 0, 1);
      const b1 = v(tip.clone().addScaledVector(side, wd), 1, 1), b0 = v(tip.clone().addScaledVector(side, -wd), 1, 0);
      A.tri(a0, b0, b1); A.tri(a0, b1, a1);
    }
  }
  // punta: dos planos cruzados verticales
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI / 2, side = V3(Math.cos(a), 0, Math.sin(a)), nn = V3(-side.z, 0.3, side.x).normalize().toArray();
    const b = y0 + tiers * step - 0.7, h = 1.6, w = 0.55;
    const v = (x, y, u, wv) => ({ p: [side.x * x, y, side.z * x], n: nn, uv: [u, wv], c: 1 });
    A.tri(v(-w, b, 0, 0), v(-w, b + h, 1, 0), v(w, b + h, 1, 1)); A.tri(v(-w, b, 0, 0), v(w, b + h, 1, 1), v(w, b, 0, 1));
  }
  return A.build();
}
function makeConiferTrunk() {
  const t = new THREE.CylinderGeometry(0.06, 0.3, 8.6, 8, 3, false).translate(0, 4.3, 0);
  const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 5);
  t.computeVertexNormals();
  const c = new Float32Array(t.attributes.position.count * 3).fill(1); t.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return t;
}

// trees: [{x, z, y, kind:'leafy'|'palm'|'conifer', s, rot, tint}]
export function buildTrees(trees, cfg, geos) {
  const group = new THREE.Group(); group.name = 'arboles';
  const parts = treeParts(cfg, geos);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
  for (const [kind, list] of Object.entries(parts)) {
    const ts = trees.filter((t) => t.kind === kind);
    if (!ts.length) continue;
    for (const [geo, m, name, tinted, pick] of list) {
      const sel = pick ? ts.filter(pick) : ts;
      if (!sel.length) continue;
      const im = new THREE.InstancedMesh(geo, m, sel.length);
      sel.forEach((t, i) => {
        Q.setFromAxisAngle(V.set(0, 1, 0), t.rot);
        M.compose(V.set(t.x, t.y, t.z), Q, Sc.set(t.s * (t.sx || 1), t.s, t.s * (t.sx || 1)));
        im.setMatrixAt(i, M);
        if (tinted) im.setColorAt(i, C.setHex(t.tint));
        else im.setColorAt(i, C.setRGB(1, 1, 1));
      });
      im.name = name; im.castShadow = true; im.receiveShadow = true;
      if (m.userData.depth) im.customDepthMaterial = m.userData.depth;
      group.add(im);
    }
  }
  return group;
}

// Las piezas de cada tipo de árbol (big, leafy, palm, conifer): [geometría, material, nombre, lleva color, pick(t, i)]
// (pick elige qué árboles usan esa pieza: las copas tienen varias formas y cada árbol usa una según su índice).
// También las usa el mapa diseñado (src/world/ciudad/verde.js) para los árboles de cerca.
export function treeParts(cfg, geos) {
  const T = cfg.trees;
  const mat = (opts) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, ...opts });
  let leafMat = mat({}), woodMat = mat({ color: T.trunkColor });
  const palmLeaf = mat({ side: THREE.DoubleSide }), palmTrunk = mat({ color: T.palmTrunkColor });
  const coniferMat = mat({});
  let canopy = geos.canopy, wood = geos.wood;
  if (T.style === 'cards') {
    // copa de racimos con transparencia recortada (alphaTest: sin problemas de orden ni de sombras)
    leafMat = new THREE.MeshStandardMaterial({ map: foliageTexture(), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.25 });
    leafMat.userData.noGrime = true;
    edgeFade(leafMat);
    // sombra recortada con la forma de las hojas (no el cuadrado entero de cada plano)
    leafMat.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMat.map, alphaTest: 0.5, side: THREE.DoubleSide });
    woodMat = new THREE.MeshStandardMaterial({ map: barkTexture(), vertexColors: true, color: T.trunkTint ?? 0xffffff, roughness: 0.95 });
    geos.cards ||= { canopies: [3, 17, 29].map((s, i) => makeCardCanopy(s, { rx: [2.9, 3.2, 2.6][i], ry: [2.3, 2.1, 2.6][i] })), wood: barkWood(G.rng(9)) };
    wood = geos.cards.wood;
  }
  // varias formas de copa: cada árbol usa una según su índice
  const canopyParts = T.style === 'cards'
    ? geos.cards.canopies.map((g, v, all) => [g, leafMat, 'copas ' + v, true, (t, i) => i % all.length === v])
    : [[canopy, leafMat, 'copas', true]];
  let palmParts = [[geos.crown, palmLeaf, 'palmeras hojas', true], [geos.pTrunk, palmTrunk, 'palmeras troncos', false], [geos.pine, palmTrunk, 'palmeras pina', false]];
  let coniferParts = [[geos.conifer, coniferMat, 'coniferas', true], [geos.cTrunk, woodMat, 'coniferas troncos', false]];
  if (T.style === 'cards') {
    // palmera y cedro con la misma lógica: planos con textura recortada (alphaTest) y sombra con su forma
    const cardMat = (map) => {
      const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.25 });
      m.userData.noGrime = true;
      m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.45, side: THREE.DoubleSide });
      return m;
    };
    geos.sa ||= { palms: [5, 13].map((s) => makePalmCards(s)), pTrunk: makePalmTrunk(), conifers: [9, 19].map((s) => makeConiferCards(s)), cTrunk: makeConiferTrunk() };
    const frondMat = cardMat(frondTexture()), needleMat = cardMat(needleTexture());
    const pBark = new THREE.MeshStandardMaterial({ map: palmBarkTexture(), vertexColors: true, roughness: 0.95 });
    const cBark = new THREE.MeshStandardMaterial({ map: barkTexture(), vertexColors: true, color: 0x8a7868, roughness: 0.95 });
    palmParts = [...geos.sa.palms.map((g, v, all) => [g, frondMat, 'palmeras hojas ' + v, true, (t, i) => i % all.length === v]), [geos.sa.pTrunk, pBark, 'palmeras troncos', false]];
    coniferParts = [...geos.sa.conifers.map((g, v, all) => [g, needleMat, 'coniferas ' + v, true, (t, i) => i % all.length === v]), [geos.sa.cTrunk, cBark, 'coniferas troncos', false]];
  }
  // árboles grandes de las hileras: copa más ancha y más tupida (más racimos), dos formas
  let bigParts = [[canopy, leafMat, 'copas grandes', true], [wood, woodMat, 'troncos grandes', false]];
  if (T.style === 'cards') {
    geos.cards.big ||= [41, 53].map((s, i) => makeCardCanopy(s, { rx: [3.4, 3.1][i], ry: [2.7, 2.9][i], clusters: 42 }));
    bigParts = [...geos.cards.big.map((g, v, all) => [g, leafMat, 'copas grandes ' + v, true, (t, i) => i % all.length === v]), [wood, woodMat, 'troncos grandes', false]];
  }
  return {
    big: bigParts,
    leafy: [...canopyParts, [wood, woodMat, 'troncos', false]],
    palm: palmParts,
    conifer: coniferParts,
  };
}

// colores de copa: mezcla de verdes y algunos amarillentos (otoño, como en los videos)
export function treeTint(kind, rand, cfg) {
  const T = cfg.trees;
  const list = kind === 'palm' ? T.palmColors : kind === 'conifer' ? T.coniferColors : T.leafColors;
  return list[Math.floor(rand() * list.length)];
}
