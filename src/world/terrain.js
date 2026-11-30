// Terreno con relieve real (fase de prueba: Parque Independencia y Lago del Fuerte).
// Datos: public/data/terreno/altura.bin (uint16, decímetros sobre el mínimo, grilla cada `cell` m, fila 0 = sur) +
// altura.json, y rasgos.json (agua, calles y caminos de OSM) — tools/terreno/fetch_terreno.py y build_rasgos.py.
// Se arma por bloques (chunks) de `chunk` celdas: cerca con todo el detalle, lejos con menos puntos, y sólo los
// bloques cercanos al personaje tienen colisión. Coordenadas: x este, z = -norte (como el resto del juego);
// la altura 0 es la de la Plaza Independencia (offset + exageración en config.terrain).
// Con config.terrain.warp el mapa se achica alrededor de la plaza (ver 'ACHIQUE' abajo).
import * as THREE from 'three';
import * as G from '../lib/geo.js';

export async function loadTerrain(base = 'data/terreno/') {
  const meta = await (await fetch(base + 'altura.json')).json();
  const buf = await (await fetch(base + 'altura.bin')).arrayBuffer();
  const rasgos = await fetch(base + 'rasgos.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const map = await fetch('data/map.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return { meta, q: new Uint16Array(buf), rasgos, map, gridAngle: map?.gridAngle ?? 0 };
}

export function createTerrain(data, cfg, scene, phys) {
  const T = cfg.terrain, { meta, q } = data;
  const { nx, ny, cell, x0, y0 } = meta;
  const ex = T.exaggeration ?? 1, base = meta.plaza;
  // altura REAL (m sobre la plaza) en un punto real (bilineal sobre la grilla de datos)
  const rq = (i, j) => { i = Math.max(0, Math.min(nx - 1, i)); j = Math.max(0, Math.min(ny - 1, j)); return (q[j * nx + i] / 10 + meta.min) - base; };
  const realH = (x, y) => {
    const fx = (x - x0) / cell, fy = (y - y0) / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    return rq(i, j) * (1 - u) * (1 - v) + rq(i + 1, j) * u * (1 - v) + rq(i, j + 1) * (1 - u) * v + rq(i + 1, j + 1) * u * v;
  };
  // ACHIQUE (config.terrain.warp), continuo alrededor de la plaza: cerca de la plaza las distancias se multiplican
  // por `centerScale` (p. ej. 0,8 = cuadras al 80 %), desde `rampFrom` m (reales) el factor baja de a poco hasta
  // `scale` en `rampTo` m, y de ahí para afuera queda en `scale`. Todo se acerca en la misma dirección. El centro
  // (hasta `centerRadius` m reales) queda plano a la altura de la plaza; afuera la altura real x `heightScale`.
  // Los objetos (calles, modelos) conservan su tamaño: sólo se mueve su posición.
  const W = T.warp || {};
  const SV = W.heightScale ?? 1, BL = W.blend ?? 150;
  // Perfil de achique por lado (W.axes): para cada medio eje de la cuadrícula (u = a lo largo de Pinto, v = de
  // Chacabuco; Pos/Neg = hacia cada lado de la plaza) una lista de tramos [hasta cuántos m reales, factor]. El último
  // tramo vale hasta el infinito. Así cada lado se achica distinto (p. ej. las 3 cuadras entre el centro y la Plaza
  // Moreno muy apretadas) y toda calle de la cuadrícula sigue derecha.
  // Modo "escala pareja + cortes" (W.uniform): todo x uniform (las manzanas siguen cuadradas) y franjas enteras de
  // ciudad que se sacan (W.cuts: { uPos/uNeg/vPos/vNeg: [[desde, hasta] m reales] }), como doblar el mapa. Cada corte
  // queda como una franja finita (cutScale) para que el relieve empalme sin escalón.
  const SC = W.centerScale ?? 1, S = W.scale ?? 1;
  const fromCuts = (list) => {
    const out = [], K = W.uniform, CK = W.cutScale ?? 0.04;
    let at = 0;
    for (const [c0, c1] of [...(list || [])].sort((x, y) => x[0] - y[0])) { if (c0 > at) out.push([c0, K]); out.push([c1, CK]); at = c1; }
    out.push([1e9, K]); return out;
  };
  const def = [[W.centerHalf ?? 320, SC], [1e9, S]];
  const prof = W.uniform ? { uPos: fromCuts(W.cuts?.uPos), uNeg: fromCuts(W.cuts?.uNeg), vPos: fromCuts(W.cuts?.vPos), vNeg: fromCuts(W.cuts?.vNeg) }
    : { uPos: W.axes?.uPos || def, uNeg: W.axes?.uNeg || def, vPos: W.axes?.vPos || def, vNeg: W.axes?.vNeg || def };
  // ¿un punto real (u o v) cae dentro de un corte de ese eje?
  const inCut = (t, pos, neg) => (t >= 0 ? (W.cuts?.[pos] || []).some(([a, b]) => t > a && t < b) : (W.cuts?.[neg] || []).some(([a, b]) => -t > a && -t < b));
  const F = (r, pr) => { let g = 0, prev = 0; for (const [to, k] of pr) { if (r <= to) return g + (r - prev) * k; g += (to - prev) * k; prev = to; } return g; };
  const Finv = (g, pr) => { let acc = 0, prev = 0; for (const [to, k] of pr) { const seg = (to - prev) * k; if (g <= acc + seg) return prev + (g - acc) / k; acc += seg; prev = to; } return prev; };
  const ga = data.gridAngle || 0, ca = Math.cos(ga), sa = Math.sin(ga);
  const fu = (t) => (t >= 0 ? F(t, prof.uPos) : -F(-t, prof.uNeg)), fui = (t) => (t >= 0 ? Finv(t, prof.uPos) : -Finv(-t, prof.uNeg));
  const fv = (t) => (t >= 0 ? F(t, prof.vPos) : -F(-t, prof.vNeg)), fvi = (t) => (t >= 0 ? Finv(t, prof.vPos) : -Finv(-t, prof.vNeg));
  const toGame = (x, y) => { const u = x * ca + y * sa, v = -x * sa + y * ca, U = fu(u), V = fv(v); return [U * ca - V * sa, U * sa + V * ca]; };
  const toReal = (x, y) => { const u = x * ca + y * sa, v = -x * sa + y * ca, U = fui(u), V = fvi(v); return [U * ca - V * sa, U * sa + V * ca]; };
  // centro plano: rectángulo de la zona del mapa (centerHalf x centerHalfV reales) pasado al juego
  const CU = W.centerHalf ?? 320, CV = W.centerHalfV ?? 300;
  const flatBox = [fu(-CU), fu(CU), fv(-CV), fv(CV)];
  // corte que contiene la coordenada real t: [borde cercano, borde lejano (con signo), t suave 0..1] o null
  const cutOf = (t, pos, neg) => {
    if (!W.uniform || !W.cuts) return null;
    const s = t >= 0 ? 1 : -1, a = Math.abs(t);
    for (const [c0, c1] of W.cuts[s > 0 ? pos : neg] || []) if (a > c0 && a < c1) return [s * c0, s * c1, THREE.MathUtils.smoothstep(a, c0, c1)];
    return null;
  };
  // altura del juego en un punto del juego: el centro plano (altura 0, como el mapa de la plaza) y afuera la real
  // achicada, con una franja de transición de `blend` m
  const height = (gx, gy) => {
    const U = gx * ca + gy * sa, V = -gx * sa + gy * ca;
    const d = Math.max(flatBox[0] - U, U - flatBox[1], flatBox[2] - V, V - flatBox[3]);   // m fuera del rectángulo del centro
    const f = THREE.MathUtils.smoothstep(d, -20, -20 + BL);
    if (f <= 0) return 0;
    // dentro de un corte el relieve real (cientos de m apretados en pocos) haría lomos: se pasa suave de un borde al otro
    const u = fui(U), v = fvi(V), cu = cutOf(u, 'uPos', 'uNeg'), cv = cutOf(v, 'vPos', 'vNeg');
    const hr = (a, b) => realH(a * ca - b * sa, a * sa + b * ca);
    let h;
    if (!cu && !cv) h = hr(u, v);
    else if (cu && !cv) h = hr(cu[0], v) * (1 - cu[2]) + hr(cu[1], v) * cu[2];
    else if (!cu && cv) h = hr(u, cv[0]) * (1 - cv[2]) + hr(u, cv[1]) * cv[2];
    else h = (hr(cu[0], cv[0]) * (1 - cu[2]) + hr(cu[1], cv[0]) * cu[2]) * (1 - cv[2]) + (hr(cu[0], cv[1]) * (1 - cu[2]) + hr(cu[1], cv[1]) * cu[2]) * cv[2];
    // el desnivel que había en la franja sacada quedaría como escalón: se reparte en `cutBlend` m a cada lado
    const CB = W.cutBlend ?? 120;
    const corr = (G, t, pos, neg, fwd, inside, hAt) => {
      if (!W.uniform || !W.cuts) return 0;
      const s = G >= 0 ? 1 : -1, list = W.cuts[s > 0 ? pos : neg] || [], aG = Math.abs(G);
      let c = 0;
      for (const [c0, c1] of list) {
        const g0 = Math.abs(fwd(s * c0)), g1 = Math.abs(fwd(s * c1)), d = aG - (g0 + g1) / 2;
        if (Math.abs(d) > CB + (g1 - g0)) continue;
        const D = hAt(s * c1) - hAt(s * c0), S = THREE.MathUtils.smoothstep(d, -CB, CB);
        const t0 = aG <= g0 ? 0 : aG >= g1 ? 1 : (inside && inside[0] === s * c0 ? inside[2] : 0);
        c += D * (S - t0);
      }
      return c;
    };
    h += corr(U, u, 'uPos', 'uNeg', fu, cu, (a) => hr(a, v)) + corr(V, v, 'vPos', 'vNeg', fv, cv, (b) => hr(u, b));
    return h * SV * ex * f;
  };
  // grilla del juego: el recuadro real pasado al juego
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  const xr1 = x0 + (nx - 1) * cell, yr1 = y0 + (ny - 1) * cell;
  for (let t = 0; t <= 200; t++) for (const [x, y] of [[x0 + (xr1 - x0) * t / 200, y0], [x0 + (xr1 - x0) * t / 200, yr1], [x0, y0 + (yr1 - y0) * t / 200], [xr1, y0 + (yr1 - y0) * t / 200]]) {
    const [a, b] = toGame(x, y); gx0 = Math.min(gx0, a); gy0 = Math.min(gy0, b); gx1 = Math.max(gx1, a); gy1 = Math.max(gy1, b);
  }
  const gnx = Math.ceil((gx1 - gx0) / cell) + 1, gny = Math.ceil((gy1 - gy0) / cell) + 1;
  const hAt = (i, j) => height(gx0 + i * cell, gy0 + j * cell);

  const group = new THREE.Group(); group.name = 'terreno'; scene.add(group);
  // material: textura de pasto en metros, teñida por color de vértice (pasto, tierra, roca según la pendiente)
  const tex = new THREE.TextureLoader().load('textures/grass/color.jpg');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => { // UV = posición del mundo / tamaño de la textura (sin depender de la geometría)
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = (modelMatrix * vec4(position, 1.0)).xz / ' + (T.textureSize ?? 6).toFixed(1) + ';\n#endif');
  };
  const C = T.colors;
  const cGrass = new THREE.Color(C.grass), cDry = new THREE.Color(C.dry), cRock = new THREE.Color(C.rock), cDirt = new THREE.Color(C.dirt);

  const CH = T.chunk ?? 32, ncx = Math.ceil((gnx - 1) / CH), ncy = Math.ceil((gny - 1) / CH);
  const chunks = new Map(); // key -> { mesh, step, collider }
  const tmp = new THREE.Color();

  function buildChunk(ci, cj, step) {
    const i0 = ci * CH, j0 = cj * CH, n = Math.ceil(CH / step);
    const N = n + 1, pos = [], col = [], idx = [];
    const rnd = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const i = Math.min(i0 + a * step, gnx - 1), j = Math.min(j0 + b * step, gny - 1);
      const h = hAt(i, j);
      pos.push(gx0 + i * cell, h, -(gy0 + j * cell));
      // pendiente con vecinos a 1 celda: roca en lo empinado, tierra seca en lo alto, pasto en el resto
      const dx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * cell), dy = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * cell);
      const slope = Math.hypot(dx, dy);
      const hk = THREE.MathUtils.clamp((h - (T.dryFrom ?? 40)) / 60, 0, 1);
      tmp.copy(cGrass).lerp(cDry, hk * 0.7 + rnd(i, j) * 0.15);
      tmp.lerp(cRock, THREE.MathUtils.smoothstep(slope, T.rockSlope ?? 0.45, (T.rockSlope ?? 0.45) + 0.35));
      col.push(tmp.r, tmp.g, tmp.b);
    }
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const p = b * N + a; idx.push(p, p + 1, p + N, p + 1, p + N + 1, p + N);
    }
    // faldón alrededor (baja 3 m): tapa las grietas entre bloques con distinto detalle
    const skirt = (list) => {
      for (let k = 0; k + 1 < list.length; k++) {
        const A = list[k], B = list[k + 1], s = pos.length / 3;
        pos.push(pos[A * 3], pos[A * 3 + 1] - 3, pos[A * 3 + 2], pos[B * 3], pos[B * 3 + 1] - 3, pos[B * 3 + 2]);
        col.push(col[A * 3], col[A * 3 + 1], col[A * 3 + 2], col[B * 3], col[B * 3 + 1], col[B * 3 + 2]);
        idx.push(A, s, B, B, s, s + 1);
      }
    };
    const row = (b) => Array.from({ length: N }, (_, a) => b * N + a), colm = (a) => Array.from({ length: N }, (_, b) => b * N + a);
    skirt(row(0)); skirt(row(n).reverse()); skirt(colm(0).reverse()); skirt(colm(n));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  function stepFor(d) { for (const [dist, st] of T.lod) if (d < dist) return st; return null; }

  // colisión: trimesh de los bloques cercanos con todo el detalle
  const { RAPIER, world } = phys;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  function addCollider(c, ci, cj) {
    const g = c.step === 1 ? c.mesh.geometry : buildChunk(ci, cj, 1);
    const p = g.attributes.position.array, ix = g.index.array;
    c.collider = world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p), new Uint32Array(ix)), body);
    if (g !== c.mesh.geometry) g.dispose();
  }

  // ---- agua y caminos (de rasgos.json) ----
  const R = data.rasgos, roadQuads = new Map();
  const roadMats = [T.roadColor ?? 0x5c5a58, T.pathColor ?? 0xb59a74].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  if (R) {
    // agua: polígono plano a la altura más baja de su borde (+ un poquito)
    const water = new THREE.MeshStandardMaterial({ color: T.waterColor ?? 0x3f7f9a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
    for (const a0 of R.agua) {
      if (a0.pts.length < 4) continue;
      const a = { ...a0, pts: a0.pts.map((p) => toGame(p[0], p[1])) };
      const lvl = Math.min(...a.pts.map((p) => height(p[0], p[1]))) + 0.3;
      const shape = new THREE.Shape(a.pts.map((p) => new THREE.Vector2(p[0], p[1])));
      const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, water); m.position.y = lvl; m.name = 'agua ' + a.nombre; group.add(m);
    }
    // calles y caminos: cintas apoyadas en el relieve (cada ~3 m), guardadas por bloque: se dibujan sólo en
    // los bloques cercanos (config.terrain.roadDist) y se arman/borran junto con ellos
    for (const s0 of R.calles) {
      const s = { ...s0, pts: s0.pts.map((p) => toGame(p[0], p[1])) };
      const w = s.ancho / 2, kind = s.ancho >= 4 ? 0 : 1;
      for (let k = 0; k + 1 < s.pts.length; k++) {
        const a = s.pts[k], b = s.pts[k + 1], L = G.dist(a, b); if (L < 0.1) continue;
        if (W.uniform && W.cuts) { // tramo dentro de una franja sacada y paralelo a ella: la calle desaparece con la franja
          const r0 = s0.pts[k], r1 = s0.pts[k + 1], u0 = r0[0] * ca + r0[1] * sa, u1 = r1[0] * ca + r1[1] * sa, v0 = -r0[0] * sa + r0[1] * ca, v1 = -r1[0] * sa + r1[1] * ca;
          const Lr = Math.hypot(u1 - u0, v1 - v0) || 1;
          if (inCut(v0, 'vPos', 'vNeg') && inCut(v1, 'vPos', 'vNeg') && Math.abs(v1 - v0) < 0.5 * Lr) continue;
          if (inCut(u0, 'uPos', 'uNeg') && inCut(u1, 'uPos', 'uNeg') && Math.abs(u1 - u0) < 0.5 * Lr) continue;
        }
        const d = G.norm(G.sub(b, a)), nn = G.left(d), m = Math.max(1, Math.ceil(L / 3));
        for (let t = 0; t < m; t++) {
          const p0 = G.lerp2(a, b, t / m), p1 = G.lerp2(a, b, (t + 1) / m), mid = G.lerp2(p0, p1, 0.5);
          const key = Math.floor((mid[0] - gx0) / cell / CH) + ',' + Math.floor((mid[1] - gy0) / cell / CH);
          let rq = roadQuads.get(key); if (!rq) roadQuads.set(key, (rq = [[], []]));
          rq[kind].push([G.add(p0, G.mul(nn, -w)), G.add(p1, G.mul(nn, -w)), G.add(p1, G.mul(nn, w)), G.add(p0, G.mul(nn, w))]);
        }
      }
    }
  }
  function buildRoads(key) {
    const rq = roadQuads.get(key); if (!rq) return null;
    const g = new THREE.Group();
    rq.forEach((list, kind) => {
      if (!list.length) return;
      const arr = [];
      for (const q4 of list) for (const tri of [[0, 1, 2], [0, 2, 3]]) for (const v of tri) { const p = q4[v]; arr.push(p[0], height(p[0], p[1]) + 0.12, -p[1]); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, roadMats[kind]); m.receiveShadow = true; g.add(m);
    });
    return g;
  }

  // ---- carga por distancia ----
  function update(px, pz) {
    const want = new Map();
    const R2 = T.lod[T.lod.length - 1][0];
    const cx = Math.floor((px - gx0) / cell / CH), cy = Math.floor((-pz - gy0) / cell / CH), rr = Math.ceil(R2 / (CH * cell)) + 1;
    for (let cj = Math.max(0, cy - rr); cj <= Math.min(ncy - 1, cy + rr); cj++) for (let ci = Math.max(0, cx - rr); ci <= Math.min(ncx - 1, cx + rr); ci++) {
      const mx = gx0 + (ci + 0.5) * CH * cell, my = gy0 + (cj + 0.5) * CH * cell;
      const d = Math.max(0, Math.hypot(mx - px, my + pz) - CH * cell * 0.7);
      const st = stepFor(d); if (st) want.set(ci + ',' + cj, { ci, cj, st, d });
    }
    const dropRoads = (c) => { if (c.roads) { group.remove(c.roads); c.roads.traverse((o) => o.geometry?.dispose()); c.roads = null; } };
    for (const [k, c] of chunks) if (!want.has(k)) { group.remove(c.mesh); c.mesh.geometry.dispose(); dropRoads(c); if (c.collider) world.removeCollider(c.collider, false); chunks.delete(k); }
    let built = 0;
    for (const [k, w] of [...want].sort((a, b) => a[1].d - b[1].d)) {
      let c = chunks.get(k);
      if (!c || c.step !== w.st) {
        // de a poco para no trabar el cuadro: presupuesto en "bloques de detalle completo" (uno lejano, con
        // 1/64 de los puntos, cuesta casi nada)
        const cost = 1 / (w.st * w.st);
        if (built + cost > (T.buildsPerFrame ?? 4) && built > 0) continue;
        built += cost;
        const g = buildChunk(w.ci, w.cj, w.st);
        if (c) { c.mesh.geometry.dispose(); c.mesh.geometry = g; c.step = w.st; }
        else { const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'bloque ' + k; group.add(mesh); c = { mesh, step: w.st, collider: null }; chunks.set(k, c); }
      }
      const roadsNear = w.d < (T.roadDist ?? 450);
      if (roadsNear && !c.roads && built < (T.buildsPerFrame ?? 4) + 2) { c.roads = buildRoads(k); if (c.roads) group.add(c.roads); built++; }
      else if (!roadsNear && c.roads) dropRoads(c);
      const near = w.d < (T.colliderDist ?? 140);
      if (near && !c.collider) addCollider(c, w.ci, w.cj);
      else if (!near && c.collider) { world.removeCollider(c.collider, false); c.collider = null; }
    }
    return chunks.size;
  }

  return { group, height, update, chunks, meta, toGame, toReal, realH, bounds: [gx0, gy0, gx1, gy1] };
}
