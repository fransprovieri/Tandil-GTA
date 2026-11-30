// Página de prueba del terreno con relieve (terreno.html): Parque Independencia, Lago del Fuerte, Calvario y
// Movediza a su altura real, con el mismo personaje, cámara y física que el juego. Sirve para probar el
// rendimiento antes de integrarlo al mapa. Teclas 1–6: ir a un lugar · V: vista libre · F: medidor.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import cfg from './config.js';
import { createPhysics } from './physics.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './cameraRig.js';
import { createInput } from './input.js';
import { loadTerrain, createTerrain } from './world/terrain.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const fogCol = new THREE.Color(cfg.sky?.sa?.fog?.color ?? 0xb8e6e8);
scene.fog = new THREE.Fog(fogCol, 300, 1700);
scene.background = fogCol;
const camera = new THREE.PerspectiveCamera(cfg.camera.fov, innerWidth / innerHeight, 0.2, 4000);
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enabled = false; orbit.maxPolarAngle = Math.PI * 0.49;

// luz: el mismo sol de la tarde que el juego
const el = THREE.MathUtils.degToRad(cfg.sun.elevation), az = THREE.MathUtils.degToRad(cfg.sun.azimuth);
const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
scene.add(new THREE.HemisphereLight(0xd4ecf2, 0x8a7a62, 1.0));
const sun = new THREE.DirectionalLight(0xffdcb0, 3.0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 800 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.3;
scene.add(sun, sun.target);

const help = document.getElementById('help'), info = document.getElementById('info'), fpsEl = document.getElementById('fps');
let terrain, player, rig, input, phys, mode = 'play', places = [];

// dirección: ?cs=0.8 (cuadras del centro) &s=0.45 (achique de afuera) &h=0.7 (altura) &centro=330 (radio plano) · ?real=1
{
  const u = new URLSearchParams(location.search), W = (cfg.terrain.warp = { ...cfg.terrain.warp });
  if (u.has('s')) W.scale = Number(u.get('s'));
  if (u.has('h')) W.heightScale = Number(u.get('h'));
  if (u.has('centro')) W.centerRadius = Number(u.get('centro'));
  if (u.has('cs')) W.centerScale = Number(u.get('cs'));
  if (u.get('real') === '1') { W.uniform = 1; W.cuts = {}; W.heightScale = 1; }
  if (u.has('k')) W.uniform = Number(u.get('k'));
  if (u.get('cortes') === '1') W.cuts = W.cutsTest;
  if (u.has('sur')) W.axes = { ...W.axes, vNeg: [[300, 0.8], [600, Number(u.get('sur'))], [1e9, 0.5]] };
}

// cubos del centro (edificios del mapa de la plaza con su alto medido), pasados por el mismo achique
async function centerCubes(terrain) {
  const map = await (await fetch('data/map.json')).json();
  const hs = await fetch('data/heights.json').then((r) => r.json()).catch(() => ({}));
  const geos = [];
  for (const b of map.buildings) {
    const pts = b.poly.map((p) => terrain.toGame(p[0], p[1]));
    const lv = Number(b.tags?.['building:levels']) || 0;
    const H = hs[b.id]?.H || (lv ? lv * 3 + 1 : 7.5);
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    g.translate(0, terrain.height(c[0], c[1]), 0); geos.push(g);
  }
  const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
  const m = new THREE.Mesh(mergeGeometries(geos.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.9 }));
  m.castShadow = m.receiveShadow = true; m.name = 'cubos centro'; scene.add(m);
}

async function init() {
  const data = await loadTerrain();
  phys = await createPhysics();
  phys.addBox(0, -400, 0, 6000, 1, 6000);  // red de seguridad muy abajo
  terrain = createTerrain(data, cfg, scene, phys);
  // lugares para teletransportarse (de los puntos de OSM)
  const want = ['Plaza Moreno', 'Portada del Parque Independencia', 'Castillo Morisco', 'Dique Ingeniero Pedro Picandet Dubost', 'Monte Calvario', 'Réplica de la Piedra Movediza'];
  places = want.map((n) => data.rasgos?.puntos.find((p) => p.nombre === n)).filter(Boolean).map((p) => ({ ...p, p: terrain.toGame(p.p[0], p.p[1]) }));
  places.unshift({ nombre: 'Plaza Independencia', p: [0, -20] });
  await centerCubes(terrain);
  const start = places[1]?.p || [0, 0];
  terrain.update(start[0], -start[1]);
  for (let i = 0; i < 12; i++) terrain.update(start[0], -start[1]);      // los bloques del arranque, con choque
  cfg.player.spawn = [start[0], terrain.height(start[0], start[1]) + 1.5, -start[1]];
  player = await createPlayer(phys, cfg, scene);
  input = createInput(renderer.domElement, cfg);
  input.onToggleView = toggleView;
  rig = createCameraRig(camera, phys, cfg);
  phys.world.step(); player.sync();
  const W = cfg.terrain.warp;
  help.textContent = `escala x${W.uniform}${Object.keys(W.cuts || {}).length ? ' con cortes' : ' pareja'} · altura x${W.heightScale} — WASD / joystick: caminar · Shift: correr · V: vista libre · M: mapa · ` + places.map((p, i) => `${i + 1} ${p.nombre.replace('Dique Ingeniero Pedro Picandet Dubost', 'Dique').replace('Portada del Parque Independencia', 'Portada').replace('Réplica de la Piedra ', '')}`).join(' · ');
  window.__terreno = { scene, camera, renderer, terrain, player, phys, places, go, mapView, orbit };
}
function go(i) {
  const p = places[i]; if (!p) return;
  for (let k = 0; k < 16; k++) terrain.update(p.p[0], -p.p[1]);
  player.teleport(p.p[0], terrain.height(p.p[0], p.p[1]) + 1.5, -p.p[1]);
}
addEventListener('keydown', (e) => { const n = Number(e.key); if (n >= 1 && n <= 9) go(n - 1); if (e.code === 'KeyM') mapView(); });
// vista de mapa: todo el terreno desde arriba (en diagonal), con todo cargado en bajo detalle
const normalLod = { lod: cfg.terrain.lod, roadDist: cfg.terrain.roadDist, builds: cfg.terrain.buildsPerFrame };
let mapOn = false;
function mapView(h = 1900, ang = 0.75) {
  if (mode === 'play') toggleView();
  mapOn = true;
  const b = terrain.bounds, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  Object.assign(cfg.terrain, { lod: [[9000, 4]], roadDist: 9000, buildsPerFrame: 400 });
  for (let i = 0; i < 6; i++) terrain.update(cx, -cy);
  orbit.target.set(cx, 0, -cy); camera.position.set(cx, h, -cy + h * ang); orbit.update();
  scene.fog.near = 3000; scene.fog.far = 12000;
}
function mapOff() { if (!mapOn) return; mapOn = false; Object.assign(cfg.terrain, { lod: normalLod.lod, roadDist: normalLod.roadDist, buildsPerFrame: normalLod.builds }); scene.fog.near = 300; scene.fog.far = 1700; }
function toggleView() {
  mode = mode === 'play' ? 'orbit' : 'play';
  orbit.enabled = mode === 'orbit'; input.freeView = mode === 'orbit';
  if (mode === 'orbit') { document.exitPointerLock?.(); orbit.target.copy(player.position); camera.position.copy(player.position).add(new THREE.Vector3(-150, 160, 200)); }
  else { mapOff(); rig.reset(); }
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const clock = new THREE.Clock(); let acc = 0, upT = 1, fpsAcc = 0, fpsN = 0;
function frame() {
  const dt = Math.min(0.1, clock.getDelta());
  if (player) {
    input.update(); acc += dt;
    while (acc >= 1 / 60) { player.update(1 / 60, mode === 'play' ? input : { move: { x: 0, y: 0 }, run: false }, rig.yaw); phys.world.step(); player.sync(); acc -= 1 / 60; }
    if (mode === 'play') rig.update(dt, input, player); else orbit.update();
    upT += dt;
    const c = mode === 'play' ? player.position : orbit.target;
    if (upT > 0.25) { upT = 0; if (!mapOn) terrain.update(c.x, c.z); }
    sun.target.position.set(Math.round(c.x / 4) * 4, c.y, Math.round(c.z / 4) * 4);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 300);
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      const near = places.map((p) => [p.nombre, Math.hypot(p.p[0] - c.x, p.p[1] + c.z)]).sort((a, b) => a[1] - b[1])[0];
      fpsEl.textContent = `${(fpsN / fpsAcc).toFixed(0)} fps · ${terrain.chunks.size} bloques · ${renderer.info.render.triangles.toLocaleString()} triángulos · ${renderer.info.render.calls} draws`;
      info.textContent = `altura ${(c.y + terrain.meta.plaza).toFixed(0)} m s.n.m. · cerca de: ${near ? near[0] + ' (' + near[1].toFixed(0) + ' m)' : '-'}`;
      fpsAcc = 0; fpsN = 0;
    }
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.__frameT = frame;
// depuración (como el juego): renderiza y guarda streetview/debug-<name>.jpg en el servidor de desarrollo
window.__shotT = async (w = 1200, name = 'terreno') => {
  frame(); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * innerHeight / innerWidth);
  c.getContext('2d').drawImage(renderer.domElement, 0, 0, c.width, c.height);
  await fetch('/api/debug-shot?name=' + name, { method: 'POST', body: c.toDataURL('image/jpeg', 0.85) });
};
init().catch((e) => { help.textContent = 'Error: ' + e.message; console.error(e); });
