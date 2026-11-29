// Utilidades comunes de los scripts de Street View.
import { readFileSync, existsSync } from 'node:fs';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';
import { facadeChunks } from '../src/world/facades.js';

export const SV_DIR = 'streetview';

// Parámetros de las capturas (no visuales: van acá y no en config.js)
export const SV = {
  sampleEvery: 10,      // m entre consultas de panorama a lo largo de cada calle
  candidates: 2,        // capturas candidatas por tramo de fachada (para elegir en la revisión)
  size: 640,            // px (640 es el máximo de la API estándar)
  camHeight: 2.5,       // altura de la cámara del auto de Google (m)
  minFov: 30, maxFov: 110,
  idealDist: 13,        // distancia ideal cámara-fachada (m): vereda de enfrente
  pxPerMeter: 32,       // resolución de las texturas rectificadas
  minCoverage: 0.8,     // descartar candidatas que no cubren al menos esto del tramo
};

export function apiKey() {
  const txt = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
  const m = txt.match(/^\s*GOOGLE_STREETVIEW_API_KEY\s*=\s*"?([^"\r\n]+)"?/m);
  if (!m) throw new Error('Falta GOOGLE_STREETVIEW_API_KEY en .env');
  return m[1].trim();
}

export function loadWorld() {
  const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
  const layout = computeLayout(map, cfg);
  const chunks = facadeChunks(layout, cfg);
  return { map, layout, chunks, cfg };
}

// rumbo de brújula (0 = norte, horario) de un vector (x este, y norte)
export const bearing = (dx, dy) => ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;

// Proyección pinhole de Street View: devuelve [u, v] en 0..1 (v hacia abajo) o null si queda atrás
export function project(cam, x, h, y) {
  const hd = (cam.heading * Math.PI) / 180, p = (cam.pitch * Math.PI) / 180;
  const dx = x - cam.x, dy = h - cam.h, dz = y - cam.y; // este, arriba, norte
  const f = [Math.sin(hd) * Math.cos(p), Math.sin(p), Math.cos(hd) * Math.cos(p)];
  const r = [Math.cos(hd), 0, -Math.sin(hd)];
  const u = [-Math.sin(hd) * Math.sin(p), Math.cos(p), -Math.cos(hd) * Math.sin(p)];
  const zc = dx * f[0] + dy * f[1] + dz * f[2];
  if (zc <= 0.1) return null;
  const xc = dx * r[0] + dy * r[1] + dz * r[2], yc = dx * u[0] + dy * u[1] + dz * u[2];
  const k = 1 / (2 * Math.tan(((cam.fov * Math.PI) / 180) / 2));
  return [0.5 + (xc / zc) * k, 0.5 - (yc / zc) * k];
}

export async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
