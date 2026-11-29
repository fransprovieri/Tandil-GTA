// Página de revisión de capturas de Street View por tramo de fachada.
// La elección se guarda en streetview/selection.json: { idTramo: "archivo.jpg" | null }
const $ = (s) => document.querySelector(s);
const review = await (await fetch('/streetview/review.json')).json();
let sel = await (await fetch('/api/sv-selection')).json();
// elección automática (tools/sv-auto.mjs): se muestra como "automática" hasta que la cambies
const auto = await fetch('/streetview/auto.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const isAuto = (id) => auto[id] && !auto[id].manual && auto[id].pick === sel[id];

// ---- orden: por calle y a lo largo de la calle ----
const byStreet = new Map();
for (const e of review) {
  if (!e.cands.length) continue;
  const k = e.street || '(sin nombre)';
  if (!byStreet.has(k)) byStreet.set(k, []);
  byStreet.get(k).push(e);
}
// primero las 4 calles de la plaza, después el resto
const PLAZA = ['General Pinto', 'General Rodríguez', 'Belgrano', 'Chacabuco'];
const rank = (s) => (PLAZA.includes(s) ? PLAZA.indexOf(s) : 10);
const streets = [...byStreet.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'es'));
for (const s of streets) {
  const list = byStreet.get(s);
  const d = [list[0].c[0] - list[0].a[0], list[0].c[1] - list[0].a[1]];
  const L = Math.hypot(...d) || 1;
  const dir = [d[0] / L, d[1] / L];
  const key = (e) => ((e.a[0] + e.c[0]) / 2) * dir[0] + ((e.a[1] + e.c[1]) / 2) * dir[1];
  // primero una vereda y después la de enfrente
  const side = (e) => Math.sign(-e.out[0] * dir[1] + e.out[1] * dir[0]);
  list.sort((x, y) => side(y) - side(x) || key(x) - key(y));
}
const order = streets.flatMap((s) => byStreet.get(s));
$('#s-total').textContent = order.length;
for (const s of streets) $('#f-street').insertAdjacentHTML('beforeend', `<option>${s}</option>`);

// ---- mapa ----
const all = review.flatMap((e) => [e.a, e.c]);
const minX = Math.min(...all.map((p) => p[0])) - 10, maxX = Math.max(...all.map((p) => p[0])) + 10;
const minY = Math.min(...all.map((p) => p[1])) - 10, maxY = Math.max(...all.map((p) => p[1])) + 10;
const svg = $('#map');
svg.setAttribute('viewBox', `${minX} ${-maxY} ${maxX - minX} ${maxY - minY}`);
const lines = new Map();
for (const e of order) {
  const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  l.setAttribute('x1', e.a[0]); l.setAttribute('y1', -e.a[1]); l.setAttribute('x2', e.c[0]); l.setAttribute('y2', -e.c[1]);
  l.classList.add('chunk');
  l.addEventListener('click', () => focusCard(order.indexOf(e), true));
  l.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'title')).textContent = `${e.street} · ${e.id}`;
  svg.appendChild(l); lines.set(e.id, l);
}
// plaza de referencia
svg.insertAdjacentHTML('afterbegin', '<circle cx="0" cy="0" r="6" fill="#3f7a46"/>');

// ---- tarjetas ----
const list = $('#list');
const cards = new Map();
let lastStreet = null;
for (const e of order) {
  if (e.street !== lastStreet) { list.insertAdjacentHTML('beforeend', `<h2 data-street="${e.street}">${e.street}</h2>`); lastStreet = e.street; }
  const card = document.createElement('div');
  card.className = 'card'; card.dataset.street = e.street;
  card.innerHTML = `<div class="top"><b>${e.street}</b><span>${e.L} m de frente · ${e.H.toFixed(0)} m de alto</span><span class="id">${e.id}</span><span class="state"></span></div><div class="opts"></div>`;
  const opts = card.querySelector('.opts');
  e.cands.forEach((c, i) => {
    const b = document.createElement('div');
    b.className = 'opt'; b.tabIndex = 0; b.dataset.rect = c.rect;
    b.title = `Captura ${i + 1} · ${c.date} · a ${c.dist} m · cubre ${c.hVis} m de alto`;
    b.innerHTML = `<img loading="lazy" src="/streetview/rect/${c.rect}" alt="Captura ${i + 1} del tramo ${e.id}"><span class="tag">${i + 1} · ${c.date}</span><button class="raw" type="button">original</button>`;
    b.addEventListener('click', (ev) => {
      if (ev.target.classList.contains('raw')) { showRaw(c.raw); return; }
      choose(e, c.rect);
    });
    opts.appendChild(b);
  });
  const none = document.createElement('button');
  none.className = 'none'; none.type = 'button'; none.textContent = 'Ninguna (fachada generada)';
  none.addEventListener('click', () => choose(e, null));
  opts.appendChild(none);
  card.addEventListener('click', () => focusCard(order.indexOf(e)));
  list.appendChild(card);
  cards.set(e.id, card);
}

function paint(e) {
  const card = cards.get(e.id), v = sel[e.id];
  card.querySelectorAll('.opt').forEach((o) => o.classList.toggle('on', v === o.dataset.rect));
  card.querySelector('.none').classList.toggle('on', v === null);
  card.querySelector('.state').textContent = (v === undefined ? 'sin revisar' : v === null ? 'ninguna' : 'con foto') + (v !== undefined && isAuto(e.id) ? ' (automática)' : '');
  card.querySelector('.state').style.color = v === undefined ? '' : v === null ? 'var(--no)' : 'var(--ok)';
  lines.get(e.id).setAttribute('stroke', v === undefined ? '#6b6f76' : v === null ? '#d06a5a' : '#5cc27a');
}
function stats() {
  const vals = order.map((e) => sel[e.id]);
  $('#s-done').textContent = vals.filter((v) => v !== undefined).length;
  $('#s-photo').textContent = vals.filter((v) => typeof v === 'string').length;
  $('#s-none').textContent = vals.filter((v) => v === null).length;
}
order.forEach(paint); stats();

let saveT = null;
function choose(e, v) {
  sel[e.id] = v; paint(e); stats();
  $('#saved').textContent = 'guardando…';
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    try {
      const r = await fetch('/api/sv-selection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sel) });
      $('#saved').textContent = r.ok ? 'guardado ' + new Date().toLocaleTimeString() : 'error al guardar';
    } catch { $('#saved').textContent = 'error al guardar (¿está corriendo npm run dev?)'; }
  }, 400);
}

// ---- foco y teclado ----
let cur = 0;
function visible(i) { const c = cards.get(order[i].id); return c.style.display !== 'none'; }
function focusCard(i, scroll = false) {
  if (i < 0 || i >= order.length) return;
  cards.get(order[cur].id).classList.remove('cur'); lines.get(order[cur].id).classList.remove('cur');
  cur = i;
  const c = cards.get(order[cur].id);
  c.classList.add('cur'); lines.get(order[cur].id).classList.add('cur');
  if (scroll) c.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function step(d) { let i = cur + d; while (i >= 0 && i < order.length && !visible(i)) i += d; focusCard(i, true); }
addEventListener('keydown', (ev) => {
  if (ev.target.tagName === 'SELECT') return;
  if ($('#lightbox').style.display === 'grid') { $('#lightbox').style.display = 'none'; return; }
  const e = order[cur];
  if (ev.key === 'j' || ev.key === 'ArrowDown') { step(1); ev.preventDefault(); }
  else if (ev.key === 'k' || ev.key === 'ArrowUp') { step(-1); ev.preventDefault(); }
  else if (ev.key === '0') { choose(e, null); step(1); }
  else if (/^[1-9]$/.test(ev.key) && e.cands[+ev.key - 1]) { choose(e, e.cands[+ev.key - 1].rect); step(1); }
});
focusCard(0);

function showRaw(file) { const lb = $('#lightbox'); lb.querySelector('img').src = '/streetview/raw/' + file; lb.style.display = 'grid'; }
$('#lightbox').addEventListener('click', () => ($('#lightbox').style.display = 'none'));

// ---- filtros ----
function applyFilter() {
  const st = $('#f-street').value, todo = $('#f-todo').checked;
  for (const e of order) cards.get(e.id).style.display = (!st || e.street === st) && (!todo || sel[e.id] === undefined || isAuto(e.id)) ? '' : 'none';
  document.querySelectorAll('h2').forEach((h) => (h.style.display = !st || h.dataset.street === st ? '' : 'none'));
}
$('#f-street').addEventListener('change', applyFilter);
$('#f-todo').addEventListener('change', applyFilter);
