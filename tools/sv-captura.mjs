// Captura de Street View MEJORADA de una fachada, para entender bien el edificio:
//  - con contexto: el tramo del mapa + CTX m de cada lado y el alto real del edificio + 3 m
//    (el lote de OSM suele estar corrido: así se ve dónde termina de verdad y qué es del vecino)
//  - alto automático: el del edificio en el mapa (H del tramo) si no se pasa uno
//  - más resolución: varias tomas cerradas (fov ~45°) en grilla, unidas al enderezar
//  - hasta 3 panoramas cercanos (de frente y corridos a cada lado): una imagen por cada uno
//    (vista1 = la más de frente); con --mediana también la mediana de las tres
//  - guia.jpg: la mejor vista con las líneas del lote del mapa (magenta), el alto del mapa (celeste)
//    y marcas cada 1 m abajo
//  - postal.jpg: una toma sin enderezar desde un costado (3/4), para ver volúmenes y balcones
// Uso: node tools/sv-captura.mjs <código>=<tramo>[:alto_m] ... [--go]
//   o  node tools/sv-captura.mjs T2 T9 --go     (toma el tramo de streetview/full/<código>.json)
//   Sin --go sólo muestra qué bajaría (no usa la API). Salida: streetview/captura/<código>/
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV, SV_DIR, project, apiKey, bearing } from './sv-common.mjs';

const GO = process.argv.includes('--go');
// --rapido: una sola vista enderezada (+ postal), para relevar muchos frentes con pocos pedidos
const PXM = 56, CTX = 4, SKY = 3, SIZE = 640, FOV = 45, MAXSHOTS = 9, NPANOS = process.argv.includes('--rapido') ? 1 : 3;
const { chunks } = JSON.parse(readFileSync(`${SV_DIR}/candidates.json`, 'utf8'));
const { panos } = JSON.parse(readFileSync(`${SV_DIR}/panos.json`, 'utf8'));
const RAW = `${SV_DIR}/raw_captura`; mkdirSync(RAW, { recursive: true });
const key = GO ? apiKey() : '';
const deg = (r) => (r * 180) / Math.PI;
const wrap = (a) => ((a + 540) % 360) - 180;
let requests = 0, downloaded = 0;

async function shot(p, heading, pitch, fov) {
  const cam = { x: p.x, y: p.y, h: SV.camHeight, heading: +heading.toFixed(1), pitch: +pitch.toFixed(1), fov: +fov.toFixed(1) };
  const file = `${RAW}/${p.id}_${cam.heading}_${cam.pitch}_${cam.fov}.jpg`;
  requests++;
  if (!GO) return { cam, img: null };
  if (!existsSync(file)) {
    const url = `https://maps.googleapis.com/maps/api/streetview?size=${SIZE}x${SIZE}&pano=${p.id}&heading=${cam.heading}&pitch=${cam.pitch}&fov=${cam.fov}&return_error_code=true&key=${key}`;
    const res = await fetch(url);
    if (!res.ok) { console.log('  error', res.status); return null; }
    writeFileSync(file, Buffer.from(await res.arrayBuffer())); downloaded++;
  }
  return { cam, img: jpeg.decode(readFileSync(file), { useTArray: true }) };
}

// grilla de tomas que cubre los ángulos del rectángulo A-C x 0..Ht visto desde p
function plan(p, A, C, Ht) {
  const mid = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2], hdg = bearing(mid[0] - p.x, mid[1] - p.y);
  const hs = [A, C].map((q) => wrap(bearing(q[0] - p.x, q[1] - p.y) - hdg));
  const h0 = Math.min(...hs), h1 = Math.max(...hs);
  const dist = Math.min(...[A, mid, C].map((q) => Math.hypot(q[0] - p.x, q[1] - p.y)));
  const v1 = deg(Math.atan2(Ht - SV.camHeight, dist)), v0 = deg(Math.atan2(-SV.camHeight, Math.hypot(mid[0] - p.x, mid[1] - p.y)));
  let F = FOV, nH, nV;
  for (;;) { nH = Math.ceil((h1 - h0) / (F * 0.82)); nV = Math.ceil((v1 - v0) / (F * 0.82)); if (nH * nV <= MAXSHOTS || F >= 90) break; F += 5; }
  const shots = [];
  for (let i = 0; i < nH; i++) for (let j = 0; j < nV; j++) {
    const hc = nH === 1 ? (h0 + h1) / 2 : h0 + F * 0.41 + i * ((h1 - h0 - F * 0.82) / (nH - 1));
    const vc = nV === 1 ? (v0 + v1) / 2 : v0 + F * 0.41 + j * ((v1 - v0 - F * 0.82) / (nV - 1));
    shots.push({ heading: (hdg + hc + 360) % 360, pitch: Math.max(-30, Math.min(60, vc)), fov: F });
  }
  return shots;
}

// enderezar sobre el plano de la fachada: W x H px, rect A-C, 0..Ht m
function rectify(imgs, A, C, Ht) {
  const LL = Math.hypot(C[0] - A[0], C[1] - A[1]);
  const W = Math.round(LL * PXM), H = Math.round(Ht * PXM), out = new Uint8Array(W * H * 4), ok = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const h = Ht * (1 - (j + 0.5) / H), s = (i + 0.5) / W, x = A[0] + (C[0] - A[0]) * s, y = A[1] + (C[1] - A[1]) * s;
    const o = (j * W + i) * 4; out[o] = out[o + 1] = out[o + 2] = 128; out[o + 3] = 255;
    let best = null;
    for (const im of imgs) {
      const q = project(im.cam, x, h, y);
      if (q && q[0] >= 0 && q[0] <= 1 && q[1] >= 0 && q[1] <= 1) { const e = Math.max(Math.abs(q[0] - 0.5), Math.abs(q[1] - 0.5)); if (!best || e < best.e) best = { im, q, e }; }
    }
    if (!best) continue;
    ok[j * W + i] = 1;
    const { img } = best.im, X = best.q[0] * img.width - 0.5, Y = best.q[1] * img.height - 0.5, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    const px = (xx, yy) => (Math.min(img.height - 1, Math.max(0, yy)) * img.width + Math.min(img.width - 1, Math.max(0, xx))) * 4, d = img.data;
    const i00 = px(x0, y0), i10 = px(x0 + 1, y0), i01 = px(x0, y0 + 1), i11 = px(x0 + 1, y0 + 1);
    for (let c = 0; c < 3; c++) out[o + c] = (d[i00 + c] * (1 - fx) + d[i10 + c] * fx) * (1 - fy) + (d[i01 + c] * (1 - fx) + d[i11 + c] * fx) * fy;
  }
  return { data: out, ok, width: W, height: H };
}

function median(views) {
  const { width: W, height: H } = views[0], out = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    const vs = views.filter((v) => v.ok[k]);
    for (let c = 0; c < 3; c++) {
      const a = vs.map((v) => v.data[k * 4 + c]).sort((x, y) => x - y);
      out[k * 4 + c] = a.length ? a[(a.length - 1) >> 1] + (a.length % 2 ? 0 : (a[a.length >> 1] - a[(a.length - 1) >> 1]) / 2) : 128;
    }
    out[k * 4 + 3] = 255;
  }
  return { data: out, width: W, height: H };
}

function guides(view, lot0, lot1, mapH, Ht) {
  const { width: W, height: H } = view, d = new Uint8Array(view.data);
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; };
  for (const u of [lot0, lot1]) { const x = Math.round(u * PXM); for (let y = 0; y < H; y++) if ((y >> 3) % 2 === 0) for (let t = -1; t <= 1; t++) put(x + t, y, [255, 0, 255]); }
  const yH = Math.round((Ht - mapH) * PXM); for (let x = 0; x < W; x++) if ((x >> 3) % 2 === 0) { put(x, yH, [0, 220, 255]); put(x, yH + 1, [0, 220, 255]); }
  for (let m = 0; m * PXM < W; m++) { const x = Math.round(m * PXM); const L = m % 5 === 0 ? 26 : 12; for (let y = H - L; y < H; y++) { put(x, y, [255, 255, 0]); put(x + 1, y, [255, 255, 0]); } }
  return { data: d, width: W, height: H };
}

const save = (f, v) => writeFileSync(f, jpeg.encode({ data: v.data, width: v.width, height: v.height }, 92).data);

// argumentos sueltos o --lista=archivo.txt (uno por línea)
const lista = process.argv.find((a) => a.startsWith('--lista='));
const args = [...process.argv.slice(2).filter((a) => !a.startsWith('--')),
  ...(lista ? readFileSync(lista.slice(8), 'utf8').split(/\r?\n/).map((s) => s.split('#')[0].trim()).filter((s) => s && !s.startsWith('#')) : [])];
for (const arg of args) {
  let code, id, hArg, ch;
  if (arg.includes('=@')) {
    // frente suelto: <código>=@ax,ay,cx,cy,ox,oy,alto  (puntas en m del mapa, out = hacia la calle)
    code = arg.split('=@')[0]; const v = arg.split('=@')[1].split(',').map(Number);
    ch = { id: code, street: '', a: [v[0], v[1]], c: [v[2], v[3]], out: [v[4], v[5]], H: v[6] }; id = code;
  } else if (arg.includes('=')) { [code] = arg.split('='); [id, hArg] = arg.split('=')[1].split(':'); }
  else { code = arg; const f = `${SV_DIR}/full/${code}.json`; if (!existsSync(f)) { console.log(code, 'sin', f); continue; } id = JSON.parse(readFileSync(f, 'utf8')).chunk; }
  ch = ch || chunks.find((c) => c.id === id);
  if (!ch) { console.log(code, 'no encuentro el tramo', id); continue; }
  // el alto del mapa muchas veces es bajo: margen arriba de 3 m o 40 % del alto (lo que sea más)
  const mapH = +(hArg || ch.H || 9), Ht = hArg ? mapH + SKY : mapH + Math.max(SKY, mapH * 0.4);
  const dir = [ch.c[0] - ch.a[0], ch.c[1] - ch.a[1]], L0 = Math.hypot(...dir), t = [dir[0] / L0, dir[1] / L0];
  const A = [ch.a[0] - t[0] * CTX, ch.a[1] - t[1] * CTX], C = [ch.c[0] + t[0] * CTX, ch.c[1] + t[1] * CTX];
  const mid = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2], L = L0 + 2 * CTX;
  const all = Object.values(panos).map((p) => {
    const v = [p.x - mid[0], p.y - mid[1]], d = v[0] * ch.out[0] + v[1] * ch.out[1], lat = v[0] * t[0] + v[1] * t[1];
    return { p, d, lat, score: Math.abs(lat) * 1.5 + Math.abs(d - Math.max(12, Ht * 1.1)) + (p.date < '2022' ? 6 : 0) };
  }).filter((c) => c.d > 6 && c.d < 35);
  // vistas enderezadas: sólo panoramas cercanos (los lejanos salen borrosos y tapados)
  const front = all.filter((c) => Math.abs(c.lat) < L / 2 + 6 && c.d < 20).sort((a, b) => a.score - b.score);
  if (!front.length) { console.log(code, 'sin panorama enfrente'); continue; }
  const picks = [front[0]];
  for (const c of front) { if (picks.length >= NPANOS) break; if (picks.every((q) => Math.abs(q.lat - c.lat) > 4 && q.p.id !== c.p.id)) picks.push(c); }
  const oblique = all.filter((c) => Math.abs(c.lat) > 7 && Math.abs(c.lat) < 25).sort((a, b) => Math.abs(Math.abs(a.lat) - 12) - Math.abs(Math.abs(b.lat) - 12))[0];
  console.log(`${code} ${id} (${ch.street}) lote ${L0.toFixed(1)} m (+${CTX} m de cada lado), alto mapa ${mapH} m · ${picks.length} panorama(s): ${picks.map((c) => `${c.p.date} a ${c.d.toFixed(0)} m, corrido ${c.lat.toFixed(0)} m`).join(' | ')}${oblique ? ` · postal desde ${oblique.lat.toFixed(0)} m al costado` : ''}`);
  const views = [];
  const dirOut = `${SV_DIR}/captura/${code}`; if (GO) mkdirSync(dirOut, { recursive: true });
  for (const [k, c] of picks.entries()) {
    const sh = plan(c.p, A, C, Ht);
    console.log(`  vista ${k + 1}: ${sh.length} tomas de fov ${sh[0].fov}°`);
    const imgs = [];
    for (const s of sh) { const r = await shot(c.p, s.heading, s.pitch, s.fov); if (r) imgs.push(r); }
    if (!GO) continue;
    const v = rectify(imgs, A, C, Ht); views.push(v); save(`${dirOut}/vista${k + 1}.jpg`, v);
  }
  if (oblique) {
    const hdg = bearing(mid[0] - oblique.p.x, mid[1] - oblique.p.y), dist = Math.hypot(mid[0] - oblique.p.x, mid[1] - oblique.p.y);
    const vt = deg(Math.atan2(Ht - SV.camHeight, dist)), vb = deg(Math.atan2(-SV.camHeight, dist));
    const hs = [A, C].map((q) => Math.abs(wrap(bearing(q[0] - oblique.p.x, q[1] - oblique.p.y) - hdg)));
    const fov = Math.min(100, Math.max(50, Math.max(...hs) * 2.2, (vt - vb) * 1.15));
    const r = await shot(oblique.p, hdg, (vt + vb) / 2, fov);
    if (GO && r) writeFileSync(`${dirOut}/postal.jpg`, readFileSync(`${RAW}/${oblique.p.id}_${r.cam.heading}_${r.cam.pitch}_${r.cam.fov}.jpg`));
  }
  if (!GO) continue;
  save(`${dirOut}/guia.jpg`, guides(views[0], CTX, CTX + L0, mapH, Ht));
  // mediana de las vistas: borra autos/gente de una sola, pero deja fantasmas en lo que sobresale
  // (toldos, balcones, árboles) por la diferencia de punto de vista: sólo si se pide con --mediana
  if (views.length >= 3 && process.argv.includes('--mediana')) save(`${dirOut}/mediana.jpg`, median(views));
  writeFileSync(`${dirOut}/info.json`, JSON.stringify({ code, chunk: id, street: ch.street, lotM: +L0.toFixed(2), contextM: CTX, mapHeightM: mapH, heightM: Ht, pxPerM: PXM,
    lot: { fromPx: Math.round(CTX * PXM), toPx: Math.round((CTX + L0) * PXM) }, panos: picks.map((c) => ({ id: c.p.id, date: c.p.date, dist: +c.d.toFixed(1), lat: +c.lat.toFixed(1) })) }, null, 1));
  console.log(`  -> ${dirOut}/ (${views[0].width}x${views[0].height})`);
}
console.log(`pedidos a la API: ${requests}${GO ? ` (bajados nuevos: ${downloaded}, el resto ya estaba guardado)` : ' (sin --go no se baja nada)'}`);
