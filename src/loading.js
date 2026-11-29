// Cartel de carga con barra de progreso.
// Junta dos cosas: los pasos de init() (mapa, edificios, plaza, física, personaje…) y los archivos que bajan los
// loaders de three (modelos .glb y texturas, vía THREE.DefaultLoadingManager). La barra nunca retrocede
// (los archivos se van sumando a medida que se piden). Se va cuando terminó init y ya no queda nada bajando.
import * as THREE from 'three';

const el = document.getElementById('loading');
const bar = el?.querySelector('.bar > i');
const pct = el?.querySelector('.pct');
const what = el?.querySelector('.what');

const STEPS = 8;              // cantidad de llamadas a step() en init()
let steps = 0, files = 0, filesTotal = 0, shown = 0, initDone = false, gone = false;

function draw() {
  if (!el || gone) return;
  // pasos de init: 45 %, archivos: 55 % (si todavía no se pidió ninguno, cuenta como pendiente)
  const fs = filesTotal ? files / filesTotal : 0;
  const p = Math.min(1, 0.45 * (steps / STEPS) + 0.55 * fs);
  shown = Math.max(shown, initDone ? p : Math.min(p, 0.95));
  bar.style.width = (shown * 100).toFixed(1) + '%';
  pct.textContent = Math.floor(shown * 100) + '%';
}

function finish() {
  if (gone || !el) return;
  shown = 1; draw(); gone = true;
  el.classList.add('done');
  setTimeout(() => el.remove(), 700);
}

const M = THREE.DefaultLoadingManager;
M.onStart = (url, loaded, total) => { files = loaded; filesTotal = total; draw(); };
M.onProgress = (url, loaded, total) => {
  files = loaded; filesTotal = total;
  if (what && !initDone) what.textContent = 'Cargando ' + decodeURIComponent(url.split('/').pop().split('?')[0]);
  draw();
  if (initDone && loaded >= total) setTimeout(() => { if (files >= filesTotal) finish(); }, 300);
};
M.onError = (url) => { files++; draw(); };

export const loading = {
  // un paso de init() terminado; texto = lo que viene ahora
  step(texto) { steps = Math.min(STEPS, steps + 1); if (texto && what) what.textContent = texto; draw(); },
  // init() terminó: se espera a que bajen los archivos pendientes (con tope de 25 s por si alguno no avisa)
  done() {
    initDone = true; steps = STEPS; draw();
    if (what) what.textContent = 'Terminando de cargar modelos…';
    if (files >= filesTotal) setTimeout(() => { if (files >= filesTotal) finish(); }, 400);
    setTimeout(finish, 25000);
  },
  error(msg) { if (what) what.textContent = 'Error: ' + msg; el?.classList.add('error'); },
};
