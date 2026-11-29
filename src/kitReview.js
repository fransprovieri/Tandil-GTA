// Página para vetar módulos del kit de fachadas (guarda en streetview/kit-veto.json)
const NAMES = {
  local: 'Planta baja: locales', casa: 'Planta baja: casas', antiguo: 'Pisos: edificio antiguo',
  depto: 'Pisos: departamentos', torre: 'Pisos: torre moderna', remate: 'Remates / cornisas', liso: 'Pared lisa (medianeras)',
};
const sel = await (await fetch('/tools/kit-selection.json')).json();
const index = await (await fetch('/streetview/kit_cand/index.json')).json();
const byNum = new Map(index.map((i) => [+i.name.replace(/\D/g, ''), i]));
let veto = await (await fetch('/api/kit-veto')).json();
const main = document.getElementById('main');
let total = 0;
for (const [kind, nums] of Object.entries(sel)) {
  if (kind.startsWith('_')) continue;
  main.insertAdjacentHTML('beforeend', `<h2>${NAMES[kind] || kind} <small>(${nums.length})</small></h2>`);
  const grid = document.createElement('div'); grid.className = 'grid';
  for (const n of nums) {
    const it = byNum.get(n); if (!it) continue;
    const id = `${kind}_${n}`; total++;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mod' + (veto[id] ? ' off' : '');
    b.innerHTML = `<img src="/streetview/kit_cand/${it.name}" alt="Módulo ${id}" loading="lazy"><span class="tag">${n}</span>`;
    b.addEventListener('click', () => { if (veto[id]) delete veto[id]; else veto[id] = true; b.classList.toggle('off', !!veto[id]); save(); });
    grid.appendChild(b);
  }
  main.appendChild(grid);
}
const count = () => { document.getElementById('n-off').textContent = Object.keys(veto).length; document.getElementById('n-all').textContent = total; };
count();
let t;
function save() {
  count(); document.getElementById('saved').textContent = 'guardando…';
  clearTimeout(t);
  t = setTimeout(async () => {
    const r = await fetch('/api/kit-veto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(veto) }).catch(() => null);
    document.getElementById('saved').textContent = r?.ok ? 'guardado ' + new Date().toLocaleTimeString() : 'error al guardar';
  }, 300);
}
