// Elección automática de capturas: para cada tramo sin revisar elige la que se
// ve más de frente y más limpia. Si ninguna alcanza el mínimo, queda "ninguna"
// (fachada generada). Lo que elegiste a mano en review.html NO se toca.
// Uso: node tools/sv-auto.mjs [--max=1.6]   (se puede volver a correr: recalcula las automáticas,
//      respeta las que elegiste o cambiaste a mano)
// Salida: streetview/selection.json (+ streetview/auto.json con puntajes, para la página de revisión)
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV_DIR } from './sv-common.mjs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const MAX = +arg('max', 1.8);         // puntaje máximo aceptado (más bajo = más exigente)

const review = JSON.parse(readFileSync(`${SV_DIR}/review.json`, 'utf8'));
const cands = new Map(JSON.parse(readFileSync(`${SV_DIR}/candidates.json`, 'utf8')).chunks.map((c) => [c.id, c]));
const selPath = `${SV_DIR}/selection.json`, autoPath = `${SV_DIR}/auto.json`;
const sel = existsSync(selPath) ? JSON.parse(readFileSync(selPath, 'utf8')) : {};
const prevAuto = existsSync(autoPath) ? JSON.parse(readFileSync(autoPath, 'utf8')) : {};

const isSky = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return (b > r * 1.15 && b >= g && b > 110) || (lum > 228 && (mx - mn) / mx < 0.08);
};
const isGreen = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return g > r * 1.05 && g >= b * 0.98 && mx > 30 && (mx - mn) / mx > 0.12;
};
// Analiza el recorte: cielo arriba (se recorta), vegetación y cielo que queda
function pixelStats(file) {
  const img = jpeg.decode(readFileSync(`${SV_DIR}/rect/${file}`), { useTArray: true });
  const { width: W, height: H, data: d } = img;
  // fila de cielo: mayoría de píxeles claros/azulados y casi sin bordes (los cables son finitos)
  const lumAt = (k) => 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2];
  const rowSky = (y) => {
    let s = 0, n = 0, edge = 0;
    for (let x = 0; x < W - 2; x += 2) {
      const k = (y * W + x) * 4, r = d[k], g = d[k + 1], b = d[k + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = lumAt(k);
      n++;
      if (isSky(r, g, b) || (lum > 185 && (mx - mn) / mx < 0.13)) s++;
      edge += Math.abs(lum - lumAt(k + 8));
    }
    return s / n > 0.55 && edge / n < 7;
  };
  // filas de cielo contiguas desde arriba (con tolerancia por cables/postes)
  let top = 0, misses = 0;
  for (let y = 0; y < H; y++) {
    if (rowSky(y)) { top = y + 1; misses = 0; } else if (++misses > 8) break;
  }
  let green = 0, sky = 0, n = 0;
  for (let y = top; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const k = (y * W + x) * 4, r = d[k], g = d[k + 1], b = d[k + 2];
    n++;
    if (isGreen(r, g, b)) green++;
    else if (isSky(r, g, b)) sky++;
  }
  return { cropTop: top, H, green: n ? green / n : 1, sky: n ? sky / n : 1 };
}

const auto = {};
let picked = 0, none = 0, kept = 0;
for (const e of review) {
  // es manual si lo elegiste en review.html (no existe en la pasada automática anterior o lo cambiaste)
  const manual = e.id in sel && (!(e.id in prevAuto) || prevAuto[e.id].pick !== sel[e.id]);
  const ch = cands.get(e.id);
  const mid = [(e.a[0] + e.c[0]) / 2, (e.a[1] + e.c[1]) / 2];
  let best = null;
  const scores = [];
  for (const c of e.cands) {
    const cd = ch.cands[c.n];
    // ángulo entre la línea de visión y la normal de la fachada (0° = de frente)
    const v = [cd.cam.x - mid[0], cd.cam.y - mid[1]], L = Math.hypot(...v);
    const ang = (Math.acos(Math.max(-1, Math.min(1, (v[0] * e.out[0] + v[1] * e.out[1]) / L))) * 180) / Math.PI;
    const px = pixelStats(c.rect);
    const trimmed = px.cropTop / px.H;                // parte de arriba que era cielo
    const hLeft = c.hVis * (1 - trimmed);             // metros de foto que quedan
    const heightCover = hLeft / Math.min(e.H, 12);
    const score =
      ang / 30 +                              // de frente
      (1 - c.coverage) * 3 +                  // parte fuera de la imagen
      Math.max(0, 1 - heightCover) * 0.6 +    // no llega a cubrir la altura
      px.green * 5 +                          // árboles tapando
      px.sky * 3 +                            // cielo que quedó (ojo: paredes blancas confunden)
      (hLeft < 2.6 ? 5 : 0) +                 // quedó muy poca foto
      (c.date < '2020' ? 0.5 : 0);            // captura vieja
    const s = { rect: c.rect, score: Math.round(score * 100) / 100, ang: Math.round(ang), green: Math.round(px.green * 100), sky: Math.round(px.sky * 100), cropTop: px.cropTop, hVis: Math.round(hLeft * 100) / 100 };
    scores.push(s);
    if (!best || s.score < best.score) best = s;
  }
  const crop = Object.fromEntries(scores.map((s) => [s.rect, { cropTop: s.cropTop, hVis: s.hVis }]));
  if (manual) { auto[e.id] = { manual: true, scores, crop }; kept++; continue; } // nunca pisar lo manual
  const ok = best && best.score <= MAX;
  sel[e.id] = ok ? best.rect : null;
  auto[e.id] = { pick: ok ? best.rect : null, scores, crop };
  ok ? picked++ : none++;
}
writeFileSync(selPath, JSON.stringify(sel, null, 1));
writeFileSync(autoPath, JSON.stringify(auto));
console.log(`automático: ${picked} con foto, ${none} generadas (puntaje > ${MAX}); ${kept} elegidas a mano sin tocar`);
const all = Object.values(auto).map((a) => Math.min(...a.scores.map((s) => s.score))).filter(isFinite).sort((a, b) => a - b);
const q = (p) => all[Math.floor(p * (all.length - 1))];
console.log('distribución del mejor puntaje: p10', q(0.1), 'p25', q(0.25), 'p50', q(0.5), 'p75', q(0.75), 'p90', q(0.9));
