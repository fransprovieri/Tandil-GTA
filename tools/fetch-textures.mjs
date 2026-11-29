// Baja texturas PBR CC0 de ambientCG (https://ambientcg.com, licencia CC0) a public/textures/<nombre>/
// Uso:  node tools/fetch-textures.mjs
// Para cambiar una textura: cambiá el id de ambientCG acá y volvé a correr el script.
import { mkdirSync, writeFileSync, readdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const TEXTURES = {
  asphalt:  'Road012A',        // calzada
  cobble:   'PavingStones070', // adoquines (opcional, para calles con surface=cobblestone/sett)
  sidewalk: 'PavingStones136', // baldosas cuadradas de vereda
  path:     'PavingStones147', // senderos de la plaza
  grass:    'Grass004',        // canteros
  dirt:     'Ground054',       // tierra clara de la plaza
  concrete: 'Concrete034',     // cordones, bordes
};

const KEEP = { Color: 'color', NormalGL: 'normal', Roughness: 'roughness', AmbientOcclusion: 'ao' };

for (const [name, id] of Object.entries(TEXTURES)) {
  const outDir = join('public', 'textures', name);
  if (existsSync(join(outDir, 'color.jpg'))) { console.log('ya está', name); continue; }
  console.log('bajando', name, '<-', id);
  const res = await fetch(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`);
  if (!res.ok) { console.warn('  falló', res.status); continue; }
  // cada zip se extrae en su propia carpeta temporal vacía
  const tmp = join(tmpdir(), 'tandil-tex-' + id + '-' + Date.now());
  mkdirSync(tmp, { recursive: true });
  const zip = join(tmp, 'tex.zip');
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  const ex = join(tmp, 'x'); mkdirSync(ex);
  execFileSync('tar', ['-xf', zip, '-C', ex]);
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(ex)) {
    for (const [suffix, dst] of Object.entries(KEEP)) {
      if (f.endsWith(`_${suffix}.jpg`)) copyFileSync(join(ex, f), join(outDir, dst + '.jpg'));
    }
  }
  writeFileSync(join(outDir, 'SOURCE.txt'), `ambientCG ${id} (CC0) https://ambientcg.com/view?id=${id}\n`);
  rmSync(tmp, { recursive: true, force: true });
  console.log('  ok ->', readdirSync(outDir).join(', '));
}
