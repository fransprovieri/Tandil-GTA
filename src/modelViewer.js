// Visor simple de los modelos 3D propios (public/models/meshy/<nombre>/model.obj + model.png)
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadModel, saStyleTextures } from './world/modelLoader.js';

const NAMES = ['iglesia', 'glorieta', 'glorieta-2', 'edificio', 'casa-cultura', 'fachada-1', 'fachada-2', 'casa-a1', 'casa-a2', 'casa-a5', 'casa-b1', 'casa-a3', 'casa-b2', 'casa-b3', 'casa-c3', 'casa-k7', 'casa-k10', 'casa-k3', 'casa-k9', 'casa-a4', 'casa-a6', 'casa-b4', 'casa-b5', 'casa-b6', 'casa-e1', 'casa-e2', 'casa-e3'];
const GLB = new Set(['casa-a1', 'casa-a2', 'casa-a5', 'casa-a3', 'casa-a4', 'casa-a6', 'casa-e3']); // estos vienen en .glb (Meshy por API)
const pathOf = (name) => `models/meshy/${name}/model.${GLB.has(name) ? 'glb' : 'obj'}`;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2a2d33);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.2); sun.position.set(3, 5, 4); scene.add(sun);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 100);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
let current = null;
async function show(name) {
  document.querySelectorAll('#bar button').forEach((b) => b.classList.toggle('on', b.textContent === name));
  if (current) scene.remove(current);
  const { object, tris } = await loadModel(pathOf(name));
  const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  object.position.sub(c); current = object; scene.add(object);
  const r = size.length();
  camera.position.set(0, size.y * 0.2, r * 1.3); controls.target.set(0, 0, 0); controls.update();
  document.getElementById('info').textContent = `${name}: ${tris} triángulos · proporción ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} (ancho x alto x fondo)`;
}
for (const n of NAMES) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => show(n); document.getElementById('bar').appendChild(b); }
show(NAMES[0]);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
window.__show = show; window.__render = () => renderer.render(scene, camera); window.__cam = camera; window.__controls = controls;

// Revisión de errores: 6 vistas (frente, atrás, costados, arriba, 3/4) en una sola imagen.
// Caras traseras en magenta: si se ve magenta desde afuera, hay caras al revés o huecos
// por donde se ve el interior. Modo alambre opcional. Se guarda en streetview/debug-shot.jpg.
window.__views = async (name, { wire = false, sa = false, check = true } = {}) => {
  await show(name);
  if (sa) saStyleTextures(current, typeof sa === 'object' ? sa : {});
  const box = new THREE.Box3().setFromObject(current), size = box.getSize(new THREE.Vector3()), r = size.length();
  const back = new THREE.MeshBasicMaterial({ color: 0xff00ff, side: THREE.BackSide });
  const extra = [];
  const meshes = []; current.traverse((o) => { if (o.isMesh) meshes.push(o); });
  meshes.forEach((o) => { { if (check) { const b = new THREE.Mesh(o.geometry, back); o.add(b); extra.push(b); } if (wire) { const w = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ color: 0x000000, wireframe: true, transparent: true, opacity: 0.35 })); o.add(w); extra.push(w); } } });
  const views = [[0, 0.15, 1], [0, 0.15, -1], [1, 0.15, 0], [-1, 0.15, 0], [0.01, 1, 0.01], [0.8, 0.5, 0.9]];
  const W = 600, H = 600, out = document.createElement('canvas'); out.width = W * 3; out.height = H * 2;
  const g = out.getContext('2d');
  const oldSize = renderer.getSize(new THREE.Vector2()); renderer.setSize(W, H, false); camera.aspect = 1; camera.updateProjectionMatrix();
  views.forEach((v, i) => {
    const d = new THREE.Vector3(...v).normalize().multiplyScalar(r * 1.25);
    camera.position.copy(d); camera.lookAt(0, 0, 0); renderer.render(scene, camera);
    g.drawImage(renderer.domElement, (i % 3) * W, Math.floor(i / 3) * H, W, H);
    g.fillStyle = '#ff0'; g.font = 'bold 28px Arial'; g.fillText(['frente', 'atrás', 'derecha', 'izquierda', 'arriba', '3/4'][i], (i % 3) * W + 12, Math.floor(i / 3) * H + 36);
  });
  extra.forEach((m) => m.parent.remove(m));
  renderer.setSize(oldSize.x, oldSize.y, false); camera.aspect = oldSize.x / oldSize.y; camera.updateProjectionMatrix();
  await fetch('/api/debug-shot', { method: 'POST', body: out.toDataURL('image/jpeg', 0.85) });
  return 'ok';
};
