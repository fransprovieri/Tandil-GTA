// Recorrido de la vuelta de la plaza con Street View: tomas ANCHAS (90°) mirando de frente a la
// vereda de enfrente, una cada ~12 m, para ver los edificios enteros antes de elegir y recortar.
// Uso: node tools/sv-ring.mjs [--go]   (sin --go sólo lista las tomas)
// Salida: streetview/ring/<lado>_<nn>.jpg + streetview/ring/<lado>.jpg (tira del lado entero)
//         streetview/ring/index.json (pano, rumbo y posición de cada toma, para recortar después)
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadWorld, apiKey, bearing, SV_DIR } from './sv-common.mjs';
import * as G from '../src/lib/geo.js';

const GO = process.argv.includes('--go');
const STEP = 12, FOV = 90, PITCH = 18, SIZE = 640;
const ffmpeg = 'C:/Users/sprov/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const { layout } = loadWorld();
const { panos } = JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8'));
const pb = layout.plazaBlock || layout.blocks.find((b) => b.kind === 'plaza');
const ring = G.ensureCCW(pb.curbRaw || pb.curb);
// los 4 lados largos del contorno de la plaza
const edges = ring.map((a, i) => ({ a, c: ring[(i + 1) % ring.length] })).filter((e) => G.dist(e.a, e.c) > 40);
const out = `${SV_DIR}/ring`; mkdirSync(out, { recursive: true });
const key = GO ? apiKey() : '';
const index = [];
for (const [s, e] of edges.entries()) {
  const d = G.norm(G.sub(e.c, e.a)), o = [d[1], -d[0]], L = G.dist(e.a, e.c); // o: afuera de la plaza
  const name = 'lado' + (s + 1);
  // panoramas sobre la calle de ese lado (entre la plaza y la vereda de enfrente), por avance
  const list = Object.values(panos).map((p) => {
    const v = [p.x - e.a[0], p.y - e.a[1]];
    return { p, u: G.dot(v, d), off: G.dot(v, o) };
  }).filter((c) => c.off > 1 && c.off < 14 && c.u > -14 && c.u < L + 14).sort((a, b) => a.u - b.u);
  const picks = [];
  for (const c of list) if (!picks.length || c.u - picks[picks.length - 1].u >= STEP) picks.push(c);
  const heading = Math.round(bearing(o[0], o[1]) * 10) / 10;
  console.log(`${name}: ${L.toFixed(0)} m, ${picks.length} tomas, rumbo ${heading}°`);
  const files = [];
  for (const [n, c] of picks.entries()) {
    const f = `${out}/${name}_${String(n + 1).padStart(2, '0')}.jpg`;
    files.push(f);
    index.push({ file: f, side: name, n: n + 1, pano: c.p.id, date: c.p.date, x: c.p.x, y: c.p.y, along: +c.u.toFixed(1), heading, pitch: PITCH, fov: FOV });
    if (!GO || existsSync(f)) continue;
    const url = `https://maps.googleapis.com/maps/api/streetview?size=${SIZE}x${SIZE}&pano=${c.p.id}&heading=${heading}&pitch=${PITCH}&fov=${FOV}&return_error_code=true&key=${key}`;
    const res = await fetch(url);
    if (!res.ok) { console.log('  falló', f, res.status); continue; }
    writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  }
  // tira del lado, con el número de cada toma arriba
  if (GO && files.length) {
    const args = ['-y', '-loglevel', 'error'];
    files.forEach((f) => args.push('-i', f));
    const fc = files.map((_, i) => `[${i}]scale=420:420,drawtext=text='${name} ${i + 1}':x=8:y=8:fontsize=24:fontcolor=yellow:box=1:boxcolor=black@0.6:fontfile='C\\:/Windows/Fonts/arialbd.ttf'[v${i}]`).join(';')
      + ';' + files.map((_, i) => `[v${i}]`).join('') + `hstack=inputs=${files.length}`;
    if (files.length === 1) args.push('-i', files[0]);
    execFileSync(ffmpeg, [...args, '-filter_complex', files.length > 1 ? fc : fc.replace(/hstack=inputs=1/, 'null'), `${out}/${name}.jpg`]);
  }
}
writeFileSync(`${out}/index.json`, JSON.stringify(index, null, 1));
