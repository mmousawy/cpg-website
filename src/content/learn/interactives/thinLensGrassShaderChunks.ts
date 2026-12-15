import { GRASS_FIELD_HALF, GRASS_LAWN_BOUNDS } from './thinLensGrassTextures';

/** Texture-based grass placement — reference-style, no per-vertex FBM. */
export const THIN_LENS_GRASS_TEXTURE_GLSL = /* glsl */ `
  const float THIN_LENS_GRASS_HALF = float(${GRASS_FIELD_HALF - 6});

  float grassMapRange(float v, float a, float b, float c, float d) {
    return c + (v - a) * (d - c) / (b - a);
  }

  vec2 grassLawnUv(vec2 worldXZ) {
    return vec2(
      grassMapRange(worldXZ.x, float(${GRASS_LAWN_BOUNDS.minX}), float(${GRASS_LAWN_BOUNDS.maxX}), 0.0, 1.0),
      grassMapRange(worldXZ.y, float(${GRASS_LAWN_BOUNDS.minZ}), float(${GRASS_LAWN_BOUNDS.maxZ}), 0.0, 1.0)
    );
  }

  vec4 grassSampleBilinear(sampler2D map, vec2 uv) {
    vec2 texSize = vec2(textureSize(map, 0));
    vec2 uvTexel = uv * texSize - 0.5;
    vec2 uvFloor = floor(uvTexel) / texSize;
    vec2 uvCeil = (floor(uvTexel) + 1.0) / texSize;
    vec2 f = fract(uvTexel);
    vec4 h00 = texture2D(map, uvFloor);
    vec4 h10 = texture2D(map, vec2(uvCeil.x, uvFloor.y));
    vec4 h01 = texture2D(map, vec2(uvFloor.x, uvCeil.y));
    vec4 h11 = texture2D(map, uvCeil);
    return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
  }

  vec4 grassHeightTexel(ivec2 coord) {
    ivec2 size = textureSize(uHeightMap, 0);
    ivec2 c = clamp(coord, ivec2(0), size - ivec2(1));
    return texelFetch(uHeightMap, c, 0);
  }

  vec4 grassHeightBilinear(vec2 worldXZ) {
    vec2 uv = grassLawnUv(worldXZ);
    vec2 texSize = vec2(textureSize(uHeightMap, 0));
    vec2 uvTexel = uv * texSize - 0.5;
    vec2 f = fract(uvTexel);
    ivec2 i = ivec2(floor(uvTexel));
    vec4 h00 = grassHeightTexel(i);
    vec4 h10 = grassHeightTexel(i + ivec2(1, 0));
    vec4 h01 = grassHeightTexel(i + ivec2(0, 1));
    vec4 h11 = grassHeightTexel(i + ivec2(1, 1));
    return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
  }

  float grassTerrainOffsetY(vec2 worldXZ) {
    return grassHeightBilinear(worldXZ).r;
  }

  vec3 grassTerrainNormal(vec2 worldXZ) {
    vec2 n = grassHeightBilinear(worldXZ).gb;
    return normalize(vec3(n.x, 1.0, n.y));
  }

  float grassBladeVariety(vec2 worldXZ) {
    return grassSampleBilinear(uBladeVariety, grassLawnUv(worldXZ)).r;
  }
`;
