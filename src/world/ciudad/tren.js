// Vía del tren de la CIUDAD DISEÑADA (recorrido en data/mapa/ajustes_ciudad.json -> public/data/ciudad/red.json "tren").
// Terraplén de piedra, durmientes y dos rieles (trocha ancha, 1,676 m) apoyados en el relieve; en la playa de la
// estación, vías extra a los costados. Devuelve la cinta (para hundir el pasto debajo).
import * as THREE from 'three';
import * as G from '../../lib/geo.js';

const TROCHA = 1.676, ALTO = 0.35;   // m: separación de rieles y alto del terraplén

// suaviza la polilínea (Chaikin) y la parte cada `paso` m
function curva(pts, paso) {
  let p = pts;
  for (let k = 0; k < 3; k++) {
    const q = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) { q.push(G.lerp2(p[i], p[i + 1], 0.25), G.lerp2(p[i], p[i + 1], 0.75)); }
    q.push(p[p.length - 1]); p = q;
  }
  const L = G.polyLength(p), out = [];
  for (let d = 0; d <= L; d += paso) out.push(G.sampleAt(p, d).p);
  return out;
}

export function crearTren(data, suelo, mats, phys, scene) {
  const tren = data.red.tren; if (!tren) return { cintas: [] };
  const P = data.red.paso, { altura } = suelo;
  const ejes = [curva(tren.pts.map(([x, z]) => [x * P, z * P]), 2)];
  // playa de la estación: vías extra paralelas en el tramo recto
  const [px0, px1] = tren.playa ?? [3.9, 10.4];
  const yard = curva([[px0 * P, 4.5 * P], [px1 * P, 4.5 * P]], 2);
  for (const o of [-9, -4.5, 4.5]) ejes.push(yard.map(([x, z]) => [x, z + o]));
  const piedra = [], pu = [], rieles = [], cintas = [], durm = [];
  for (const eje of ejes) {
    for (let i = 0; i + 1 < eje.length; i++) {
      const a = eje[i], b = eje[i + 1], d = G.norm(G.sub(b, a)), n = G.left(d);
      cintas.push([a, b, 4]);
      const ya = altura(a[0], a[1]), yb = altura(b[0], b[1]);
      // terraplén: tapa de 3 m y taludes hasta 2,4 m a cada lado
      for (const [o0, o1, h0, h1] of [[-1.5, 1.5, ALTO, ALTO], [1.5, 2.4, ALTO, -0.2], [-2.4, -1.5, -0.2, ALTO]]) {
        const q = [[...G.add(a, G.mul(n, o1)), ya + h1], [...G.add(a, G.mul(n, o0)), ya + h0], [...G.add(b, G.mul(n, o0)), yb + h0], [...G.add(b, G.mul(n, o1)), yb + h1]];
        for (const k of [0, 1, 2, 0, 2, 3]) { const [x, z, y] = q[k]; piedra.push(x, y, -z); pu.push(x / 2, z / 2); }
      }
      // rieles: perfil de 7 cm x 15 cm sobre los durmientes
      for (const s of [-TROCHA / 2, TROCHA / 2]) for (const [o0, o1, h0, h1] of [[-0.035, 0.035, 0.15, 0.15], [0.035, 0.035, 0, 0.15], [-0.035, -0.035, 0.15, 0]]) {
        const y0 = ALTO + 0.12;
        const q = [[...G.add(a, G.mul(n, s + o1)), ya + y0 + h1], [...G.add(a, G.mul(n, s + o0)), ya + y0 + h0], [...G.add(b, G.mul(n, s + o0)), yb + y0 + h0], [...G.add(b, G.mul(n, s + o1)), yb + y0 + h1]];
        for (const k of [0, 1, 2, 0, 2, 3]) { const [x, z, y] = q[k]; rieles.push(x, y, -z); }
      }
      // durmientes cada 0,65 m
      const L = G.dist(a, b);
      for (let t = 0; t < L; t += 0.65) { const p = G.add(a, G.mul(d, t)); durm.push([p[0], altura(p[0], p[1]) + ALTO, p[1], Math.atan2(d[1], d[0])]); }
    }
  }
  const g = new THREE.Group(); g.name = 'tren';
  const geo = (pos, uv) => { const x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) x.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); x.computeVertexNormals(); return x; };
  const piedraMat = mats.concrete.clone(); piedraMat.color = new THREE.Color(0x8f8a84);   // (piedra partida gris)
  const pg = geo(piedra, pu), pm = new THREE.Mesh(pg, piedraMat); pm.receiveShadow = true; pm.name = 'terraplén'; g.add(pm);
  phys.addTrimesh(pg);
  const rm = new THREE.Mesh(geo(rieles), new THREE.MeshStandardMaterial({ color: 0x8a8580, metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }));
  rm.castShadow = true; rm.name = 'rieles'; g.add(rm);
  const dm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.14, 2.6), new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 1 }), durm.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  durm.forEach(([x, y, z, ang], i) => { q.setFromAxisAngle(up, ang); m.compose(v.set(x, y + 0.07, -z), q, one); dm.setMatrixAt(i, m); });
  dm.receiveShadow = true; dm.name = 'durmientes'; g.add(dm);
  scene.add(g);
  return { grupo: g, cintas };
}
