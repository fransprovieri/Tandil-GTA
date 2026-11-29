// Horizonte: ciudad baja de relleno alrededor de la zona jugable y un anillo de
// sierras low-poly a lo lejos (Tandil está rodeada de sierras, sobre todo al sur).
// Nada de esto tiene colisión: es decorado, como el fondo de los juegos de los 2000.
import * as THREE from 'three';
import * as G from '../lib/geo.js';

export function buildHorizon(map, cfg, quality) {
  const Hz = cfg.horizon;
  const group = new THREE.Group(); group.name = 'horizonte';
  const rand = G.rng(Hz.seed);
  const ang = map.gridAngle, U = [Math.cos(ang), Math.sin(ang)], V = G.left(U);
  const zone = G.ensureCCW(map.zone);

  // ---- ciudad de relleno: manzanas en la misma grilla, fuera de la zona ----
  if (Hz.fillerCity) {
    const pitch = Hz.blockPitch, street = 17, boxes = [];
    const R = Hz.fillerRadius * (quality.low ? 0.7 : 1);
    for (let i = -Math.ceil(R / pitch); i <= Math.ceil(R / pitch); i++) for (let j = -Math.ceil(R / pitch); j <= Math.ceil(R / pitch); j++) {
      const c = G.add(G.mul(U, i * pitch + pitch / 2), G.mul(V, j * pitch + pitch / 2));
      const dc = G.len(c);
      if (dc > R) continue;
      // fuera de la zona jugable (con margen)
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => G.add(c, G.add(G.mul(U, a * pitch / 2), G.mul(V, b * pitch / 2))));
      if (corners.some((p) => G.pointInPoly(p, zone)) || G.pointInPoly(c, zone) || G.distToPoly(c, zone) < pitch * 0.6) continue;
      // cada manzana: casas a lo largo del borde, más altas cerca del centro
      const inner = (pitch - street) / 2, tall = Math.max(0, 1 - dc / R);
      for (let k = 0; k < 10; k++) {
        const side = k % 4, t = (rand() - 0.5) * 2 * (inner - 6);
        const along = side < 2 ? U : V, across = side < 2 ? V : U, sg = side % 2 ? 1 : -1;
        const p = G.add(c, G.add(G.mul(along, t), G.mul(across, sg * (inner - 6))));
        const h = 4 + rand() * 6 + (rand() < 0.12 * tall + 0.03 ? 15 + rand() * 25 * tall : 0);
        boxes.push({ p, w: 7 + rand() * 6, d: 10, h, rot: Math.atan2(U[0], U[1]) + (side < 2 ? 0 : Math.PI / 2), c: Hz.fillerColors[Math.floor(rand() * Hz.fillerColors.length)] });
      }
    }
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), boxes.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();
    boxes.forEach((b, i) => {
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot);
      M.compose(P.set(b.p[0], 0, -b.p[1]), Q, S.set(b.w, b.h, b.d));
      im.setMatrixAt(i, M); im.setColorAt(i, C.setHex(b.c));
    });
    im.name = 'ciudad lejana'; im.receiveShadow = true;
    group.add(im);
  }

  // ---- sierras: anillo de cerros low-poly, más altos hacia el sur ----
  if (Hz.hills) {
    const seg = 96, rows = 4, pos = [], col = [];
    const haze = new THREE.Color(Hz.hillHazeColor ?? cfg.fog.color), base = new THREE.Color(Hz.hillColor), top = new THREE.Color(Hz.hillTopColor);
    const height = (a) => {
      const south = Math.max(0, -Math.cos(a - Hz.highestDirection * Math.PI / 180)); // 1 en la dirección más alta
      return Hz.hillHeight * (0.25 + 0.75 * south) * (0.6 + 0.4 * Math.sin(a * 7 + 1.3) * Math.sin(a * 3.1)) + 10 * Math.sin(a * 17);
    };
    const pt = (a, r, hf) => {
      const h = Math.max(0, height(a) * hf + (rand() - 0.5) * 8);
      return [Math.sin(a) * r, h, -Math.cos(a) * r]; // a desde el norte, horario
    };
    const ring = [];
    for (let rI = 0; rI <= rows; rI++) {
      const r = Hz.hillRadius + rI * 220, hf = [0, 0.7, 1, 0.75, 0.3][rI];
      ring.push(Array.from({ length: seg }, (_, k) => pt((k / seg) * Math.PI * 2 + (rI % 2) * 0.02, r, hf)));
    }
    for (let rI = 0; rI < rows; rI++) for (let k = 0; k < seg; k++) {
      const a = ring[rI][k], b = ring[rI][(k + 1) % seg], c = ring[rI + 1][(k + 1) % seg], d = ring[rI + 1][k];
      for (const tri of [[a, c, b], [a, d, c]]) {
        const hMax = Math.max(...tri.map((v) => v[1]));
        const cc = base.clone().lerp(top, Math.min(1, hMax / Hz.hillHeight)).lerp(haze, Hz.hillHaze + rand() * 0.05);
        for (const v of tri) { pos.push(...v); col.push(cc.r, cc.g, cc.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const hills = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, side: THREE.DoubleSide }));
    hills.name = 'sierras';
    group.add(hills);
  }
  return group;
}
