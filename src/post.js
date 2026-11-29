// Post-proceso "San Andreas remasterizado": bloom suave, tone mapping ACES,
// color grading cálido de tarde (temperatura, saturación, contraste, tinte en
// sombras/luces) y viñeta. Usa la librería `postprocessing`.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, Effect, KernelSize } from 'postprocessing';

const gradingFrag = /* glsl */ `
uniform float saturation;
uniform float contrast;
uniform float warmth;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float splitStrength;
uniform float olive;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // verdes "lima" -> oliva amarillento y apagado (pasto y follaje estilo San Andreas)
  float gdom = clamp((c.g - max(c.r, c.b)) / max(c.g, 1e-3) * 2.5, 0.0, 1.0) * olive;
  float gl = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, gl * vec3(1.3, 1.36, 0.66), gdom * 0.75);      // más claro y amarillento, no gris
  // temperatura: más rojo/amarillo, menos azul
  c *= vec3(1.0 + warmth * 0.10, 1.0 + warmth * 0.03, 1.0 - warmth * 0.12);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // split toning: sombras y luces con tintes distintos
  c = mix(c, c * shadowTint, splitStrength * (1.0 - smoothstep(0.0, 0.55, l)));
  c = mix(c, c * highlightTint, splitStrength * smoothstep(0.45, 1.0, l));
  // saturación y contraste
  l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, saturation);
  c = (c - 0.5) * contrast + 0.5;
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}`;

class GradingEffect extends Effect {
  constructor(g) {
    super('GradingEffect', gradingFrag, {
      uniforms: new Map([
        ['saturation', new THREE.Uniform(g.saturation)],
        ['contrast', new THREE.Uniform(g.contrast)],
        ['warmth', new THREE.Uniform(g.warmth)],
        ['shadowTint', new THREE.Uniform(new THREE.Color(g.shadowTint))],
        ['highlightTint', new THREE.Uniform(new THREE.Color(g.highlightTint))],
        ['splitStrength', new THREE.Uniform(g.splitStrength)],
        ['olive', new THREE.Uniform(g.olive ?? 0)],
      ]),
    });
  }
}

export function createPost(renderer, scene, camera, cfg, quality) {
  const P = cfg.post;
  if (!P.enabled) return null;
  renderer.toneMapping = THREE.NoToneMapping; // lo hace el post-proceso
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: quality.msaa });
  composer.addPass(new RenderPass(scene, camera));
  const effects = [];
  // OJO: mipmapBlur: true deja parte de la imagen transparente en este equipo (fondo beige
  // tapando la pantalla), por eso se usa el blur clásico.
  if (P.bloom.enabled && quality.bloom) effects.push(new BloomEffect({ intensity: P.bloom.intensity, luminanceThreshold: P.bloom.threshold, luminanceSmoothing: P.bloom.smoothing, mipmapBlur: false, kernelSize: KernelSize.MEDIUM }));
  const tm = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  effects.push(tm);
  effects.push(new GradingEffect(P.grading));
  if (P.vignette.enabled) effects.push(new VignetteEffect({ offset: P.vignette.offset, darkness: P.vignette.darkness }));
  composer.addPass(new EffectPass(camera, ...effects));
  // exposición: ACES del post-proceso usa la exposición del renderer
  renderer.toneMappingExposure = cfg.renderer.exposure;
  return composer;
}
