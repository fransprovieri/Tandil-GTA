import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { roadWidthOf } from './layout.js';

// Autos estacionados.
//  - Modelo: cars.model (auto genérico hecho con Meshy, tools/blender/auto_meshy.py). Su textura trae en el alfa
//    una máscara de chapa: cada auto se tiñe con su color sólo en la chapa (vidrios, gomas y ópticas quedan igual).
//    Mientras carga (o si falla) se ven los autos de cajas de antes.
//  - Calles de la plaza: estacionan a 45° y sólo del lado de la plaza (de punta contra el cordón).
//  - Resto: en paralelo a los dos lados. Nunca frente a una parada de colectivo.

// Auto low-poly hecho con cajas (respaldo)
function boxCarGeometries() {
  const body = [
    new THREE.BoxGeometry(3.75, 0.62, 1.7).translate(0, 0.62, 0),
    new THREE.BoxGeometry(0.8, 0.18, 1.66).translate(1.35, 0.98, 0),
  ];
  const cabin = new THREE.BoxGeometry(1.9, 0.58, 1.52).translate(-0.25, 1.22, 0);
  const wheels = [];
  for (const [x, z] of [[1.2, 0.76], [-1.2, 0.76], [1.2, -0.76], [-1.2, -0.76]]) {
    wheels.push(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 7).rotateX(Math.PI / 2).translate(x, 0.33, z));
  }
  return { body: mergeGeometries(body), dark: mergeGeometries([cabin, ...wheels]) };
}

// pintura por instancia sólo donde la máscara (alfa de la textura) dice "chapa"
function paintByMask(mat) {
  mat.userData.keepShine = true;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
      #if ( defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) ) && defined( USE_MAP )
        diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, sampledDiffuseColor.a );
      #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
        diffuseColor.rgb *= vColor;
      #endif
      diffuseColor.a = 1.0;`);
  };
  mat.customProgramCacheKey = () => 'autoPintura';
}

// punto más cercano sobre los cordones (polígonos de manzana) y la dirección de ese tramo
function nearestCurb(p, rings) {
  let best = null;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ab = G.sub(b, a), l2 = G.dot(ab, ab);
      if (l2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, G.dot(G.sub(p, a), ab) / l2));
      const q = G.add(a, G.mul(ab, t)), d = G.dist(p, q);
      if (!best || d < best.d) best = { q, d, dir: G.norm(ab) };
    }
  }
  return best;
}

function parkingSlots(map, layout, cfg) {
  const C = cfg.cars, S = cfg.streets;
  const pb = layout.plazaBlock;
  const curbs = layout.blocks.map((b) => b.curb);
  const r = G.rng(cfg.buildings.seed * 31 + 5);
  const stops = map.points.filter((x) => x.kind === 'bus_stop').map((x) => x.p);
  const clearStop = C.busStopClearance ?? 12;
  const slots = [];
  const a45 = THREE.MathUtils.degToRad(C.plazaAngle ?? 45);
  for (const st of map.streets) {
    const L = G.polyLength(st.pts);
    const w = roadWidthOf(cfg, st.name);
    const mid = G.sampleAt(st.pts, L / 2).p;
    const plazaSt = pb && G.distToPoly(mid, pb.ring) < 1.5;
    const trim = S.roadWidth / 2 + S.sidewalkWidth + S.curbCornerRadius + 1.5;
    const t0 = st.aJunction ? trim : 3, t1 = st.bJunction ? L - trim : L - 3;
    let sides = [1, -1];
    if (plazaSt) {
      // de qué lado está la plaza: el punto a un ancho de calle de ese lado cae adentro de la manzana de la plaza
      const s = G.sampleAt(st.pts, L / 2), n = G.left(s.dir);
      sides = [G.pointInPoly(G.add(s.p, G.mul(n, w)), pb.ring) ? 1 : -1];
    }
    const fill = plazaSt ? C.plazaFill : C.otherFill;
    const step = plazaSt ? (C.plazaSpacing ?? 3.3) : C.spacing;
    for (const side of sides) {
      for (let d = t0 + r() * 2; d < t1 - 2; d += step + r() * (plazaSt ? 0.3 : 0.8)) {
        if (r() > fill) continue;
        const s = G.sampleAt(st.pts, d);
        const n = G.left(s.dir);
        const toCurb = G.mul(n, side);
        let p, dir;
        if (plazaSt) {
          // a 45°, de punta contra el cordón: el centro queda ~2 m adentro de la calle
          p = G.add(s.p, G.mul(toCurb, w / 2 - (C.plazaDepth ?? 2.1)));
          dir = G.norm(G.add(G.mul(s.dir, Math.cos(a45)), G.mul(toCurb, Math.sin(a45))));
        } else {
          p = G.add(s.p, G.mul(toCurb, w / 2 - 1.15));
          dir = r() < 0.15 ? G.mul(s.dir, -1) : s.dir;
        }
        // parada de colectivo del mismo lado de la calle: ahí no se estaciona
        if (stops.some((q) => G.dist(q, p) < clearStop && G.dot(G.sub(q, s.p), toCurb) > 0)) continue;
        // al cordón real (la línea de la calle puede estar corrida ~0.7 m del borde de la manzana): las ruedas
        // quedan casi tocándolo. A 45° la rueda delantera de afuera llega a ~1.62 m del centro del auto (la
        // trompa pasa por arriba del cordón, como en la realidad); en paralelo, medio ancho del auto.
        const c = nearestCurb(p, plazaSt ? [pb.curb] : curbs);
        if (c && c.d < 4) {
          const out = G.norm(G.sub(p, c.q));                // del cordón hacia la calle
          p = G.add(c.q, G.mul(out, plazaSt ? (C.plazaCurbGap ?? 1.68) : (C.curbGap ?? 0.95)));
          if (plazaSt) {                                    // 45° exactos respecto del cordón, trompa hacia él
            const along = G.dot(c.dir, s.dir) > 0 ? c.dir : G.mul(c.dir, -1);
            dir = G.norm(G.add(G.mul(along, Math.cos(a45)), G.mul(out, -Math.sin(a45))));
          }
        }
        slots.push({ p, dir });
      }
    }
  }
  return slots;
}

export function buildCars(map, layout, cfg) {
  const C = cfg.cars;
  const group = new THREE.Group(); group.name = 'autos';
  if (!C.enabled) return group;
  const slots = parkingSlots(map, layout, cfg);
  const r = G.rng(cfg.buildings.seed * 17 + 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const mats = slots.map((s) => {
    q.setFromAxisAngle(up, Math.atan2(s.dir[1], s.dir[0]));
    return m.compose(new THREE.Vector3(s.p[0], 0, -s.p[1]), q, one).clone();
  });
  const colors = slots.map(() => new THREE.Color(C.colors[Math.floor(r() * C.colors.length)]));
  const place = (im, tint) => {
    mats.forEach((mm, i) => { im.setMatrixAt(i, mm); if (tint) im.setColorAt(i, colors[i]); });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
    return im;
  };

  // respaldo de cajas mientras carga el modelo
  const geo = boxCarGeometries();
  const boxes = [
    place(new THREE.InstancedMesh(geo.body, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4 }), slots.length), true),
    place(new THREE.InstancedMesh(geo.dark, new THREE.MeshStandardMaterial({ color: 0x1d2227, roughness: 0.3, metalness: 0.3 }), slots.length), false),
  ];

  if (C.model && slots.length) {
    new GLTFLoader().load(C.model, (gltf) => {
      const meshes = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
      for (const b of boxes) { group.remove(b); b.geometry.dispose(); b.material.dispose(); b.dispose(); }
      for (const o of meshes) {
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        const mat = o.material.clone();
        paintByMask(mat);
        place(new THREE.InstancedMesh(g, mat, slots.length), true);
      }
    }, undefined, (e) => console.warn('autos: no se pudo cargar el modelo', e));
  }
  group.userData.slots = slots; // colisiones (physics.js)
  return group;
}
