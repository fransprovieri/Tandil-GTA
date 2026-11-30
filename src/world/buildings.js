import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { flatPoly, merge, MeshBuilder } from './geomutil.js';
import { MAX_CHUNK } from './facades.js';
import { createKitFacades } from './kitFacades.js';
import { createLandmarks } from './landmarks.js';
import { createAutoFacades } from './autoFacades.js';
import { paintFacade } from './facadePainter.js';

// ---------- texturas de fachada generadas por código (fase 1) ----------
// Atlas de 4x4 "módulos" (1 módulo = 1 ventana de ancho x 1 piso). Blanco = pared,
// se tiñe con el color de vertex de cada edificio.
const BAY = 3.2; // ancho de un módulo de fachada en metros

function rnd(seed) { return G.rng(seed); }

function upperAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), r = rnd(11), s = 128;
  g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = i * s, y = j * s;
    // línea de losa
    g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(x, y + s - 8, s, 4);
    const kind = r();
    const wx = x + 26, ww = s - 52, wy = y + 22, wh = s - 50;
    // marco
    g.fillStyle = '#d9d4cb'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 12);
    // vidrio
    const gr = g.createLinearGradient(0, wy, 0, wy + wh);
    gr.addColorStop(0, '#3b4a57'); gr.addColorStop(1, '#6d8090');
    g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(wx + 4, wy + 4, ww * 0.35, wh - 8);
    // persiana (cerrada en parte)
    const closed = kind < 0.35 ? 0.15 + r() * 0.85 : kind < 0.55 ? 1 : 0;
    if (closed > 0) {
      g.fillStyle = '#9a8f80';
      g.fillRect(wx, wy, ww, wh * closed);
      g.fillStyle = 'rgba(0,0,0,0.15)';
      for (let yy = wy; yy < wy + wh * closed; yy += 5) g.fillRect(wx, yy, ww, 1);
    }
    // parteluz
    g.fillStyle = '#d9d4cb'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
    // balcón
    if (r() < 0.3) {
      g.fillStyle = '#5b5550'; g.fillRect(x + 14, y + s - 34, s - 28, 3);
      for (let xx = x + 14; xx < x + s - 14; xx += 8) g.fillRect(xx, y + s - 34, 2, 26);
      g.fillStyle = '#cfc9bf'; g.fillRect(x + 10, y + s - 10, s - 20, 6);
    } else {
      g.fillStyle = '#e6e1d8'; g.fillRect(wx - 8, wy + wh + 5, ww + 16, 6); // alféizar
    }
  }
  return c;
}

function groundAtlas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d'), r = rnd(23), s = 128;
  g.fillStyle = '#f0ece6'; g.fillRect(0, 0, 512, 160);
  // zócalo
  g.fillStyle = '#8f877c'; g.fillRect(0, 148, 512, 12);
  for (let i = 0; i < 4; i++) {
    const x = i * s, kind = i;
    if (kind === 0 || kind === 2) { // vidriera de local
      g.fillStyle = '#4b5966'; g.fillRect(x + 8, 34, s - 16, 112);
      g.fillStyle = 'rgba(255,240,210,0.25)'; g.fillRect(x + 12, 60, s - 24, 80);
      g.fillStyle = '#3a3633'; g.fillRect(x + 8, 34, s - 16, 4); g.fillRect(x + s / 2 - 2, 34, 4, 112);
      // cartel
      g.fillStyle = ['#b23a2e', '#2e5fa3', '#d8a72c', '#2f7a4a'][Math.floor(r() * 4)];
      g.fillRect(x + 6, 10, s - 12, 20);
    } else if (kind === 1) { // persiana metálica
      g.fillStyle = '#a7a8a6'; g.fillRect(x + 8, 30, s - 16, 118);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let yy = 32; yy < 148; yy += 6) g.fillRect(x + 8, yy, s - 16, 2);
    } else { // puerta de entrada + ventana
      g.fillStyle = '#5a3c28'; g.fillRect(x + 14, 40, 44, 108);
      g.fillStyle = '#c8a24a'; g.fillRect(x + 50, 92, 4, 6);
      g.fillStyle = '#d9d4cb'; g.fillRect(x + 68, 40, 50, 66);
      g.fillStyle = '#44525e'; g.fillRect(x + 72, 44, 42, 58);
    }
  }
  return c;
}

// medianera (pared ciega contra el vecino): revoque gris manchado, parches de ladrillo a la
// vista, chorreados y la marca de techos viejos. 256 px = 4 m, se repite; el color lo da el vértice.
function medianeraAtlas() {
  // 256 px = 8 m (ver medTex.repeat): revoque/hormigón con juntas de encofrado verticales, una
  // banda horizontal con su sombra (como un borde) cada 4 m, manchas y chorreados. Sin ladrillos.
  const S = 512, PXM = S / 16, c = document.createElement('canvas'); c.width = c.height = S; // 16 m
  const g = c.getContext('2d'), r = rnd(57);
  g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { const rr = 2 + r() * 10, v = 175 + r() * 70; g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.12)`; g.beginPath(); g.ellipse(r() * S, r() * S, rr, rr * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2); g.fill(); }
  // paños de encofrado: juntas verticales cada 2 m (línea oscura + luz al lado)
  for (let x = 0; x < S; x += 4 * PXM) { g.fillStyle = 'rgba(40,36,30,0.18)'; g.fillRect(x, 0, 2, S); g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(x + 2, 0, 1, S); }
  // banda horizontal saliente cada 4 m: canto claro arriba, sombra que cae abajo
  for (let y = 8 * PXM - 6; y < S; y += 8 * PXM) {
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, y, S, 2);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + 2, S, 6);
    const gr = g.createLinearGradient(0, y + 8, 0, y + 30); gr.addColorStop(0, 'rgba(30,26,22,0.3)'); gr.addColorStop(1, 'rgba(30,26,22,0)');
    g.fillStyle = gr; g.fillRect(0, y + 8, S, 22);
  }
  // chorreados que bajan de las bandas y manchas de humedad
  for (let i = 0; i < 70; i++) { const x = r() * S, y = Math.floor(r() * 2) * 8 * PXM + 8 * PXM + 2; g.fillStyle = `rgba(55,48,40,${0.04 + r() * 0.08})`; g.fillRect(x, y % S, 1 + r() * 3, 20 + r() * 120); }
  return c;
}

// ---------- mosaicos pintados estilo SA (mismo pintor que el edificio moldeable) ----------
// Para todo frente que no tiene modelo ni moldeable, contrafrentes y torres: se repiten en la
// pared sin costuras. Pisos: 3 ventanas x 3 pisos (9,6 x 3 pisos). Planta baja: 9,6 x 1 planta.
// La pared se pinta casi blanca: el color de cada edificio lo da el vértice.
const TILE_W = 9.6;
function paintedTiles(B, dirt) {
  const fh = B.floorHeight, wall = 0xe9e5dd, upper = [], ground = [];
  const winSets = [['winNew', 'winNew', 'winNew'], ['winOld', 'winOld', 'winOld'], ['winNew', 'winBars', 'winNew'], ['winOld', 'winNew', 'winOld']];
  winSets.forEach((set, vi) => {
    const ops = [], shadows = [];
    for (let f = 0; f < 3; f++) {
      shadows.push({ v: f * fh + 0.02, len: 0.35, a: 0.35 });
      for (let i = 0; i < 3; i++) { const uc = 1.6 + i * 3.2, ww = set[i] === 'winOld' ? 1.15 : 1.45, sill = set[i] === 'winOld' ? 0.45 : 0.9, wh = set[i] === 'winOld' ? 2.1 : 1.5;
        ops.push({ type: set[i], u0: uc - ww / 2, v0: f * fh + sill, u1: uc + ww / 2, v1: f * fh + sill + wh }); }
    }
    upper.push(paintFacade({ w: TILE_W, H: 3 * fh, ops, shadows, base: vi % 2 ? 'stucco' : 'concrete', wall, seed: 300 + vi, dirt, tile: { edges: false, top: false, bottom: false } }));
  });
  const gH = B.floorHeight + B.groundFloorExtra;
  const gSets = [
    [{ type: 'shop', u0: 0.3, v0: 0.4, u1: 4.4, v1: gH - 1.0 }, { type: 'sign', u0: 0.2, v0: gH - 0.9, u1: 4.5, v1: gH - 0.35 }, { type: 'doorNew', u0: 4.7, v0: 0, u1: 5.7, v1: 2.4 }, { type: 'shop', u0: 6.0, v0: 0.4, u1: 9.3, v1: gH - 1.0 }, { type: 'sign', u0: 5.9, v0: gH - 0.9, u1: 9.4, v1: gH - 0.35 }],
    [{ type: 'shop', u0: 0.3, v0: 0.4, u1: 6.4, v1: gH - 1.0 }, { type: 'shutter', u0: 0.3, v0: gH - 2.0, u1: 6.4, v1: gH - 1.0 }, { type: 'sign', u0: 0.2, v0: gH - 0.9, u1: 6.5, v1: gH - 0.35 }, { type: 'doorOld', u0: 7.3, v0: 0, u1: 8.6, v1: 3.0 }],
    [{ type: 'doorOld', u0: 0.6, v0: 0, u1: 1.9, v1: 3.0 }, { type: 'winBars', u0: 3.3, v0: 1.0, u1: 4.5, v1: 3.2 }, { type: 'winBars', u0: 5.9, v0: 1.0, u1: 7.1, v1: 3.2 }, { type: 'garage', u0: 7.8, v0: 0, u1: 9.4, v1: 2.4 }],
  ];
  gSets.forEach((ops, vi) => ground.push(paintFacade({ w: TILE_W, H: gH, ops, shadows: [{ v: gH - 0.05, len: 0.4, a: 0.45 }], base: 'stucco', ground: vi < 2 ? { kind: 'tiles', color: 0x9a8f80 } : null, groundTop: 0.9, wall, seed: 400 + vi, dirt, tile: { edges: false, top: false, bottom: true } })));
  return { upper, ground };
}

function canvasTex(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

// ---------- geometría ----------
// facades: contenido de public/facades/facades.json (fotos elegidas de Street View) o null
// kit: contenido de public/kit/kit.json (módulos estilo San Andreas) o null
export function buildBuildings(layout, cfg, renderer, mats, facades = null, kit = null) {
  const B = cfg.buildings, F = cfg.facades;
  const kitF = F.mode === 'kit' && kit ? createKitFacades(kit, cfg, layout) : null;
  const landmarks = createLandmarks(cfg, layout); // ajusta la altura de los emblemáticos
  const auto = createAutoFacades(cfg, layout, landmarks.claims); // casas de Meshy asignadas solas
  const upper = new MeshBuilder(true), ground = new MeshBuilder(true), blank = new MeshBuilder(true);
  // modo 'pintado': fachadas de mosaicos pintados estilo SA (en vez de fotos o módulos de foto)
  const painted = F.mode === 'pintado';
  const PT = painted ? paintedTiles(B, cfg.autoFacades?.fillerDirt ?? 0.6) : null;
  const upperP = PT ? PT.upper.map(() => new MeshBuilder(true)) : [], groundP = PT ? PT.ground.map(() => new MeshBuilder(true)) : [];
  const FH3 = 3 * B.floorHeight;
  const photo = []; // un MeshBuilder por atlas
  const roofs = [];
  const col = new THREE.Color();
  const gH = B.floorHeight + B.groundFloorExtra;
  const usePhotos = F.mode === 'photos' && facades;
  const photoColors = F.usePhotoColors && facades ? facades.colors : {};

  for (let b of layout.buildings) {
    const r = G.rng(b.seed);
    const pal = b.tower ? [0xf1ebe0, 0xe6e2da, 0xd6cfc4, 0xb7826a, 0xc9a68a] : B.facadeColors;
    col.setHex(pal[Math.floor(r() * pal.length)]);
    // color de pared sacado de las capturas de Street View (promedio de los tramos del edificio)
    const pc = Object.keys(photoColors).filter((k) => k.startsWith(b.id + '_e')).map((k) => new THREE.Color(photoColors[k]));
    if (pc.length) {
      const avg = new THREE.Color(0, 0, 0);
      for (const c of pc) avg.r += c.r / pc.length, avg.g += c.g / pc.length, avg.b += c.b / pc.length;
      col.copy(avg).multiplyScalar(F.photoColorBoost);
    }
    if (b.wallColor) col.set(b.wallColor).multiplyScalar(F.photoColorBoost); // color medido con Street View (sv-heights)
    const wallCol = col.clone();
    const sideCol = wallCol.clone().multiplyScalar(0.86);
    let poly = G.ensureCCW(b.poly), n = poly.length;
    let H = b.H;
    const uOff = Math.floor(r() * 4) / 4;
    const P = (p, y) => [p[0], y, -p[1]];
    const roofOf = () => {
      const roof = flatPoly(poly, H);
      const rc = new THREE.Color(B.roofColors[Math.floor(r() * B.roofColors.length)]);
      const cols = new Float32Array(roof.attributes.position.count * 3);
      for (let k = 0; k < cols.length; k += 3) { cols[k] = rc.r; cols[k + 1] = rc.g; cols[k + 2] = rc.b; }
      roof.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      roofs.push(roof);
    };
    const lmRoof = (pl, h, color) => {
      const roof = flatPoly(pl, h), rc = new THREE.Color(color);
      const cols = new Float32Array(roof.attributes.position.count * 3);
      for (let k = 0; k < cols.length; k += 3) { cols[k] = rc.r; cols[k + 1] = rc.g; cols[k + 2] = rc.b; }
      roof.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      roofs.push(roof);
    };
    if (landmarks.building(b, poly, lmRoof)) continue;
    // hacia dónde mira el frente (antes de recortar): sirve para saber qué lado es contrafrente
    // (torres retiradas, sin frente propio: se toma como frente el lado que mira a la calle más cercana)
    const frontOut = (() => {
      if (b.fronts?.length) { const i = b.fronts[0], d = G.norm(G.sub(poly[(i + 1) % n], poly[i])); return [d[1], -d[0]]; }
      if (H < 10) return null;
      const c0 = G.centroid(poly); let best = null;
      for (const bk of layout.blocks) { if (!G.pointInPoly(c0, bk.lot)) continue; for (let k = 0; k < bk.lot.length; k++) { if (bk.isZone[k]) continue; const q = G.closestOnSeg ? G.closestOnSeg(c0, bk.lot[k], bk.lot[(k + 1) % bk.lot.length]) : null; const dd = G.distToSeg(c0, bk.lot[k], bk.lot[(k + 1) % bk.lot.length]); if (!best || dd < best.d) { const e = G.norm(G.sub(bk.lot[(k + 1) % bk.lot.length], bk.lot[k])); best = { d: dd, o: [e[1], -e[0]] }; } } }
      return best ? best.o : null;
    })();
    const vU = Math.floor(r() * 4), vG = Math.floor(r() * 3); // mosaico de este edificio
    // fachada automática adelante: se recorta la franja del frente y el resto queda liso
    const cut = auto.clip(b, poly);
    if (cut === 'hide') continue;
    if (cut) { poly = G.ensureCCW(cut); n = poly.length; b = { ...b, fronts: [], front: null }; const cap = auto.capOf?.(b.id); if (cap && H > cap + 0.5) H = cap; }
    // edificios del interior de la manzana (sin frente a la calle): con el estilo viejo pintado asomaban
    // por encima de los modelos nuevos. No pasan del más alto de los modelos de frente que tengan cerca.
    else if (!b.fronts?.length && B.capInterior !== false && auto.placements?.length) {
      const c0 = G.centroid(poly), R = B.capInteriorRadius ?? 35;
      let hMax = 0;
      for (const p of auto.placements) if (p.H && G.dist(G.lerp2(p.a, p.c, 0.5), c0) < R) hMax = Math.max(hMax, p.H);
      if (hMax && H > hMax + 0.5) H = hMax;
    }
    if (kitF) {
      const isFront = (i, a, c) => (b.fronts ? b.fronts.includes(i) : !!(b.front && G.dist(G.lerp2(a, c, 0.5), G.lerp2(b.front[0], b.front[1], 0.5)) < 0.5));
      kitF.building(b, poly, H, wallCol, sideCol, isFront, r);
      roofOf();
      continue;
    }
    // pared con ventanas generadas entre alturas y0 y H
    const procedural = (a, c, nrm, y0) => {
      const L = G.dist(a, c);
      if (painted) { // mosaicos pintados: ventanas enteras (se ajusta a un número entero de módulos)
        const bays = Math.max(1, Math.round(L / BAY)), u0 = uOff, u1 = uOff + bays / 3;
        if (y0 < gH - 0.01) { const gTop = Math.min(gH, H); groundP[vG].quad(P(a, y0), P(c, y0), P(c, gTop), P(a, gTop), nrm, [[u0, y0 / gH], [u1, y0 / gH], [u1, gTop / gH], [u0, gTop / gH]], wallCol); }
        const s = Math.max(gH, y0);
        if (H > s + 0.1) upperP[vU].quad(P(a, s), P(c, s), P(c, H), P(a, H), nrm, [[u0, (s - gH) / FH3], [u1, (s - gH) / FH3], [u1, (H - gH) / FH3], [u0, (H - gH) / FH3]], wallCol);
        return;
      }
      const bays = Math.max(1, Math.round(L / BAY));
      const u0 = uOff, u1 = uOff + bays / 4;
      if (y0 < gH - 0.01) {
        const gTop = Math.min(gH, H);
        ground.quad(P(a, y0), P(c, y0), P(c, gTop), P(a, gTop), nrm, [[u0, y0 / gH], [u1, y0 / gH], [u1, gTop / gH], [u0, gTop / gH]], wallCol);
      }
      const s = Math.max(gH, y0);
      if (H > s + 0.1) {
        const v0 = (s - gH) / B.floorHeight / 4, v1 = (H - gH) / B.floorHeight / 4;
        upper.quad(P(a, s), P(c, s), P(c, H), P(a, H), nrm, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], wallCol);
      }
    };
    for (let i = 0; i < n; i++) {
      const a = poly[i], c = poly[(i + 1) % n], L = G.dist(a, c);
      if (L < 0.05) continue;
      const d = G.norm(G.sub(c, a)), nrm = [d[1], 0, d[0]]; // normal afuera: derecha de d -> (dy, -dx) en 2D -> mundo (dy, 0, dx)
      const isFront = b.fronts ? b.fronts.includes(i) : !!(b.front && G.dist(G.lerp2(a, c, 0.5), G.lerp2(b.front[0], b.front[1], 0.5)) < 0.5);
      if (!isFront) {
        // lógica de un edificio real: el lado opuesto al frente es CONTRAFRENTE (da al pulmón de
        // manzana: tiene ventanas); los costados son MEDIANERAS (pared ciega contra el vecino)
        const o2 = [d[1], -d[0]], fd = frontOut ? G.dot(o2, frontOut) : 0;
        // contrafrente (opuesto al frente) y, en lo que asoma por encima de las casas nuevas o en
        // torres retiradas, el lado que mira a la calle: ventanas. Los costados: medianera.
        if (frontOut && (fd < -0.6 || fd > 0.6) && H > 4 && L > 2) {
          const bays = Math.max(1, Math.round(L / BAY));
          if (painted) { const y0 = fd > 0.6 ? Math.min(H - 0.5, 6) : 0; upperP[vU].quad(P(a, y0), P(c, y0), P(c, H), P(a, H), nrm, [[uOff, y0 / FH3], [uOff + bays / 3, y0 / FH3], [uOff + bays / 3, H / FH3], [uOff, H / FH3]], sideCol); if (y0 > 0) blank.quad(P(a, 0), P(c, 0), P(c, y0), P(a, y0), nrm, [[0, 0], [L, 0], [L, y0], [0, y0]], sideCol); continue; }
          const vT = H / B.floorHeight / 4;
          upper.quad(P(a, 0), P(c, 0), P(c, H), P(a, H), nrm, [[uOff, 0], [uOff + bays / 4, 0], [uOff + bays / 4, vT], [uOff, vT]], sideCol);
          continue;
        }
        blank.quad(P(a, 0), P(c, 0), P(c, H), P(a, H), nrm, [[0, 0], [L, 0], [L, H], [0, H]], sideCol);
        continue;
      }
      // tramos (mismo corte que src/world/facades.js)
      const k = L >= 2.5 ? Math.max(1, Math.ceil(L / MAX_CHUNK)) : 1;
      for (let j = 0; j < k; j++) {
        const pa = G.lerp2(a, c, j / k), pb = G.lerp2(a, c, (j + 1) / k);
        const ph = usePhotos ? facades.chunks[`${b.id}_e${i}_${j}`] : null;
        if (!ph) { procedural(pa, pb, nrm, 0); continue; }
        const S = facades.size, hTop = Math.min(ph.hVis, H);
        const u0 = ph.x / S, u1 = (ph.x + ph.w) / S;
        const vTop = 1 - ph.y / S, vBot = 1 - (ph.y + ph.h) / S;
        const vH = vBot + (vTop - vBot) * (hTop / ph.hVis);
        if (!photo[ph.atlas]) photo[ph.atlas] = new MeshBuilder(false);
        photo[ph.atlas].quad(P(pa, 0), P(pb, 0), P(pb, hTop), P(pa, hTop), nrm, [[u0, vBot], [u1, vBot], [u1, vH], [u0, vH]]);
        if (H > hTop + 0.1) procedural(pa, pb, nrm, hTop);
      }
    }
    roofOf();
  }

  const upMat = new THREE.MeshStandardMaterial({ map: canvasTex(upperAtlas(), renderer), vertexColors: true, roughness: 0.85 });
  const gMat = new THREE.MeshStandardMaterial({ map: canvasTex(groundAtlas(), renderer), vertexColors: true, roughness: 0.8 });
  // la textura de planta baja no se repite en V
  gMat.map.wrapT = THREE.ClampToEdgeWrapping;
  const medTex = canvasTex(medianeraAtlas(), renderer); // UV de las medianeras en metros: se repite cada 4 m
  medTex.repeat.set(1 / 16, 1 / 16); // cada 16 m (más chico se nota el patrón)
  const blankMat = new THREE.MeshStandardMaterial({ map: medTex, vertexColors: true, roughness: 0.95 });
  blankMat.userData.grimeAmount = 0.45; // mugre del mundo más suave: rompe la repetición sin manchones
  const roofMat = mats.concrete.clone(); roofMat.vertexColors = true; roofMat.color.set(0xffffff);
  const paintedMeshes = [];
  if (PT) {
    PT.upper.forEach((t, i) => paintedMeshes.push([upperP[i].pos.length ? upperP[i].build() : null, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.9 }), 'fachadas pintadas ' + i]));
    PT.ground.forEach((t, i) => { t.wrapT = THREE.ClampToEdgeWrapping; paintedMeshes.push([groundP[i].pos.length ? groundP[i].build() : null, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.9 }), 'plantas bajas pintadas ' + i]); });
  }

  const group = new THREE.Group(); group.name = 'edificios';
  if (kitF) for (const m of kitF.build(renderer)) group.add(m);
  const lm = landmarks.build(renderer);
  for (const m of lm) group.add(m);
  const af = auto.build();
  for (const m of af) group.add(m);
  group.userData.update = af.update; // carga por distancia (se llama desde el loop)
  group.userData.skipLog = auto.skipLog; // edificios que quedaron sin reemplazar y por qué
  group.userData.placements = auto.placements; // todas las piezas (para revisar)
  group.userData.colliders = [...(lm.colliders || []), ...(lm.boxes || []), ...(af.boxes || [])];
  group.userData.trimeshes = lm.trimeshes || [];
  const texLoader = new THREE.TextureLoader();
  photo.forEach((mb, i) => {
    if (!mb) return;
    const t = texLoader.load(`facades/atlas_${i}.jpg`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const m = new THREE.Mesh(mb.build(), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, color: new THREE.Color(F.photoTint) }));
    m.name = 'fotos ' + i; m.castShadow = m.receiveShadow = true;
    group.add(m);
  });
  for (const [geo, mat, name] of [[upper.build(), upMat, 'fachadas'], [ground.build(), gMat, 'plantas bajas'], [blank.build(), blankMat, 'medianeras'], [merge(roofs), roofMat, 'techos'], ...paintedMeshes]) {
    if (!geo || !geo.attributes.position.count) continue;
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
