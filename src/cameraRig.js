import * as THREE from 'three';

// Cámara de seguimiento estilo GTA: orbita alrededor del personaje, zoom con la
// rueda, se acomoda sola detrás cuando caminás sin tocar el mouse, y no atraviesa paredes.
export function createCameraRig(camera, phys, cfg) {
  const C = cfg.cameraFollow;
  let yaw = C.startYaw ?? 0, pitch = C.pitch, dist = C.distance, curDist = C.distance;
  const target = new THREE.Vector3(), smoothTarget = new THREE.Vector3();
  let first = true;
  const { RAPIER, world } = phys;

  function update(dt, input, player) {
    const [dx, dy, dz] = input.consumeLook();
    yaw -= dx * C.sensitivity;
    pitch += dy * C.sensitivity * (C.invertY ? -1 : 1);
    pitch = THREE.MathUtils.clamp(pitch, C.minPitch, C.maxPitch);
    dist = THREE.MathUtils.clamp(dist * Math.pow(1.12, dz), C.minDistance, C.maxDistance);

    // auto-centrado detrás del personaje
    const idle = (performance.now() - input.lastLookTime) / 1000;
    if (C.autoCenter && idle > C.autoCenterDelay && player.speed > 0.5) {
      const behind = player.heading + Math.PI;
      let d = behind - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * Math.min(1, dt * C.autoCenterSpeed);
    }

    target.copy(player.position); target.y += C.targetHeight;
    if (first) { smoothTarget.copy(target); first = false; }
    smoothTarget.lerp(target, 1 - Math.exp(-dt * C.followStiffness));

    // dirección cámara <- objetivo
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // colisión: rayo del objetivo hacia la cámara
    let allowed = dist;
    if (C.collision) {
      const ray = new RAPIER.Ray(smoothTarget, dir);
      const hit = world.castRay(ray, dist + 0.3, true, undefined, undefined, player.collider);
      if (hit) allowed = Math.max(C.minDistance * 0.5, (hit.timeOfImpact ?? hit.toi) - 0.3);
    }
    // acercarse rápido, alejarse suave
    curDist = allowed < curDist ? allowed : curDist + (allowed - curDist) * Math.min(1, dt * 3);
    camera.position.copy(smoothTarget).addScaledVector(dir, curDist);
    // hombro: corre un poco el encuadre a la derecha
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    camera.position.addScaledVector(right, C.shoulderOffset);
    // que no quede bajo el piso: 0,4 m sobre lo que haya debajo de la cámara (antes era y >= 0,4 fijo, y en el
    // relieve, donde el piso baja de 0, la cámara se quedaba arriba y miraba al personaje desde lo alto)
    // (el rayo sale apenas por encima de la cámara o de la cabeza, así un techo o una copa no la suben)
    const y0 = Math.max(camera.position.y, smoothTarget.y) + 1;
    const abajo = world.castRay(new RAPIER.Ray({ x: camera.position.x, y: y0, z: camera.position.z }, { x: 0, y: -1, z: 0 }), 200, true, undefined, undefined, player.collider);
    if (abajo) { const piso = y0 - (abajo.timeOfImpact ?? abajo.toi); if (camera.position.y < piso + 0.4) camera.position.y = piso + 0.4; }
    camera.lookAt(smoothTarget.clone().addScaledVector(right, C.shoulderOffset));
  }
  return { update, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, reset() { first = true; pitch = C.pitch; } };   // (reset: vuelve también a la inclinación normal)
}
