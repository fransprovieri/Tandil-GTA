// Layout 2D derivado del mapa + config: cordones, líneas de edificación, lotes, alturas.
import * as G from '../lib/geo.js';

export function roadWidthOf(cfg, name) {
  return cfg.streets.widthByName[name] ?? cfg.streets.roadWidth;
}

// Rampas en las sendas peatonales: cada punta de senda corta una muesca en el cordón de la
// manzana (b.curbCut = contorno con muescas) y deja la rampa para dibujar (b.ramps):
// centro inclinado desde la calzada hasta la vereda y dos alas laterales.
function cutRamps(blocks, map, cfg) {
  const S = cfg.streets, R = S.ramps || {}, M = S.markings;
  for (const b of blocks) { b.curbCut = b.curb; b.ramps = []; }
  if (!R.enabled || !M?.crosswalks) return;
  const W = R.width ?? 1.3, F = R.flare ?? 0.5, D = R.depth ?? 1.0;
  const h1 = W / 2, h2 = W / 2 + F;
  // largo acumulado de cada contorno
  const prep = blocks.map((b) => {
    const p = b.curb, s = [0];
    for (let i = 1; i <= p.length; i++) s.push(s[i - 1] + G.dist(p[i - 1], p[i % p.length]));
    return { b, p, s, L: s[p.length], cuts: [] };
  });
  const at = (c, s) => {
    s = ((s % c.L) + c.L) % c.L;
    let i = 0; while (i < c.p.length - 1 && c.s[i + 1] < s) i++;
    const t = (s - c.s[i]) / (c.s[i + 1] - c.s[i] || 1);
    return G.lerp2(c.p[i], c.p[(i + 1) % c.p.length], t);
  };
  for (const st of map.streets) {
    const L = G.polyLength(st.pts), w = roadWidthOf(cfg, st.name);
    const cwStart = S.roadWidth / 2 + 0.8, cwEnd = cwStart + M.crosswalkDepth;
    if (L <= cwEnd * 2) continue;
    const ds = [];
    if (st.aJunction) ds.push((cwStart + cwEnd) / 2);
    if (st.bJunction) ds.push(L - (cwStart + cwEnd) / 2);
    for (const d of ds) {
      const sp = G.sampleAt(st.pts, d), n = G.left(sp.dir);
      for (const sg of [1, -1]) {
        const q = G.add(sp.p, G.mul(n, (sg * w) / 2));
        // el punto del cordón más cercano (en cualquier manzana)
        let best = null;
        for (const c of prep) {
          if (c.b.isZone.every(Boolean)) continue;
          for (let i = 0; i < c.p.length; i++) {
            const a = c.p[i], e = c.p[(i + 1) % c.p.length], ab = G.sub(e, a), l2 = G.dot(ab, ab) || 1;
            const t = Math.max(0, Math.min(1, G.dot(G.sub(q, a), ab) / l2)), pr = G.add(a, G.mul(ab, t)), dd = G.dist(q, pr);
            if (!best || dd < best.dd) best = { dd, c, s: c.s[i] + t * Math.sqrt(l2), dir: G.norm(ab) };
          }
        }
        if (!best || best.dd > 3) continue;
        const c = best.c;
        if (c.cuts.some((k) => Math.abs(k.s0 - best.s) < 2 * h2 + 0.3 || Math.abs(Math.abs(k.s0 - best.s) - c.L) < 2 * h2 + 0.3)) continue;
        c.cuts.push({ s0: best.s, n: G.left(best.dir) });
      }
    }
  }
  for (const c of prep) {
    if (!c.cuts.length) continue;
    const ev = [];
    const inCut = (s) => c.cuts.some((k) => { const d = ((s - k.s0) % c.L + c.L * 1.5) % c.L - c.L / 2; return Math.abs(d) < h2; });
    c.p.forEach((p, i) => { if (!inCut(c.s[i])) ev.push({ s: c.s[i], p }); });
    for (const k of c.cuts) {
      const A = at(c, k.s0 - h2), Bs = at(c, k.s0 - h1), Cs = at(c, k.s0 + h1), Dd = at(c, k.s0 + h2);
      const B = G.add(Bs, G.mul(k.n, D)), C = G.add(Cs, G.mul(k.n, D));
      // (si la muesca cruza el inicio del contorno, s negativo o > L igual ordena bien: es cíclico)
      ev.push({ s: k.s0 - h2, p: A }, { s: k.s0 - h1 + 1e-4, p: B }, { s: k.s0 + h1 - 1e-4, p: C }, { s: k.s0 + h2, p: Dd });
      c.b.ramps.push({ A, Bs, B, C, Cs, Dd });
    }
    ev.sort((x, y) => x.s - y.s);
    c.b.curbCut = ev.map((e) => e.p);
  }
}

export function computeLayout(map, cfg) {
  const S = cfg.streets, B = cfg.buildings;
  const P = G.makeProjector(map.origin.lat, map.origin.lon);

  // --- manzanas: cordón (curb) y línea de edificación (lot) ---
  const blocks = map.blocks.map((b) => {
    const isZone = b.names.map((n) => n === '__zone');
    const curbRaw = G.offsetPolygon(b.ring, b.names.map((n, i) => (isZone[i] ? 0 : roadWidthOf(cfg, n) / 2)));
    // redondear sólo esquinas entre dos calles
    const n = curbRaw.length;
    const radii = curbRaw.map((_, i) => (isZone[i] || isZone[(i - 1 + n) % n] ? 0 : S.curbCornerRadius));
    const curb = G.filletPolygon(curbRaw, radii, 8);
    const lot = G.offsetPolygon(curbRaw, isZone.map((z) => (z ? 0 : S.sidewalkWidth)));
    return { ...b, isZone, curbRaw, curb, lot };
  });
  const plazaBlock = blocks.find((b) => b.kind === 'plaza');
  cutRamps(blocks, map, cfg);

  // --- áreas donde no se rellenan lotes ---
  const noBuild = map.areas.filter((a) => ['park', 'parking', 'pitch', 'pool', 'fountain'].includes(a.kind)).map((a) => a.poly);

  // --- edificios de satélite: ajustarlos a la línea de edificación de su manzana ---
  // (los vértices que se salen a la vereda vuelven a la línea; los que quedan a
  // menos de snapDistance de la línea se pegan a ella, como en la realidad)
  const randLevels = (r) => {
    let acc = 0;
    for (const [lv, p] of B.fillerLevels) { acc += p; if (r <= acc) return lv; }
    return B.fillerLevels[B.fillerLevels.length - 1][0];
  };
  const blockOf = (p) => blocks.find((bk) => bk.kind !== 'plaza' && G.pointInPoly(p, bk.lot));
  // ningún edificio pasa la línea de edificación (no se mete en la vereda) y los frentes que
  // quedan a menos de 'snap' metros de la línea se pegan a ella ("imán")
  const snapToLot = (poly, blk, snap) => {
    const L = blk.lot, n = L.length;
    return poly.map((p) => {
      let best = null;
      for (let i = 0; i < n; i++) {
        if (blk.isZone[i]) continue;
        const a = L[i], e = L[(i + 1) % n], d = G.norm(G.sub(e, a));
        const t = Math.max(0, Math.min(G.dist(a, e), G.dot(G.sub(p, a), d)));
        const q = G.add(a, G.mul(d, t)), dd = G.dist(p, q);
        if (!best || dd < best.dd) best = { dd, q };
      }
      if (!best) return p;
      if (!G.pointInPoly(p, L) || best.dd < snap) return best.q;
      return p;
    });
  };
  // los emblemáticos (iglesia con atrio, palacios, modelos propios) sólo se recortan a la línea
  const keepShape = new Set([...(cfg.landmarks || []).flatMap((l) => [l.id, ...(l.replaces || [])])]);
  const srcBuildings = [];
  for (const b of map.buildings) {
    const sat = b.tags.source === 'google';
    const c = G.centroid(b.poly), blk = blockOf(c);
    if (!blk) { if (!sat) srcBuildings.push(b); continue; } // satélite en la calle: se descarta
    const snap = keepShape.has(b.id) ? 0 : sat ? B.snapDistance : (B.osmSnapDistance ?? B.snapDistance);
    const poly = snapToLot(b.poly, blk, snap);
    if (Math.abs(G.signedArea(poly)) < 10) continue;
    srcBuildings.push({ ...b, poly: G.ensureCCW(poly) });
  }
  const osmPolys = srcBuildings.map((b) => b.poly);

  // --- lotes generados (relleno) ---
  // fillLots: true = siempre, false = nunca, 'auto' = sólo en manzanas casi sin edificios conocidos
  const lots = [];
  if (B.fillLots) {
    for (const blk of blocks) {
      if (blk.kind === 'plaza') continue;
      if (B.fillLots === 'auto') {
        const lotArea = Math.abs(G.signedArea(blk.lot));
        const covered = srcBuildings.reduce((s, b) => s + (G.pointInPoly(G.centroid(b.poly), blk.lot) ? Math.abs(G.signedArea(b.poly)) : 0), 0);
        if (covered / lotArea > B.fillCoverageBelow) continue;
      }
      const poly = blk.lot, n = poly.length;
      const c = G.centroid(poly);
      let inr = Infinity;
      for (let i = 0; i < n; i++) if (!blk.isZone[i]) inr = Math.min(inr, G.distToSeg(c, poly[i], poly[(i + 1) % n]));
      const depth = Math.min(B.lotDepth, inr * 0.95);
      if (!(depth > 4)) continue;
      const rand = G.rng(B.seed * 1000 + blk.id);
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (blk.isZone[i]) continue;
        const a = poly[i], b = poly[(i + 1) % n], L = G.dist(a, b);
        const end = blk.isZone[(i + 1) % n] ? L : L - depth;
        if (end < 4) continue;
        const d = G.norm(G.sub(b, a)), nn = G.left(d);
        let s = 0;
        while (s < end - 0.5) {
          let w = B.lotWidth[0] + rand() * (B.lotWidth[1] - B.lotWidth[0]);
          if (end - (s + w) < B.lotWidth[0]) w = end - s;
          const p0 = G.add(a, G.mul(d, s)), p1 = G.add(a, G.mul(d, s + w));
          const quad = [p0, p1, G.add(p1, G.mul(nn, depth)), G.add(p0, G.mul(nn, depth))];
          s += w;
          // muestreo para evitar superponer edificios OSM y áreas libres
          const samples = [G.centroid(quad), ...quad.map((q) => G.lerp2(q, G.centroid(quad), 0.3))];
          const hit = (polys) => polys.some((pp) => samples.some((sp) => G.pointInPoly(sp, pp)));
          if (hit(osmPolys) || hit(noBuild)) continue;
          if (osmPolys.some((pp) => G.pointInPoly(G.centroid(pp), quad))) continue;
          lots.push({ id: `L${blk.id}_${k++}`, poly: quad, block: blk.id, front: [p0, p1], rand: rand() });
        }
      }
    }
  }

  // --- lista unificada de edificios con altura ---
  const list = [];
  const measured = map.heights || {}; // alturas medidas con Street View (tools/sv-heights.mjs)
  for (const b of srcBuildings) {
    const t = b.tags;
    // lo que está dentro de la plaza (glorieta) se modela aparte en plaza.js
    if (plazaBlock && G.pointInPoly(G.centroid(b.poly), plazaBlock.lot)) continue;
    const sat = t.source === 'google';
    let levels = parseFloat(t['building:levels']);
    let height = parseFloat(t.height);
    const m = measured[b.id];
    if (!(levels > 0) && !(height > 0) && m?.H) height = m.H;
    if (!(levels > 0)) {
      if (height > 0) levels = Math.max(1, Math.round((height - B.groundFloorExtra) / B.floorHeight));
      else if (sat) { const a = Math.abs(G.signedArea(b.poly)); levels = a < 45 ? 1 : randLevels(G.rng(G.hashStr(b.id) + B.seed)()); }
      else levels = B.defaultLevels;
    }
    list.push({ id: b.id, poly: b.poly, levels, height: height > 0 ? height : null, name: t.name || '', source: sat ? 'sat' : 'osm', seed: G.hashStr(b.id), measured: !!m?.H, wallColor: m?.color || null });
  }
  // caras que dan a la calle (las demás son medianeras lisas)
  const streetEdges = [];
  for (const bk of blocks) { const n = bk.lot.length; for (let i = 0; i < n; i++) if (!bk.isZone[i]) streetEdges.push([bk.lot[i], bk.lot[(i + 1) % n]]); }
  for (const b of list) {
    const pl = b.poly, n = pl.length, fronts = [];
    for (let i = 0; i < n; i++) {
      const a = pl[i], c = pl[(i + 1) % n], L = G.dist(a, c);
      if (L < 1.5) continue;
      const d = G.norm(G.sub(c, a)), mid = G.lerp2(a, c, 0.5);
      if (streetEdges.some(([p, q]) => Math.abs(G.dot(G.norm(G.sub(q, p)), d)) > 0.9 && G.distToSeg(mid, p, q) < 2.5)) fronts.push(i);
    }
    b.fronts = fronts;
  }
  for (const l of lots) list.push({ id: l.id, poly: l.poly, levels: randLevels(l.rand), height: null, name: '', source: 'lot', seed: G.hashStr(l.id + B.seed), front: l.front });

  // torres de la captura
  for (const t of B.towers) {
    const p = P.toXY(t.lat, t.lon);
    let target = list.find((b) => G.pointInPoly(p, b.poly));
    if (!target) {
      let best = 25;
      for (const b of list) { const d = G.distToPoly(p, b.poly); if (d < best) { best = d; target = b; } }
    }
    if (target) { target.levels = t.levels; target.height = null; target.name = target.name || t.name; target.tower = true; }
  }
  // overrides manuales
  for (const b of list) {
    const o = B.overrides[b.id];
    if (o) Object.assign(b, o, o.levels ? { height: null } : {});
  }
  const buildings = list.filter((b) => !b.hide).map((b) => ({
    ...b,
    H: b.height ?? (b.levels * B.floorHeight + B.groundFloorExtra),
  }));

  return { P, blocks, plazaBlock, lots, buildings };
}
