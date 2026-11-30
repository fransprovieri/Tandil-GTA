import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Personaje en tercera persona: modelo animado + controlador cinemático de Rapier.
export async function createPlayer(phys, cfg, scene) {
  const PL = cfg.player;
  const { RAPIER, world } = phys;

  // ---------- modelo ----------
  const gltf = await new GLTFLoader().loadAsync(PL.model);
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
  });
  const holder = new THREE.Group(); // posición = pies del personaje
  holder.add(model);
  scene.add(holder);
  // sombra redonda bajo los pies (estilo San Andreas): la del sol sale muy tenue con las sombras difusas
  const BS = PL.blobShadow;
  if (BS?.enabled !== false) {
    // degradé radial calculado en el shader (sin textura): negro en el centro, se desvanece hacia el borde
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: BS?.opacity ?? 0.5 }, uHard: { value: BS?.hard ?? 0.2 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uOpacity; uniform float uHard; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = (1.0 - smoothstep(uHard, 1.0, d)) * uOpacity; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -40,
    }));
    blob.scale.set(BS?.size ?? 1.5, 1, (BS?.size ?? 1.5) * (BS?.stretch ?? 0.85));
    blob.position.y = 0.07; blob.renderOrder = 2; blob.name = 'sombra personaje'; // un poco arriba: los pisos de la plaza van adelantados (polygonOffset)
    holder.add(blob);
  }
  // normalizar altura
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const s = PL.height / (box.max.y - box.min.y);
  model.scale.multiplyScalar(s);
  model.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(model, true);
  model.position.y -= box2.min.y;

  // ---------- animaciones ----------
  const mixer = new THREE.AnimationMixer(model);
  const clip = (name) => gltf.animations.find((a) => a.name.endsWith('|' + name) || a.name === name);
  const actions = {};
  for (const [key, name] of Object.entries(PL.animations)) {
    const c = clip(name);
    if (c) { actions[key] = mixer.clipAction(c); actions[key].play(); actions[key].setEffectiveWeight(0); }
  }
  let current = 'idle';
  actions.idle?.setEffectiveWeight(1);
  function fadeTo(name, dur = 0.25) {
    if (name === current || !actions[name]) return;
    const from = actions[current], to = actions[name];
    to.reset().setEffectiveWeight(1).play();
    from.crossFadeTo(to, dur, false);
    current = name;
  }

  // ---------- física ----------
  const r = PL.radius, half = PL.height / 2 - r;
  const sp = PL.spawn;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(sp[0], sp[1] + PL.height / 2 + 0.1, sp[2]));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(half, r), body);
  const cc = world.createCharacterController(0.02);
  cc.enableAutostep(PL.stepHeight, 0.15, false);
  cc.enableSnapToGround(0.35);
  cc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  cc.setMinSlopeSlideAngle((60 * Math.PI) / 180);
  cc.setSlideEnabled(true);

  let vy = 0, heading = PL.spawnHeading ?? 0, speed = 0;
  const pos = new THREE.Vector3();

  function update(dt, input, camYaw) {
    // dirección deseada relativa a la cámara
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw); // adelante
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);  // derecha
    let mx = fx * input.move.y + rx * input.move.x;
    let mz = fz * input.move.y + rz * input.move.x;
    const mag = Math.min(1, Math.hypot(mx, mz));
    // estilo GTA: por defecto trota, Shift esprinta, C camina despacio
    const base = input.walk ? PL.walkSpeed : input.run ? PL.runSpeed : PL.jogSpeed ?? PL.walkSpeed;
    const target = mag < 0.05 ? 0 : base * (input.isTouch && !input.run ? Math.max(0.5, mag) : 1);
    speed += (target - speed) * Math.min(1, dt * PL.acceleration);
    if (mag > 0.05) {
      const want = Math.atan2(mx, mz);
      let d = want - heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      heading += d * Math.min(1, dt * PL.turnSpeed);
    }
    const dirX = Math.sin(heading), dirZ = Math.cos(heading);
    // gravedad
    vy = cc.computedGrounded() ? -1 : vy - 9.81 * dt;
    const desired = { x: dirX * speed * dt, y: vy * dt, z: dirZ * speed * dt };
    cc.computeColliderMovement(collider, desired);
    const m = cc.computedMovement();
    const t = body.translation();
    let ny = t.y + m.y;
    // al caer (bajar un cordón, saltar de un pedestal) la cápsula se hundía hasta 15 cm en el piso y
    // salía de a poco: los pies quedaban enterrados. Rayo hacia abajo: nunca por debajo del piso.
    const nx = t.x + m.x, nz = t.z + m.z;
    const hit = world.castRay(new RAPIER.Ray({ x: nx, y: ny, z: nz }, { x: 0, y: -1, z: 0 }), PL.height / 2 + 0.3, true, undefined, undefined, collider);
    if (hit) {
      const ground = ny - hit.timeOfImpact, bottom = ny - PL.height / 2;
      if (bottom < ground + 0.01) { ny = ground + PL.height / 2 + 0.01; if (vy < 0) vy = -1; }
    }
    body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });

    // animación según velocidad
    const v = speed;
    if (v < 0.25) fadeTo('idle');
    else if (v < (PL.walkSpeed + (PL.jogSpeed ?? PL.runSpeed)) / 2) fadeTo('walk');
    else fadeTo('run');
    if (actions.walk) actions.walk.timeScale = Math.max(0.5, v / PL.walkSpeed) * PL.walkAnimScale;
    // la animación de correr acompaña a la velocidad real (si no, parece en cámara lenta)
    if (actions.run) actions.run.timeScale = Math.max(0.7, v / (PL.runAnimSpeed ?? PL.runSpeed)) * PL.runAnimScale;
    mixer.update(dt);
  }

  // llamado después de world.step(): sincroniza el modelo
  function sync() {
    const t = body.translation();
    pos.set(t.x, t.y - PL.height / 2, t.z);
    holder.position.copy(pos);
    holder.rotation.y = heading;
  }

  function teleport(x, y, z) { body.setTranslation({ x, y: y + PL.height / 2 + 0.1, z }, true); vy = 0; }

  return { update, sync, teleport, collider, body, position: pos, get heading() { return heading; }, get speed() { return speed; }, holder };
}
