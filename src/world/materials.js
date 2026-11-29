import * as THREE from 'three';

// Materiales PBR con UVs en metros (las geometrías ponen uv = coordenadas del mundo).
const loader = new THREE.TextureLoader();

function tex(url, tile, srgb, anisotropy) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeMaterials(cfg, renderer) {
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pbr = (name, extra = {}) => {
    const tile = cfg.textures[name];
    const base = `textures/${name}/`;
    const m = new THREE.MeshStandardMaterial({
      map: tex(base + 'color.jpg', tile, true, an),
      normalMap: tex(base + 'normal.jpg', tile, false, an),
      roughnessMap: tex(base + 'roughness.jpg', tile, false, an),
      roughness: 1,
      metalness: 0,
      ...extra,
    });
    return m;
  };
  return {
    asphalt: pbr('asphalt', { color: 0xb4b0aa }),
    cobble: pbr('cobble', { color: 0xc8c4bc }),
    sidewalk: pbr(cfg.streets.sidewalkTexture || 'sidewalk', { color: cfg.streets.sidewalkColor ?? 0xe6dccb }),
    path: pbr('path', { color: 0xf0e6d6 }),
    grass: pbr('grass', { color: 0xc9d6a0, roughnessMap: null, envMapIntensity: 0.3 }),
    dirt: pbr('dirt', { color: 0xe8dcc8, roughnessMap: null }),
    concrete: pbr('concrete', { color: 0xd8d4cc }),
    paint: new THREE.MeshStandardMaterial({ color: cfg.streets.markings.color, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    water: new THREE.MeshStandardMaterial({ color: cfg.plaza.waterColor, roughness: 0.05, metalness: 0.1 }),
  };
}
