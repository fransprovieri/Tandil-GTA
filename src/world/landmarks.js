// Edificios emblemáticos frente a la plaza (config.landmarks): iglesia con torres y
// cúpulas, Municipalidad y palacios con pórtico, balaustrada y cornisa.
// Usan texturas propias dibujadas por código y la forma real de OSM.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as G from '../lib/geo.js';
import { loadModel, saStyleTextures, frontWallZ } from './modelLoader.js';
import { MeshBuilder } from './geomutil.js';
import { facadeChunks } from './facades.js';
import { buildChurchFacade } from './churchFacade.js';

// ---------- texturas (1 módulo = 1 vano de ancho x 1 piso) ----------
function palaceTexture(ground) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#f2ece0'; g.fillRect(0, 0, 256, 320);
  // juntas de piedra
  g.strokeStyle = 'rgba(90,70,50,0.18)'; g.lineWidth = ground ? 3 : 1.5;
  for (let y = 0; y < 320; y += ground ? 32 : 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  // pilastras
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, 0, 22, 320); g.fillRect(234, 0, 22, 320);
  g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(22, 0, 3, 320); g.fillRect(231, 0, 3, 320);
  // ventana o puerta en arco
  const wx = 70, ww = 116, wy = ground ? 70 : 70, wh = ground ? 250 : 190;
  g.fillStyle = '#e6dccb'; g.beginPath(); g.moveTo(wx - 12, wy + wh); g.lineTo(wx - 12, wy + 30); g.arc(128, wy + 30, ww / 2 + 12, Math.PI, 0); g.lineTo(wx + ww + 12, wy + wh); g.fill();
  const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#2c3640'); gr.addColorStop(1, '#4c5d6b');
  g.fillStyle = ground ? '#3b2a20' : gr; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + 30); g.arc(128, wy + 30, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
  g.strokeStyle = '#e6dccb'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, wy - 20); g.lineTo(128, wy + wh); g.stroke();
  if (!ground) { g.beginPath(); g.moveTo(wx, wy + 70); g.lineTo(wx + ww, wy + 70); g.stroke(); }
  // clave del arco y balcón
  g.fillStyle = '#efe6d4'; g.fillRect(118, wy - 30, 20, 26);
  if (!ground) { g.fillStyle = '#d8ccb6'; g.fillRect(wx - 20, wy + wh, ww + 40, 14); for (let x = wx - 16; x < wx + ww + 20; x += 12) g.fillRect(x, wy + wh + 14, 6, 26); g.fillRect(wx - 20, wy + wh + 40, ww + 40, 10); }
  // friso
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 310, 256, 10);
  return c;
}
function churchTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, 256, 320);
  g.strokeStyle = 'rgba(80,80,80,0.12)'; g.lineWidth = 1.5;
  for (let y = 0; y < 320; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  // ventanas geminadas en arco (románico)
  for (const x of [80, 146]) {
    g.fillStyle = '#e4ddd0'; g.beginPath(); g.moveTo(x - 8, 250); g.lineTo(x - 8, 120); g.arc(x + 15, 120, 23, Math.PI, 0); g.lineTo(x + 38, 250); g.fill();
    g.fillStyle = '#3a4048'; g.beginPath(); g.moveTo(x, 245); g.lineTo(x, 120); g.arc(x + 15, 120, 15, Math.PI, 0); g.lineTo(x + 30, 245); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(0, 0, 16, 320); g.fillRect(240, 0, 16, 320);
  g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, 290, 256, 12);
  return c;
}
function tex(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

// recorta un polígono con un semiplano: conserva los puntos p con dot(p - origen, n) >= 0
function clipHalfPlane(poly, origin, n) {
  const out = [], side = (p) => G.dot(G.sub(p, origin), n);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) out.push(G.lerp2(a, b, sa / (sa - sb)));
  }
  return out;
}

export function createLandmarks(cfg, layout) {
  const specs = new Map((cfg.landmarks || []).map((l) => [l.id, l]));
  // altura de cada emblemático
  for (const b of layout.buildings) { const s = specs.get(b.id); if (s?.height) b.H = s.height; }
  const palaceG = new MeshBuilder(true), palaceU = new MeshBuilder(true), churchW = new MeshBuilder(true), naveW = new MeshBuilder(true);
  const stone = new MeshBuilder(true); // cornisas, frontones, cúpulas lisas
  const columns = [], balusters = [], flags = [];
  const domes = [];
  const P = (p, y) => [p[0], y, -p[1]];
  const plazaC = layout.plazaBlock ? G.centroid(layout.plazaBlock.lot) : [0, 0];

  // cara principal: la más larga de las que miran a la plaza
  function mainFace(poly) {
    let best = null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length], L = G.dist(a, c);
      const d = G.norm(G.sub(c, a)), out = [d[1], -d[0]], mid = G.lerp2(a, c, 0.5);
      const toward = G.dot(out, G.norm(G.sub(plazaC, mid)));
      const score = toward * L;
      if (toward > 0.5 && (!best || score > best.score)) best = { i, a, c, L, d, out, mid, score };
    }
    return best;
  }
  function box(mb, a, c, out, y0, y1, depth, col) {
    const o = G.mul(out, depth), a2 = G.add(a, o), c2 = G.add(c, o), n3 = [out[0], 0, -out[1]];
    mb.quad(P(a2, y0), P(c2, y0), P(c2, y1), P(a2, y1), n3, [[0, 0], [1, 0], [1, 1], [0, 1]], col);
    mb.quad(P(a, y1), P(a2, y1), P(c2, y1), P(c, y1), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
    mb.quad(P(a, y0), P(c, y0), P(c2, y0), P(a2, y0), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }

  // edificios reemplazados por un modelo 3D (ej. los campanarios dentro del modelo de la iglesia)
  const replaced = new Set();
  for (const s of specs.values()) if (s.model || s.facade) for (const id of s.replaces || []) replaced.add(id);
  const models = []; // {spec, polys}
  const facadesDetailed = []; // {spec, poly}

  // modelos sueltos ubicados por coordenadas (config.placedModels): esquina del modelo
  // en un punto, girado hacia un rumbo; los edificios que caen debajo no se dibujan
  const placed = (cfg.placedModels || []).map((s) => {
    // at: { lat, lon } o directamente { x, y } en metros del mapa
    const p = s.at.x !== undefined ? [s.at.x, s.at.y] : layout.P.toXY(s.at.lat, s.at.lon);
    const beta = THREE.MathUtils.degToRad(s.facing);       // rumbo hacia donde mira el frente
    const front = [Math.sin(beta), Math.cos(beta)];         // (este, norte)
    const right = [-front[1], front[0]];                    // derecha del frente visto desde afuera
    const [w, d] = s.footprint;
    // anchor 'front-right': la esquina frente-derecha del modelo va en el punto
    const fr = p, fl = G.sub(fr, G.mul(right, w)), br = G.sub(fr, G.mul(front, d)), bl = G.sub(fl, G.mul(front, d));
    const rect = G.ensureCCW([fr, fl, bl, br]);
    return { s, p, front, right, rect };
  });
  // un edificio del mapa queda tapado si la mayor parte de su planta cae dentro del modelo (antes sólo se
  // ocultaban los lotes generados y por el centro: los de OSM quedaban encimados con el modelo nuevo)
  const fracIn = (poly, rect) => {
    let xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const rx = rect.map((p) => p[0]), ry = rect.map((p) => p[1]);
    if (x1 < Math.min(...rx) || x0 > Math.max(...rx) || y1 < Math.min(...ry) || y0 > Math.max(...ry)) return 0;
    let tot = 0, ins = 0; const N = 12;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const q = [x0 + (x1 - x0) * (i + 0.5) / N, y0 + (y1 - y0) * (j + 0.5) / N];
      if (!G.pointInPoly(q, poly)) continue; tot++; if (G.pointInPoly(q, rect)) ins++;
    }
    return tot ? ins / tot : 0;
  };
  const placedIn = placed.map((m) => G.offsetPolygon(m.rect, m.rect.map(() => -0.5)));
  const upCache = new WeakMap(); // se consulta muchas veces por edificio: se calcula una sola
  const underPlaced = (poly) => {
    if (upCache.has(poly)) return upCache.get(poly);
    const c = G.centroid(poly);
    const v = placedIn.some((r) => G.pointInPoly(c, r) || fracIn(poly, r) > (cfg.placedHideFraction ?? 0.4));
    upCache.set(poly, v); return v;
  };

  // fachadas de casas hechas con Meshy desde Street View (config.facadeModels): el frente se
  // apoya en el mismo tramo de la captura (chunk), entre 'from' y 'to' metros, mirando a la calle
  const fChunks = (cfg.facadeModels || []).length ? facadeChunks(layout, cfg) : [];
  const fModels = (cfg.facadeModels || []).map((s) => {
    // la línea guardada (s.line = {a, c, out}) manda: los ids de los lotes de relleno cambian
    let ch = s.line ? { id: s.chunk, a: s.line.a, c: s.line.c, out: s.line.out, building: null } : fChunks.find((c) => c.id === s.chunk);
    if (!ch) { console.warn('facadeModels: no encuentro el tramo', s.chunk); return null; }
    if (s.line) { // edificio que ocupa ese frente (el que se oculta)
      const mid = G.lerp2(s.line.a, s.line.c, 0.5), probe = G.add(mid, G.mul(s.line.out, -1.5));
      const b = layout.buildings.find((x) => G.pointInPoly(probe, x.poly));
      ch = { ...ch, building: b?.id ?? null };
    }
    const d = G.norm(G.sub(ch.c, ch.a));
    let A = G.add(ch.a, G.mul(d, s.from ?? 0)), C = G.add(ch.a, G.mul(d, s.to ?? G.dist(ch.a, ch.c)));
    // pegar el frente a la línea de edificación (el edificio de OSM a veces viene retrasado)
    if (s.snapToLot !== false) {
      const mid = G.lerp2(A, C, 0.5);
      let best = null;
      for (const b of layout.blocks) for (let i = 0; i < b.lot.length; i++) {
        if (b.isZone[i]) continue;
        const p = b.lot[i], q = b.lot[(i + 1) % b.lot.length], e = G.norm(G.sub(q, p));
        if (Math.abs(G.dot(e, d)) < 0.97) continue; // paralela al frente
        const off = G.dot(G.sub(mid, p), ch.out);    // cuánto está el frente detrás de esa línea
        if (off <= 0.05 && off > -12 && G.distToSeg(mid, p, q) < 12 && (best === null || off > best)) best = off;
      }
      if (best !== null) { const sh = G.mul(ch.out, -best); A = G.add(A, sh); C = G.add(C, sh); }
    }
    return { s, ch, A, C, W: G.dist(A, C), out: ch.out };
  }).filter(Boolean);
  // se ocultan todos los edificios que caen detrás del frente de la casa nueva (un lote puede
  // tener varios: OSM + planta de satélite + relleno); se prueban puntos a 1 y 3 m del frente
  const hiddenByFacade = new Set();
  for (const m of fModels) {
    if (m.s.hideBuilding === false) continue;
    if (m.ch.building) hiddenByFacade.add(m.ch.building);
    for (const id of m.s.hide || []) hiddenByFacade.add(id); // torres del mapa corridas detrás del frente (las mismas)
    const pts = [];
    for (let t = 0.1; t <= 0.9; t += 0.2) for (const back of [1, 3]) pts.push(G.add(G.lerp2(m.A, m.C, t), G.mul(m.out, -back)));
    for (const b of layout.buildings) if (pts.some((p) => G.pointInPoly(p, b.poly))) hiddenByFacade.add(b.id);
  }

  function building(b, poly, roofs) {
    if (replaced.has(b.id)) return true; // no se dibuja: lo trae el modelo
    if (hiddenByFacade.has(b.id)) return true; // lo reemplaza una casa de facadeModels
    if (underPlaced(poly)) return true; // lo tapa un modelo ubicado por coordenadas
    const s = specs.get(b.id);
    if (!s) return false;
    if (s.model) {
      const polys = [poly, ...(s.replaces || []).map((id) => layout.buildings.find((x) => x.id === id)?.poly).filter(Boolean)];
      models.push({ spec: s, poly, polys });
      if (s.modelFit !== 'facade') return true;
      // modelo de fachada (iglesia): la nave se sigue dibujando atrás (su cara a la plaza
      // retrocede naveSetback metros para no tapar el modelo)
      // corte limpio: se descarta todo lo que está a menos de naveSetback de la línea de fachada
      // (desplazar una sola arista en una planta con quiebres dejaba astillas sueltas)
      // la nave arranca donde termina el fondo del modelo y no se sale de sus costados
      const fr = facadeFrame(s, poly);
      if (fr) {
        const back = s.naveSetback === 'auto' || s.naveSetback === undefined
          ? (s.modelBack || 0) + (s.modelDepthRatio ?? 0.3) * fr.W - (s.naveOverlap ?? 0.5)
          : s.naveSetback;
        poly = clipHalfPlane(poly, G.add(fr.f.a, G.mul(fr.f.out, -back)), G.mul(fr.f.out, -1));
        if (fr.side && poly.length >= 3) poly = clipHalfPlane(poly, fr.side.point, fr.side.n);
      }
      if (poly.length < 3) return true;
    }
    const col = new THREE.Color(s.color), H = b.H, n = poly.length;
    if (s.style === 'palace') {
      const floors = s.floors || Math.max(1, Math.round(H / 5)), fh = (H - 1.2) / floors; // 1.2 m de balaustrada
      const wall = H - 1.2;
      for (let i = 0; i < n; i++) {
        const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c);
        if (L < 0.05) continue;
        const d = G.norm(G.sub(c, a)), nrm = [d[1], 0, d[0]], out = [d[1], -d[0]];
        const bays = Math.max(1, Math.round(L / 4.2));
        palaceG.quad(P(a, 0), P(c, 0), P(c, fh), P(a, fh), nrm, [[0, 0], [bays, 0], [bays, 1], [0, 1]], col);
        palaceU.quad(P(a, fh), P(c, fh), P(c, wall), P(a, wall), nrm, [[0, 0], [bays, 0], [bays, floors - 1], [0, floors - 1]], col);
        // cornisa, balaustrada
        box(stone, a, c, out, wall - 0.35, wall, 0.45, col.clone().lerp(new THREE.Color(1, 1, 1), 0.3));
        box(stone, a, c, out, H - 0.15, H, 0.05, col);
        stone.quad(P(a, wall), P(c, wall), P(c, wall + 0.2), P(a, wall + 0.2), nrm, [[0, 0], [1, 0], [1, 1], [0, 1]], col);
        for (let t = 0.3; t < L - 0.2; t += 0.38) balusters.push({ p: G.add(G.lerp2(a, c, t / L), G.mul(out, -0.15)), y: wall + 0.2 });
        box(stone, a, c, out, 0, 0.6, 0.15, col.clone().multiplyScalar(0.85)); // zócalo
      }
      const f = mainFace(poly);
      if (f && s.portico) {
        // pórtico: 4 columnas, entablamento y frontón triangular
        const w = Math.min(14, f.L * 0.45), hcol = fh * 2 - 0.8, dep = 3.2;
        const m0 = G.sub(f.mid, G.mul(f.d, w / 2)), m1 = G.add(f.mid, G.mul(f.d, w / 2));
        for (let k = 0; k < 4; k++) columns.push({ p: G.add(G.lerp2(m0, m1, k / 3), G.mul(f.out, dep - 0.5)), h: hcol, r: 0.42 });
        const a2 = G.add(m0, G.mul(f.out, dep)), c2 = G.add(m1, G.mul(f.out, dep));
        box(stone, m0, m1, f.out, hcol, hcol + 1.1, dep + 0.2, col.clone().lerp(new THREE.Color(1, 1, 1), 0.25));
        const top = hcol + 1.1, apex = top + 2.2, mid2 = G.lerp2(a2, c2, 0.5), n3 = [f.out[0], 0, -f.out[1]];
        stone.quad(P(G.add(a2, G.mul(f.out, 0.2)), top), P(G.add(c2, G.mul(f.out, 0.2)), top), P(G.add(mid2, G.mul(f.out, 0.2)), apex), P(G.add(mid2, G.mul(f.out, 0.2)), apex), n3, [[0, 0], [1, 0], [1, 1], [0, 1]], col);
        // techo del frontón
        for (const [p, q] of [[m0, a2], [m1, c2]]) {
          const midIn = G.lerp2(m0, m1, 0.5);
          stone.quad(P(p, top), P(G.add(q, G.mul(f.out, 0.2)), top), P(G.add(mid2, G.mul(f.out, 0.2)), apex), P(midIn, apex), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col.clone().multiplyScalar(0.8));
        }
        // escalinata
        for (let k = 0; k < 4; k++) box(stone, G.sub(m0, G.mul(f.d, 1)), G.add(m1, G.mul(f.d, 1)), f.out, 0, 0.18 * (4 - k), dep + 0.6 + k * 0.45, col.clone().multiplyScalar(0.92));
      }
      if (f && s.flags) for (const t of [0.25, 0.75]) flags.push({ p: G.add(G.lerp2(f.a, f.c, t), G.mul(f.out, 1.2)), y: H, color: s.flagColors?.[t < 0.5 ? 0 : 1] ?? 0x75aadb });
      roofs(poly, H - 1.0, 0x8d8a85);
      return true;
    }
    if (s.style === 'church' || s.style === 'belltower') {
      for (let i = 0; i < n; i++) {
        const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c);
        if (L < 0.05) continue;
        const d = G.norm(G.sub(c, a)), nrm = [d[1], 0, d[0]], out = [d[1], -d[0]];
        const bays = Math.max(1, Math.round(L / 4)), fl = H / 5;
        if (s.naveTexture) {
          // costados con la foto real (Street View) en la paleta de Meshy + cornisa dorada y zócalo
          const tw = s.naveTextureWidth || 6.3, trim = new THREE.Color(s.facade?.trim ?? 0xc6a35a);
          naveW.quad(P(a, 0), P(c, 0), P(c, H), P(a, H), nrm, [[0, 0], [L / tw, 0], [L / tw, 1], [0, 1]], new THREE.Color(1, 1, 1));
          box(stone, a, c, out, H - 0.45, H, 0.4, trim);
          box(stone, a, c, out, H * 0.55, H * 0.55 + 0.25, 0.2, trim.clone().lerp(new THREE.Color(1, 1, 1), 0.35));
          box(stone, a, c, out, 0, 0.9, 0.18, new THREE.Color(s.naveBaseColor ?? 0xa89a86));
        } else {
          churchW.quad(P(a, 0), P(c, 0), P(c, H), P(a, H), nrm, [[0, 0], [bays, 0], [bays, fl], [0, fl]], col);
          box(stone, a, c, out, H - 0.4, H, 0.35, col);
        }
        if (s.style === 'belltower') box(stone, a, c, out, H * 0.62, H * 0.62 + 0.35, 0.3, col);
      }
      const cc = G.centroid(poly);
      if (s.style === 'belltower') {
        const r = Math.sqrt(Math.abs(G.signedArea(poly))) * 0.5;
        domes.push({ p: cc, y: H, r: r * 0.95, h: s.domeHeight || r * 3.2, col });
      } else if (s.model) {
        // la fachada la pone el modelo 3D
      } else if (s.facade) {
        facadesDetailed.push({ spec: s, poly }); // fachada detallada (churchFacade.js)
      } else {
        const f = mainFace(poly);
        if (f) { // frontón de la fachada principal
          const m0 = G.add(f.a, G.mul(f.out, 0.05)), m1 = G.add(f.c, G.mul(f.out, 0.05)), mid = G.lerp2(m0, m1, 0.5), n3 = [f.out[0], 0, -f.out[1]];
          stone.quad(P(m0, H), P(m1, H), P(mid, H + f.L * 0.28), P(mid, H + f.L * 0.28), n3, [[0, 0], [1, 0], [1, 1], [0, 1]], col);
        }
        if (s.centralTower) {
          // torre central entre los dos campanarios
          const towers = (cfg.landmarks || []).filter((l) => l.style === 'belltower').map((l) => layout.buildings.find((x) => x.id === l.id)).filter(Boolean);
          const tc = towers.length === 2 ? G.lerp2(G.centroid(towers[0].poly), G.centroid(towers[1].poly), 0.5) : cc;
          const w = s.centralTower.width || 5;
          const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [tc[0] + x * w / 2, tc[1] + y * w / 2]);
          const th = s.centralTower.height;
          for (let i = 0; i < 4; i++) {
            const a = sq[i], c = sq[(i + 1) % 4], d = G.norm(G.sub(c, a)), nrm = [d[1], 0, d[0]], out = [d[1], -d[0]];
            churchW.quad(P(a, H - 2), P(c, H - 2), P(c, th), P(a, th), nrm, [[0, 0], [1, 0], [1, (th - H + 2) / 5], [0, (th - H + 2) / 5]], col);
            box(stone, a, c, out, th - 0.4, th, 0.35, col);
          }
          domes.push({ p: tc, y: th, r: w * 0.5, h: w * 1.7, col });
        }
      }
      roofs(poly, H, 0x9a948b);
      return true;
    }
    return false;
  }

  // Modelo 3D propio (GLB, p. ej. exportado de Meshy): se escala al ancho real de la
  // fachada según OSM, se apoya en el piso y se gira para que el frente mire a la plaza.
  // Modos (spec.modelFit):
  //  'facade'    → modelo de fachada (iglesia): ancho entre los campanarios de OSM, frente
  //                sobre la línea de fachada, la nave queda atrás.
  //  'footprint' → edificio completo (Municipalidad): ancho y fondo de la planta OSM,
  //                alto = spec.height. El frente (+Z del modelo) mira a la plaza.
  // Ajustes finos: modelRotation (°), modelOffset [x, y, z] en metros, modelScale.
  // ubicación de un modelo de fachada: línea de fachada, centro, ancho y lado de la esquina
  function facadeFrame(s, poly) {
    const f = mainFace(poly);
    if (!f) return null;
    const towers = (s.replaces || []).map((id) => layout.buildings.find((x) => x.id === id)).filter(Boolean).map((b) => G.centroid(b.poly));
    const mid = towers.length === 2 ? G.lerp2(towers[0], towers[1], 0.5) : f.mid;
    let center = G.add(f.a, G.mul(f.d, G.dot(G.sub(mid, f.a), f.d)));          // sobre la línea de fachada
    let W = s.facade?.width || (towers.length === 2 ? Math.abs(G.dot(G.sub(towers[1], towers[0]), f.d)) * (s.towerSpacingRatio || 1.35) : Math.min(f.L, 24));
    let side = null;
    // modelWidth: 'face' = el modelo ocupa todo el frente del edificio (de esquina a medianera)
    if (s.modelWidth === 'face') {
      W = f.L * (s.modelWidthFactor || 1); center = f.mid;
      if (s.modelAnchorCorner) {
        // apoyar el modelo contra la esquina: el extremo del frente que toca otra calle
        const cross = layout.blocks.flatMap((bk) => bk.lot.map((p, i) => [p, bk.lot[(i + 1) % bk.lot.length], bk.isZone[i]])).filter(([p, q, z]) => !z && Math.abs(G.dot(G.norm(G.sub(q, p)), f.d)) < 0.5);
        const dCorner = (pt) => Math.min(...cross.map(([p, q]) => G.distToSeg(pt, p, q)));
        const [corner, other] = dCorner(f.a) < dCorner(f.c) ? [f.a, f.c] : [f.c, f.a];
        const dir = G.norm(G.sub(other, corner)), gap = s.modelCornerGap || 0;
        center = G.add(corner, G.mul(dir, W / 2 + gap));
        side = { point: G.add(corner, G.mul(dir, gap)), n: dir }; // costado del modelo hacia la esquina
      }
    }
    // atrio: la fachada retrocede modelBack metros desde la línea de edificación
    if (s.modelBack) center = G.add(center, G.mul(f.out, -s.modelBack));
    return { f, center, W, side };
  }

  function placeModel(m, out, renderer) {
    const s = m.spec;
    const f = mainFace(m.poly) || { d: [1, 0], out: [0, -1], a: m.poly[0], mid: G.centroid(m.poly), L: 20 };
    const pts = m.polys.flat();
    const alongD = pts.map((p) => G.dot(p, f.d)), alongO = pts.map((p) => G.dot(p, f.out));
    let W = Math.max(...alongD) - Math.min(...alongD);
    const D = Math.max(...alongO) - Math.min(...alongO);
    let center = G.add(G.mul(f.d, (Math.max(...alongD) + Math.min(...alongD)) / 2), G.mul(f.out, (Math.max(...alongO) + Math.min(...alongO)) / 2));
    const facadeMode = s.modelFit === 'facade';
    // 'exact': el modelo ya viene en metros reales con el origen en el medio de la línea de
    // fachada (hecho en Blender sobre la planta de OSM): ni escala ni recentrado
    const exactMode = s.modelFit === 'exact';
    // modelOrigin: punto del mapa donde va el origen del modelo (si el frente de OSM tiene quiebres)
    if (exactMode) center = G.add(s.modelOrigin || f.mid, G.mul(f.out, -(s.modelBack || 0))); // modelBack: retiro (atrio) en m
    if (facadeMode) {
      const fr = facadeFrame(s, m.poly);
      if (fr) { center = fr.center; W = fr.W; }
    }
    const holder = new THREE.Group(); holder.name = 'modelo ' + (s.name || s.id);
    const o3 = [f.out[0], -f.out[1]], rot = Math.atan2(o3[0], o3[1]);
    holder.rotation.y = rot + THREE.MathUtils.degToRad(s.modelRotation || 0);
    holder.position.set(center[0] + (s.modelOffset?.[0] || 0), s.modelOffset?.[1] || 0, -center[1] - (s.modelOffset?.[2] || 0));
    out.push(holder);
    loadModel(s.model).then(({ object: model }) => {
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      if (s.saStyle) saStyleTextures(model, s.saStyle);
      if (exactMode) { holder.add(model); console.log(`modelo ${s.name}: exacto, ${size.x.toFixed(1)} x ${size.z.toFixed(1)} m, ${size.y.toFixed(1)} m de alto`); return; }
      // modelHeight: alto real (m) cuando la IA deformó las proporciones (imagen cuadrada)
      if (facadeMode && s.modelHeight) { const k = s.modelScale || W / size.x; model.scale.set(k, s.modelHeight / size.y, k); }
      else if (facadeMode) model.scale.setScalar(s.modelScale || W / size.x);
      else if (s.modelScale) model.scale.setScalar(s.modelScale);
      else model.scale.set(W / size.x, (s.height || (W / size.x) * size.y) / size.y, D / size.z);
      const box2 = new THREE.Box3().setFromObject(model), c2 = box2.getCenter(new THREE.Vector3());
      // fachada: el frente del modelo queda un poco adelante de la línea de edificación
      model.position.sub(new THREE.Vector3(c2.x, box2.min.y, facadeMode ? box2.max.z - (s.modelFront ?? 0.6) : c2.z));
      holder.add(model);
      console.log(`modelo ${s.name}: ${W.toFixed(1)} m de ancho, ${(box2.max.y - box2.min.y).toFixed(1)} m de alto`);
    }).catch((e) => {
      console.warn('No se pudo cargar', s.model, '— se usa la versión generada.', e?.message || e);
      if (facadeMode && s.facade) placeFacade(m, out, renderer, holder.parent || null);
    });
    // colisión: fachada = bloque al frente; edificio completo = paredes de la planta OSM
    if (facadeMode) {
      const depth = 8, cs = Math.cos(rot), sn = Math.sin(rot), lz = -depth / 2 + 0.6;
      (out.boxes ||= []).push({ type: 'box', x: center[0] + lz * sn, z: -center[1] + lz * cs, y: 8, hx: W / 2, hy: 8, hz: depth / 2, rot });
    } else for (const pl of m.polys) {
      const mb = new MeshBuilder();
      for (let i = 0; i < pl.length; i++) {
        const a = pl[i], c = pl[(i + 1) % pl.length], d = G.norm(G.sub(c, a));
        mb.quad(P(a, 0), P(c, 0), P(c, 12), P(a, 12), [d[1], 0, d[0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      (out.trimeshes ||= []).push(mb.build());
    }
  }

  // fachada detallada: centrada entre los campanarios de OSM (si están), sobre la línea de fachada
  function placeFacade(m, out, renderer, sceneParent = null) {
    const s = m.spec, f = mainFace(m.poly);
    if (!f) return;
    const built = buildChurchFacade(s, renderer);
    const towers = (s.replaces || []).map((id) => layout.buildings.find((x) => x.id === id)).filter(Boolean).map((b) => G.centroid(b.poly));
    let center = f.mid, W = Math.min(f.L, 24);
    if (towers.length === 2) {
      const mid = G.lerp2(towers[0], towers[1], 0.5);
      center = G.add(f.a, G.mul(f.d, G.dot(G.sub(mid, f.a), f.d)));          // proyectado sobre la línea de fachada
      W = Math.abs(G.dot(G.sub(towers[1], towers[0]), f.d)) * (24 / 18);       // las torres están a ±9 unidades
    }
    if (s.facade.width) W = s.facade.width;
    const k = W / built.width;
    const holder = new THREE.Group(); holder.name = 'fachada ' + (s.name || s.id);
    const o3 = [f.out[0], -f.out[1]];
    const rot = Math.atan2(o3[0], o3[1]);
    holder.rotation.y = rot; holder.scale.setScalar(k);
    holder.position.set(center[0], 0, -center[1]);
    holder.add(built.mesh);
    if (sceneParent) { sceneParent.add(holder); return; } // reemplazo tardío (falló el modelo)
    out.push(holder);
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const c of built.colliders) {
      const lx = c.x * k, lz = c.z * k;
      (out.boxes ||= []).push({ type: 'box', x: center[0] + lx * cs + lz * sn, z: -center[1] - lx * sn + lz * cs, y: c.hy * k, hx: c.hx * k, hy: c.hy * k, hz: c.hz * k, rot });
    }
    console.log(`fachada ${s.name}: ancho ${W.toFixed(1)} m, alto total ~${(39 * k).toFixed(1)} m`);
  }

  function build(renderer) {
    const out = [];
    for (const m of models) placeModel(m, out, renderer);
    for (const m of placed) {
      const holder = new THREE.Group(); holder.name = 'modelo ' + m.s.name;
      holder.position.set(m.p[0], m.s.y ?? 0, -m.p[1]);
      holder.rotation.y = Math.PI - THREE.MathUtils.degToRad(m.s.facing); // +Z local -> rumbo 'facing'
      out.push(holder);
      loadModel(m.s.model).then(({ object }) => {
        object.scale.setScalar(m.s.modelScale ?? 1); // sin modelScale = escala exacta (modelos de Blender)
        const bx = new THREE.Box3().setFromObject(object);
        // esquina frente-derecha (x máx, z máx) al origen, base en el piso
        // anchor: [x, z] del modelo que va en el punto (los de Blender: la esquina está en 0,0 y
        // toldos/balcones sobresalen de la caja); sin anchor = esquina de la caja
        if (m.s.anchor) object.position.sub(new THREE.Vector3(m.s.anchor[0], bx.min.y, m.s.anchor[1]));
        else object.position.sub(new THREE.Vector3(bx.max.x, bx.min.y, bx.max.z));
        holder.add(object);
      }).catch((e) => console.warn('No se pudo cargar', m.s.model, e?.message || e));
      const mb = new MeshBuilder();
      for (let i = 0; i < 4; i++) {
        const a = m.rect[i], c = m.rect[(i + 1) % 4], d = G.norm(G.sub(c, a));
        mb.quad(P(a, 0), P(c, 0), P(c, 12), P(a, 12), [d[1], 0, d[0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      (out.trimeshes ||= []).push(mb.build());
    }
    for (const m of fModels) {
      const s = m.s, mid = G.lerp2(m.A, m.C, 0.5), o3 = [m.out[0], -m.out[1]], rot = Math.atan2(o3[0], o3[1]);
      const holder = new THREE.Group(); holder.name = 'casa ' + (s.name || s.chunk);
      holder.position.set(mid[0], 0, -mid[1]); holder.rotation.y = rot; // +Z local = hacia la calle
      out.push(holder);
      loadModel(s.model).then(({ object }) => {
        if (s.saStyle) saStyleTextures(object, s.saStyle);
        const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
        const k = m.W / size.x;
        object.scale.set(k, (s.height ? s.height / size.y : k), s.depth ? s.depth / size.z : k);
        const bx = new THREE.Box3().setFromObject(object), c = bx.getCenter(new THREE.Vector3());
        // plano de la pared: percentil alto de la profundidad de los vértices (los toldos,
        // balcones y franjas de vereda que sobresalen son pocos vértices y no cuentan)
        const wallZ = frontWallZ(object);
        object.position.sub(new THREE.Vector3(c.x, bx.min.y, wallZ - (s.front ?? 0.05)));
        holder.add(object);
        console.log(`casa ${s.name}: ${m.W.toFixed(1)} x ${(bx.max.y - bx.min.y).toFixed(1)} m`);
      }).catch((e) => console.warn('No se pudo cargar', s.model, e?.message || e));
      // colisión: bloque detrás de la línea de frente
      const depth = s.collideDepth ?? 4, cs = Math.cos(rot), sn = Math.sin(rot), lz = -depth / 2;
      (out.boxes ||= []).push({ type: 'box', x: mid[0] + lz * sn, z: -mid[1] + lz * cs, y: 4, hx: m.W / 2, hy: 4, hz: depth / 2, rot });
    }
    for (const m of facadesDetailed) placeFacade(m, out, renderer);
    const palMatG = new THREE.MeshStandardMaterial({ map: tex(palaceTexture(true), renderer), vertexColors: true, roughness: 0.85 });
    const palMatU = new THREE.MeshStandardMaterial({ map: tex(palaceTexture(false), renderer), vertexColors: true, roughness: 0.85 });
    const chMat = new THREE.MeshStandardMaterial({ map: tex(churchTexture(), renderer), vertexColors: true, roughness: 0.85 });
    const stMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    const naveSpec = (cfg.landmarks || []).find((l) => l.naveTexture);
    let naveMat = chMat;
    if (naveSpec) {
      const t = new THREE.TextureLoader().load(naveSpec.naveTexture);
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      naveMat = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.85 });
    }
    for (const [mb, m, name] of [[palaceG, palMatG, 'emblematicos pb'], [palaceU, palMatU, 'emblematicos pisos'], [churchW, chMat, 'iglesia'], [naveW, naveMat, 'iglesia nave'], [stone, stMat, 'detalles emblematicos']]) {
      const mesh = new THREE.Mesh(mb.build(), m); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; out.push(mesh);
    }
    const white = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.7 });
    if (columns.length) {
      const geo = mergeGeometries([new THREE.CylinderGeometry(0.34, 0.4, 1, 14).translate(0, 0.5, 0)]);
      const im = new THREE.InstancedMesh(geo, white, columns.length), M = new THREE.Matrix4();
      columns.forEach((c, i) => { M.makeScale(1, c.h, 1).setPosition(c.p[0], 0, -c.p[1]); im.setMatrixAt(i, M); });
      im.name = 'columnas'; im.castShadow = true; out.push(im);
      out.colliders = columns.map((c) => ({ type: 'cyl', x: c.p[0], z: -c.p[1], r: c.r, h: c.h, y0: 0 }));
    }
    if (balusters.length) {
      const geo = new THREE.BoxGeometry(0.13, 0.8, 0.13).translate(0, 0.4, 0); // balaustre simple (12 triángulos)
      const im = new THREE.InstancedMesh(geo, white, balusters.length), M = new THREE.Matrix4();
      balusters.forEach((b, i) => { M.makeTranslation(b.p[0], b.y, -b.p[1]); im.setMatrixAt(i, M); });
      im.name = 'balaustres'; im.castShadow = true; out.push(im);
    }
    for (const d of domes) {
      const prof = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10; prof.push(new THREE.Vector2(d.r * Math.sin(Math.acos(t)) * (1 - 0.15 * t), d.h * t)); }
      const dome = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), new THREE.MeshStandardMaterial({ color: d.col.clone().multiplyScalar(0.9), roughness: 0.7 }));
      dome.position.set(d.p[0], d.y, -d.p[1]); dome.castShadow = true; dome.name = 'cupula'; out.push(dome);
      const spire = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.12, 2.5, 6).translate(0, 1.25, 0), new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(0, 2.9, 0), new THREE.BoxGeometry(0.5, 0.08, 0.08).translate(0, 3.05, 0)]), new THREE.MeshStandardMaterial({ color: 0x6e6a64, metalness: 0.5, roughness: 0.4 }));
      spire.position.set(d.p[0], d.y + d.h, -d.p[1]); out.push(spire);
    }
    for (const f of flags) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 6, 6).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6 }));
      pole.position.set(f.p[0], f.y, -f.p[1]); out.push(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1).translate(0.9, 0, 0), new THREE.MeshStandardMaterial({ color: f.color, side: THREE.DoubleSide, roughness: 0.9 }));
      flag.position.set(f.p[0], f.y + 5.3, -f.p[1]); out.push(flag);
    }
    return out;
  }
  // edificios que ya maneja este módulo (no los toca el asignador automático)
  const claims = (b) => specs.has(b.id) || replaced.has(b.id) || hiddenByFacade.has(b.id) || (b.source !== 'osm' && underPlaced(b.poly));
  return { has: (id) => specs.has(id), building, build, claims };
}
