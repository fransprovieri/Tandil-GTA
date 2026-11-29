// Paso final de una casa de Meshy: lleva el modelo al juego y deja la entrada de config.
//  - modo simple (smart topology, .glb): se copia tal cual
//  - modo detallado (.obj pesado): se simplifica a N triángulos y la textura se baja a 1024
//  - corre la revisión de malla (huecos, piezas, caras al revés)
//  - imprime la entrada para config.facadeModels con la línea del frente y el recorte de la foto
// Uso: node tools/meshy-finish.mjs <código> [triángulos=8000]
import { existsSync, mkdirSync, copyFileSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [code, tris = '8000'] = process.argv.slice(2);
const src = `streetview/meshy/${code}`, dst = `public/models/meshy/casa-${code.toLowerCase()}`;
mkdirSync(dst, { recursive: true });
const ffmpeg = 'C:/Users/sprov/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
let model;
if (existsSync(`${src}/3d-std/model.obj`)) {
  // simplificar; si aparecen huecos nuevos (rajaduras, como pasó con B2) se sube la cantidad
  const holesOf = (f) => JSON.parse(execFileSync(process.execPath, ['--max-old-space-size=8192', 'tools/model-check.mjs', f], { encoding: 'utf8' })).holes;
  const base = holesOf(`${src}/3d-std/model.obj`);
  for (let t = +tris; ; t = Math.round(t * 1.6)) {
    execFileSync(process.execPath, ['--max-old-space-size=8192', 'tools/model-simplify.mjs', `${src}/3d-std/model.obj`, dst, String(t)], { stdio: 'ignore' });
    const h = holesOf(`${dst}/model.obj`);
    console.log(`  simplificado a ${t}: ${h} huecos (original ${base})`);
    if (h <= base + 5 || t >= 40000) break;
  }
  const tex = readdirSync(`${src}/3d-std`).find((f) => f.endsWith('.png') && !/thumb|preview/.test(f));
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', `${src}/3d-std/${tex}`, '-vf', 'scale=1024:1024', `${dst}/model.png`]);
  model = `${dst}/model.obj`;
} else if (existsSync(`${src}/3d/model.glb`)) {
  copyFileSync(`${src}/3d/model.glb`, `${dst}/model.glb`);
  model = `${dst}/model.glb`;
} else throw new Error(`no hay modelo 3D en ${src}`);
const rep = JSON.parse(execFileSync(process.execPath, ['tools/model-check.mjs', model], { encoding: 'utf8' }));
console.log(`${code}: ${rep.triangles} triángulos · proporción ${rep.size.join(' x ')} · huecos ${rep.holes} · piezas ${rep.components} (chicas ${rep.tinyComponents}) · caras al revés ${rep.flippedNeighbours}`);

// esquinas: entrada del catálogo del asignador (los frentes reales sirven de ancho de referencia)
if (existsSync(`streetview/corner/${code}.json`)) {
  const cm = JSON.parse(readFileSync(`streetview/corner/${code}.json`, 'utf8'));
  console.log(`\n      { model: '${model.replace('public/', '')}', corner: true, floors: ${cm.levels}, height: ${cm.height.toFixed(1)} }, // ${cm.streets.join(' y ')}`);
  process.exit(0);
}
// entrada de config: línea del tramo + recorte de la foto
const meta = JSON.parse(readFileSync(`streetview/full/${code}.json`, 'utf8'));
const ch = JSON.parse(readFileSync('streetview/candidates.json', 'utf8')).chunks.find((c) => c.id === meta.chunk);
const r2 = (v) => +v.toFixed(2);
const from = meta.fromM ?? -(meta.marginM ?? 0.6), to = meta.toM ?? r2(meta.widthM + from);
console.log(`\n    { name: '${code} (${meta.street})', model: '${model.replace('public/', '')}', chunk: '${meta.chunk}',
      line: { a: [${ch.a.map(r2)}], c: [${ch.c.map(r2)}], out: [${ch.out.map((v) => +v.toFixed(4))}] },
      from: ${from}, to: ${to}, saStyle: { size: 512, saturation: 1.15 } },`);
