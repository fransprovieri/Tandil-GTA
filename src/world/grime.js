// Mugre estilo San Andreas: una capa que se suma a cualquier material sin texturas nuevas.
// Se calcula en coordenadas del mundo (no depende de las UV), con "píxeles" de ~2,5 cm
// para imitar el grano de las texturas de 128 px del juego original.
//  - paredes: base sucia (salpicado de tierra), chorreados que bajan, manchas y grano
//  - piso: manchas, parches más oscuros/claros y grano
// Uso: applyGrime(scene.getObjectByName('edificios'), cfg.grime, cfg.grime.walls)
import * as THREE from 'three';

const done = new WeakMap();

const GLSL = /* glsl */ `
uniform vec4 uGrime;   // x: fuerza general, y: grano, z: manchas, w: base de pared (alto en m)
uniform vec3 uGrimeCol;
uniform float uGrimeTexel;
uniform vec2 uGrimeAO; // x: alto (m) del oscurecido al pie de las paredes, y: fuerza (0 = nada)
varying vec3 vGW;
varying vec3 vGN;
float gH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gV(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gH(i), gH(i + vec2(1, 0)), f.x), mix(gH(i + vec2(0, 1)), gH(i + 1.0), f.x), f.y); }
float gF(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gV(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

export function grimeMaterial(m, k) {
  if (!m || done.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
  if (m.transparent || m.userData.noGrime) return;
  const u = {
    uGrime: { value: new THREE.Vector4(k.amount * (m.userData.grimeAmount ?? 1), k.grain, k.stains, k.base) },
    uGrimeCol: { value: new THREE.Color(k.color) },
    uGrimeTexel: { value: k.texelsPerMeter },
    uGrimeAO: { value: new THREE.Vector2(...(k.ao ?? [1, 0])) },
  };
  // mate (look SA): sin brillo ni reflejos
  if (k.matte && m.isMeshStandardMaterial && !m.userData.keepShine) { m.roughness = Math.max(m.roughness, 0.95); m.metalness = Math.min(m.metalness, 0.05); }
  done.set(m, u);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vGW;\nvarying vec3 vGN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vec4 gw = vec4(transformed, 1.0);
      vec3 gn = objectNormal;
      #ifdef USE_INSTANCING
        gw = instanceMatrix * gw; gn = mat3(instanceMatrix) * gn;
      #endif
      vGW = (modelMatrix * gw).xyz; vGN = normalize(mat3(modelMatrix) * gn);`);
    sh.fragmentShader = GLSL + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 N = normalize(vGN);
        bool floorish = abs(N.y) > 0.6;
        // proyección por eje (no por la normal de cada cara: evita costuras en modelos facetados)
        vec2 uv = floorish ? vGW.xz : vec2(abs(N.x) > abs(N.z) ? vGW.z : vGW.x, vGW.y);
        vec2 q = floor(uv * uGrimeTexel) / uGrimeTexel;           // "píxeles" de textura vieja
        float grain = gH(q * 1.37) - 0.5;
        float blot = gF(q * 0.45);                                  // manchas grandes
        float fine = gF(q * 3.1);
        float dirt = smoothstep(0.52, 0.78, blot) * uGrime.z;
        float lum = 1.0 + grain * uGrime.y + (fine - 0.5) * uGrime.y * 1.4;
        if (!floorish) {
          float edge = uGrime.w * (0.55 + 0.9 * gF(vec2(q.x * 0.7, 3.0)));
          float base = 1.0 - smoothstep(0.0, edge, vGW.y);          // salpicado de tierra abajo
          float streak = smoothstep(0.55, 0.85, gF(vec2(q.x * 2.2, q.y * 0.09))) * 0.8;  // chorreados
          dirt = max(dirt, max(base * (0.75 + 0.25 * fine), streak * uGrime.z));
          // luz precalculada estilo SA: el pie de la pared más oscuro, con degradé largo
          float ao = 1.0 - smoothstep(0.0, uGrimeAO.x, vGW.y);
          diffuseColor.rgb *= 1.0 - uGrimeAO.y * ao * ao;
        } else {
          float patchy = gF(q * 0.12 + 40.0);
          lum *= 0.9 + 0.2 * patchy;                                // parches claros/oscuros
        }
        diffuseColor.rgb *= mix(1.0, lum, uGrime.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uGrimeCol * 1.6, clamp(dirt * uGrime.x, 0.0, 0.9));
      }`);
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (key ? key() : '') + '|grime';
  m.needsUpdate = true;
}

// recorre un grupo y ensucia todos sus materiales (k = fuerzas de config.grime.<tipo>)
export function applyGrime(root, G, k) {
  if (!root || !G?.enabled) return;
  const kk = { color: G.color, texelsPerMeter: G.texelsPerMeter, matte: G.matte, ...k };
  const watched = new WeakSet();
  const visit = (r) => r.traverse((o) => {
    // los modelos (Meshy) se cargan después: se ensucian al agregarse
    if (!watched.has(o)) { watched.add(o); o.addEventListener('childadded', (e) => visit(e.child)); }
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) grimeMaterial(m, kk);
  });
  visit(root);
}
