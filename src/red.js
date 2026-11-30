// Editor de la red de calles (red.html). El mapa es UNA red: esquinas unidas por tramos rectos (las curvas son
// muchas esquinas seguidas). Las manzanas no se guardan: son las áreas encerradas entre calles y se recalculan solas
// después de cada cambio. Cada manzana toma su tipo de una "marca" (un punto con tipo) que cae adentro, así los tipos
// sobreviven aunque cambien las calles. Unidades: manzanas del constructor (1 = 116,8 m).
const cv = document.getElementById('cv'), ctx = cv.getContext('2d'), info = document.getElementById('info');
const KEY = 'tandil-red-v1', DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
let PASO = 116.8, R = null, deco = null, faces = [], undoStack = [], tool = 'mover', draft = null, hover = null;
let view = { cx: 0, cy: 0, z: 30 }, dpr = 1;
const COL = { tierra: '#cde2a0', manzana: '#d6d6d6', parque: '#a0cd6e', campo: '#e2dca0', sierra: '#96be69', agua: '#8cc4e8', edificio: '#bebebe', calle: '#ffffff' };
const ZCOL = { centro: '#c8c8ca', barrio: '#d8d8d8', afueras: '#e2e4da' };

// ---------------------------------------------------------------- geometría
const sc = (x, y) => [(x - view.cx) * view.z + cv.width / dpr / 2, cv.height / dpr / 2 - (y - view.cy) * view.z];
const wd = (sx, sy) => [(sx - cv.width / dpr / 2) / view.z + view.cx, (cv.height / dpr / 2 - sy) / view.z + view.cy];
const N = (id) => R.nodes[id];
function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return [Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), t];
}
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const area = (P) => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// ---------------------------------------------------------------- red: altas, bajas, cruces
const newNode = (p) => { const id = R.next++; R.nodes[id] = [p[0], p[1]]; return id; };
function link(u, v, w) {
  if (u === v) return;
  const e = R.edges.find((e) => (e.a === u && e.b === v) || (e.a === v && e.b === u));
  if (e) e.w = Math.max(e.w, w); else R.edges.push({ a: u, b: v, w });
}
function splitEdge(e, p) { const id = newNode(p), old = e.b; e.b = id; R.edges.push({ a: id, b: old, w: e.w }); return id; }
// tramo nuevo de a hasta b: corta en cada cruce con las calles que atraviesa (ahí quedan esquinas)
function addSegment(a, b, w) {
  const A = N(a), B = N(b), cr = [];
  const minx = Math.min(A[0], B[0]), maxx = Math.max(A[0], B[0]), miny = Math.min(A[1], B[1]), maxy = Math.max(A[1], B[1]);
  for (const e of R.edges) {
    if (e.a === a || e.a === b || e.b === a || e.b === b) continue;
    const C = N(e.a), D = N(e.b);
    if (Math.max(C[0], D[0]) < minx || Math.min(C[0], D[0]) > maxx || Math.max(C[1], D[1]) < miny || Math.min(C[1], D[1]) > maxy) continue;
    const r = [B[0] - A[0], B[1] - A[1]], s = [D[0] - C[0], D[1] - C[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) continue;
    const t = ((C[0] - A[0]) * s[1] - (C[1] - A[1]) * s[0]) / den, u = ((C[0] - A[0]) * r[1] - (C[1] - A[1]) * r[0]) / den;
    if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) cr.push({ t, e, p: [A[0] + r[0] * t, A[1] + r[1] * t] });
  }
  // esquinas que ya están justo sobre el tramo nuevo (p. ej. una diagonal que pasa por los cruces de la grilla)
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  for (const [id, p] of Object.entries(R.nodes)) {
    const n = Number(id); if (n === a || n === b || p[0] < minx - 0.01 || p[0] > maxx + 0.01 || p[1] < miny - 0.01 || p[1] > maxy + 0.01) continue;
    const [d, t] = segDist(p[0], p[1], A, B);
    if (d < 0.004 && t * L > 0.004 && (1 - t) * L > 0.004) cr.push({ t, node: n });
  }
  cr.sort((x, y) => x.t - y.t);
  let prev = a;
  for (const c of cr) {
    if (c.node == null && cr.some((o) => o.node != null && Math.abs(o.t - c.t) * L < 0.006)) continue;   // el cruce cae en una esquina que ya está
    const n = c.node != null ? c.node : splitEdge(c.e, c.p); link(prev, n, w); prev = n;
  }
  link(prev, b, w);
}
function cleanup() {
  R.edges = R.edges.filter((e) => e.a !== e.b && N(e.a) && N(e.b));
  const used = new Set(R.edges.flatMap((e) => [e.a, e.b]));
  for (const id of Object.keys(R.nodes)) if (!used.has(Number(id))) delete R.nodes[id];
}
function mergeNode(m, n) {   // m pasa a ser n
  for (const e of R.edges) { if (e.a === m) e.a = n; if (e.b === m) e.b = n; }
  const seen = new Map();
  R.edges = R.edges.filter((e) => {
    if (e.a === e.b) return false;
    const k = Math.min(e.a, e.b) + ',' + Math.max(e.a, e.b);
    if (seen.has(k)) { seen.get(k).w = Math.max(seen.get(k).w, e.w); return false; }
    seen.set(k, e); return true;
  });
  delete R.nodes[m];
}
function replanarize(id) {   // después de mover una esquina, sus tramos vuelven a cortarse con lo que crucen
  const inc = R.edges.filter((e) => e.a === id || e.b === id);
  R.edges = R.edges.filter((e) => !(e.a === id || e.b === id));
  for (const e of inc) addSegment(id, e.a === id ? e.b : e.a, e.w);
}

// ---------------------------------------------------------------- manzanas = caras de la red
function computeFaces() {
  const adj = new Map();
  for (const e of R.edges) {
    if (!adj.has(e.a)) adj.set(e.a, []); if (!adj.has(e.b)) adj.set(e.b, []);
    adj.get(e.a).push(e.b); adj.get(e.b).push(e.a);
  }
  const pos = new Map();
  for (const [u, vs] of adj) {
    const P = N(u); vs.sort((v, w) => Math.atan2(N(v)[1] - P[1], N(v)[0] - P[0]) - Math.atan2(N(w)[1] - P[1], N(w)[0] - P[0]));
    pos.set(u, new Map(vs.map((v, i) => [v, i])));
  }
  const seen = new Set(), out = [];
  for (const e of R.edges) for (const [u0, v0] of [[e.a, e.b], [e.b, e.a]]) {
    if (seen.has(u0 + '>' + v0)) continue;
    const cyc = []; let u = u0, v = v0, guard = 0;
    while (!seen.has(u + '>' + v) && guard++ < 50000) {
      seen.add(u + '>' + v); cyc.push(u);
      const nb = adj.get(v), w = nb[(pos.get(v).get(u) - 1 + nb.length) % nb.length]; u = v; v = w;
    }
    const P = cyc.map(N), A = area(P);
    if (A > 1e-5) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      out.push({ pts: P, area: A, bb: [x0, y0, x1, y1], tipo: 'tierra', zona: null });
    }
  }
  // tipo: la última marca que cae adentro (en la manzana más chica que la contiene)
  for (const m of R.marks) {
    const f = faceAt(m.p[0], m.p[1], out); if (f) { f.tipo = m.tipo; f.zona = m.zona || null; f.marcada = true; }
  }
  faces = out;
}
function faceAt(x, y, list = faces) {
  let best = null;
  for (const f of list) if (x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && inPoly(x, y, f.pts) && (!best || f.area < best.area)) best = f;
  return best;
}
function hitNode(x, y, px = 14) {
  let best = null, bd = px / view.z;
  for (const [id, p] of Object.entries(R.nodes)) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = Number(id); } }
  return best;
}
function hitEdge(x, y, px = 10) {
  let best = null, bd = Infinity;
  for (const e of R.edges) {
    const [d, t] = segDist(x, y, N(e.a), N(e.b)), lim = px / view.z + e.w / 2 / PASO;
    if (d < lim && d < bd) { bd = d; best = { e, t }; }
  }
  return best;
}

// ---------------------------------------------------------------- dibujo
function draw() {
  if (!R) return;
  const W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COL.tierra; ctx.fillRect(0, 0, W, H);
  const poly = (P, close = true) => { ctx.beginPath(); P.forEach((q, i) => { const [a, b] = sc(q[0], q[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); if (close) ctx.closePath(); };
  for (const f of faces) { ctx.fillStyle = f.tipo === 'manzana' ? ZCOL[f.zona] || COL.manzana : COL[f.tipo] || COL.tierra; poly(f.pts); ctx.fill(); }
  if (deco) {
    ctx.fillStyle = COL.agua; for (const a of deco.agua) { poly(a); ctx.fill(); }
    if (view.z > 14) { ctx.fillStyle = COL.edificio; for (const a of deco.edificios) { poly(a); ctx.fill(); } }
    ctx.strokeStyle = '#ece6cd'; ctx.lineWidth = Math.max(1, (2 / PASO) * view.z); for (const s of deco.senderos) { poly(s, false); ctx.stroke(); }
  }
  // calles blancas (las anchas encima)
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = COL.calle;
  for (const e of [...R.edges].sort((p, q) => p.w - q.w)) {
    const [a, b] = sc(...N(e.a)), [c, d] = sc(...N(e.b));
    ctx.lineWidth = Math.max(2, (e.w / PASO) * view.z); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  }
  if (deco) {
    ctx.strokeStyle = '#7a6250'; ctx.lineWidth = Math.max(2, (4 / PASO) * view.z); for (const g of deco.vias) { poly(g, false); ctx.stroke(); }
    ctx.strokeStyle = '#9a9a9a'; ctx.lineWidth = Math.max(2, (6 / PASO) * view.z); for (const g of deco.diques) { poly(g, false); ctx.stroke(); }
  }
  // esquinas (para agarrar) cuando hay zoom
  if (view.z > 45 && (tool === 'mover' || tool === 'calle')) {
    for (const p of Object.values(R.nodes)) { const [a, b] = sc(...p); ctx.fillStyle = 'rgba(47,95,208,0.45)'; ctx.beginPath(); ctx.arc(a, b, 2.5, 0, 7); ctx.fill(); }
  }
  if (hover != null && R.nodes[hover]) { const [a, b] = sc(...N(hover)); ctx.strokeStyle = '#2f5fd0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(a, b, 9, 0, 7); ctx.stroke(); }
  if (draft?.pts.length) {
    ctx.strokeStyle = 'rgba(47,95,208,0.9)'; ctx.lineWidth = Math.max(3, (draft.w / PASO) * view.z); poly(draft.pts.map((q) => q.p), false); ctx.stroke();
    for (const q of draft.pts) { const [a, b] = sc(...q.p); ctx.fillStyle = '#2f5fd0'; ctx.beginPath(); ctx.arc(a, b, 5, 0, 7); ctx.fill(); }
  }
  if (deco) {
    ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
    for (const n of deco.nombres) { const [a, b] = sc(...n.p); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(n.t.toUpperCase(), a, b); ctx.fillStyle = '#555'; ctx.fillText(n.t.toUpperCase(), a, b); }
  }
  const nice = [50, 100, 200, 500, 1000].find((v) => (v / PASO) * view.z > 70) || 1000;
  ctx.fillStyle = '#333'; ctx.fillRect(W - 20 - (nice / PASO) * view.z, H - 20, (nice / PASO) * view.z, 5);
  ctx.textAlign = 'right'; ctx.font = '12px system-ui'; ctx.fillText(nice >= 1000 ? '1 km' : `${nice} m`, W - 20, H - 26);
  info.textContent = {
    mover: 'Arrastrá una esquina para moverla (si la soltás sobre otra, se unen). Arrastrá desde el medio de una calle para doblarla: aparece una esquina nueva. Arrastrá el pasto para moverte; pellizcá para acercar.',
    calle: 'Tocá puntos para la calle nueva (se pega a esquinas y a calles). Donde cruza otra calle queda una esquina y la manzana se parte sola. Tocá el último otra vez o Terminar.',
    ancho: 'Tocá un tramo para ponerle el ancho elegido (camino, calle o avenida).',
    borrar: 'Tocá un tramo para borrarlo: las manzanas de los dos lados se unen solas.',
    tipo: 'Tocá una manzana para ponerle el tipo elegido.',
  }[tool] + ` · ${faces.length} manzanas · ${R.edges.length} tramos`;
}

// ---------------------------------------------------------------- guardar / deshacer
let saveT = 0;
// un punto de adentro de una manzana (para heredar el tipo)
function interior(f) {
  const c = f.pts.reduce((a, p) => [a[0] + p[0] / f.pts.length, a[1] + p[1] / f.pts.length], [0, 0]);
  if (inPoly(c[0], c[1], f.pts)) return c;
  for (let k = 0; k < 80; k++) { const x = f.bb[0] + Math.random() * (f.bb[2] - f.bb[0]), y = f.bb[1] + Math.random() * (f.bb[3] - f.bb[1]); if (inPoly(x, y, f.pts)) return [x, y]; }
  return null;
}
function changed() {
  const antes = faces;
  cleanup(); computeFaces();
  // manzanas nuevas (partidas por una calle): heredan el tipo de la manzana de la que salieron
  let nuevas = false;
  for (const f of faces) {
    if (f.marcada) continue;
    const p = interior(f); if (!p) continue;
    const old = faceAt(p[0], p[1], antes);
    if (old && old.tipo !== 'tierra') { R.marks.push({ p, tipo: old.tipo, zona: old.zona }); nuevas = true; }
  }
  if (nuevas) computeFaces();
  draw();
  try { localStorage.setItem(KEY, JSON.stringify(R)); } catch { /* sin almacenamiento */ }
  if (DEV) { clearTimeout(saveT); saveT = setTimeout(() => fetch('/api/red', { method: 'POST', body: JSON.stringify(R) }).catch(() => {}), 800); }
}
const snapshot = () => { undoStack.push(JSON.stringify(R)); if (undoStack.length > 60) undoStack.shift(); };
function undo() { if (draft?.pts.length) { draft.pts.pop(); if (!draft.pts.length) draft = null; syncFinish(); draw(); return; } const s = undoStack.pop(); if (s) { R = JSON.parse(s); changed(); } }
function toast(t) { const m = document.getElementById('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(m._t); m._t = setTimeout(() => (m.style.display = 'none'), 1800); }

// ---------------------------------------------------------------- herramientas
function setTool(t) { if (draft) finishDraft(); tool = t; document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t)); hover = null; syncFinish(); draw(); }
function syncFinish() { document.getElementById('finish').disabled = !draft || draft.pts.length < 2; }
function finishDraft() {
  if (draft && draft.pts.length >= 2) {
    snapshot();
    const ids = draft.pts.map((q) => {
      if (q.node != null && R.nodes[q.node]) return q.node;
      if (q.edge) { const h = hitEdge(q.p[0], q.p[1], 0.5); if (h) { const A = N(h.e.a), B = N(h.e.b); return splitEdge(h.e, [A[0] + (B[0] - A[0]) * h.t, A[1] + (B[1] - A[1]) * h.t]); } }
      return newNode(q.p);
    });
    for (let i = 0; i + 1 < ids.length; i++) addSegment(ids[i], ids[i + 1], draft.w);
    changed();
  }
  draft = null; syncFinish(); draw();
}
function tap(x, y) {
  if (tool === 'calle') {
    if (!draft) draft = { w: Number(document.getElementById('anchoSel').value), pts: [] };
    const n = hitNode(x, y), last = draft.pts[draft.pts.length - 1];
    let q;
    if (n != null) q = { node: n, p: [...N(n)] };
    else { const h = hitEdge(x, y, 8); if (h) { const A = N(h.e.a), B = N(h.e.b); q = { edge: true, p: [A[0] + (B[0] - A[0]) * h.t, A[1] + (B[1] - A[1]) * h.t] }; } else q = { p: [x, y] }; }
    if (last && Math.hypot(last.p[0] - q.p[0], last.p[1] - q.p[1]) < 14 / view.z) { finishDraft(); return; }
    draft.pts.push(q); syncFinish(); draw(); return;
  }
  if (tool === 'borrar') { const h = hitEdge(x, y); if (h) { snapshot(); R.edges = R.edges.filter((e) => e !== h.e); changed(); toast('Tramo borrado'); } return; }
  if (tool === 'ancho') { const h = hitEdge(x, y); if (h) { snapshot(); h.e.w = Number(document.getElementById('anchoSel').value); changed(); } return; }
  if (tool === 'tipo') {
    const f = faceAt(x, y); if (!f) { toast('Tocá adentro de una manzana cerrada'); return; }
    snapshot(); const [tipo, zona] = document.getElementById('tipoSel').value.split(':');
    R.marks = R.marks.filter((m) => faceAt(m.p[0], m.p[1]) !== f); R.marks.push({ p: [x, y], tipo, zona: zona || null }); changed();
  }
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
  if (tool === 'mover' && e.button === 0) {
    const n = hitNode(x, y);
    if (n != null) { snapshot(); act = { kind: 'node', id: n, sx, sy, moved: false }; return; }
    const h = hitEdge(x, y, 8);
    if (h) {   // doblar: una esquina nueva en el medio del tramo
      snapshot(); const A = N(h.e.a), B = N(h.e.b), id = splitEdge(h.e, [A[0] + (B[0] - A[0]) * h.t, A[1] + (B[1] - A[1]) * h.t]);
      act = { kind: 'node', id, sx, sy, moved: false, nueva: true }; return;
    }
  }
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  ptrs.set(e.pointerId, [sx, sy]);
  if (!act) return;
  if (act.kind === 'pinch' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    view.z = Math.max(3, Math.min(400, (act.z * d) / act.d));
    const m = wd((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); view.cx += act.mid[0] - m[0]; view.cy += act.mid[1] - m[1]; draw(); return;
  }
  const [x, y] = wd(sx, sy);
  if (act.kind === 'pan') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 6) act.moved = true;
    if (act.moved) { view.cx = act.cx - (sx - act.sx) / view.z; view.cy = act.cy + (sy - act.sy) / view.z; draw(); }
  } else if (act.kind === 'node') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 3) act.moved = true;
    R.nodes[act.id] = [x, y];
    const save = R.nodes[act.id]; delete R.nodes[act.id]; hover = hitNode(x, y); R.nodes[act.id] = save;   // ¿hay otra esquina para unir?
    draw();
  }
});
function up(e) {
  if (!ptrs.has(e.pointerId)) return;
  const pos = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!act) return;
  if (act.kind === 'pinch') { act = null; return; }
  if (act.kind === 'pan' && !act.moved) { const [x, y] = wd(pos[0], pos[1]); tap(x, y); }
  if (act.kind === 'node') {
    if (!act.moved) { const s = undoStack.pop(); if (act.nueva && s) R = JSON.parse(s); }
    else {
      if (hover != null && hover !== act.id) { mergeNode(act.id, hover); replanarize(hover); toast('Esquinas unidas'); }
      else replanarize(act.id);
    }
    hover = null; changed();
  }
  act = null;
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, b = wd(sx, sy);
  view.z = Math.max(3, Math.min(400, view.z * Math.exp(-e.deltaY * 0.0015)));
  const a = wd(sx, sy); view.cx += b[0] - a[0]; view.cy += b[1] - a[1]; draw();
}, { passive: false });
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Enter') finishDraft(); else if (e.key === 'Escape') { draft = null; syncFinish(); draw(); }
});

// ---------------------------------------------------------------- barra y arranque
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.getElementById('finish').addEventListener('click', finishDraft);
document.getElementById('undo').addEventListener('click', undo);
document.getElementById('fit').addEventListener('click', fit);
document.getElementById('tipoSel').addEventListener('change', () => setTool('tipo'));
document.getElementById('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(R)); toast('Mapa copiado'); } catch { toast('No se pudo copiar'); }
});
document.getElementById('reset').addEventListener('click', async () => {
  if (!confirm('¿Volver al mapa original? (podés deshacer)')) return; snapshot(); R = fromFile(await load()); changed(); fit();
});
function fit() {
  const P = Object.values(R.nodes); if (!P.length) return;
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), W = cv.width / dpr, H = cv.height / dpr;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2; view.z = Math.min(W / (x1 - x0 + 1), H / (y1 - y0 + 1));
  if (!(view.z > 0.5)) { view.z = 30; requestAnimationFrame(() => { resize(); fit(); }); }
  draw();
}
function resize() { dpr = Math.min(devicePixelRatio || 1, 2); const r = cv.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; draw(); }
addEventListener('resize', resize);
let file = null;
const load = async () => (file ||= await (await fetch('data/red/red.json')).json());
function fromFile(j) {
  const nodes = {}; j.esquinas.forEach((p, i) => (nodes[i] = p));
  return { version: 1, next: j.esquinas.length, nodes, edges: j.tramos.map(([a, b, w]) => ({ a, b, w })),
    marks: j.manzanas.filter((m) => m.marca && m.tipo !== 'tierra').map((m) => ({ p: m.marca, tipo: m.tipo, zona: m.zona })) };
}
async function init() {
  const j = await load(); PASO = j.paso; deco = j.deco;
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* nada */ }
  R = saved?.nodes ? saved : fromFile(j);
  computeFaces(); resize(); fit();
  window.__red = { get R() { return R; }, view, draw, tap, setTool, finishDraft, get faces() { return faces; } };
}
init().catch((e) => { info.textContent = 'Error: ' + e.message; console.error(e); });
