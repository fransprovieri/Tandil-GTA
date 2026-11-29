// Fichas de frentes para clasificar (tipo, pisos, estilo): por cada frente de edificio
// arma una ficha con 3 fuentes:
//   1. Street View: el panorama de enfrente mejor ubicado, encuadrando el edificio entero
//   2. vista satelital (data/ortho/plaza_ortho.jpg calibrada): techo, fondo y huella
//   3. datos del mapa (OSM / planta satelital): pisos, alto, origen, nombre
// Uso: node tools/front-cards.mjs [--zona plaza] [--go]   (sin --go no baja nada de Street View)
// Salida: streetview/fronts/<n>.jpg (tomas), streetview/fronts/cards/hoja_<k>.jpg (hojas de 6
//         fichas para mirar) y streetview/fronts/index.json (datos de cada ficha)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadWorld, apiKey, bearing, SV_DIR } from './sv-common.mjs';
import * as G from '../src/lib/geo.js';

const GO = process.argv.includes('--go');
const ffmpeg = 'C:/Users/sprov/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const FONT = "C\\:/Windows/Fonts/arialbd.ttf";
const { layout } = loadWorld();
const { panos } = JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8'));
const OUT = `${SV_DIR}/fronts`; mkdirSync(`${OUT}/cards`, { recursive: true }); mkdirSync(`${OUT}/sat`, { recursive: true });
const key = GO ? apiKey() : '';

// vista satelital calibrada: mapa (x, y) -> píxel (u, v)
const cal = JSON.parse(readFileSync('data/ortho/calib.json', 'utf8'));
const det = cal.a * cal.e - cal.b * cal.d;
const toUV = ([x, y]) => [(cal.e * (x - cal.c) - cal.b * (y - cal.f)) / det, (-cal.d * (x - cal.c) + cal.a * (y - cal.f)) / det];

// frentes de la vuelta de la plaza: los que miran a la plaza desde la vereda de enfrente
const pb = layout.plazaBlock, pc = G.centroid(pb.curb);
const fronts = [];
for (const b of layout.buildings) {
  if (!b.fronts?.length) continue;
  const poly = G.ensureCCW(b.poly), n = poly.length;
  for (const i of b.fronts) {
    const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c), mid = G.lerp2(a, c, 0.5);
    if (L < 2) continue;
    const d = G.norm(G.sub(c, a)), out = [d[1], -d[0]];
    if (G.distToPoly(mid, pb.curb) > 45 || G.dot(out, G.norm(G.sub(pc, mid))) < 0.45) continue;
    fronts.push({ n: fronts.length + 1, id: b.id, edge: i, a, c, mid, out, L: +L.toFixed(1), H: +b.H.toFixed(1), levels: b.levels ?? null, source: b.source || '', name: b.name || '' });
  }
}
console.log(`${fronts.length} frentes`);

const shots = [];
for (const f of fronts) {
  const t = G.norm(G.sub(f.c, f.a));
  // panorama de enfrente: delante del frente, poco corrido de costado, a una distancia cómoda
  const cand = Object.values(panos).map((p) => { const v = [p.x - f.mid[0], p.y - f.mid[1]]; return { p, dp: G.dot(v, f.out), lat: G.dot(v, t) }; })
    .filter((c) => c.dp > 5 && c.dp < 32 && Math.abs(c.lat) < f.L / 2 + 8)
    .map((c) => ({ ...c, s: Math.abs(c.lat) * 1.3 + Math.abs(c.dp - 15) + (c.p.date < '2022' ? 5 : 0) })).sort((x, y) => x.s - y.s);
  const best = cand[0];
  f.sv = null;
  if (best) {
    const D = Math.hypot(best.dp, best.lat), H = Math.max(6, f.H);
    const fov = Math.min(110, Math.max(55, (2 * Math.atan((f.L / 2 + 4) / D) * 180) / Math.PI, (2 * Math.atan((H * 0.6) / D) * 180) / Math.PI));
    const pitch = Math.max(0, Math.min(35, (Math.atan((H * 0.45 - 2.5) / D) * 180) / Math.PI));
    const heading = Math.round(bearing(f.mid[0] - best.p.x, f.mid[1] - best.p.y) * 10) / 10;
    f.sv = { pano: best.p.id, date: best.p.date, heading, pitch: Math.round(pitch), fov: Math.round(fov), dist: +D.toFixed(1) };
    const file = `${OUT}/${f.n}.jpg`;
    if (GO && !existsSync(file)) {
      const url = `https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=${best.p.id}&heading=${heading}&pitch=${f.sv.pitch}&fov=${f.sv.fov}&return_error_code=true&key=${key}`;
      const res = await fetch(url);
      if (res.ok) { writeFileSync(file, Buffer.from(await res.arrayBuffer())); shots.push(f.n); } else console.log('  falló', f.n, res.status);
    }
  }
  // recorte satelital de 36 m alrededor del frente (corrido hacia adentro del edificio)
  const ctr = G.sub(f.mid, G.mul(f.out, 8)), [u, v] = toUV(ctr), half = Math.round(18 / cal.mpp);
  f.sat = u - half >= 0 && v - half >= 0 && u + half <= cal.size && v + half <= cal.size;
  if (f.sat && !existsSync(`${OUT}/sat/${f.n}.jpg`)) {
    // marca del frente: línea roja sobre la imagen recortada
    const [ua, va] = toUV(f.a), [uc, vc] = toUV(f.c), x0 = Math.round(u - half), y0 = Math.round(v - half), s = 400 / (2 * half);
    const lx = (q) => Math.round((q - x0) * s), ly = (q) => Math.round((q - y0) * s);
    const box = `drawbox=x=${Math.min(lx(ua), lx(uc)) - 2}:y=${Math.min(ly(va), ly(vc)) - 2}:w=${Math.abs(lx(uc) - lx(ua)) + 4}:h=${Math.abs(ly(vc) - ly(va)) + 4}:color=red@0.9:t=3`;
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', 'data/ortho/plaza_ortho.jpg', '-vf', `crop=${2 * half}:${2 * half}:${x0}:${y0},scale=400:400,${box}`, `${OUT}/sat/${f.n}.jpg`]);
  }
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(fronts, null, 1));
console.log(GO ? `bajadas ${shots.length} tomas nuevas` : 'sin --go: no se bajó nada');

// hojas de 6 fichas (2 columnas x 3 filas): Street View | satélite | datos
if (GO) {
  const per = 6;
  for (let k = 0; k * per < fronts.length; k++) {
    const list = fronts.slice(k * per, (k + 1) * per), args = ['-y', '-loglevel', 'error'];
    let fc = '', idx = 0;
    list.forEach((f, j) => {
      const sv = existsSync(`${OUT}/${f.n}.jpg`) ? `${OUT}/${f.n}.jpg` : null, sat = f.sat ? `${OUT}/sat/${f.n}.jpg` : null;
      args.push('-f', 'lavfi', '-i', 'color=c=0x202020:s=800x440');
      const bg = idx++;
      let chain = `[${bg}]null[b${j}0];`;
      if (sv) { args.push('-i', sv); chain += `[${idx}]scale=400:400[s${j}];[b${j}0][s${j}]overlay=0:40[b${j}1];`; idx++; } else chain += `[b${j}0]null[b${j}1];`;
      if (sat) { args.push('-i', sat); chain += `[${idx}]scale=400:400[t${j}];[b${j}1][t${j}]overlay=400:40[b${j}2];`; idx++; } else chain += `[b${j}1]null[b${j}2];`;
      const txt = `#${f.n}  ancho ${f.L} m  mapa ${f.H} m${f.levels ? ' ' + f.levels + ' pisos' : ''}  ${f.source}${f.name ? ' - ' + f.name : ''}`.replace(/[:'\\,%]/g, ' ');
      chain += `[b${j}2]drawtext=text='${txt}':x=8:y=10:fontsize=20:fontcolor=yellow:fontfile='${FONT}'[c${j}];`;
      fc += chain;
    });
    while (list.length % 2) { list.push(null); }
    const cells = list.map((f, j) => (f ? `[c${j}]` : null));
    // completar con negro si falta
    cells.forEach((c, j) => { if (!c) { args.push('-f', 'lavfi', '-i', 'color=c=0x202020:s=800x440'); fc += `[${idx++}]null[c${j}];`; } });
    const rows = [];
    for (let r = 0; r < list.length / 2; r++) { fc += `[c${2 * r}][c${2 * r + 1}]hstack[r${r}];`; rows.push(`[r${r}]`); }
    fc += rows.length > 1 ? `${rows.join('')}vstack=inputs=${rows.length}` : `${rows[0]}null`;
    execFileSync(ffmpeg, [...args, '-filter_complex', fc, '-frames:v', '1', `${OUT}/cards/hoja_${k + 1}.jpg`]);
  }
  console.log('hojas listas en', `${OUT}/cards`);
}
