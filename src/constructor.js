// Constructor de Tandil (constructor.html): la ciudad como grilla de manzanas cuadradas (cada celda = una manzana
// con su calle, 116,8 m en el juego). Las piezas (pedazos de Tandil real pasados a la grilla) se arrastran y quedan
// imantadas a las celdas; las manzanas de debajo desaparecen y las que quedan cortadas por el borde de la pieza o por
// una avenida se recortan (triangulitos). Las calles y avenidas se dibujan de esquina a esquina.
// Unidades: celdas. x a lo largo de Pinto, y a lo largo de Chacabuco (arriba). La celda (0,0) es la de la plaza.
const cv = document.getElementById('cv'), ctx = cv.getContext('2d'), info = document.getElementById('info');
const KEY = 'tandil-constructor-v1', DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
let PASO = 116.8;                                   // m por celda
const W_CALLE = 10, TIPOS = { avenida: { w: 22, c: '#ecebe7' }, calle: { w: 10, c: '#ecebe7' } };   // calles dibujadas: blanco grisáceo
// colores: grilla vacía gris (líneas gris oscuro); manzana de ciudad beige; plaza / parque verde
const COL = { base: '#3d3b38', vacia: '#8f8c87', vereda: '#e1ddd5', manzana: '#f0e3c6', plaza: '#79a456', campo: '#b9a95e', sierra: '#8b7d66', borde: '#b9b6af' };
// zonas de las manzanas (qué tipo de edificios lleva cada una): centro denso, barrio de casas bajas, afueras sueltas
const ZONAS = { centro: { c: '#dfae7c', n: 'Centro (2–6 pisos)' }, barrio: { c: '#f0e3c6', n: 'Barrio (casas bajas)' }, afueras: { c: '#d3dda8', n: 'Afueras (casas sueltas, verde)' } };
const zonaOf = (k) => S.zonas?.[k] || 'barrio';
const AREA = { x0: -18, x1: 16, y0: -22, y1: 17 };   // zona de la grilla (celdas)
const RUN = 8.2;

let defs = [], imgs = {}, S = null, undoStack = [], tool = 'mover', sel = null, draft = null;
let view = { cx: -1, cy: -6, z: 30 }, dpr = 1;

const fresh = () => ({ version: 1, pieces: Object.fromEntries(defs.map((d) => [d.id, { x: d.celda[0], y: d.celda[1] }])), order: defs.map((d) => d.id), roads: [], plazas: [], manzanas: [], campos: [], sierras: [], cerradas: [] });
// calles de las piezas (la vuelta al lago y sus conexiones): se dibujan como avenidas y se mueven con la pieza
const pieceRoads = () => defs.flatMap((d) => (d.caminos || []).map((run) => ({ type: 'avenida', fija: true, pts: run.map(([a, b]) => [a + S.pieces[d.id].x, b + S.pieces[d.id].y]) })));
const allRoads = () => [...pieceRoads(), ...S.roads];
// puntos por donde pasa la calle: una recta usa sus puntos; una curva pasa suave por sus puntos de control
function ptsOf(r) {
  if (!r.curve || r.pts.length < 3) return r.pts;
  const P = r.pts, out = [];
  for (let k = 0; k + 1 < P.length; k++) {
    const p0 = P[Math.max(0, k - 1)], p1 = P[k], p2 = P[k + 1], p3 = P[Math.min(P.length - 1, k + 2)];
    for (let t = 0; t < 1; t += 1 / 10) {
      const t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(P[P.length - 1]); return out;
}
// tipos de celda que se pintan: qué lista del diseño guarda cada uno
const CELDAS = { manzana: 'manzanas', plaza: 'plazas', campo: 'campos', sierra: 'sierras' };
// piezas en orden de dibujo: la última que se movió queda arriba (tapa a las de abajo donde se pisan)
const ordered = () => (S.order || defs.map((d) => d.id)).map(def).filter(Boolean);

// ---------------------------------------------------------------- geometría
const sc = (x, y) => [(x - view.cx) * view.z + cv.width / dpr / 2, cv.height / dpr / 2 - (y - view.cy) * view.z];
const wd = (sx, sy) => [(sx - cv.width / dpr / 2) / view.z + view.cx, (cv.height / dpr / 2 - sy) / view.z + view.cy];
const def = (id) => defs.find((d) => d.id === id);
const outline = (id) => { const d = def(id), p = S.pieces[id]; return d.contorno.map(([a, b]) => [a + p.x, b + p.y]); };
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
const polyDist = (x, y, pts) => Math.min(...pts.map((p, i) => segDist(x, y, p, pts[(i + 1) % pts.length])));
// celdas que ocupa una pieza (centro de la celda adentro del contorno)
function cellsOf(id) {
  const d = def(id), p = S.pieces[id], o = outline(id), out = [];
  for (let i = 0; i < d.ancho; i++) for (let j = 0; j < d.alto; j++) if (inPoly(p.x + i + 0.5, p.y + j + 0.5, o)) out.push(`${p.x + i},${p.y + j}`);
  return out;
}
// manzana (i, j): qué parte queda libre (muestras) — para sacar las que quedan casi tapadas
const HALF = () => W_CALLE / 2 / PASO;
function blockFree(i, j, outs) {
  const m = HALF(); let free = 0, n = 0;
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    const x = i + m + ((a + 0.5) / 6) * (1 - 2 * m), y = j + m + ((b + 0.5) / 6) * (1 - 2 * m); n++;
    let cut = false;
    for (const o of outs) if (inPoly(x, y, o) || polyDist(x, y, o) < m) { cut = true; break; }
    if (!cut) for (const r of allRoads()) {
      const hw = (TIPOS[r.type]?.w ?? 10) / 2 / PASO + m;
      const q = ptsOf(r); for (let k = 0; k + 1 < q.length; k++) if (segDist(x, y, q[k], q[k + 1]) < hw) { cut = true; break; }
      if (cut) break;
    }
    if (!cut) free++;
  }
  return free / n;
}

// ---------------------------------------------------------------- dibujo
const layer = document.createElement('canvas'), lx = layer.getContext('2d');
function draw() {
  if (!S) return;
  const W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#7e8a5e'; ctx.fillRect(0, 0, W, H);                 // campo
  // zona de la grilla: asfalto (todas las calles) y encima las manzanas
  const [ax, ay] = sc(AREA.x0, AREA.y1), [bx, by] = sc(AREA.x1, AREA.y0);
  ctx.fillStyle = COL.base; ctx.fillRect(ax, ay, bx - ax, by - ay);   // líneas de la grilla
  const outs = defs.map((d) => outline(d.id));
  // manzanas en una capa aparte: se dibujan todas y después se recortan piezas y calles nuevas
  if (layer.width !== cv.width || layer.height !== cv.height) { layer.width = cv.width; layer.height = cv.height; }
  lx.setTransform(dpr, 0, 0, dpr, 0, 0); lx.clearRect(0, 0, W, H);
  const m = HALF(), plazas = new Set(S.plazas), mzs = new Set(S.manzanas), campos = new Set(S.campos), sierras = new Set(S.sierras);
  const [vx0, vy1] = wd(0, 0), [vx1, vy0] = wd(W, H);
  for (let i = Math.max(AREA.x0, Math.floor(vx0)); i < Math.min(AREA.x1, Math.ceil(vx1)); i++)
    for (let j = Math.max(AREA.y0, Math.floor(vy0)); j < Math.min(AREA.y1, Math.ceil(vy1)); j++) {
      const near = outs.some((o) => o.some(([x, y]) => Math.abs(x - i - 0.5) < 8 && Math.abs(y - j - 0.5) < 15));
      if (near || allRoads().length) { const f = blockFree(i, j, outs); if (f < 0.22) continue; }
      // la calle se dibuja con un mínimo de pantalla para que siempre se lea; vereda gris y manzana clara y lisa
      const mv = Math.max(m, 2.5 / view.z), [x0, y0] = sc(i + mv, j + 1 - mv), [x1, y1] = sc(i + 1 - mv, j + mv);
      const k = `${i},${j}`, kind = plazas.has(k) ? 'plaza' : mzs.has(k) ? 'manzana' : campos.has(k) ? 'campo' : sierras.has(k) ? 'sierra' : 'vacia', vw = Math.max(1, (2.5 / PASO) * view.z);
      if (kind === 'campo') { // campo: surcos de cultivo (dirección según la celda)
        lx.fillStyle = (i * 7 + j * 3) % 3 === 0 ? '#c7b46a' : (i + j) % 2 ? '#a7b45c' : '#b9a95e'; lx.fillRect(x0, y0, x1 - x0, y1 - y0);
        lx.fillStyle = 'rgba(80,70,30,0.22)'; const n = 7;
        for (let s = 1; s < n; s++) { if ((i + j) % 2) lx.fillRect(x0 + ((x1 - x0) * s) / n, y0, 1.2, y1 - y0); else lx.fillRect(x0, y0 + ((y1 - y0) * s) / n, x1 - x0, 1.2); }
        continue;
      }
      if (kind === 'sierra') { // sierra: roca y pasto seco
        lx.fillStyle = '#8b7d66'; lx.fillRect(x0, y0, x1 - x0, y1 - y0);
        lx.fillStyle = 'rgba(60,50,40,0.35)'; for (let s = 0; s < 5; s++) { const h = ((i * 13 + j * 7 + s * 5) % 10) / 10, g = ((i * 5 + j * 11 + s * 3) % 10) / 10; lx.fillRect(x0 + h * (x1 - x0) * 0.8, y0 + g * (y1 - y0) * 0.8, (x1 - x0) * 0.2, (y1 - y0) * 0.12); }
        continue;
      }
      if (kind === 'vacia') { lx.fillStyle = COL.vacia; lx.fillRect(x0, y0, x1 - x0, y1 - y0); continue; }
      lx.fillStyle = COL.vereda; lx.fillRect(x0, y0, x1 - x0, y1 - y0);   // vereda: gris muy clarito
      lx.fillStyle = kind === 'manzana' ? ZONAS[zonaOf(k)].c : COL[kind]; lx.fillRect(x0 + vw, y0 + vw, x1 - x0 - 2 * vw, y1 - y0 - 2 * vw);
    }
  // tramos de calle sacados: el hueco se rellena con el color de lo que une (y la esquina si el cruce queda cerrado)
  const kindOf = (i, j) => (plazas.has(`${i},${j}`) ? 'plaza' : mzs.has(`${i},${j}`) ? 'manzana' : campos.has(`${i},${j}`) ? 'campo' : sierras.has(`${i},${j}`) ? 'sierra' : 'vacia');
  const mv = Math.max(m, 2.5 / view.z), cer = new Set(S.cerradas);
  for (const k of cer) {
    const [t, a, b] = k.split(','), i = Number(a), j = Number(b);
    const [ka, kb] = t === 'v' ? [kindOf(i - 1, j), kindOf(i, j)] : [kindOf(i, j - 1), kindOf(i, j)];
    lx.fillStyle = COL[ka === kb ? ka : ka === 'vacia' ? kb : ka];
    const r = t === 'v' ? [i - mv - 0.01, j + mv, i + mv + 0.01, j + 1 - mv] : [i + mv, j - mv - 0.01, i + 1 - mv, j + mv + 0.01];
    const [x0, y0] = sc(r[0], r[3]), [x1, y1] = sc(r[2], r[1]); lx.fillRect(x0, y0, x1 - x0, y1 - y0);
    // esquina: si los cuatro tramos que llegan a ese cruce están cerrados, también se tapa
    if (t === 'v' && cer.has(`v,${i},${j + 1}`) && cer.has(`h,${i - 1},${j + 1}`) && cer.has(`h,${i},${j + 1}`)) {
      const [cx0, cy0] = sc(i - mv - 0.01, j + 1 + mv + 0.01), [cx1, cy1] = sc(i + mv + 0.01, j + 1 - mv - 0.01); lx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
    }
  }
  lx.globalCompositeOperation = 'destination-out';
  for (const o of outs) { path(lx, o, true); lx.fill(); lx.lineWidth = W_CALLE * view.z / PASO; lx.stroke(); }
  for (const r of allRoads()) { path(lx, ptsOf(r), false); lx.lineCap = lx.lineJoin = 'round'; lx.lineWidth = ((TIPOS[r.type]?.w ?? 10) + W_CALLE) * view.z / PASO; lx.stroke(); }
  lx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // piezas (la de arriba tapa a la de abajo donde se pisan)
  for (const d of ordered()) {
    const p = S.pieces[d.id], im = imgs[d.id], [x0, y0] = sc(p.x, p.y + d.alto), [x1, y1] = sc(p.x + d.ancho, p.y);
    if (im?.complete) ctx.drawImage(im, x0, y0, x1 - x0, y1 - y0);
    path(ctx, outline(d.id), true); ctx.lineWidth = d.id === sel ? 3 : 1.5; ctx.strokeStyle = d.id === sel ? '#2f5fd0' : 'rgba(30,30,30,0.7)'; ctx.stroke();
  }
  // calles y avenidas nuevas
  for (const r of allRoads()) drawRoad(r, false);
  if (draft) drawRoad(draft, true);
  // nombres
  ctx.font = '600 14px system-ui'; ctx.textAlign = 'center';
  for (const d of defs) {
    const p = S.pieces[d.id], c = d.contorno.reduce((a, q) => [a[0] + q[0] / d.contorno.length, a[1] + q[1] / d.contorno.length], [0, 0]);
    const [x, y] = sc(p.x + c[0], p.y + c[1]);
    ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(d.nombre, x, y); ctx.fillStyle = '#111'; ctx.fillText(d.nombre, x, y);
  }
  // puntos de esquina mientras se dibuja
  if (tool === 'avenida' || tool === 'calle') {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = Math.max(AREA.x0, Math.floor(vx0)); i <= Math.min(AREA.x1, Math.ceil(vx1)); i++)
      for (let j = Math.max(AREA.y0, Math.floor(vy0)); j <= Math.min(AREA.y1, Math.ceil(vy1)); j++) { const [x, y] = sc(i, j); ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
  }
  // escala
  const nice = [100, 200, 500, 1000].find((v) => (v / PASO) * view.z > 70) || 1000;
  ctx.fillStyle = '#111'; ctx.fillRect(W - 20 - (nice / PASO) * view.z, H - 20, (nice / PASO) * view.z, 5);
  ctx.textAlign = 'right'; ctx.font = '12px system-ui'; ctx.fillText(nice >= 1000 ? '1 km' : `${nice} m`, W - 20, H - 26);
  status();
}
function path(c, pts, close) {
  c.beginPath(); pts.forEach((q, i) => { const [a, b] = sc(q[0], q[1]); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (close) c.closePath();
}
function drawRoad(r, isDraft) {
  if (!r.pts.length) return;
  const T = TIPOS[r.type] || TIPOS.calle;
  ctx.lineCap = ctx.lineJoin = 'round';
  const lw = Math.max(r.type === 'avenida' ? 6 : 3, (T.w * view.z) / PASO);
  const rp = ptsOf(r);
  if (!isDraft) { path(ctx, rp, false); ctx.strokeStyle = COL.borde; ctx.lineWidth = lw + 2; ctx.stroke(); }
  path(ctx, rp, false); ctx.strokeStyle = isDraft ? 'rgba(47,95,208,0.9)' : T.c; ctx.lineWidth = lw; ctx.stroke();
  if (r.type === 'avenida' && !isDraft) { ctx.setLineDash([8, 8]); ctx.strokeStyle = 'rgba(150,145,135,0.7)'; ctx.lineWidth = 1.5; path(ctx, rp, false); ctx.stroke(); ctx.setLineDash([]); }
  if (r.curve && (tool === 'curva' || isDraft)) for (const q of r.pts) { const [a, b] = sc(...q); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2f5fd0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a, b, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (isDraft) for (const q of r.pts) { const [a, b] = sc(...q); ctx.fillStyle = '#2f5fd0'; ctx.beginPath(); ctx.arc(a, b, 5, 0, Math.PI * 2); ctx.fill(); }
}
function status() {
  const c = S.pieces.centro, p = S.pieces.parque, dc = def('centro'), dp = def('parque');
  let t = `Cada cuadrado es una manzana con su calle (${PASO.toFixed(0)} m). `;
  if (dc && dp) {
    // de la Plaza Independencia (celda 0,0 del centro real = su centro) a la Plaza Moreno y al dique
    const plaza = [c.x - dc.celda[0] + 0.5, c.y - dc.celda[1] + 0.5];
    const mor = [p.x - dp.celda[0] - 1.5, p.y - dp.celda[1] - 3.5], dique = [p.x - dp.celda[0] - 0.5, p.y - dp.celda[1] - 10.5];
    const f = (q) => { const m = Math.hypot(q[0] - plaza[0], q[1] - plaza[1]) * PASO; return `${Math.round(m)} m (${Math.round(m / RUN)} s corriendo)`; };
    t += `Plaza Independencia → Plaza Moreno: ${f(mor)} · → dique: ${f(dique)}.`;
  }
  t += { mover: ' Arrastrá una pieza: se imanta a las manzanas.', avenida: ' Tocá esquinas para trazar la avenida; tocá la última otra vez para terminar.', calle: ' Tocá esquinas para trazar la calle; tocá la última otra vez para terminar.', manzana: ' Tocá o arrastrá sobre los cuadrados para volverlos manzanas de ciudad (sobre una que ya es, la borra). Dos dedos: mover el mapa.', plaza: ' Tocá o arrastrá para volver cuadrados plaza o parque (sobre una que ya es, la borra). Dos dedos: mover el mapa.', campo: ' Tocá o arrastrá para poner campo (cultivos) alrededor de la ciudad.', sierra: ' Tocá o arrastrá para marcar dónde van las sierras (después llevan el relieve real).', zona: ` Pintá manzanas con la zona elegida: ${Object.values(ZONAS).map((z) => z.n).join(' · ')}. "Zonas automáticas" las propone solas.`, curva: ' Tocá puntos por donde pasa la calle (sale curva y suave; se pega a esquinas y a puntas de otras calles). Tocá el último otra vez o Terminar. Para corregir, arrastrá los puntos blancos.', borrar: ' Tocá una calle: se borra de a una cuadra (las dibujadas y también las de la grilla, que unen dos manzanas; tocá otra vez para reponerla).' }[tool];
  info.textContent = t;
}

// ---------------------------------------------------------------- guardar / deshacer
let saveT = 0;
function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* sin almacenamiento */ }
  if (DEV) { clearTimeout(saveT); saveT = setTimeout(() => fetch('/api/constructor', { method: 'POST', body: JSON.stringify(S) }).catch(() => {}), 600); }
  draw();
}
const snapshot = () => { undoStack.push(JSON.stringify(S)); if (undoStack.length > 100) undoStack.shift(); };
function undo() {
  if (draft?.pts.length) { draft.pts.pop(); if (!draft.pts.length) draft = null; syncFinish(); draw(); return; }
  const s = undoStack.pop(); if (s) { S = JSON.parse(s); changed(); }
}
function toast(t) { const m = document.getElementById('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(m._t); m._t = setTimeout(() => (m.style.display = 'none'), 1800); }

// ---------------------------------------------------------------- herramientas
function setTool(t) {
  if (draft) finishDraft();
  tool = t; document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t)); sel = null; syncFinish(); draw();
}
function syncFinish() { document.getElementById('finish').disabled = !draft || draft.pts.length < 2; }
function finishDraft() {
  if (draft && draft.pts.length >= 2) { snapshot(); S.roads.push(draft); }
  draft = null; syncFinish(); changed();
}
function tap(x, y) {
  if (tool === 'avenida' || tool === 'calle') {
    const q = [Math.round(x), Math.round(y)];               // imán: esquina más cercana
    if (!draft) draft = { type: tool, pts: [] };
    const last = draft.pts[draft.pts.length - 1];
    if (last && last[0] === q[0] && last[1] === q[1]) { finishDraft(); return; }
    draft.pts.push(q); syncFinish(); draw(); return;
  }
  if (tool === 'curva') {
    const tol = 14 / view.z; let q = [Math.round(x * 20) / 20, Math.round(y * 20) / 20];
    const nodo = [Math.round(x), Math.round(y)]; if (Math.hypot(nodo[0] - x, nodo[1] - y) < tol) q = nodo;
    for (const r of S.roads) for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) if (Math.hypot(e[0] - x, e[1] - y) < tol) q = [...e];
    if (!draft) draft = { type: document.getElementById('curvaSel').value, curve: true, pts: [] };
    const last = draft.pts[draft.pts.length - 1];
    if (last && Math.hypot(last[0] - q[0], last[1] - q[1]) < tol) { finishDraft(); return; }
    draft.pts.push(q); syncFinish(); draw(); return;
  }
  if (CELDAS[tool] || tool === 'zona') { snapshot(); paintCell(x, y, null); changed(); return; }
  if (tool === 'borrar') {
    // 0) curva: se borra entera
    { const tol = 12 / view.z;
      for (let i = S.roads.length - 1; i >= 0; i--) {
        const r = S.roads[i]; if (!r.curve) continue;
        const q = ptsOf(r), hw = (TIPOS[r.type]?.w ?? 10) / 2 / PASO;
        for (let k = 0; k + 1 < q.length; k++) if (segDist(x, y, q[k], q[k + 1]) < tol + hw) { snapshot(); S.roads.splice(i, 1); changed(); toast('Curva borrada'); return; }
      } }
    // 1) calle o avenida dibujada: se borra sólo el tramo de una cuadra que tocaste (la calle queda partida en dos)
    const tol = 12 / view.z;
    for (let i = S.roads.length - 1; i >= 0; i--) {
      const r = S.roads[i], hw = (TIPOS[r.type]?.w ?? 10) / 2 / PASO;
      if (r.curve) continue;
      for (let k = 0; k + 1 < r.pts.length; k++) {
        const a = r.pts[k], b = r.pts[k + 1];
        if (segDist(x, y, a, b) >= tol + hw) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(1, gcd(Math.abs(dx), Math.abs(dy)));
        const t = Math.max(0, Math.min(0.9999, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const s0 = Math.floor(t * n), P = (q) => [a[0] + (dx * q) / n, a[1] + (dy * q) / n];
        const left = [...r.pts.slice(0, k + 1), P(s0)], right = [P(s0 + 1), ...r.pts.slice(k + 1)];
        const clean = (pts) => pts.filter((q, j) => !j || q[0] !== pts[j - 1][0] || q[1] !== pts[j - 1][1]);
        snapshot(); S.roads.splice(i, 1, ...[left, right].map(clean).filter((pts) => pts.length >= 2).map((pts) => ({ type: r.type, pts })));
        changed(); toast('Tramo borrado'); return;
      }
    }
    // 2) calle de la grilla: se cierra ese tramo (las dos manzanas se unen); tocarlo otra vez lo vuelve a abrir
    const vi = Math.round(x), hj = Math.round(y), dv = Math.abs(x - vi), dh = Math.abs(y - hj);
    const key = dv <= dh ? `v,${vi},${Math.floor(y)}` : `h,${Math.floor(x)},${hj}`;
    if (Math.min(dv, dh) < 0.18) {
      snapshot(); S.cerradas = S.cerradas.includes(key) ? S.cerradas.filter((z) => z !== key) : [...S.cerradas, key];
      changed(); toast(S.cerradas.includes(key) ? 'Tramo de calle sacado' : 'Tramo de calle repuesto'); return;
    }
    toast('Tocá una calle: se borra de a una cuadra');
  }
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// pintar celdas: manzana de ciudad o plaza; si la primera ya era de ese tipo, el trazo borra
function paintCell(x, y, mode) {
  if (tool === 'zona') {   // sólo sobre manzanas de ciudad; si ya tenía esa zona, vuelve a barrio
    const k = `${Math.floor(x)},${Math.floor(y)}`, z = document.getElementById('zonaSel').value;
    if (!S.manzanas.includes(k)) return mode || 'pintar';
    if (mode === null) mode = zonaOf(k) === z && z !== 'barrio' ? 'borrar' : 'pintar';
    S.zonas ||= {}; if (mode === 'pintar' && z !== 'barrio') S.zonas[k] = z; else delete S.zonas[k];
    return mode;
  }
  const k = `${Math.floor(x)},${Math.floor(y)}`, key = CELDAS[tool];
  if (mode === null) mode = S[key].includes(k) ? 'borrar' : 'pintar';
  for (const l of Object.values(CELDAS)) S[l] = S[l].filter((z) => z !== k);
  if (mode === 'pintar') S[key].push(k);
  return mode;
}
const hitPiece = (x, y) => [...ordered()].reverse().find((d) => inPoly(x, y, outline(d.id)))?.id;
function overlaps(id) {
  const mine = new Set(cellsOf(id));
  return defs.some((d) => d.id !== id && cellsOf(d.id).some((k) => mine.has(k)));
}

// ---------------------------------------------------------------- puntero
const ptrs = new Map(); let act = null;
cv.addEventListener('pointerdown', (e) => {
  try { cv.setPointerCapture(e.pointerId); } catch { /* nada */ }
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  ptrs.set(e.pointerId, [sx, sy]);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; act = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: view.z, mid: wd((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; return; }
  const [x, y] = wd(sx, sy);
  act = { kind: 'pan', sx, sy, cx: view.cx, cy: view.cy, moved: false };
  if (tool === 'curva' && !draft) {   // agarrar un punto de control de una curva hecha
    const tol = 14 / view.z;
    for (const r of S.roads) if (r.curve) { const i = r.pts.findIndex((q) => Math.hypot(q[0] - x, q[1] - y) < tol); if (i >= 0) { snapshot(); act = { kind: 'ctrl', r, i, moved: false }; return; } }
  }
  if ((CELDAS[tool] || tool === 'zona') && e.button === 0) { snapshot(); act = { kind: 'paint', mode: paintCell(x, y, null), last: `${Math.floor(x)},${Math.floor(y)}` }; draw(); return; }
  if (tool === 'mover') {
    const id = hitPiece(x, y);
    if (id) { snapshot(); sel = id; S.order = [...ordered().map((d) => d.id).filter((k) => k !== id), id]; const p = S.pieces[id]; act = { kind: 'piece', id, gx: x - p.x, gy: y - p.y, from: { ...p }, sx, sy, moved: false }; draw(); }
  }
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  ptrs.set(e.pointerId, [sx, sy]);
  if (!act) return;
  if (act.kind === 'ctrl') { const [x, y] = wd(sx, sy); act.r.pts[act.i] = [Math.round(x * 20) / 20, Math.round(y * 20) / 20]; act.moved = true; draw(); return; }
  if (act.kind === 'paint') {
    const [x, y] = wd(sx, sy), k = `${Math.floor(x)},${Math.floor(y)}`;
    if (k !== act.last) { act.last = k; paintCell(x, y, act.mode); draw(); }
    return;
  }
  if (act.kind === 'pinch' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    view.z = Math.max(4, Math.min(160, (act.z * d) / act.d));
    const m = wd((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); view.cx += act.mid[0] - m[0]; view.cy += act.mid[1] - m[1]; draw(); return;
  }
  const [x, y] = wd(sx, sy);
  if (act.kind === 'pan') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 6) act.moved = true;
    if (act.moved) { view.cx = act.cx - (sx - act.sx) / view.z; view.cy = act.cy + (sy - act.sy) / view.z; draw(); }
  } else if (act.kind === 'piece') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 4) act.moved = true;
    const p = S.pieces[act.id], nx = Math.round(x - act.gx), ny = Math.round(y - act.gy);   // imán: de a manzanas enteras
    if (nx !== p.x || ny !== p.y) { p.x = nx; p.y = ny; draw(); }
  }
});
function up(e) {
  if (!ptrs.has(e.pointerId)) return;
  const pos = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!act) return;
  if (act.kind === 'pinch') { act = null; return; }
  if (act.kind === 'ctrl') { if (!act.moved) { undoStack.pop(); const [x, y] = wd(pos[0], pos[1]); act = null; tap(x, y); return; } act = null; changed(); return; }
  if (act.kind === 'paint') { act = null; changed(); return; }
  if (act.kind === 'pan' && !act.moved) { const [x, y] = wd(pos[0], pos[1]); if (tool === 'mover') { sel = null; draw(); } else tap(x, y); }
  if (act.kind === 'piece') {
    if (!act.moved) undoStack.pop();
    else if (overlaps(act.id)) toast(`${def(act.id).nombre} queda arriba donde se pisan`);
    changed();
  }
  act = null;
}
cv.addEventListener('contextmenu', (e) => e.preventDefault());   // clic derecho: mover el mapa
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, b = wd(sx, sy);
  view.z = Math.max(4, Math.min(160, view.z * Math.exp(-e.deltaY * 0.0015)));
  const a = wd(sx, sy); view.cx += b[0] - a[0]; view.cy += b[1] - a[1]; draw();
}, { passive: false });
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Enter') finishDraft();
  else if (e.key === 'Escape') { draft = null; syncFinish(); draw(); }
});

// ---------------------------------------------------------------- barra
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.getElementById('finish').addEventListener('click', finishDraft);
document.getElementById('zonaSel').addEventListener('change', () => setTool('zona'));
// zonas automáticas: dentro de las avenidas del centro (el centro y una cuadra alrededor) = centro; las 2 filas del
// borde de la ciudad = afueras; el resto = barrio
document.getElementById('autoZonas').addEventListener('click', () => {
  const mz = new Set(S.manzanas), lleno = new Set([...S.manzanas, ...S.plazas]);
  for (const d of defs) for (const k of cellsOf(d.id)) lleno.add(k);
  const dist = new Map(), q = [];
  for (const k of mz) {   // distancia (en manzanas) al borde de la ciudad
    const [i, j] = k.split(',').map(Number);
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !lleno.has(`${i + a},${j + b}`))) { dist.set(k, 1); q.push(k); }
  }
  while (q.length) {
    const k = q.shift(), [i, j] = k.split(',').map(Number), dk = dist.get(k);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${i + a},${j + b}`; if (mz.has(n) && !dist.has(n)) { dist.set(n, dk + 1); q.push(n); } }
  }
  const c = S.pieces.centro, dc = def('centro');
  snapshot(); S.zonas = {};
  for (const k of mz) {
    const [i, j] = k.split(',').map(Number);
    if (dc && i >= c.x - 1 && i < c.x + dc.ancho + 1 && j >= c.y - 1 && j < c.y + dc.alto + 1) S.zonas[k] = 'centro';
    else if ((dist.get(k) || 99) <= 2) S.zonas[k] = 'afueras';
  }
  changed(); toast('Zonas propuestas: retocalas pintando');
});
document.getElementById('undo').addEventListener('click', undo);
document.getElementById('fit').addEventListener('click', fit);
document.getElementById('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Diseño copiado: pegalo en el chat'); }
  catch { prompt('Copiá este texto:', JSON.stringify(S)); }
});
document.getElementById('reset').addEventListener('click', () => {
  if (!confirm('¿Empezar de nuevo? (podés deshacer)')) return; snapshot(); S = fresh(); changed(); fit();
});
function fit() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of defs) for (const [x, y] of outline(d.id)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const W = cv.width / dpr, H = cv.height / dpr;
  view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2; view.z = Math.min(W / (x1 - x0 + 4), H / (y1 - y0 + 3)); draw();
}
function resize() { dpr = Math.min(devicePixelRatio || 1, 2); const r = cv.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; draw(); }
addEventListener('resize', resize);

async function init() {
  const j = await (await fetch('data/constructor/piezas.json')).json();
  defs = j.piezas; PASO = j.paso;
  for (const d of defs) { const im = new Image(); im.onload = draw; im.src = `data/constructor/${d.img}`; imgs[d.id] = im; }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* nada */ }
  S = saved?.pieces ? saved : fresh();
  const base = fresh(); for (const d of defs) if (!S.pieces[d.id]) S.pieces[d.id] = { ...base.pieces[d.id], v: d.version || 1 };
  // pieza recortada de nuevo (versión nueva): se corre lo que cambió su esquina, así queda donde la habías puesto
  for (const d of defs) {
    const p = S.pieces[d.id];
    if ((p.v || 1) < (d.version || 1)) { if (d.celdaAntes) { p.x += d.celda[0] - d.celdaAntes[0]; p.y += d.celda[1] - d.celdaAntes[1]; } p.v = d.version; }
  }
  S.plazas ||= []; S.manzanas ||= []; S.campos ||= []; S.sierras ||= []; S.cerradas ||= []; S.zonas ||= {}; S.roads ||= []; S.order ||= defs.map((d) => d.id);
  for (const d of defs) if (!S.order.includes(d.id)) S.order.unshift(d.id);   // piezas nuevas: abajo de las que ya moviste
  resize(); fit();
  window.__cons = { get S() { return S; }, view, draw, tap, setTool, finishDraft, cellsOf };
}
init().catch((e) => { info.textContent = 'Error: ' + e.message; console.error(e); });
