// Colisiones que llegan tarde: los modelos 3D (GLB/OBJ) se cargan después de armar la física.
// modelCollider(objeto) arma un trimesh con los triángulos del propio modelo que cruzan la franja
// del cuerpo (de yLo a yHi m sobre el suelo): paredes, columnas, pedestales, bancos, rejas...
// Así el choque coincide con lo que se ve (antes se usaba la planta del mapa, que en los modelos
// corridos —atrio de la iglesia, escuela— dejaba paredes invisibles en la vereda).
import * as THREE from 'three';

let phys = null;
const queue = [];

export function setLatePhysics(p) {
  phys = p;
  for (const g of queue.splice(0)) phys.addTrimesh(g);
  for (const c of shapes.splice(0)) addLateShape(c);
}

export function addLateTrimesh(geo) {
  if (!geo) return;
  if (phys) phys.addTrimesh(geo); else queue.push(geo);
}

// cilindro {type:'cyl', x, z, r, h, y0} o caja {x, y, z, hx, hy, hz, rot} (mismo formato que userData.colliders)
const shapes = [];
export function addLateShape(c) {
  if (!phys) { shapes.push(c); return; }
  if (c.type === 'cyl') phys.addCylinder(c.x, c.z, c.r, c.h, c.y0);
  else phys.addBox(c.x, c.y, c.z, c.hx, c.hy, c.hz, c.rot || 0);
}

export function modelCollider(object, yLo = 0.45, yHi = 2.4) {
  object.updateWorldMatrix(true, true);
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  object.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position) return;
    const pos = m.geometry.attributes.position, idx = m.geometry.index, mw = m.matrixWorld;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      if (Math.max(a.y, b.y, c.y) < yLo || Math.min(a.y, b.y, c.y) > yHi) continue;
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  });
  if (!out.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  // de qué parte del mundo viene (userData.contexto del primer antepasado que lo tenga): el mapa diseñado deforma
  // las colisiones del centro real (ciudad.html) y deja como están las de la plaza
  for (let o = object; o; o = o.parent) if (o.userData?.contexto) { g.userData.contexto = o.userData.contexto; break; }
  return g;
}
