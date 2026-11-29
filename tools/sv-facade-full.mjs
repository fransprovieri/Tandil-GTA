// Captura de Street View del FRENTE ENTERO de una fachada (para mandar a Meshy):
// elige el panorama de la vereda de enfrente mejor ubicado, baja 1 o 2 tomas (abajo y
// arriba si el edificio es alto) y las endereza en una sola imagen de vereda a remate,
// con un margen a los costados y cielo arriba.
// Uso: node tools/sv-facade-full.mjs <código>=<tramo>[:alto_m] ...  [--go]
//   ej: node tools/sv-facade-full.mjs A1=w1580995255_e3_0:8 B1=L6_12_e0_0:10 --go
//   Sin --go sólo muestra qué bajaría (no usa la API).
// Salida: streetview/full/<código>.jpg (+ tomas crudas en streetview/raw_full/)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV, SV_DIR, project, apiKey, bearing } from './sv-common.mjs';

const GO = process.argv.includes('--go');
const PXM = 48, MARGIN = 0.6, SIZE = 640;
const args = process.argv.slice(2).filter((a) => a.includes('='));
const { chunks } = JSON.parse(readFileSync(`${SV_DIR}/candidates.json`, 'utf8'));
const { panos } = JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8'));
mkdirSync(`${SV_DIR}/full`, { recursive: true }); mkdirSync(`${SV_DIR}/raw_full`, { recursive: true });
const key = GO ? apiKey() : '';

const deg = (r) => (r * 180) / Math.PI;
for (const arg of args) {
  // <código>=<tramo>[:alto[:desde:hasta]]  desde/hasta = metros a lo largo del tramo (para
  // ajustar el recorte a la casa real cuando el lote del mapa no coincide)
  const [code, spec] = arg.split('='), [id, hArg, u0Arg, u1Arg] = spec.split(':');
  const ch = chunks.find((c) => c.id === id);
  if (!ch) { console.log(code, 'no encuentro el tramo', id); continue; }
  const Ht = +(hArg || 9);                                   // alto a cubrir (m)
  const dir = [ch.c[0] - ch.a[0], ch.c[1] - ch.a[1]], L0 = Math.hypot(...dir), t = [dir[0] / L0, dir[1] / L0];
  const u0 = u0Arg !== undefined ? +u0Arg : -MARGIN, u1 = u1Arg !== undefined ? +u1Arg : L0 + MARGIN;
  const A = [ch.a[0] + t[0] * u0, ch.a[1] + t[1] * u0], C = [ch.a[0] + t[0] * u1, ch.a[1] + t[1] * u1], LL = u1 - u0, L = LL;
  const mid = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2];
  // panoramas enfrente: delante de la fachada, poco corridos de costado; puntaje = lo más
  // de frente posible a una distancia que permita ver el alto entero
  const cands = Object.values(panos).map((p) => {
    const v = [p.x - mid[0], p.y - mid[1]], d = v[0] * ch.out[0] + v[1] * ch.out[1], lat = v[0] * t[0] + v[1] * t[1];
    return { p, d, lat };
  }).filter((c) => c.d > 6 && c.d < 30 && Math.abs(c.lat) < L / 2 + 4)
    .map((c) => ({ ...c, score: Math.abs(c.lat) * 1.5 + Math.abs(c.d - Math.max(12, Ht * 1.3)) + (c.p.date < '2022' ? 6 : 0) }))
    .sort((a, b) => a.score - b.score);
  if (!cands.length) { console.log(code, 'sin panorama enfrente'); continue; }
  const pick = cands[0], p = pick.p;
  const camBase = { x: p.x, y: p.y, h: SV.camHeight };
  // ángulos que hay que cubrir
  const hdg = bearing(mid[0] - p.x, mid[1] - p.y);
  const horiz = [A, C].map((q) => { const b = bearing(q[0] - p.x, q[1] - p.y); return ((b - hdg + 540) % 360) - 180; });
  const hfov = (Math.max(...horiz.map(Math.abs)) * 2) * 1.12;
  const dist = Math.hypot(mid[0] - p.x, mid[1] - p.y);
  const vTop = deg(Math.atan2(Ht - SV.camHeight, dist)), vBot = deg(Math.atan2(-SV.camHeight, dist));
  // una toma si alcanza con fov <= 90; si no, dos (abajo y arriba) con el mismo fov horizontal
  const shots = [];
  const fovH = Math.min(100, Math.max(35, hfov));
  if (vTop - vBot <= fovH * 0.95) shots.push({ pitch: (vTop + vBot) / 2, fov: Math.max(fovH, (vTop - vBot) * 1.1) });
  else { const f = Math.min(100, Math.max(fovH, (vTop - vBot) / 1.8)); shots.push({ pitch: vBot + f * 0.42, fov: f }, { pitch: vTop - f * 0.42, fov: f }); }
  console.log(`${code} ${id} (${ch.street}) ancho ${L.toFixed(1)} m, alto ${Ht} m · panorama ${p.id} ${p.date} a ${pick.d.toFixed(1)} m de frente, ${pick.lat.toFixed(1)} m de costado · ${shots.length} toma(s): ${shots.map((s) => `pitch ${s.pitch.toFixed(0)} fov ${s.fov.toFixed(0)}`).join(', ')}`);
  if (!GO) continue;
  const imgs = [];
  for (const [k, s] of shots.entries()) {
    const cam = { ...camBase, heading: +hdg.toFixed(1), pitch: +s.pitch.toFixed(1), fov: +s.fov.toFixed(1) };
    const file = `${SV_DIR}/raw_full/${code}_${p.id}_${cam.heading}_${cam.pitch}_${cam.fov}.jpg`; // (si cambia el encuadre, baja otra)
    if (!existsSync(file)) {
      const url = `https://maps.googleapis.com/maps/api/streetview?size=${SIZE}x${SIZE}&pano=${p.id}&heading=${cam.heading}&pitch=${cam.pitch}&fov=${cam.fov}&return_error_code=true&key=${key}`;
      const res = await fetch(url);
      if (!res.ok) { console.log('  error', res.status); continue; }
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    imgs.push({ cam, img: jpeg.decode(readFileSync(file), { useTArray: true }) });
  }
  // enderezar: rectángulo de LL x Ht metros sobre el plano de la fachada
  const W = Math.round(LL * PXM), H = Math.round(Ht * PXM), out = Buffer.alloc(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const h = Ht * (1 - (j + 0.5) / H), s = (i + 0.5) / W, x = A[0] + (C[0] - A[0]) * s, y = A[1] + (C[1] - A[1]) * s;
    const o = (j * W + i) * 4; out[o] = out[o + 1] = out[o + 2] = 128; out[o + 3] = 255;
    let best = null;
    for (const im of imgs) { const q = project(im.cam, x, h, y); if (q && q[0] >= 0 && q[0] <= 1 && q[1] >= 0 && q[1] <= 1) { const e = Math.abs(q[1] - 0.5); if (!best || e < best.e) best = { im, q, e }; } }
    if (!best) continue;
    const { img } = best.im, X = best.q[0] * img.width - 0.5, Y = best.q[1] * img.height - 0.5, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    const px = (xx, yy) => (Math.min(img.height - 1, Math.max(0, yy)) * img.width + Math.min(img.width - 1, Math.max(0, xx))) * 4, d = img.data;
    const i00 = px(x0, y0), i10 = px(x0 + 1, y0), i01 = px(x0, y0 + 1), i11 = px(x0 + 1, y0 + 1);
    for (let c = 0; c < 3; c++) out[o + c] = (d[i00 + c] * (1 - fx) + d[i10 + c] * fx) * (1 - fy) + (d[i01 + c] * (1 - fx) + d[i11 + c] * fx) * fy;
  }
  writeFileSync(`${SV_DIR}/full/${code}.jpg`, jpeg.encode({ data: out, width: W, height: H }, 90).data);
  writeFileSync(`${SV_DIR}/full/${code}.json`, JSON.stringify({ code, chunk: id, street: ch.street, widthM: +L.toFixed(2), fromM: u0, toM: u1, heightM: Ht, pxPerM: PXM, pano: p.id, date: p.date, shots: imgs.map((s) => s.cam) }, null, 1));
  console.log(`  -> ${SV_DIR}/full/${code}.jpg ${W}x${H}`);
}
