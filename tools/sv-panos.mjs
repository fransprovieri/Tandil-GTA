// Paso 1: recorre todas las calles cada ~10 m y pregunta a Street View qué
// panorama hay ahí (endpoint "metadata": gratis, no consume cuota de imágenes).
// Uso: node tools/sv-panos.mjs        -> streetview/panos.json
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import * as G from '../src/lib/geo.js';
import { SV, SV_DIR, apiKey, loadWorld, pool } from './sv-common.mjs';

const key = apiKey();
const { map, layout } = loadWorld();
const P = layout.P;
mkdirSync(SV_DIR, { recursive: true });
const out = `${SV_DIR}/panos.json`;
const prev = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { samples: {}, panos: {} };

const samples = [];
for (const st of map.streets) {
  const L = G.polyLength(st.pts);
  for (let d = 0; d <= L; d += SV.sampleEvery) samples.push(G.sampleAt(st.pts, Math.min(d, L)).p);
}
console.log(samples.length, 'puntos de muestreo');
let done = 0, fails = 0;
await pool(samples, 6, async (p) => {
  const [lat, lon] = P.toLatLon(p[0], p[1]);
  const sk = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  if (prev.samples[sk] !== undefined) { done++; return; }
  const url = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${sk}&radius=15&source=outdoor&key=${key}`;
  try {
    const j = await (await fetch(url)).json();
    if (j.status === 'OK') {
      prev.samples[sk] = j.pano_id;
      const [x, y] = P.toXY(j.location.lat, j.location.lng);
      prev.panos[j.pano_id] = { id: j.pano_id, lat: j.location.lat, lng: j.location.lng, x, y, date: j.date || '' };
    } else if (j.status === 'ZERO_RESULTS') prev.samples[sk] = null;
    else { fails++; if (fails < 4) console.warn('  ', j.status, j.error_message || ''); }
  } catch (e) { fails++; }
  if (++done % 50 === 0) console.log(`  ${done}/${samples.length}`);
});
writeFileSync(out, JSON.stringify(prev, null, 1));
const panos = Object.values(prev.panos);
const years = panos.reduce((m, p) => ((m[p.date.slice(0, 4)] = (m[p.date.slice(0, 4)] || 0) + 1), m), {});
console.log(`${panos.length} panoramas distintos (${fails} errores) -> ${out}`, years);
