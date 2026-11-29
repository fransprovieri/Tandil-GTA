// Paso 1 de las casas con Meshy: foto de Street View enderezada (streetview/full/<código>.jpg)
// -> imagen refinada estilo GTA San Andreas, de frente y limpia (gasta créditos de Meshy).
// La proporción de la imagen se elige según la foto, para que la IA no estire la casa.
// Uso: node tools/meshy-refine.mjs <código> "<descripción de la fachada>"
// Salida: streetview/meshy/<código>/image_0.png (+ i2i-task.json con el id de la tarea)
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// meshy-cli instalado con npm -g (se llama con node directo: evita problemas de comillas en Windows)
export function meshyCli() {
  const root = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim();
  return join(root, 'meshy-cli', 'dist', 'index.js');
}

const [code, desc] = process.argv.slice(2);
// esquinas (tools/sv-corner.mjs): vista en diagonal con los dos frentes y la ochava
const CORNER = existsSync(`streetview/corner/${code}.jpg`) && !existsSync(`streetview/full/${code}.jpg`);
const img = CORNER ? `streetview/corner/${code}.jpg` : `streetview/full/${code}.jpg`;
if (!existsSync(img)) throw new Error(`falta ${img} (correr tools/sv-facade-full.mjs o tools/sv-corner.mjs)`);
const d = readFileSync(img);
let w = 0, h = 0;
for (let i = 2; i < d.length;) { const m = d[i + 1], len = d.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { h = d.readUInt16BE(i + 5); w = d.readUInt16BE(i + 7); break; } i += 2 + len; }
const ratios = { '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '2:3': 2 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };
const ar = Object.entries(ratios).sort((a, b) => Math.abs(Math.log(a[1] / (w / h))) - Math.abs(Math.log(b[1] / (w / h))))[0][0];
const prompt = CORNER
  ? `Turn this photo into a clean 3D game asset concept in the style of GTA San Andreas (remastered): only this corner building, seen from the street crossing in a three-quarter view at eye level, showing both street facades and the chamfered corner (ochava), centered, the whole building visible from its base to the top of the parapet, with straight vertical lines and little perspective distortion. ${desc} Keep the exact layout, proportions, number of floors and openings, and colors. Clean stylized textures with readable moldings and relief, slightly simplified. The building ends at its base line: do not draw any sidewalk, pavement, curb, street or ground. Remove people, cars, trees and branches, cables, wires, poles, street signs, shop lettering, air conditioners, graffiti, the neighbouring buildings and the Google watermark. Soft even daylight, no cast shadows, plain light grey background.`
  : `Turn this photo into a clean front view of a 3D game asset in the style of GTA San Andreas (remastered): only this building facade, seen perfectly straight on with no perspective, centered, the whole facade visible from its base to the top of the parapet, filling the frame with the same proportions as the photo. The facade ends at its base line: do not draw any sidewalk, pavement, curb or ground strip in front of it. ${desc} Keep the exact layout, proportions, number of floors and openings, and colors. Clean stylized textures with readable moldings and relief, slightly simplified. Remove people, cars, trees and branches, cables, wires, signs and shop lettering, air conditioners, graffiti, the neighbouring buildings and the Google watermark. Soft even daylight, no cast shadows, plain light grey background.`;
const out = `streetview/meshy/${code}`;
mkdirSync(out, { recursive: true });
console.log(`${code}: foto ${w}x${h} -> proporción ${ar}`);
const res = execFileSync(process.execPath, [meshyCli(), 'image-to-image', 'create', '--prompt', prompt, '--reference-image-urls', img, '--aspect-ratio', ar,
  '-o', out, '--save-json', `${out}/i2i-task.json`, '--timeout', '600'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const j = JSON.parse(res.slice(res.indexOf('{')));
console.log(j.ok ? `ok: tarea ${j.result.task.task_id}, ${j.result.task.consumed_credits} créditos -> ${out}/image_0.png` : JSON.stringify(j.error));
