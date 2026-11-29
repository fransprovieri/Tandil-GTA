import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import * as G from './lib/geo.js';
import { flatPoly, slab } from './world/geomutil.js';
import { rampGeometry } from './world/streets.js';
import { setLatePhysics } from './world/lateColliders.js';

// Mundo físico (Rapier). Todo es estático salvo el personaje (cinemático).
export async function createPhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  // geometría three (no indexada o indexada) -> trimesh
  function addTrimesh(geo) {
    const pos = geo.attributes.position.array;
    const verts = new Float32Array(pos);
    const idx = geo.index ? new Uint32Array(geo.index.array) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    if (idx.length < 3) return;
    world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx), fixed);
  }
  // caja orientada: centro (x,y,z mundo), medias medidas, giro en Y
  function addBox(cx, cy, cz, hx, hy, hz, rotY = 0) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setRotation(q), fixed);
  }
  // cilindro vertical (árboles, postes, bancos redondos...)
  function addCylinder(x, z, radius, height, y0 = 0) {
    world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(x, y0 + height / 2, z), fixed);
  }

  return { RAPIER, world, addTrimesh, addBox, addCylinder };
}

// Colisionadores del mapa generado en la fase 1
export function addWorldColliders(phys, { map, layout, cfg, scene }) {
  const S = cfg.streets;
  // piso
  phys.addBox(0, -0.5, 0, 2000, 0.5, 2000);
  // veredas/cordones (trimesh exacto, para que el personaje suba el cordón con autostep)
  for (const b of layout.blocks) {
    const s = slab(b.curbCut || b.curb, S.curbHeight, b.kind === 'plaza' ? [b.lot] : []);
    phys.addTrimesh(s.top); phys.addTrimesh(s.sides);
    if (b.ramps?.length) { phys.addTrimesh(rampGeometry(b.ramps, S.curbHeight, 'center')); phys.addTrimesh(rampGeometry(b.ramps, S.curbHeight, 'flare')); }
  }
  // piso de la plaza
  if (layout.plazaBlock) phys.addTrimesh(flatPoly(layout.plazaBlock.lot, S.curbHeight));
  // paredes de edificios
  const bg = scene.getObjectByName('edificios');
  const skip = ['techos', 'detalles'];
  for (const m of bg.children) if (m.isMesh && !m.isInstancedMesh && !skip.includes(m.name) && !m.name.startsWith('lejos') && m.position.lengthSq() === 0) phys.addTrimesh(m.geometry);
  for (const c of bg.userData.colliders || []) {
    if (c.type === 'box') phys.addBox(c.x, c.y, c.z, c.hx, c.hy, c.hz, c.rot || 0);
    else phys.addCylinder(c.x, c.z, c.r, c.h, c.y0);
  }
  for (const g of bg.userData.trimeshes || []) phys.addTrimesh(g);
  // fuente(s) y monumentos de la plaza
  const plaza = scene.getObjectByName('plaza');
  // canteros con montículo: se camina por encima del pasto
  const cant = plaza.getObjectByName('canteros');
  if (cant) phys.addTrimesh(cant.geometry);
  for (const c of plaza.userData.colliders || []) {
    if (c.type === 'cyl') phys.addCylinder(c.x, c.z, c.r, c.h, c.y0);
    else phys.addBox(c.x, c.y, c.z, c.hx, c.hy, c.hz, c.rot || 0);
  }
  // postes, árboles de vereda y paradas
  const sp = scene.getObjectByName('calle mobiliario');
  for (const c of sp?.userData.colliders || []) {
    if (c.type === 'cyl') phys.addCylinder(c.x, c.z, c.r, c.h, c.y0);
    else phys.addBox(c.x, c.y, c.z, c.hx, c.hy, c.hz, c.rot || 0);
  }
  // autos estacionados
  const cars = scene.getObjectByName('autos');
  for (const s of cars?.userData.slots || []) {
    const ang = Math.atan2(s.dir[1], s.dir[0]);
    phys.addBox(s.p[0], 0.75, -s.p[1], 1.9, 0.75, 0.86, ang);   // auto de 3.75 x 1.72 m
  }
  // caños de los carteles de esquina
  const signs = scene.getObjectByName('carteles');
  for (const c of signs?.userData.colliders || []) phys.addCylinder(c.x, c.z, c.r, c.h, c.y0);
  // modelos 3D que terminan de cargar después (chocan con su propia geometría)
  setLatePhysics(phys);
  // borde de la zona: paredes invisibles
  const z = G.ensureCCW(map.zone);
  for (let i = 0; i < z.length; i++) {
    const a = z[i], b = z[(i + 1) % z.length];
    const m = G.lerp2(a, b, 0.5), L = G.dist(a, b), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    phys.addBox(m[0], 10, -m[1], L / 2 + 2, 20, 0.5, ang);
  }
}
