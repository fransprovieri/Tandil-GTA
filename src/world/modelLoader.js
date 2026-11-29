// Carga modelos 3D propios: .glb/.gltf o .obj (con textura model.png al lado, como exporta Meshy).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

const cache = new Map();
export function loadModel(url) {
  if (!cache.has(url)) cache.set(url, (async () => {
    let object;
    if (/\.obj$/i.test(url)) {
      object = await new OBJLoader().loadAsync(url);
      const texUrl = url.replace(/[^/]+$/, 'model.png');
      const tex = await new THREE.TextureLoader().loadAsync(texUrl).catch(() => null);
      if (tex) { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
      // alphaTest: las partes transparentes de la textura (calados, rejas) se recortan
      object.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }); });
    } else {
      object = (await new GLTFLoader().loadAsync(url)).scene;
      // modelos de Meshy: caras de los dos lados (la IA deja vidrios y piezas con la
      // orientación al revés; así no quedan agujeros) y sin brillo metálico raro
      object.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { m.side = THREE.DoubleSide; m.metalness = 0; m.roughness = Math.max(m.roughness ?? 1, 0.8); } });
    }
    let tris = 0;
    object.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    return { object, tris: Math.round(tris) };
  })());
  // cada uso recibe su propia copia
  return cache.get(url).then(({ object, tris }) => ({ object: object.clone(), tris }));
}

// Plano de la pared de adelante de un modelo de fachada (en coordenadas del objeto): entre los
// vértices cuyas caras miran al frente (+Z), la profundidad donde hay más; así no cuentan los
// toldos, balcones o veredas que sobresalen ni los costados de los modelos muy profundos.
export function frontWallZ(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3());
  const bins = new Map(), step = Math.max(size.z * 0.01, 1e-4), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
    const pa = g.attributes.position, na = g.attributes.normal; nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < pa.count; i++) {
      n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      if (n.z < 0.7) continue;
      v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
      if (v.z < box.max.z - size.z * 0.6) continue; // sólo la parte de adelante
      const k = Math.round(v.z / step); bins.set(k, (bins.get(k) || 0) + 1);
    }
  });
  let best = null; for (const [k, c] of bins) if (!best || c > best[1]) best = [k, c];
  return best ? best[0] * step : box.max.z;
}

// "Estilo San Andreas" para la textura de un modelo: la achica (menos detalle fino),
// reduce los matices de color (posterizado suave) y le da un poco más de saturación.
// opts: { size: 512, levels: 0 (sin posterizar), saturation: 1.15 }
export function saStyleTextures(object, opts = {}) {
  const size = opts.size ?? 512, levels = opts.levels ?? 0, sat = opts.saturation ?? 1.15;
  const done = new Map();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const mats = [].concat(o.material).map((m) => {
      if (!m.map?.image) return m;
      if (!done.has(m.map)) {
        const img = m.map.image, s = Math.min(size, img.width || size);
        const cv = document.createElement('canvas'); cv.width = cv.height = s;
        const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, s, s);
        const d = g.getImageData(0, 0, s, s), p = d.data, q = levels > 1 ? 255 / (levels - 1) : 0;
        for (let i = 0; i < p.length; i += 4) {
          const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
          for (let c = 0; c < 3; c++) { const v = Math.min(255, Math.max(0, l + (p[i + c] - l) * sat)); p[i + c] = q ? Math.round(v / q) * q : v; }
        }
        g.putImageData(d, 0, 0);
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = m.map.flipY; t.anisotropy = 4;
        done.set(m.map, t);
      }
      const nm = m.clone(); nm.map = done.get(m.map); nm.normalMap = null; nm.roughnessMap = null; nm.metalnessMap = null;
      return nm;
    });
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
  return object;
}
