import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import cfg from './config.js';
import * as G from './lib/geo.js';
import { computeLayout } from './world/layout.js';
import { makeMaterials } from './world/materials.js';
import { buildStreets } from './world/streets.js';
import { buildBuildings } from './world/buildings.js';
import { buildPlaza } from './world/plaza.js';
import { buildCars } from './world/cars.js';
import { createPhysics, addWorldColliders } from './physics.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './cameraRig.js';
import { createInput } from './input.js';
import { buildStreetProps } from './world/streetProps.js';
import { buildStreetSigns } from './world/streetSigns.js';
import { buildHorizon } from './world/horizon.js';
import { createPost } from './post.js';
import { applyGrime } from './world/grime.js';
import { loading } from './loading.js';
import { setupMobile } from './mobile.js';
import { limitarTexturas, compactarTexturas } from './world/ciudad/perfil.js';
setupMobile();

// ---------- calidad (auto: celular/pantalla chica = baja) ----------
const isLowDevice = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
const qName = cfg.quality.preset === 'auto' ? (isLowDevice ? 'low' : 'high') : cfg.quality.preset;
const quality = { ...cfg.quality[qName], low: qName === 'low', name: qName };
cfg.runtime = { quality }; // para los módulos que ajustan detalle según la calidad

// ---------- renderer / escena ----------
const renderer = new THREE.WebGLRenderer({ antialias: !cfg.post.enabled, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = cfg.renderer.exposure;
renderer.shadowMap.enabled = quality.shadows;
// sombras difusas (look SA): VSM desenfoca el borde de verdad; PCFSoft ignora el radio
const shadowSoft = cfg.sun.shadowSoftness ?? 0;
renderer.shadowMap.type = shadowSoft > 0 ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);
limitarTexturas(renderer);   // celular: texturas de 512 px como mucho (el iPhone cierra la página si se pasa de memoria)

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(cfg.fog.color, cfg.fog.near, cfg.fog.far);

const camera = new THREE.PerspectiveCamera(cfg.camera.fov, innerWidth / innerHeight, 0.2, 9000);
camera.position.set(...cfg.camera.start);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(...cfg.camera.target);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.495;
orbit.minDistance = 3;
orbit.maxDistance = 900;
orbit.enabled = false;

// ---------- cielo + sol ----------
const sunDir = new THREE.Vector3();
{
  const el = THREE.MathUtils.degToRad(cfg.sun.elevation);
  const az = THREE.MathUtils.degToRad(cfg.sun.azimuth);
  // azimut desde el norte (-Z) en sentido horario (hacia +X = este)
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}
function makeSky(scale) {
  const s = new Sky();
  s.scale.setScalar(scale);
  const u = s.material.uniforms;
  u.turbidity.value = cfg.sky.turbidity;
  u.rayleigh.value = cfg.sky.rayleigh;
  u.mieCoefficient.value = cfg.sky.mieCoefficient;
  u.mieDirectionalG.value = cfg.sky.mieDirectionalG;
  u.sunPosition.value.copy(sunDir);
  return s;
}
// cielo visible: domo pintado (degradé de celeste a azul + capa de nubes blandas y un brillo
// hacia el sol). Las nubes salen de una textura pintada por código que se repite sin costuras.
function cloudTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rand = G.rng(77);
  if (cfg.sky.cloudStyle === 'franjas') {
    // estilo San Andreas: pinceladas finas, horizontales y estiradas
    for (let i = 0; i < 70; i++) {
      const x = rand() * S, y = rand() * S, r = 14 + rand() * 26, a = 0.18 + rand() * 0.3, sx = 3 + rand() * 4, sy = 0.25 + rand() * 0.25;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        g.save(); g.translate(x + dx, y + dy); g.scale(sx, sy);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
      }
    }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  for (let i = 0; i < 260; i++) {
    const x = rand() * S, y = rand() * S, r = 18 + rand() * 60, a = 0.05 + rand() * 0.09;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { // dibujado en mosaico (sin costuras)
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  uniforms: { uZen: { value: new THREE.Color(cfg.sky.zenith ?? 0x3f7fd0) }, uHor: { value: new THREE.Color(cfg.sky.horizon ?? 0xcfe2f0) },
    uSun: { value: sunDir }, uClouds: { value: cloudTexture() }, uAmt: { value: cfg.sky.clouds ?? 0.7 }, uTime: { value: 0 } },
  defines: cfg.sky.cloudStyle === 'franjas' ? { FRANJAS: 1 } : {},
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
  fragmentShader: `uniform vec3 uZen, uHor, uSun; uniform sampler2D uClouds; uniform float uAmt, uTime; varying vec3 vDir;
    void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
      vec3 col = mix(uHor, uZen, pow(h, 0.45));
      // nubes en un plano alto proyectado (más chicas y apretadas cerca del horizonte)
      #ifdef FRANJAS
        // franjas paralelas al horizonte (como SA): alrededor por el ángulo, hacia arriba por la altura
        vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 * 3.0 + uTime, pow(h, 0.7) * 1.6);
      #else
        vec2 uv = d.xz / (d.y + 0.12) * 0.18 + vec2(uTime, uTime * 0.3);
      #endif
      float c = texture2D(uClouds, uv).a + texture2D(uClouds, uv * 2.3 + 0.37).a * 0.5;
      c = smoothstep(0.35, 1.1, c * uAmt * 1.6) * smoothstep(0.0, 0.18, h);
      col = mix(col, vec3(1.0, 0.99, 0.97), c * 0.85);
      // brillo alrededor del sol
      float s = max(dot(d, normalize(uSun)), 0.0); col += vec3(1.0, 0.95, 0.85) * (pow(s, 64.0) * 0.6 + pow(s, 8.0) * 0.08);
      if (d.y < 0.0) col = uHor;
      gl_FragColor = vec4(col, 1.0); }`,
}));
sky.frustumCulled = false; sky.renderOrder = -1;
scene.add(sky);
{ // reflejos del cielo (IBL)
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(makeSky(1000));
  scene.environment = pm.fromScene(envScene).texture;
  scene.environmentIntensity = cfg.ambient.envIntensity;
}
scene.add(new THREE.HemisphereLight(cfg.ambient.skyColor, cfg.ambient.groundColor, cfg.ambient.intensity));
const sun = new THREE.DirectionalLight(cfg.sun.color, cfg.sun.intensity);
sun.castShadow = quality.shadows;
sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
const sa = cfg.sun.shadowArea / 2;
Object.assign(sun.shadow.camera, { left: -sa, right: sa, top: sa, bottom: -sa, near: 10, far: 1200 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.3;
if (shadowSoft > 0) { sun.shadow.radius = shadowSoft; sun.shadow.blurSamples = 16; sun.shadow.bias = -0.0002; }
scene.add(sun, sun.target);

// ---------- mundo ----------
const hud = document.getElementById('info');
const help = document.getElementById('help');
let layout, player, rig, input, phys, plazaGroup, buildingsGroup, composer = null;
let mode = 'play'; // 'play' | 'orbit'

async function init() {
  const map = await (await fetch('data/map.json')).json();
  // alturas medidas con Street View (npm run sv-heights)
  if (cfg.plaza.useTrace) map.plazaTrace = await fetch('data/plaza-trace.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (cfg.plaza.useLayoutPaths) map.plazaLayout = await fetch('data/plaza-paths.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (cfg.buildings.useMeasuredHeights) map.heights = await fetch('data/heights.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  loading.step('Armando las manzanas…');                                   // 1
  await tick();
  layout = computeLayout(map, cfg);
  // fichas de frentes (Street View + satélite + mapa: tipo, pisos, estilo, color). ?sinFichas = no usarlas (para comparar)
  if (new URLSearchParams(location.search).has('sinFichas')) cfg.autoFacades.useFrontData = false;
  layout.frentes = await fetch('data/frentes.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  loading.step('Calles y veredas…'); await tick();                        // 2
  const mats = makeMaterials(cfg, renderer);
  scene.add(buildStreets(map, layout, cfg, mats));
  loading.step('Edificios…'); await tick();                               // 3
  const facades = await fetch('facades/facades.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const kit = await fetch('kit/kit.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  buildingsGroup = buildBuildings(layout, cfg, renderer, mats, facades, kit);
  scene.add(buildingsGroup);
  loading.step('La plaza…'); await tick();                                // 4
  plazaGroup = buildPlaza(map, layout, cfg, mats);
  scene.add(plazaGroup);
  loading.step('Autos y carteles…'); await tick();                        // 5
  scene.add(buildCars(map, layout, cfg));
  const streetProps = buildStreetProps(map, layout, cfg);
  scene.add(streetProps);
  // carteles de esquina (sus caños chocan como el resto del mobiliario)
  const streetNumbers = await fetch('data/streets-numbers.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const signs = buildStreetSigns(map, layout, streetNumbers, cfg);
  streetProps.add(signs);
  streetProps.userData.colliders.push(...signs.userData.colliders);
  // mugre estilo San Andreas (config.grime)
  const GR = cfg.grime;
  mats.water.userData.noGrime = true;
  for (const o of scene.children) {
    const k = o.name === 'edificios' ? GR?.walls : o === streetProps || o.name === 'autos' ? GR?.props : GR?.ground;
    if (o.isMesh || o.isGroup) applyGrime(o, GR, k);
  }
  scene.add(buildHorizon(map, cfg, quality));
  // texturas nítidas en ángulo rasante (piso y paredes a lo lejos), también en los modelos que cargan después
  const aniso = Math.min(quality.low ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const sharpen = (o) => o.traverse((m) => { if (!m.isMesh) return; for (const mt of [].concat(m.material)) for (const t of [mt?.map, mt?.normalMap, mt?.roughnessMap]) if (t && t.anisotropy < aniso) { t.anisotropy = aniso; t.needsUpdate = true; } });
  sharpen(scene); setTimeout(() => sharpen(scene), 8000); setTimeout(() => sharpen(scene), 20000);
  document.getElementById('credit').textContent = map.attribution;
  composer = createPost(renderer, scene, camera, cfg, quality);

  hud.textContent = '';
  loading.step('Física…'); await tick();                                  // 6
  phys = await createPhysics();
  addWorldColliders(phys, { map, layout, cfg, scene });
  loading.step('Personaje…');                                             // 7
  player = await createPlayer(phys, cfg, scene);
  input = createInput(renderer.domElement, cfg);
  input.onToggleView = toggleView;
  input.onTouchStart = setHelp;
  rig = createCameraRig(camera, phys, cfg);
  phys.world.step();
  player.sync();
  setHelp();
  hud.textContent = '';
  loading.step();                                                         // 8
  loading.done();
  window.__world = { map, layout, scene, renderer, camera, orbit, phys, player, rig, input, cfg }; // para depurar desde la consola
}
// deja que el navegador dibuje el cartel de carga entre paso y paso (el armado del mundo bloquea)
// (con la pestaña en segundo plano no hay requestAnimationFrame: el setTimeout evita que se trabe)
const tick = () => new Promise((r) => { compactarTexturas(scene, renderer); requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 60); });
init().catch((e) => { hud.textContent = 'Error: ' + e.message; loading.error(e.message); console.error(e); });

function setHelp() {
  help.textContent = mode === 'play'
    ? (input?.isTouch ? 'Joystick: caminar (a fondo: correr) · arrastrar: cámara · pellizco: zoom'
      : 'WASD: trotar · Shift: correr · C: caminar · mouse: mirar (clic lo captura, Esc suelta) · Q/E: girar · rueda: zoom · V: vista libre')
    : 'Vista libre · WASD: moverse (Shift: rápido, Q/E: bajar/subir) · arrastrar: girar · clic derecho: mover · rueda: zoom · doble clic: id del edificio · V: volver';
}
function toggleView() {
  mode = mode === 'play' ? 'orbit' : 'play';
  orbit.enabled = mode === 'orbit';
  input.freeView = mode === 'orbit';
  renderer.domElement.style.cursor = '';
  if (mode === 'orbit') {
    document.exitPointerLock?.();
    orbit.target.copy(player.position);
    camera.position.copy(player.position).add(new THREE.Vector3(-60, 70, 80));
  } else rig.reset();
  setHelp();
}

// doble clic (vista libre): info del edificio para config.buildings.overrides
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('dblclick', (ev) => {
  if (!layout || mode !== 'orbit') return;
  ray.setFromCamera(new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObjects(scene.getObjectByName('edificios')?.children || [], false)[0];
  if (!hit) return;
  const p = hit.point.clone().addScaledVector(hit.face.normal, -0.2);
  const p2 = [p.x, -p.z];
  const b = layout.buildings.find((x) => G.pointInPoly(p2, x.poly));
  if (!b) return;
  const [lat, lon] = layout.P.toLatLon(p2[0], p2[1]);
  hud.textContent = `id: '${b.id}' · ${b.levels} pisos · ${b.H.toFixed(1)} m · ${b.source === 'osm' ? 'OSM' : 'lote generado'}${b.name ? ' · ' + b.name : ''} · lat ${lat.toFixed(6)}, lon ${lon.toFixed(6)}`;
  console.log(b);
});

// ---------- loop ----------
// tamaño/resolución: renderer y post-proceso siempre juntos (si no, el post-proceso
// queda dibujando en un rectángulo más chico y el resto de la pantalla se ve vacío)
function applySize(pixelRatio = renderer.getPixelRatio()) {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
}
addEventListener('resize', () => applySize());
// algunos paneles/ventanas cambian de tamaño sin disparar 'resize': observar el contenedor
new ResizeObserver(() => {
  const el = renderer.domElement;
  if (Math.abs(el.clientWidth - innerWidth) > 1 || Math.abs(el.clientHeight - innerHeight) > 1 || camera.aspect !== innerWidth / innerHeight) applySize();
}).observe(document.getElementById('app'));
// por las dudas, chequeo cada segundo (barato)
setInterval(() => { const el = renderer.domElement; if (Math.abs(el.clientWidth - innerWidth) > 1 || Math.abs(el.clientHeight - innerHeight) > 1) applySize(); }, 1000);
window.__applySize = applySize; window.__getComposer = () => composer;
const clock = new THREE.Clock();
const STEP = 1 / 60;
let acc = 0, streamT = 1;
// medidor de FPS (tecla F) y resolución dinámica si el equipo no llega
const fpsEl = document.getElementById('fps');
let fpsShow = cfg.quality.showFps, fpsAcc = 0, fpsFrames = 0, slowTime = 0, fastTime = 0, pr = renderer.getPixelRatio();
addEventListener('keydown', (e) => { if (e.code === 'KeyF') { fpsShow = !fpsShow; fpsEl.style.display = fpsShow ? 'block' : 'none'; } });
fpsEl.style.display = fpsShow ? 'block' : 'none';
function perf(dt) {
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 0.5) {
    const fps = fpsFrames / fpsAcc;
    if (fpsShow) fpsEl.textContent = `${fps.toFixed(0)} fps · ${quality.name} · ${(pr * 100).toFixed(0)}% res · ${renderer.info.render.calls} draws`;
    // resolución dinámica: sólo con la pestaña visible y con foco (los paneles en segundo
    // plano bajan los FPS sin que el equipo sea lento); baja de a poco y vuelve a subir
    if (cfg.quality.dynamicResolution && document.visibilityState === 'visible' && document.hasFocus()) {
      const maxPr = Math.min(devicePixelRatio, quality.pixelRatio);
      if (fps < cfg.quality.targetFps) { slowTime += fpsAcc; fastTime = 0; } else if (fps > cfg.quality.targetFps + 15) { fastTime += fpsAcc; slowTime = 0; } else { slowTime = fastTime = 0; }
      if (slowTime > 4 && pr > cfg.quality.minPixelRatio) { pr = Math.max(cfg.quality.minPixelRatio, pr - 0.1); slowTime = 0; applySize(pr); }
      else if (fastTime > 6 && pr < maxPr) { pr = Math.min(maxPr, pr + 0.1); fastTime = 0; applySize(pr); }
    } else slowTime = fastTime = 0;
    fpsAcc = 0; fpsFrames = 0;
  }
}
let tCompactar = 4;
function frame() {
  const dt = Math.min(0.1, clock.getDelta());
  if ((tCompactar -= dt) < 0) { tCompactar = 4; compactarTexturas(scene, renderer); }   // (sólo en el celular)
  perf(dt);
  if (player) {
    input.update();
    acc += dt;
    while (acc >= STEP) {
      const still = mode !== 'play';
      player.update(STEP, still ? { move: { x: 0, y: 0 }, run: false } : input, rig.yaw);
      phys.world.step();
      player.sync();
      acc -= STEP;
    }
    if (mode === 'play') rig.update(dt, input, player);
  }
  if (mode === 'orbit') {
    // vista libre: WASD/flechas mueven la cámara por el mapa (Shift = rápido), Q/E bajan y suben
    if (input) {
      const k = input.keys, sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 90 : 30) * dt;
      const fw = new THREE.Vector3().subVectors(orbit.target, camera.position).setY(0);
      if (fw.lengthSq() > 1e-6) {
        fw.normalize(); const rt = new THREE.Vector3(-fw.z, 0, fw.x), mv = new THREE.Vector3();
        if (k.has('KeyW') || k.has('ArrowUp')) mv.add(fw);
        if (k.has('KeyS') || k.has('ArrowDown')) mv.sub(fw);
        if (k.has('KeyD') || k.has('ArrowRight')) mv.add(rt);
        if (k.has('KeyA') || k.has('ArrowLeft')) mv.sub(rt);
        if (k.has('KeyE')) mv.y += 1;
        if (k.has('KeyQ')) mv.y -= 1;
        if (mv.lengthSq() > 0) {
          mv.normalize().multiplyScalar(sp);
          camera.position.add(mv); orbit.target.add(mv);
          if (orbit.target.y < 0) { camera.position.y -= orbit.target.y; orbit.target.y = 0; }
        }
      }
    }
    orbit.update();
  }
  plazaGroup?.userData.update?.(clock.elapsedTime);
  // cielo: sigue a la cámara (está "en el infinito") y las nubes se mueven despacio
  sky.position.copy(camera.position); sky.material.uniforms.uTime.value += dt * (cfg.sky.cloudSpeed ?? 0.004);
  // carga por distancia de las fachadas (4 veces por segundo alcanza)
  streamT += dt;
  if (streamT > 0.25) { streamT = 0; buildingsGroup?.userData.update?.(camera.position); }
  // el área de sombras sigue al personaje (o al punto que mirás)
  const c = mode === 'play' && player ? player.position : orbit.target;
  sun.target.position.set(Math.round(c.x / 4) * 4, 0, Math.round(c.z / 4) * 4);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 500);
  if (composer) composer.render(dt); else renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.__frame = frame; // para pruebas con la pestaña oculta
// depuración: renderiza y manda la imagen al servidor de desarrollo (streetview/debug-shot.jpg)
// __shot(ancho, nombre, conPost): con post-proceso se copia el lienzo en el mismo instante en que se dibujó
window.__shot = async (w = 1000, name = 'shot', withPost = false) => {
  frame();
  if (!(withPost && composer)) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.render(scene, camera); // sin post-proceso (se lee directo)
    if (composer) renderer.toneMapping = THREE.NoToneMapping;
  }
  const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * innerHeight / innerWidth);
  c.getContext('2d').drawImage(renderer.domElement, 0, 0, c.width, c.height);
  await fetch('/api/debug-shot?name=' + name, { method: 'POST', body: c.toDataURL('image/jpeg', 0.85) });
  return 'ok';
};
