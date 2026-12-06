// El LOOK del juego de la plaza (src/main.js) para todo el mapa diseñado: cielo pintado con nubes en franjas,
// reflejos del cielo (IBL), luz y sol de config.js (preset 'sa'), sombras suaves, niebla que funde lo lejano y el
// post-proceso (colores oliva, contraste, viñeta, bloom). Todo sale de config.js: lo mismo que en index.html.
import { MOVIL, PERFIL } from './perfil.js';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import * as G from '../../lib/geo.js';
import { createPost } from '../../post.js';

// niebla del mapa: la del preset es para un barrio (850 m); en la ciudad se ve lejos, hasta las sierras de alrededor
// (lo lejano se dibuja con menos detalle: verde.js, autoFacades)
export const NIEBLA_CIUDAD = PERFIL.niebla;   // (perfil.js: en el celular más cerca)

function nubes(cfg) {   // textura de nubes pintada por código (igual que main.js)
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rand = G.rng(77);
  const franjas = cfg.sky.cloudStyle === 'franjas';
  for (let i = 0; i < (franjas ? 70 : 260); i++) {
    const x = rand() * S, y = rand() * S;
    const r = franjas ? 14 + rand() * 26 : 18 + rand() * 60, a = franjas ? 0.18 + rand() * 0.3 : 0.05 + rand() * 0.09;
    const sx = franjas ? 3 + rand() * 4 : 1, sy = franjas ? 0.25 + rand() * 0.25 : 1;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      g.save(); g.translate(x + dx, y + dy); g.scale(sx, sy);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); if (franjas) gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function crearLook(renderer, scene, camera, cfg) {
  const isLow = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  const qName = MOVIL ? 'low' : cfg.quality.preset === 'auto' ? (isLow ? 'low' : 'high') : cfg.quality.preset;
  const quality = { ...cfg.quality[qName], low: qName === 'low', name: qName, shadows: PERFIL.sombras, bloom: PERFIL.bloom };
  cfg.runtime = { quality };

  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = cfg.renderer.exposure;
  renderer.shadowMap.enabled = quality.shadows;
  const blando = cfg.sun.shadowSoftness ?? 0;
  renderer.shadowMap.type = blando > 0 ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
  scene.fog = new THREE.Fog(cfg.fog.color, NIEBLA_CIUDAD.near, NIEBLA_CIUDAD.far);
  scene.background = new THREE.Color(cfg.fog.color);
  camera.fov = cfg.camera.fov; camera.updateProjectionMatrix();

  const el = THREE.MathUtils.degToRad(cfg.sun.elevation), az = THREE.MathUtils.degToRad(cfg.sun.azimuth);
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  // cielo visible: domo pintado (degradé + nubes + brillo hacia el sol)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { uZen: { value: new THREE.Color(cfg.sky.zenith ?? 0x3f7fd0) }, uHor: { value: new THREE.Color(cfg.sky.horizon ?? 0xcfe2f0) },
      uSun: { value: sunDir }, uClouds: { value: nubes(cfg) }, uAmt: { value: cfg.sky.clouds ?? 0.7 }, uTime: { value: 0 } },
    defines: cfg.sky.cloudStyle === 'franjas' ? { FRANJAS: 1 } : {},
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 uZen, uHor, uSun; uniform sampler2D uClouds; uniform float uAmt, uTime; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
        vec3 col = mix(uHor, uZen, pow(h, 0.45));
        #ifdef FRANJAS
          vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 * 3.0 + uTime, pow(h, 0.7) * 1.6);
        #else
          vec2 uv = d.xz / (d.y + 0.12) * 0.18 + vec2(uTime, uTime * 0.3);
        #endif
        float c = texture2D(uClouds, uv).a + texture2D(uClouds, uv * 2.3 + 0.37).a * 0.5;
        c = smoothstep(0.35, 1.1, c * uAmt * 1.6) * smoothstep(0.0, 0.18, h);
        col = mix(col, vec3(1.0, 0.99, 0.97), c * 0.85);
        float s = max(dot(d, normalize(uSun)), 0.0); col += vec3(1.0, 0.95, 0.85) * (pow(s, 64.0) * 0.6 + pow(s, 8.0) * 0.08);
        if (d.y < 0.0) col = uHor;
        gl_FragColor = vec4(col, 1.0); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
  { // reflejos del cielo (IBL)
    const s = new Sky(); s.scale.setScalar(1000);
    const u = s.material.uniforms; u.turbidity.value = cfg.sky.turbidity; u.rayleigh.value = cfg.sky.rayleigh;
    u.mieCoefficient.value = cfg.sky.mieCoefficient; u.mieDirectionalG.value = cfg.sky.mieDirectionalG; u.sunPosition.value.copy(sunDir);
    const env = new THREE.Scene(); env.add(s);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env).texture;
    scene.environmentIntensity = cfg.ambient.envIntensity;
  }
  scene.add(new THREE.HemisphereLight(cfg.ambient.skyColor, cfg.ambient.groundColor, cfg.ambient.intensity));
  const sun = new THREE.DirectionalLight(cfg.sun.color, cfg.sun.intensity);
  sun.castShadow = quality.shadows;
  sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  const sa = cfg.sun.shadowArea / 2;
  Object.assign(sun.shadow.camera, { left: -sa, right: sa, top: sa, bottom: -sa, near: 10, far: 1200 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.3;
  if (blando > 0) { sun.shadow.radius = blando; sun.shadow.blurSamples = 16; sun.shadow.bias = -0.0002; }
  scene.add(sun, sun.target);

  const composer = createPost(renderer, scene, camera, cfg, quality);
  return {
    quality, sun, sunDir, sky, composer,
    actualizar(dt, centro) {   // el cielo sigue a la cámara; el área de sombras sigue al personaje (o a lo que se mira)
      sky.position.copy(camera.position); sky.material.uniforms.uTime.value += dt * (cfg.sky.cloudSpeed ?? 0.004);
      sun.target.position.set(Math.round(centro.x / 4) * 4, centro.y, Math.round(centro.z / 4) * 4);
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 500);
    },
    dibujar(dt) { if (composer) composer.render(dt); else renderer.render(scene, camera); },
    // foto sin post-proceso (prueba automática con otra cámara)
    foto(cam) { const tm = renderer.toneMapping; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.render(scene, cam); renderer.toneMapping = tm; },
    tamano(w, h) { renderer.setSize(w, h); composer?.setSize(w, h); },
  };
}
