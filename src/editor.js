// Editor del mapa (editor.html): las piezas de Tandil (recortes del mapa real, public/data/piezas.json) se
// acomodan a mano sobre el relieve de las sierras; se dibujan las calles y caminos que las unen y las zonas de
// cuadras de relleno. Nada se deforma: cada pieza sólo se mueve, gira y achica parejo.
// Marco: metros del mapa del juego, x a la derecha (a lo largo de Pinto) e y arriba (a lo largo de Chacabuco).
// Se guarda solo (en este navegador y, en el servidor de desarrollo, en data/mapa/layout.json).
const cv = document.getElementById('cv'), ctx = cv.getContext('2d'), side = document.getElementById('side');
const RUN = 8.2; // m/s corriendo (cfg.player.runSpeed)
const ROADS = { avenida: { w: 14, c: '#4a4540' }, calle: { w: 9, c: '#5d5851' }, tierra: { w: 5, c: '#a98a5e' }, sendero: { w: 2, c: '#e9dfc6' } };
const KEY = 'tandil-mapa-v1';
const DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

let piezas = [], imgs = {}, sierraImg = null, sierraMeta = { res: 25, half: 17000 };
let L = null;                     // el diseño: { pieces: {id: {x,y,rot,scale}}, order: [ids], sierras: {...}, roads: [], fills: [] }
let view = { cx: 0, cy: -400, z: 0.25 }, tool = 'mover', sel = null, draft = null, undoStack = [];

// propuesta inicial: todo x0,8 y los lugares acercados (a la Plaza Moreno pegada al centro, el parque abajo, etc.)
function proposal() {
  const P = (x, y, rot = 0, scale = 0.8) => ({ x, y, rot, scale });
  return {
    version: 1,
    pieces: {
      centro: P(0, 0), moreno: P(-156, -376), parque: P(-330, -1250), calvario: P(-850, 250), movediza: P(-1050, 1350),
      estacion: P(560, 900), cerrito: P(900, -560), origen: P(1050, -1250), cavas: P(350, -2350),
    },
    order: ['centro', 'moreno', 'parque', 'calvario', 'movediza', 'estacion', 'cerrito', 'origen', 'cavas'],
    sierras: { x: 0, y: 0, rot: 0, scale: 0.8, alpha: 0.75, visible: true, movable: false },
    roads: [], fills: [],
  };
}

// ---------------------------------------------------------------- vista
const S = (x, y) => [(x - view.cx) * view.z + cv.width / 2 / dpr, cv.height / 2 / dpr - (y - view.cy) * view.z];
const Wd = (sx, sy) => [(sx - cv.width / 2 / dpr) / view.z + view.cx, (cv.height / 2 / dpr - sy) / view.z + view.cy];
let dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  const r = cv.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; draw();
}
const rad = (d) => (d * Math.PI) / 180;
function pieceDef(id) { return piezas.find((p) => p.id === id); }
function corners(id) {
  const d = pieceDef(id), p = L.pieces[id], hw = (d.ancho / 2) * p.scale, hh = (d.alto / 2) * p.scale, c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot));
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => [p.x + a * c - b * s, p.y + a * s + b * c]);
}
function local(id, x, y) {
  const p = L.pieces[id], dx = x - p.x, dy = y - p.y, c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot));
  return [dx * c + dy * s, -dx * s + dy * c];
}
function hitPiece(x, y) {
  for (const id of [...L.order].reverse()) {
    const d = pieceDef(id), p = L.pieces[id], [a, b] = local(id, x, y);
    if (Math.abs(a) <= (d.ancho / 2) * p.scale && Math.abs(b) <= (d.alto / 2) * p.scale) return id;
  }
  return null;
}
function handlePos(id) {
  const d = pieceDef(id), p = L.pieces[id], r = (d.alto / 2) * p.scale + 34 / view.z, c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot));
  return [p.x - r * s, p.y + r * c];
}

// ---------------------------------------------------------------- dibujo
function draw() {
  if (!L) return;
  const W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#dcd6c8'; ctx.fillRect(0, 0, W, H);
  // sierras de fondo
  const sr = L.sierras;
  if (sr.visible && sierraImg) {
    const [sx, sy] = S(sr.x, sr.y), size = 2 * sierraMeta.half * sr.scale * view.z;
    ctx.save(); ctx.globalAlpha = sr.alpha; ctx.translate(sx, sy); ctx.rotate(-rad(sr.rot));
    ctx.drawImage(sierraImg, -size / 2, -size / 2, size, size); ctx.restore();
  }
  // grilla: 100 m finita, 1 km más marcada
  for (const [step, col] of [[100, 'rgba(0,0,0,0.06)'], [1000, 'rgba(0,0,0,0.16)']]) {
    if (step * view.z < 12) continue;
    const [x0, y1] = Wd(0, 0), [x1, y0] = Wd(W, H);
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) { const [a] = S(x, 0); ctx.moveTo(a, 0); ctx.lineTo(a, H); }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { const [, b] = S(0, y); ctx.moveTo(0, b); ctx.lineTo(W, b); }
    ctx.stroke();
  }
  // cuadras de relleno
  for (const f of L.fills) drawFill(f.pts, false);
  if (draft && draft.kind === 'relleno') drawFill(draft.pts, true);
  // piezas
  for (const id of L.order) {
    const d = pieceDef(id), p = L.pieces[id], im = imgs[id], [sx, sy] = S(p.x, p.y);
    const w = d.ancho * p.scale * view.z, h = d.alto * p.scale * view.z;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(-rad(p.rot));
    if (im) ctx.drawImage(im, -w / 2, -h / 2, w, h); else { ctx.fillStyle = '#bbb'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    ctx.lineWidth = id === sel ? 3 : 1.5; ctx.strokeStyle = id === sel ? '#2f5fd0' : d.zona === 'afuera' ? '#c8452a' : '#333';
    ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.restore();
  }
  // calles
  for (const r of L.roads) drawRoad(r, false);
  if (draft && draft.kind === 'calle') drawRoad(draft, true);
  // nombres
  ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const id of L.order) {
    const d = pieceDef(id), p = L.pieces[id], [sx, sy] = S(p.x, p.y);
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.strokeText(d.nombre, sx, sy);
    ctx.fillStyle = d.zona === 'afuera' ? '#a8331b' : '#1d1d1d'; ctx.fillText(d.nombre, sx, sy);
  }
  // pieza elegida: manija para girar y línea al centro con la distancia
  if (sel) {
    const p = L.pieces[sel], [hx, hy] = S(...handlePos(sel)), [px, py] = S(p.x, p.y);
    const top = S(...(() => { const d = pieceDef(sel), r = (d.alto / 2) * p.scale, c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot)); return [p.x - r * s, p.y + r * c]; })());
    ctx.strokeStyle = '#2f5fd0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f5fd0'; ctx.font = '13px system-ui'; ctx.fillText('↻', hx, hy + 4.5);
    if (sel !== 'centro') {
      const c = L.pieces.centro, [cx, cy] = S(c.x, c.y), dist = Math.hypot(p.x - c.x, p.y - c.y);
      ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(47,95,208,0.8)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke(); ctx.setLineDash([]);
      const t = `${Math.round(dist)} m · ${fmtT(dist / RUN)} corriendo`;
      ctx.font = '600 12px system-ui'; ctx.lineWidth = 3; ctx.strokeStyle = '#fff';
      ctx.strokeText(t, (cx + px) / 2, (cy + py) / 2 - 6); ctx.fillStyle = '#2f5fd0'; ctx.fillText(t, (cx + px) / 2, (cy + py) / 2 - 6);
    }
  }
  // escala
  const nice = [50, 100, 200, 500, 1000, 2000, 5000].find((m) => m * view.z > 70) || 5000;
  ctx.fillStyle = '#222'; ctx.fillRect(14, H - 22, nice * view.z, 5); ctx.textAlign = 'left'; ctx.font = '12px system-ui';
  ctx.fillText(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, 14, H - 28);
}
const fmtT = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`);
function drawRoad(r, isDraft) {
  if (r.pts.length < 1) return;
  const T = ROADS[r.type] || ROADS.calle;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = isDraft ? 'rgba(47,95,208,0.85)' : T.c; ctx.lineWidth = Math.max(2, T.w * view.z);
  ctx.beginPath(); r.pts.forEach((q, i) => { const [a, b] = S(...q); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.stroke();
  if (isDraft) for (const q of r.pts) { const [a, b] = S(...q); ctx.fillStyle = '#2f5fd0'; ctx.beginPath(); ctx.arc(a, b, 4, 0, Math.PI * 2); ctx.fill(); }
}
let hatch = null;
function drawFill(pts, isDraft) {
  if (pts.length < 2) { if (pts.length) { const [a, b] = S(...pts[0]); ctx.fillStyle = '#2f5fd0'; ctx.beginPath(); ctx.arc(a, b, 5, 0, Math.PI * 2); ctx.fill(); } return; }
  if (!hatch) { const c = document.createElement('canvas'); c.width = c.height = 14; const g = c.getContext('2d'); g.fillStyle = 'rgba(232,220,196,0.8)'; g.fillRect(0, 0, 14, 14); g.fillStyle = 'rgba(140,120,95,0.55)'; g.fillRect(2, 2, 10, 10); hatch = ctx.createPattern(c, 'repeat'); }
  ctx.beginPath(); pts.forEach((q, i) => { const [a, b] = S(...q); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); if (!isDraft) ctx.closePath();
  if (!isDraft || pts.length > 2) { ctx.fillStyle = hatch; ctx.fill(); }
  ctx.strokeStyle = isDraft ? '#2f5fd0' : '#7d6a50'; ctx.lineWidth = 2; ctx.stroke();
  if (isDraft) for (const q of pts) { const [a, b] = S(...q); ctx.fillStyle = '#2f5fd0'; ctx.beginPath(); ctx.arc(a, b, 4, 0, Math.PI * 2); ctx.fill(); }
}

// ---------------------------------------------------------------- guardar / deshacer
let saveT = 0;
function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(L)); } catch { /* sin almacenamiento: sigue igual */ }
  if (DEV) { clearTimeout(saveT); saveT = setTimeout(() => fetch('/api/mapa-layout', { method: 'POST', body: JSON.stringify(L) }).catch(() => {}), 700); }
  draw(); panel();
}
function snapshot() { undoStack.push(JSON.stringify(L)); if (undoStack.length > 80) undoStack.shift(); }
function undo() {
  if (draft && draft.pts.length) { draft.pts.pop(); syncFinish(); draw(); return; }
  const s = undoStack.pop(); if (!s) return; L = JSON.parse(s); changed();
}
function toast(t) { const m = document.getElementById('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(m._t); m._t = setTimeout(() => (m.style.display = 'none'), 1800); }

// ---------------------------------------------------------------- herramientas
function setTool(t) {
  if (draft) finishDraft();
  tool = t; document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  cv.style.cursor = t === 'mover' ? 'grab' : 'crosshair';
  if (t === 'calle' || t === 'relleno') sel = null;
  syncFinish(); draw(); panel();
}
function syncFinish() { document.getElementById('finish').disabled = !draft || draft.pts.length < 2; }
function finishDraft() {
  if (!draft) return;
  if (draft.kind === 'calle' && draft.pts.length >= 2) { snapshot(); L.roads.push({ type: draft.type, pts: draft.pts }); }
  if (draft.kind === 'relleno' && draft.pts.length >= 3) { snapshot(); L.fills.push({ pts: draft.pts }); }
  draft = null; syncFinish(); changed();
}
// imán: puntas y vértices de calles ya dibujadas a menos de 14 px
function snap(x, y) {
  let best = null, bd = 14 / view.z;
  for (const r of L.roads) for (const q of r.pts) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; } }
  if (draft) for (const q of draft.pts.slice(0, -1)) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; } }
  return best ? [best[0], best[1]] : [Math.round(x), Math.round(y)];
}
function tapAt(x, y) {
  if (tool === 'calle' || tool === 'relleno') {
    const [sx, sy] = [x, y];
    if (!draft) draft = { kind: tool, type: document.getElementById('roadType').value, pts: [] };
    const pts = draft.pts;
    // tocar el último punto termina; en cuadras, tocar el primero cierra
    if (pts.length >= 2) {
      const last = pts[pts.length - 1], first = pts[0], tol = 14 / view.z;
      if (Math.hypot(last[0] - sx, last[1] - sy) < tol) { finishDraft(); return; }
      if (tool === 'relleno' && pts.length >= 3 && Math.hypot(first[0] - sx, first[1] - sy) < tol) { finishDraft(); return; }
    }
    pts.push(tool === 'calle' ? snap(sx, sy) : [Math.round(sx), Math.round(sy)]);
    syncFinish(); draw(); return;
  }
  if (tool === 'borrar') {
    const tol = 12 / view.z;
    for (let i = L.roads.length - 1; i >= 0; i--) {
      const r = L.roads[i], half = (ROADS[r.type]?.w || 9) / 2;
      for (let k = 0; k + 1 < r.pts.length; k++) if (segDist(x, y, r.pts[k], r.pts[k + 1]) < tol + half) { snapshot(); L.roads.splice(i, 1); changed(); toast('Camino borrado'); return; }
    }
    for (let i = L.fills.length - 1; i >= 0; i--) if (inPoly(x, y, L.fills[i].pts)) { snapshot(); L.fills.splice(i, 1); changed(); toast('Cuadras borradas'); return; }
    toast('Tocá un camino o una zona de cuadras para borrarla');
  }
}
function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ---------------------------------------------------------------- puntero (mouse y dedos)
const ptrs = new Map(); let act = null;
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  ptrs.set(e.pointerId, [sx, sy]);
  if (ptrs.size === 2) { // pellizco: zoom y paneo
    const [a, b] = [...ptrs.values()];
    act = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: view.z, mid: Wd((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
    return;
  }
  const [x, y] = Wd(sx, sy);
  act = { kind: 'pan', sx, sy, cx: view.cx, cy: view.cy, moved: false };
  if (tool !== 'mover') return;
  if (sel) { const [hx, hy] = S(...handlePos(sel)); if (Math.hypot(hx - sx, hy - sy) < 20) { snapshot(); act = { kind: 'rot', id: sel }; return; } }
  const id = hitPiece(x, y);
  if (id) {
    snapshot(); sel = id; L.order = [...L.order.filter((o) => o !== id), id];
    act = { kind: 'piece', id, ox: L.pieces[id].x - x, oy: L.pieces[id].y - y, sx, sy, moved: false };
    draw(); panel(); return;
  }
  if (L.sierras.movable && L.sierras.visible) { snapshot(); act = { kind: 'sierras', ox: L.sierras.x - x, oy: L.sierras.y - y }; return; }
  act.deselect = true;
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  ptrs.set(e.pointerId, [sx, sy]);
  if (!act) return;
  if (act.kind === 'pinch' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    view.z = Math.max(0.02, Math.min(6, (act.z * d) / act.d));
    const m = Wd((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); view.cx += act.mid[0] - m[0]; view.cy += act.mid[1] - m[1];
    draw(); return;
  }
  const [x, y] = Wd(sx, sy);
  if (act.kind === 'pan') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 6) act.moved = true;
    if (act.moved) { view.cx = act.cx - (sx - act.sx) / view.z; view.cy = act.cy + (sy - act.sy) / view.z; draw(); }
  } else if (act.kind === 'piece') {
    if (Math.hypot(sx - act.sx, sy - act.sy) > 4) act.moved = true;
    const p = L.pieces[act.id]; p.x = Math.round(x + act.ox); p.y = Math.round(y + act.oy); draw();
  } else if (act.kind === 'rot') {
    const p = L.pieces[act.id]; let a = (Math.atan2(y - p.y, x - p.x) * 180) / Math.PI - 90;
    a = Math.round(a / 5) * 5; p.rot = ((a % 360) + 360) % 360; draw(); panel();
  } else if (act.kind === 'sierras') { L.sierras.x = Math.round(x + act.ox); L.sierras.y = Math.round(y + act.oy); draw(); }
});
function up(e) {
  if (!ptrs.has(e.pointerId)) return;
  const pos = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!act) return;
  if (act.kind === 'pinch') { act = ptrs.size === 1 ? (() => { const [s] = [...ptrs.values()]; return { kind: 'pan', sx: s[0], sy: s[1], cx: view.cx, cy: view.cy, moved: true }; })() : null; return; }
  if (act.kind === 'pan' && !act.moved) {
    const [x, y] = Wd(pos[0], pos[1]);
    if (act.deselect && sel) { sel = null; draw(); panel(); }
    else tapAt(x, y);
  }
  if (act.kind === 'piece' && !act.moved) undoStack.pop();
  if (act.kind === 'piece' || act.kind === 'rot' || act.kind === 'sierras') changed();
  act = null;
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, before = Wd(sx, sy);
  view.z = Math.max(0.02, Math.min(6, view.z * Math.exp(-e.deltaY * 0.0015)));
  const after = Wd(sx, sy); view.cx += before[0] - after[0]; view.cy += before[1] - after[1]; draw();
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Enter') finishDraft();
  else if (e.key === 'Escape') { draft = null; syncFinish(); draw(); }
});

// ---------------------------------------------------------------- panel lateral
function panel() {
  const sr = L.sierras;
  let h = '';
  if (sel) {
    const d = pieceDef(sel), p = L.pieces[sel], c = L.pieces.centro, dist = Math.hypot(p.x - c.x, p.y - c.y);
    h += `<h3>${d.nombre}</h3><div class="help">${d.zona === 'afuera' ? '<b style="color:var(--red)">Afuera</b> · ' : ''}${d.nota}<br>${Math.round(d.ancho * p.scale)} × ${Math.round(d.alto * p.scale)} m en el juego (real ${d.ancho} × ${d.alto})${sel !== 'centro' ? `<br>A ${Math.round(dist)} m del centro · ${fmtT(dist / RUN)} corriendo` : ''}</div>
    <div class="row"><label>Tamaño: x${p.scale.toFixed(2)}</label><input type="range" id="pScale" min="0.5" max="1.2" step="0.05" value="${p.scale}"></div>
    <div class="row"><label>Giro: ${p.rot}°</label><div class="btns"><button data-rot="-90">−90°</button><button data-rot="-15">−15°</button><button data-rot="15">+15°</button><button data-rot="90">+90°</button><button data-rot="0">0°</button></div></div>
    <hr style="border:0;border-top:1px solid var(--line)">`;
  } else {
    h += `<h3>${{ mover: 'Mover', calle: 'Dibujar calle', relleno: 'Zona de cuadras', borrar: 'Borrar' }[tool]}</h3><div class="help">${{
      mover: 'Arrastrá una pieza para moverla; tocala para elegirla y girala con la manija ↻ (o los botones). Arrastrá el fondo para moverte; pellizcá o usá la rueda para acercar.',
      calle: 'Tocá para poner puntos del camino (se pega a las puntas de otros caminos). Tocá el último punto otra vez, o “Terminar”, para cerrarlo. Elegí el tipo arriba.',
      relleno: 'Tocá las esquinas de la zona donde va ciudad de relleno (cuadras cuadradas y casas). Tocá el primer punto para cerrarla.',
      borrar: 'Tocá un camino o una zona de cuadras para borrarla. Las piezas no se borran.',
    }[tool]}</div><hr style="border:0;border-top:1px solid var(--line)">`;
  }
  h += `<h3>Sierras de fondo</h3>
    <div class="btns"><button id="sVis" class="${sr.visible ? 'on' : ''}">${sr.visible ? 'Se ven' : 'Ocultas'}</button><button id="sMov" class="${sr.movable ? 'on' : ''}">${sr.movable ? 'Se pueden mover' : 'Fijas'}</button></div>
    <div class="row"><label>Tamaño de las sierras: x${sr.scale.toFixed(2)}</label><input type="range" id="sScale" min="0.3" max="1.2" step="0.05" value="${sr.scale}"></div>
    <div class="row"><label>Transparencia</label><input type="range" id="sAlpha" min="0.15" max="1" step="0.05" value="${sr.alpha}"></div>
    <hr style="border:0;border-top:1px solid var(--line)"><h3>Piezas</h3><ul>${L.order.slice().sort((a, b) => piezas.findIndex((p) => p.id === a) - piezas.findIndex((p) => p.id === b)).map((id) => `<li data-go="${id}" style="${id === sel ? 'font-weight:600;color:var(--acc)' : ''}">${pieceDef(id).nombre}</li>`).join('')}</ul>
    <div class="help">${L.roads.length} caminos (${(L.roads.reduce((a, r) => a + r.pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - r.pts[i][0], q[1] - r.pts[i][1]), 0), 0) / 1000).toFixed(1)} km) · ${L.fills.length} zonas de cuadras<br>${DEV ? 'Se guarda solo (navegador + archivo del proyecto).' : 'Se guarda solo en este navegador. Para pasármelo: “Copiar diseño” y pegalo en el chat, o “Descargar”.'}</div>`;
  side.innerHTML = h;
  const on = (id, ev, f) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, f); };
  on('pScale', 'input', (e) => { L.pieces[sel].scale = Number(e.target.value); draw(); side.querySelector('label').textContent = `Tamaño: x${L.pieces[sel].scale.toFixed(2)}`; });
  on('pScale', 'pointerdown', snapshot);
  on('pScale', 'change', changed);
  side.querySelectorAll('[data-rot]').forEach((b) => b.addEventListener('click', () => {
    snapshot(); const v = Number(b.dataset.rot), p = L.pieces[sel]; p.rot = v === 0 ? 0 : (((p.rot + v) % 360) + 360) % 360; changed();
  }));
  on('sVis', 'click', () => { snapshot(); sr.visible = !sr.visible; changed(); });
  on('sMov', 'click', () => { sr.movable = !sr.movable; changed(); toast(sr.movable ? 'Arrastrá el fondo para mover las sierras' : 'Sierras fijas'); });
  on('sScale', 'pointerdown', snapshot);
  on('sScale', 'input', (e) => { sr.scale = Number(e.target.value); draw(); });
  on('sScale', 'change', changed);
  on('sAlpha', 'input', (e) => { sr.alpha = Number(e.target.value); draw(); });
  on('sAlpha', 'change', changed);
  side.querySelectorAll('[data-go]').forEach((li) => li.addEventListener('click', () => {
    sel = li.dataset.go; tool !== 'mover' && setTool('mover'); const p = L.pieces[sel]; view.cx = p.x; view.cy = p.y; draw(); panel();
  }));
}

// ---------------------------------------------------------------- barra
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.getElementById('roadType').addEventListener('change', (e) => { if (draft?.kind === 'calle') { draft.type = e.target.value; draw(); } });
document.getElementById('finish').addEventListener('click', finishDraft);
document.getElementById('undo').addEventListener('click', undo);
document.getElementById('fit').addEventListener('click', fit);
document.getElementById('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(L)); toast('Diseño copiado: pegalo en el chat'); }
  catch { prompt('Copiá este texto:', JSON.stringify(L)); }
});
document.getElementById('download').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(L, null, 1)], { type: 'application/json' }));
  a.download = 'mapa-tandil.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
document.getElementById('reset').addEventListener('click', () => {
  if (!confirm('¿Volver a la propuesta inicial? Se pierde lo que armaste (podés deshacer).')) return;
  snapshot(); L = proposal(); sel = null; changed(); fit();
});
function fit() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of L.order) for (const [x, y] of corners(id)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const W = cv.width / dpr, H = cv.height / dpr;
  view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2; view.z = Math.min(W / (x1 - x0 + 300), H / (y1 - y0 + 300)); draw();
}

// ---------------------------------------------------------------- arranque
async function init() {
  piezas = (await (await fetch('data/piezas.json')).json()).piezas;
  sierraMeta = await fetch('data/piezas/img/sierras.json').then((r) => r.json()).catch(() => sierraMeta);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* nada */ }
  if (!saved && DEV) saved = await fetch('/api/mapa-layout').then((r) => r.json()).then((j) => (j.pieces ? j : null)).catch(() => null);
  if (!saved) saved = await fetch('data/mapa.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  L = saved?.pieces ? saved : proposal();
  const base = proposal(); // piezas nuevas que no estaban en un diseño guardado
  for (const p of piezas) if (!L.pieces[p.id]) { L.pieces[p.id] = base.pieces[p.id] || { x: 0, y: 0, rot: 0, scale: 0.8 }; L.order.push(p.id); }
  L.sierras = { ...base.sierras, ...L.sierras };
  for (const p of piezas) { const im = new Image(); im.onload = draw; im.src = `data/piezas/img/${p.id}.jpg`; imgs[p.id] = im; }
  sierraImg = new Image(); sierraImg.onload = draw; sierraImg.src = 'data/piezas/img/sierras.jpg';
  resize(); fit(); panel();
  window.__editor = { get L() { return L; }, view, draw, setTool, tapAt, finishDraft };
}
addEventListener('resize', resize);
init().catch((e) => { side.textContent = 'Error: ' + e.message; console.error(e); });
