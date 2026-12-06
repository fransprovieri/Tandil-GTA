// La CIUDAD DISEÑADA (ciudad.html): el mapa que armaste en el constructor y el editor de red (public/data/red/red.json)
// hecho ciudad para recorrer, con el relieve de cada pieza y las sierras alrededor (tools/mapa/ciudad_terreno.py).
// Mismo personaje, cámara y física que el juego. Teclas: 1-7 ir a un lugar · V: vista libre · M: vista de mapa · F: medidor.
import { MOVIL, PERFIL, limitarTexturas, compactarTexturas } from './world/ciudad/perfil.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import cfg from './config.js';
import * as G from './lib/geo.js';
import { createPhysics } from './physics.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './cameraRig.js';
import { createInput } from './input.js';
import { makeMaterials } from './world/materials.js';
import { cargarCiudad, crearSuelo } from './world/ciudad/suelo.js';
import { crearCalles } from './world/ciudad/calles.js';
import { crearEdificios } from './world/ciudad/edificios.js';
import { crearVerde } from './world/ciudad/verde.js';
import { crearTren } from './world/ciudad/tren.js';
import { crearCalvario } from './world/ciudad/calvario.js';
import { crearDique } from './world/ciudad/dique.js';
import { crearZona } from './world/ciudad/zona.js';
import { crearDetalles } from './world/ciudad/detalles.js';
import { crearPlazaReal } from './world/ciudad/plazaReal.js';
import { crearCentroReal } from './world/ciudad/centroReal.js';
import { crearBarrio } from './world/ciudad/barrioDiseno.js';
import { setLatePhysics } from './world/lateColliders.js';
import { crearLook, NIEBLA_CIUDAD } from './world/ciudad/look.js';
import { applyGrime } from './world/grime.js';

const renderer = new THREE.WebGLRenderer({ antialias: !cfg.post.enabled, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, PERFIL.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;   // (con post-proceso hay varias pasadas: se cuenta todo el cuadro)
document.getElementById('app').appendChild(renderer.domElement);
limitarTexturas(renderer);   // celular: texturas de 512 px como mucho (el iPhone cierra la página si se pasa de memoria)

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(cfg.camera.fov, innerWidth / innerHeight, 0.3, PERFIL.lejosCamara);
// en el celular los modelos de las fachadas se ven más cerca (más lejos, cajas)
if (PERFIL.fachadas) cfg.autoFacades.streaming = { ...cfg.autoFacades.streaming, ...PERFIL.fachadas };
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enabled = false; orbit.maxPolarAngle = Math.PI * 0.49;
// el look del juego de la plaza: cielo, luz, sombras suaves, niebla y post-proceso (config.js, preset 'sa')
const look = crearLook(renderer, scene, camera, cfg);
const NIEBLA = NIEBLA_CIUDAD;

const help = document.getElementById('help'), info = document.getElementById('info'), fpsEl = document.getElementById('fps');
let suelo, player, rig, input, phys, detalles, plazaReal, centro, barrio, verde, mode = 'play', lugares = [], cuadras = [];
// (cada paso de la carga queda medido en window.__tiempos: cuánto tardó lo anterior al cartel nuevo)
let tPaso = performance.now(), nPaso = 'inicio';
const tick = () => { compactarTexturas(scene, renderer); const t = performance.now(); (window.__tiempos ??= {})[nPaso] = Math.round(t - tPaso); tPaso = t; nPaso = help.textContent;
  return new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 60); }); };

async function init() {
  help.textContent = 'Cargando la ciudad…'; await tick();
  const data = await cargarCiudad();
  phys = await createPhysics();
  const mats = makeMaterials(cfg, renderer);
  suelo = crearSuelo(data, scene, phys);
  help.textContent = 'Calles y manzanas…'; await tick();
  // la manzana de la Plaza Independencia (la plaza del diseño más cerca del cartel del centro): la arma plazaReal.js
  const P0 = data.red.paso, cartel = data.red.deco.nombres.find((n) => n.t.startsWith('Centro'));
  const cp = cartel ? [cartel.p[0] * P0, cartel.p[1] * P0] : [0, 0];
  const plazaM = data.manzanas.filter((m) => m.tipo === 'parque').map((m) => [m, G.pointInPoly(cp, m.pts) ? 0 : G.distToPoly(cp, m.pts)]).sort((a, b) => a[1] - b[1])[0]?.[0];
  // el centro del juego de la plaza (calles, veredas, edificios, carteles...) deformado sobre la grilla del diseño
  help.textContent = 'El centro…'; await tick();
  centro = plazaM ? await crearCentroReal({ poly: plazaM.pts }, P0, suelo, mats, phys, scene, renderer, cfg).catch((e) => { console.error('centro real:', e); return null; }) : null;
  const enCentro = (x, z) => !!centro?.dentro(x, z);
  const adentroCentro = (p) => { const r = centro?.region; return r && p[0] > r[0][0] + 2 && p[0] < r[1][0] - 2 && p[1] > r[0][1] + 2 && p[1] < r[2][1] - 2; };
  // el resto de las manzanas con el código del juego de la plaza (veredas, cordones, edificios del catálogo); quedan
  // afuera las que tienen edificios reales de una zona (zona.js)
  help.textContent = 'Los barrios…'; await tick();
  const plantasZona = data.zonas.flatMap((z) => z.edificios.map((e) => G.centroid(e.pts.map(([x, y]) => [x * P0, y * P0]))));
  const deBarrio = new Set(data.manzanas.filter((m) => m.tipo === 'manzana' && !adentroCentro(G.centroid(m.pts)) && !plantasZona.some((c) => G.pointInPoly(c, m.pts))));
  if (new URLSearchParams(location.search).get('barrios') !== '0')
    barrio = await crearBarrio([...deBarrio], suelo, phys, scene, renderer, cfg).catch((e) => { console.error('barrios:', e); deBarrio.clear(); return null; });
  else deBarrio.clear();
  help.textContent = 'Calles y manzanas…'; await tick();
  const { lotes, cintas } = crearCalles(data, suelo, mats, phys, scene, {
    armada: (m) => deBarrio.has(m), cfg,
    ensuciar: (mesh) => { if (cfg.grime) applyGrime(mesh, cfg.grime, cfg.grime.ground); },
    sinTapa: (m) => m === plazaM,
    saltar: (m) => m !== plazaM && adentroCentro(G.centroid(m.pts)),
    saltarTramo: (a, b) => adentroCentro(a) && adentroCentro(b) || adentroCentro(G.lerp2(a, b, 0.5)) && (adentroCentro(a) || adentroCentro(b)),
  });
  const loteP = lotes.find((L) => L.tipo === 'plaza_real');
  const enPlaza = (x, z) => (loteP && G.pointInPoly([x, z], loteP.poly)) || enCentro(x, z);
  const tren = crearTren(data, suelo, mats, phys, scene);
  suelo.hundir(centro ? lotes.concat([{ poly: centro.region }]) : lotes, cintas.concat(tren.cintas));
  help.textContent = 'La plaza…'; await tick();
  if (loteP) plazaReal = await crearPlazaReal(loteP, suelo, mats, phys, scene, cfg, centro?.plazaCordon).catch((e) => { console.error('plaza real:', e); return null; });
  help.textContent = 'Edificios…'; await tick();
  const ed = crearEdificios(data, suelo, lotes, phys, scene);
  help.textContent = 'Árboles…'; await tick();
  const calv = crearCalvario(data, suelo, mats, phys, scene);
  const dique = crearDique(data, suelo, mats, phys, scene);
  // manzanas con edificios (para no aparecer en su patio: se puede quedar encerrado)
  cuadras = lotes.filter((L) => L.tipo !== 'parque' && L.tipo !== 'plaza_real').map((L) => { const xs = L.poly.map((p) => p[0]), zs = L.poly.map((p) => p[1]); return { poly: L.poly, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] }; });
  // (lo que los datos reales de las zonas ponían en la plaza lo reemplaza la plaza real)
  const fuera = (p) => !enPlaza(p[0] * P0, p[1] * P0);
  for (const z of data.zonas) {
    z.senderos = z.senderos.filter((s) => s.pts.every(fuera)); z.areas = z.areas.filter((a) => a.pts.every(fuera));
    z.arboles = z.arboles.filter((t) => fuera(t)); z.puntos = z.puntos.filter((p) => fuera(p.p ?? p.pts?.[0] ?? p));
  }
  const zonas = data.zonas.map((z) => crearZona(z, data, suelo, mats, phys, scene, lotes));
  const ve = verde = crearVerde(data, suelo, lotes, phys, scene, (x, z) => enPlaza(x, z) || calv.evitar(x, z) || dique.evitar(x, z) || zonas.some((zn) => zn.evitar(x, z)),
    { arboles: zonas.flatMap((zn) => zn.arboles), sinCampo: (x, z) => zonas.some((zn) => zn.dentro(x, z)) }, cfg);
  // autos estacionados, faroles, semáforos y pintura (no sobre las vías del tren)
  // (apagados mientras se termina el mapa: se prenden con ciudad.html?detalles=1)
  // (la pintura de las calles va siempre, como en el centro; autos, faroles y semáforos sólo con ?detalles=1)
  detalles = crearDetalles(data, suelo, phys, scene, (x, z) => enCentro(x, z) || tren.cintas.some(([a, b, w]) => G.distToSeg([x, z], a, b) < w / 2 + 5),
    { soloPintura: new URLSearchParams(location.search).get('detalles') !== '1' });
  // colisiones de los modelos que cargan después (las del centro real se deforman)
  // (cada colisión trae userData.contexto: 'plaza' va tal cual, 'barrio' y 'centro' pasan por su deformador)
  const defDe = (ctx) => (ctx === 'barrio' ? barrio?.deformador : ctx === 'plaza' ? null : centro?.deformador);
  setLatePhysics({
    addTrimesh: (g) => { const D = defDe(g.userData?.contexto); phys.addTrimesh(D ? D.geo(g) : g); },
    addBox: (x, y, z, hx, hy, hz, rot) => { const D = defDe(); D ? D.choque(phys, { x, y, z, hx, hy, hz, rot }) : phys.addBox(x, y, z, hx, hy, hz, rot); },
    addCylinder: (x, z, r, h, y0) => { const D = defDe(); D ? D.choque(phys, { type: 'cyl', x, z, r, h, y0 }) : phys.addCylinder(x, z, r, h, y0); },
  });
  // lugares (los nombres de las piezas del diseño)
  const P = data.red.paso;
  lugares = data.red.deco.nombres.map((n) => ({ nombre: n.t, p: [n.p[0] * P, n.p[1] * P] }));
  const ini = lugares.find((l) => l.nombre.startsWith('Centro'))?.p || [0, 0];
  cfg.player.spawn = [ini[0], suelo.altura(ini[0], ini[1]) + 1.5, -ini[1]];
  player = await createPlayer(phys, cfg, scene);
  input = createInput(renderer.domElement, cfg);
  input.onToggleView = toggleView;
  rig = createCameraRig(camera, phys, cfg);
  phys.world.step(); player.sync();
  help.textContent = 'WASD / joystick: caminar · Shift: correr · V: vista libre · M: mapa · ☰: menú · ' + lugares.map((l, i) => `${i + 1} ${l.nombre}`).join(' · ');
  crearMenu();
  console.log('ciudad:', lotes.length, 'manzanas,', ed.cuenta, 'edificios,', ve.cuenta, 'árboles');
  window.__ciudad = { input, look, barrio, centro, detalles, scene, camera, renderer, suelo, player, phys, lugares, ir, mapa, orbit, data, lotes, lugarLibre, rig, toggleView, get mode() { return mode; } };
  // prueba automática (tools/mapa/probar_juego.py): ciudad.html?prueba=PUERTO
  const puertoPrueba = new URLSearchParams(location.search).get('prueba');
  const camPrueba = new URLSearchParams(location.search).get('camaras') ?? undefined;
  if (puertoPrueba) import('./world/ciudad/prueba.js').then((m) => m.correrPrueba(window.__ciudad, puertoPrueba, performance.now(), camPrueba));
}
// ---------- menú con botones (para el celular, sin teclado; también anda en la PC) ----------
const menu = document.getElementById('menu'), menuBtn = document.getElementById('menu-btn');
const altoUI = document.getElementById('alto'), modoBtn = document.getElementById('modo');
let subiendo = 0;   // vista libre táctil: +1 subir, -1 bajar (mientras se mantiene apretado el botón)
function crearMenu() {
  if (input.isTouch || MOVIL) document.body.classList.add('tactil');
  const boton = (texto, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = texto; b.onclick = () => { fn(); menu.classList.remove('abierto'); }; menu.appendChild(b); };
  const titulo = (t) => { const h = document.createElement('h3'); h.textContent = t; menu.appendChild(h); };
  titulo('Ir a');
  lugares.forEach((l, i) => boton(l.nombre, () => ir(i)));
  titulo('Cámara');
  boton('Cámara libre', () => { if (mode === 'play') toggleView(); });
  boton('Vista de mapa', () => mapa());
  boton('Volver al personaje', () => { if (mode !== 'play') toggleView(); });
  titulo('Calidad: ' + (MOVIL ? 'celular' : 'PC'));
  boton(MOVIL ? 'Usar calidad de PC' : 'Usar calidad de celular', () => { const u = new URL(location.href); u.searchParams.set('movil', MOVIL ? '0' : '1'); location.href = u.toString(); });
  menuBtn.onclick = () => menu.classList.toggle('abierto');
  modoBtn.onclick = () => { if (mode !== 'play') toggleView(); };
  for (const [id, v] of [['subir', 1], ['bajar', -1]]) {
    const b = document.getElementById(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); subiendo = v; });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => { subiendo = 0; });
  }
}
function interfazModo() {   // botones de la vista libre (táctil): subir/bajar y "volver al personaje"
  const libre = mode !== 'play', tactil = input.isTouch || MOVIL;
  altoUI.style.display = libre && tactil ? 'flex' : 'none';
  modoBtn.style.display = libre ? 'block' : 'none';
}
function ir(i) {
  const l = lugares[i]; if (!l) return;
  if (mode !== 'play') toggleView();
  player.teleport(l.p[0], suelo.altura(l.p[0], l.p[1]) + 1.5, -l.p[1]);
}
addEventListener('keydown', (e) => { const n = Number(e.key); if (n >= 1 && n <= 9) ir(n - 1); if (e.code === 'KeyM') mapa(); });
// vista de mapa: toda la ciudad desde arriba
let mapaOn = false;
function mapa() {
  if (mode === 'play') toggleView();
  mapaOn = true;
  const c = suelo.meta.cerca, cx = c.x0 + c.nx * c.paso / 2, cz = c.z0 + c.ny * c.paso / 2;
  orbit.target.set(cx, 0, -cz); camera.position.set(cx, 2600, -cz + 1500); orbit.update();
  scene.fog.near = 4000; scene.fog.far = 14000; camera.far = 16000; camera.updateProjectionMatrix();
}
function toggleView() {
  mode = mode === 'play' ? 'orbit' : 'play';
  // (en el celular la órbita no: el joystick mueve la cámara y arrastrar la gira, ver frame())
  orbit.enabled = mode === 'orbit' && !input.isTouch; input.freeView = mode === 'orbit';
  if (mode === 'orbit') { document.exitPointerLock?.(); orbit.target.copy(player.position); camera.position.copy(player.position).add(new THREE.Vector3(-150, 160, 200)); }
  else {   // volver al personaje: aparece donde estaba la cámara libre (el lugar libre más cercano), mirando hacia allá
    mapaOn = false; scene.fog.near = NIEBLA.near; scene.fog.far = NIEBLA.far; camera.far = PERFIL.lejosCamara; camera.updateProjectionMatrix();
    const p = lugarLibre(camera.position.x, -camera.position.z);
    if (p) {
      player.teleport(p[0], p[1], -p[2]);
      const f = new THREE.Vector3().subVectors(orbit.target, camera.position).setY(0);
      if (f.lengthSq() > 1e-6) rig.yaw = Math.atan2(-f.x, -f.z);
    }
    rig.reset(); input.resetLook();
  }
  input.resetLook(); interfazModo();
}
// Lugar libre para el personaje cerca de (x, z norte): busca en espiral (hasta 300 m) un punto que no sea agua, cuyo
// piso esté a la altura del terreno (calle, vereda, pasto: no un techo ni la copa de un árbol) y donde la cápsula del
// personaje no toque nada (ni dentro de una manzana con edificios, salvo la vereda). Devuelve [x, y del piso, z norte] o null.
function lugarLibre(x0, z0) {
  const { RAPIER, world } = phys, c = suelo.meta.cerca, r = cfg.player.radius, half = cfg.player.height / 2 - r;
  const forma = new RAPIER.Capsule(half, r + 0.15), rot = { x: 0, y: 0, z: 0, w: 1 };
  const xMin = c.x0 + 20, xMax = c.x0 + (c.nx - 1) * c.paso - 20, zMin = c.z0 + 20, zMax = c.z0 + (c.ny - 1) * c.paso - 20;
  x0 = Math.min(xMax, Math.max(xMin, x0)); z0 = Math.min(zMax, Math.max(zMin, z0));
  const prueba = (x, z) => {
    if (x < xMin || x > xMax || z < zMin || z > zMax || suelo.nivelAgua(x, z) != null) return null;
    if (cuadras.some((q) => x > q.b[0] && x < q.b[2] && z > q.b[1] && z < q.b[3] && G.pointInPoly([x, z], q.poly) && G.distToPoly([x, z], q.poly) > 2.2)) return null;   // dentro de la manzana, pasando la vereda
    const h = suelo.altura(x, z);
    const hit = world.castRay(new RAPIER.Ray({ x, y: h + 300, z: -z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, undefined, player.collider);
    if (!hit) return null;
    const piso = h + 300 - (hit.timeOfImpact ?? hit.toi);
    if (Math.abs(piso - h) > 1.3) return null;            // techo, árbol, muro...
    const toca = world.intersectionWithShape({ x, y: piso + half + r + 0.15 + 0.35, z: -z }, rot, forma, undefined, undefined, player.collider);
    return toca ? null : [x, piso + 0.05, z];
  };
  for (let rad = 0; rad <= 300; rad += 3) {
    const n = Math.max(1, Math.round((2 * Math.PI * rad) / 3));
    for (let k = 0; k < n; k++) { const a = (k / n) * 2 * Math.PI, p = prueba(x0 + rad * Math.cos(a), z0 + rad * Math.sin(a)); if (p) return p; }
  }
  return null;
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); look.tamano(innerWidth, innerHeight); });

const clock = new THREE.Clock(); let distT = 1, acc = 0, fpsAcc = 0, fpsN = 0, fpsShow = true;
addEventListener('keydown', (e) => { if (e.code === 'KeyF') { fpsShow = !fpsShow; fpsEl.style.display = fpsShow ? 'block' : 'none'; } });
let tCompactar = 4;
function frame() {
  const dt = Math.min(0.1, clock.getDelta());
  if ((tCompactar -= dt) < 0) { tCompactar = 4; compactarTexturas(scene, renderer); }   // (sólo en el celular)
  if (player) {
    input.update(); acc += dt;
    while (acc >= 1 / 60) { player.update(1 / 60, mode === 'play' ? input : { move: { x: 0, y: 0 }, run: false }, rig.yaw); phys.world.step(); player.sync(); acc -= 1 / 60; }
    if (mode === 'play') rig.update(dt, input, player);
    else {   // vista libre: WASD mueve la cámara (Shift rápido, Q/E baja/sube)
      const k = input.keys, sp = (k.has('ShiftLeft') ? 300 : 80) * dt, fw = new THREE.Vector3().subVectors(orbit.target, camera.position).setY(0);
      if (fw.lengthSq() > 1e-6) {
        fw.normalize(); const rt = new THREE.Vector3(-fw.z, 0, fw.x), mv = new THREE.Vector3();
        if (k.has('KeyW')) mv.add(fw); if (k.has('KeyS')) mv.sub(fw); if (k.has('KeyD')) mv.add(rt); if (k.has('KeyA')) mv.sub(rt);
        if (k.has('KeyE')) mv.y += 1; if (k.has('KeyQ')) mv.y -= 1;
        if (mv.lengthSq()) { mv.normalize().multiplyScalar(sp); camera.position.add(mv); orbit.target.add(mv); }
        if (input.isTouch) {   // celular: joystick = mover, arrastrar = girar, pellizco o ▲▼ = subir/bajar
          const [dx, dy, zoom] = input.consumeLook();
          const dir = new THREE.Vector3().subVectors(orbit.target, camera.position), L = dir.length();
          const yaw = Math.atan2(dir.x, dir.z) - dx * 0.004, pitch = Math.max(-1.45, Math.min(0.6, Math.asin(dir.y / L) - dy * 0.004));
          dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(L);
          const f2 = new THREE.Vector3(dir.x, 0, dir.z).normalize(), r2 = new THREE.Vector3(-f2.z, 0, f2.x);
          const v = (input.run ? 260 : 90) * dt, m2 = new THREE.Vector3().addScaledVector(f2, input.move.y * v).addScaledVector(r2, input.move.x * v);
          m2.y += (subiendo * 70 * dt) - zoom * 6;
          camera.position.add(m2); camera.position.y = Math.max(camera.position.y, suelo.altura(camera.position.x, -camera.position.z) + 2);
          orbit.target.copy(camera.position).add(dir); camera.lookAt(orbit.target);
        }
      }
      if (!input.isTouch) orbit.update();
    }
    const c = mode === 'play' ? player.position : orbit.target;
    detalles.actualizar(camera.position.x, -camera.position.z);
    plazaReal?.userData.update?.(clock.elapsedTime);
    centro?.actualizar(dt, camera);
    distT += dt; if (distT > 0.3) { distT = 0; verde?.actualizar(camera.position.x, -camera.position.z); suelo.actualizar?.(camera.position.x, -camera.position.z); }
    barrio?.actualizar(dt, camera);
    look.actualizar(dt, c);
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      const z = -c.z, cerca = lugares.map((l) => [l.nombre, Math.hypot(l.p[0] - c.x, l.p[1] - z)]).sort((a, b) => a[1] - b[1])[0];
      if (fpsShow) fpsEl.textContent = `${(fpsN / fpsAcc).toFixed(0)} fps · ${renderer.info.render.triangles.toLocaleString()} triángulos · ${renderer.info.render.calls} draws`;
      info.textContent = cerca ? `cerca de: ${cerca[0]} (${cerca[1].toFixed(0)} m)` : '';
      fpsAcc = 0; fpsN = 0;
    }
  }
  renderer.info.reset(); look.dibujar(dt);
}
renderer.setAnimationLoop(frame);
init().catch((e) => { help.textContent = 'Error: ' + e.message; console.error(e); });
window.__frame = frame;
