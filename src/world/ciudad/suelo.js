// Piso de la CIUDAD DISEÑADA (ciudad.html): relieve de public/data/ciudad (tools/mapa/ciudad_terreno.py).
//  - cerca: la ciudad y 600 m alrededor (malla + colisión), cada 8 m;
//  - lejos: las sierras de fondo, 20 km de lado, cada 100 m (sólo se ve).
// Coordenadas del diseño: x este, z norte (m). En three.js el norte es -z: punto (x, z) -> (x, y, -z).
// `altura(x, z)` da la altura EXACTA de la malla (misma triangulación), para apoyar calles, veredas y edificios.
import { PERFIL } from './perfil.js';
import * as THREE from 'three';

export async function cargarCiudad(base = 'data/') {
  const meta = await (await fetch(base + 'ciudad/terreno.json')).json();
  const f32 = async (n) => new Float32Array(await (await fetch(base + 'ciudad/' + n)).arrayBuffer());
  const [cerca, lejos, red, manzanas] = await Promise.all([f32('cerca.bin'), f32('lejos.bin'), fetch(base + 'ciudad/red.json').then((r) => r.json())   // (la red del diseño con los ajustes: tools/mapa/ciudad_manzanas.py)
,
    fetch(base + 'ciudad/manzanas.json').then((r) => r.json())]);
  // zonas armadas con datos reales (tools/mapa/zona_armar.py): las del índice
  const ind = await fetch(base + 'ciudad/zonas/indice.json').then((r) => (r.ok ? r.json() : { zonas: [] })).catch(() => ({ zonas: [] }));
  const zonas = await Promise.all(ind.zonas.map((n) => fetch(base + `ciudad/zonas/${n}.json`).then((r) => r.json())));
  return { meta, cerca, lejos, red, manzanas, zonas };
}

// altura en la grilla: misma división en triángulos que la malla (diagonal de (i+1,j) a (i,j+1))
export function hacerAltura(g, H) {
  const { x0, z0, nx, ny, paso } = g;
  const at = (i, j) => H[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  return (x, z) => {
    const fx = (x - x0) / paso, fz = (z - z0) / paso;
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(ny - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

function malla(g, H, color, bajar = 0, hueco = null) {   // hueco: { x0, z0, x1, z1 } donde no van triángulos
  const { x0, z0, nx, ny, paso } = g;
  const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3);
  const pasto = new THREE.Color(0xc2d28a), seco = new THREE.Color(0xd8c993), roca = new THREE.Color(0xb3ab9e), c = new THREE.Color();
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, h = H[k];
    pos.set([x0 + i * paso, h - bajar, -(z0 + j * paso)], k * 3);
    // pendiente: pasto en lo llano, pasto seco y roca en lo empinado (y algo de manchas)
    const dx = (H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)]) / (2 * paso);
    const dz = (H[Math.min(ny - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i]) / (2 * paso);
    const s = Math.hypot(dx, dz), n = Math.sin(i * 0.37 + j * 0.21) * Math.sin(i * 0.11 - j * 0.29);
    c.copy(color ?? pasto).lerp(seco, Math.min(1, Math.max(0, s * 2.2 + n * 0.25))).lerp(roca, Math.min(1, Math.max(0, (s - 0.45) * 2.5)));
    col.set([c.r, c.g, c.b], k * 3);
  }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let t = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (hueco) { const xa = x0 + i * paso, za = z0 + j * paso; if (xa >= hueco.x0 - 1e-3 && xa + paso <= hueco.x1 + 1e-3 && za >= hueco.z0 - 1e-3 && za + paso <= hueco.z1 + 1e-3) continue; }
    const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
    idx.set([a, b, cc, b, d, cc], t); t += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1)); geo.computeVertexNormals();
  return geo;
}

export function crearSuelo(data, scene, phys) {
  const { meta, cerca, lejos } = data;
  const tex = new THREE.TextureLoader().load('textures/grass/color.jpg');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => { // textura en metros del mundo (cada 6 m)
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = (modelMatrix * vec4(position, 1.0)).xz / 6.0;\n#endif');
  };
  const g = new THREE.Group(); g.name = 'suelo';
  const geo = malla(meta.cerca, cerca);   // (se dibuja por pedazos desde hundir(); entera sólo para la colisión)
  const C = meta.cerca, hueco = { x0: C.x0, z0: C.z0, x1: C.x0 + (C.nx - 1) * C.paso, z1: C.z0 + (C.ny - 1) * C.paso };
  // sierras: pedazos de TROZO_L celdas, cada uno en dos versiones (fina y gruesa, ésta con pollera); se cambian por
  // distancia en actualizar(). No van triángulos dentro del cuadrado de cerca (hueco).
  const geoL = malla(meta.lejos, lejos), L = meta.lejos, TROZO_L = 40, GRUESO_L = 4, LEJOS_FINO = PERFIL.suelo.sierrasFinas;
  const PL = geoL.attributes.position.array, NL = geoL.attributes.normal.array, CL = geoL.attributes.color.array;
  const sierras = new THREE.Group(); sierras.name = 'sierras'; g.add(sierras);
  const dentroHueco = (xa, za, paso) => xa >= hueco.x0 - 1e-3 && xa + paso <= hueco.x1 + 1e-3 && za >= hueco.z0 - 1e-3 && za + paso <= hueco.z1 + 1e-3;
  const trozo = (i0, j0, w, h, st, pollera) => {
    const sel = (a, n) => { const r = []; for (let k = 0; k < n - 1; k += st) r.push(a + k); r.push(a + n - 1); return r; };
    const si = sel(i0, w), sj = sel(j0, h), W2 = si.length, H2 = sj.length, p = [], n = [], c = [], id = [];
    for (const j of sj) for (const i of si) { const k = (j * L.nx + i) * 3; p.push(PL[k], PL[k + 1], PL[k + 2]); n.push(NL[k], NL[k + 1], NL[k + 2]); c.push(CL[k], CL[k + 1], CL[k + 2]); }
    for (let j = 0; j < H2 - 1; j++) for (let i = 0; i < W2 - 1; i++) {
      if (dentroHueco(L.x0 + si[i] * L.paso, L.z0 + sj[j] * L.paso, (si[i + 1] - si[i]) * L.paso)) continue;
      const a = j * W2 + i, b = a + 1, d = a + W2, e = d + 1; id.push(a, b, d, b, e, d);
    }
    if (!id.length) return null;
    if (pollera) {
      const borde = [];
      for (let i = 0; i < W2; i++) borde.push(i); for (let j = 1; j < H2; j++) borde.push(j * W2 + W2 - 1);
      for (let i = W2 - 2; i >= 0; i--) borde.push((H2 - 1) * W2 + i); for (let j = H2 - 2; j > 0; j--) borde.push(j * W2);
      const base = p.length / 3;
      for (const v of borde) { p.push(p[v * 3], p[v * 3 + 1] - 15, p[v * 3 + 2]); n.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); c.push(c[v * 3], c[v * 3 + 1], c[v * 3 + 2]); }
      for (let k = 0; k < borde.length; k++) { const a = borde[k], b = borde[(k + 1) % borde.length], a2 = base + k, b2 = base + (k + 1) % borde.length; id.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    gg.setIndex(id); gg.computeBoundingSphere();
    const m = new THREE.Mesh(gg, mat); m.receiveShadow = true; sierras.add(m); return m;
  };
  const trozosL = [];
  for (let j0 = 0; j0 < L.ny - 1; j0 += TROZO_L) for (let i0 = 0; i0 < L.nx - 1; i0 += TROZO_L) {
    const w = Math.min(TROZO_L, L.nx - 1 - i0) + 1, h = Math.min(TROZO_L, L.ny - 1 - j0) + 1;
    const fino = trozo(i0, j0, w, h, 1, false); if (!fino) continue;
    const grueso = trozo(i0, j0, w, h, GRUESO_L, true); grueso.visible = false;
    trozosL.push({ fino, grueso, cx: L.x0 + (i0 + w / 2) * L.paso, cz: L.z0 + (j0 + h / 2) * L.paso, r: Math.hypot(w, h) * L.paso / 2 });
  }
  // agua (lago del dique y arroyos): plano a su nivel
  const agua = new THREE.MeshStandardMaterial({ color: 0x4f8fa8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  for (const a of meta.agua) {
    const shape = new THREE.Shape(a.pts.map(([x, z]) => new THREE.Vector2(x, z)));
    for (const isla of a.islas ?? []) shape.holes.push(new THREE.Path(isla.map(([x, z]) => new THREE.Vector2(x, z))));   // islas
    const wg = new THREE.ShapeGeometry(shape); wg.rotateX(-Math.PI / 2); wg.translate(0, a.nivel, 0);
    const wm = new THREE.Mesh(wg, agua); wm.name = 'agua'; g.add(wm);
  }
  scene.add(g);
  phys.addBox(0, -300, 0, 12000, 1, 12000);   // red de seguridad muy abajo
  const altura = hacerAltura(meta.cerca, cerca);
  // Debajo de las manzanas y las calles el piso se hunde (no asoma pasto entre la vereda ni el asfalto); después
  // se agrega su colisión. Las alturas para apoyar cosas (`altura`) siguen siendo las originales.
  function hundir(lotes, cintas) {
    const c = meta.cerca, P = geo.attributes.position, marca = new Uint8Array(c.nx * c.ny);
    const rango = (a, b) => [Math.max(0, Math.floor((a - c.x0) / c.paso)), Math.min(c.nx - 1, Math.ceil((b - c.x0) / c.paso))];
    const rangoZ = (a, b) => [Math.max(0, Math.floor((a - c.z0) / c.paso)), Math.min(c.ny - 1, Math.ceil((b - c.z0) / c.paso))];
    for (const L of lotes) {
      const xs = L.poly.map((p) => p[0]), zs = L.poly.map((p) => p[1]);
      const [i0, i1] = rango(Math.min(...xs), Math.max(...xs)), [j0, j1] = rangoZ(Math.min(...zs), Math.max(...zs));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (dentro(c.x0 + i * c.paso, c.z0 + j * c.paso, L.poly)) marca[j * c.nx + i] = 1;
    }
    for (const [a, b, w] of cintas) {   // calles: a menos de medio ancho + 1 m del eje
      const r = w / 2 - 0.3, [i0, i1] = rango(Math.min(a[0], b[0]) - r, Math.max(a[0], b[0]) + r), [j0, j1] = rangoZ(Math.min(a[1], b[1]) - r, Math.max(a[1], b[1]) + r);
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = c.x0 + i * c.paso, z = c.z0 + j * c.paso, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
        if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r && !marca[j * c.nx + i]) marca[j * c.nx + i] = 2;
      }
    }
    for (let k = 0; k < marca.length; k++) if (marca[k]) P.setY(k, P.getY(k) - (marca[k] === 2 ? 0.25 : 0.8));
    P.needsUpdate = true; geo.computeVertexNormals();
    phys.addTrimesh(geo);
    // pedazos de 64 x 64 celdas (~500 m): sólo se dibujan los que están a la vista
    const N = 64, pos = geo.attributes.position.array, nor = geo.attributes.normal.array, col = geo.attributes.color.array;
    for (let j0 = 0; j0 < c.ny - 1; j0 += N) for (let i0 = 0; i0 < c.nx - 1; i0 += N) {
      const w = Math.min(N, c.nx - 1 - i0) + 1, h = Math.min(N, c.ny - 1 - j0) + 1;
      const p = new Float32Array(w * h * 3), n = new Float32Array(w * h * 3), cc = new Float32Array(w * h * 3), idx = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const src = ((j0 + j) * c.nx + i0 + i) * 3, dst = (j * w + i) * 3;
        p.set(pos.subarray(src, src + 3), dst); n.set(nor.subarray(src, src + 3), dst); cc.set(col.subarray(src, src + 3), dst);
      }
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, d = a + w, e = d + 1; idx.push(a, b, d, b, e, d); }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('normal', new THREE.BufferAttribute(n, 3)); pg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      pg.setIndex(idx); pg.computeBoundingSphere();
      const m = new THREE.Mesh(pg, mat); m.receiveShadow = true; m.name = 'suelo ' + i0 + ',' + j0; g.add(m);
      // versión gruesa (un punto cada GRUESO celdas) para cuando está lejos, con una pollera hacia abajo en el borde
      // (tapa las rendijas contra los pedazos vecinos que están en detalle)
      const sel = (L) => { const r = []; for (let k = 0; k < L - 1; k += GRUESO) r.push(k); r.push(L - 1); return r; };
      const si = sel(w), sj = sel(h), W2 = si.length, H2 = sj.length;
      const p2 = [], n2 = [], c2 = [], id2 = [];
      for (const j of sj) for (const i of si) { const k = (j * w + i) * 3; p2.push(p[k], p[k + 1], p[k + 2]); n2.push(n[k], n[k + 1], n[k + 2]); c2.push(cc[k], cc[k + 1], cc[k + 2]); }
      for (let j = 0; j < H2 - 1; j++) for (let i = 0; i < W2 - 1; i++) { const a = j * W2 + i, b = a + 1, d = a + W2, e = d + 1; id2.push(a, b, d, b, e, d); }
      const borde = [];
      for (let i = 0; i < W2; i++) borde.push(i); for (let j = 1; j < H2; j++) borde.push(j * W2 + W2 - 1);
      for (let i = W2 - 2; i >= 0; i--) borde.push((H2 - 1) * W2 + i); for (let j = H2 - 2; j > 0; j--) borde.push(j * W2);
      const base = p2.length / 3;
      for (const v of borde) { p2.push(p2[v * 3], p2[v * 3 + 1] - 6, p2[v * 3 + 2]); n2.push(n2[v * 3], n2[v * 3 + 1], n2[v * 3 + 2]); c2.push(c2[v * 3], c2[v * 3 + 1], c2[v * 3 + 2]); }
      for (let k = 0; k < borde.length; k++) { const a = borde[k], b = borde[(k + 1) % borde.length], a2 = base + k, b2 = base + (k + 1) % borde.length; id2.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(c2, 3));
      gg.setIndex(id2); gg.computeBoundingSphere();
      const mg = new THREE.Mesh(gg, mat); mg.receiveShadow = true; mg.name = 'suelo grueso ' + i0 + ',' + j0; mg.visible = false; g.add(mg);
      pedazos.push({ fino: m, grueso: mg, cx: c.x0 + (i0 + w / 2) * c.paso, cz: c.z0 + (j0 + h / 2) * c.paso, r: Math.hypot(w, h) * c.paso / 2 });
    }
  }
  // detalle por distancia del piso: los pedazos a más de SUELO_FINO m (desde su borde) van en la versión gruesa
  const pedazos = [], GRUESO = 4, SUELO_FINO = PERFIL.suelo.fino;
  function actualizar(x, z) {
    for (const q of pedazos) { const fino = Math.hypot(q.cx - x, q.cz - z) - q.r < SUELO_FINO; q.fino.visible = fino; q.grueso.visible = !fino; }
    for (const q of trozosL) { const fino = Math.hypot(q.cx - x, q.cz - z) - q.r < LEJOS_FINO; q.fino.visible = fino; q.grueso.visible = !fino; }
  }
  // agua: punto dentro de algún espejo -> su nivel (para que las calles no se hundan en el lago)
  const dentro = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const nivelAgua = (x, z) => { for (const a of meta.agua) if (dentro(x, z, a.pts) && !(a.islas ?? []).some((i) => dentro(x, z, i))) return a.nivel; return null; };
  return { group: g, altura, nivelAgua, meta, hundir, actualizar };
}
