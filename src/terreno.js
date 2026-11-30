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

async function init() {
  const data = await loadTerrain();
  phys = await createPhysics();
  phys.addBox(0, -400, 0, 6000, 1, 6000);  // red de seguridad muy abajo
  terrain = createTerrain(data, cfg, scene, phys);
  // lugares para teletransportarse (de los puntos de OSM)
  const want = ['Plaza Moreno', 'Portada del Parque Independencia', 'Castillo Morisco', 'Dique Ingeniero Pedro Picandet Dubost', 'Monte Calvario', 'Réplica de la Piedra Movediza'];
  places = want.map((n) => data.rasgos?.puntos.find((p) => p.nombre === n)).filter(Boolean);
  const start = places[0]?.p || [0, 0];
  terrain.update(start[0], -start[1]);
  for (let i = 0; i < 12; i++) terrain.update(start[0], -start[1]);      // los bloques del arranque, con choque
  cfg.player.spawn = [start[0], terrain.height(start[0], start[1]) + 1.5, -start[1]];
  player = await createPlayer(phys, cfg, scene);
  input = createInput(renderer.domElement, cfg);
  input.onToggleView = toggleView;
  rig = createCameraRig(camera, phys, cfg);
  phys.world.step(); player.sync();
  help.textContent = 'WASD / joystick: caminar · Shift: correr · mouse: mirar · V: vista libre · 1–' + places.length + ': ' + places.map((p, i) => `${i + 1} ${p.nombre.replace('Dique Ingeniero Pedro Picandet Dubost', 'Dique').replace('Portada del Parque Independencia', 'Portada').replace('Réplica de la Piedra ', '')}`).join(' · ');
  window.__terreno = { scene, camera, renderer, terrain, player, phys, places, go };
}
function go(i) {
  const p = places[i]; if (!p) return;
  for (let k = 0; k < 16; k++) terrain.update(p.p[0], -p.p[1]);
  player.teleport(p.p[0], terrain.height(p.p[0], p.p[1]) + 1.5, -p.p[1]);
}
addEventListener('keydown', (e) => { const n = Number(e.key); if (n >= 1 && n <= 9) go(n - 1); });
function toggleView() {
  mode = mode === 'play' ? 'orbit' : 'play';
  orbit.enabled = mode === 'orbit'; input.freeView = mode === 'orbit';
  if (mode === 'orbit') { document.exitPointerLock?.(); orbit.target.copy(player.position); camera.position.copy(player.position).add(new THREE.Vector3(-150, 160, 200)); }
  else rig.reset();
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
    if (upT > 0.25) { upT = 0; terrain.update(c.x, c.z); }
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
