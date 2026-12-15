import { TERRAIN_AMPLITUDE } from './thinLensTerrain';
import { LAWN_HALF } from './thinLensSceneShared';

/**
 * Procedural terrain + meadow fields for the grass vertex shader.
 * Kept in sync with {@link thinLensTerrain.ts} (same seeds / weights).
 */
export const THIN_LENS_GRASS_PROCEDURAL_GLSL = /* glsl */ `
  float thinLensHash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float thinLensValueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = thinLensHash2(i);
    float b = thinLensHash2(i + vec2(1.0, 0.0));
    float c = thinLensHash2(i + vec2(0.0, 1.0));
    float d = thinLensHash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float thinLensFbm(vec2 p, float octaves) {
    float sum = 0.0;
    float amp = 1.0;
    float freq = 1.0;
    float norm = 0.0;
    for (float i = 0.0; i < 8.0; i += 1.0) {
      if (i >= octaves) break;
      sum += amp * thinLensValueNoise(p * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / max(norm, 1.0e-6);
  }

  float thinLensTerrainOffsetY(vec2 worldXZ) {
    float wx = worldXZ.x;
    float wz = worldXZ.y;
    float n1 = thinLensFbm(vec2(wx * 0.00155 + 2.1, wz * 0.00155 - 0.7), 5.0);
    float n2 = thinLensFbm(vec2(wx * 0.0055 - 4.2, wz * 0.0055 + 1.3), 4.0);
    float n3 = thinLensFbm(vec2(wx * 0.014 + 1.0, wz * 0.014 - 2.4), 2.0);
    float shaped = (n1 - 0.46) * 1.7 + (n2 - 0.5) * 0.85 + (n3 - 0.5) * 0.28;
    return shaped * float(${TERRAIN_AMPLITUDE});
  }

  vec3 thinLensTerrainNormal(vec2 worldXZ) {
    float eps = 3.0;
    float yL = thinLensTerrainOffsetY(worldXZ + vec2(-eps, 0.0));
    float yR = thinLensTerrainOffsetY(worldXZ + vec2(eps, 0.0));
    float yD = thinLensTerrainOffsetY(worldXZ + vec2(0.0, -eps));
    float yU = thinLensTerrainOffsetY(worldXZ + vec2(0.0, eps));
    return normalize(vec3(yL - yR, eps * 2.0, yD - yU));
  }

  float thinLensGrassClumpDensity(vec2 worldXZ) {
    vec2 ox = worldXZ + vec2(1730.0, -2410.0);
    float rx = ox.x * 0.819 + ox.y * 0.574;
    float rz = -ox.x * 0.574 + ox.y * 0.819;
    float clouds = thinLensFbm(vec2(rx * 0.00105 + 41.7, rz * 0.00105 - 18.3), 4.0);
    float mid = thinLensFbm(vec2(rx * 0.0042 - 12.4, rz * 0.0042 + 7.9), 3.0);
    float n = clouds * 0.7 + mid * 0.3;
    n = pow(clamp((n - 0.28) / 0.72, 0.0, 1.0), 1.35);
    return 0.22 + n * 0.78;
  }

  float thinLensGrassHeightNoise(vec2 worldXZ) {
    vec2 ox = worldXZ + vec2(1730.0, -2410.0);
    float rx = ox.x * 0.819 + ox.y * 0.574;
    float rz = -ox.x * 0.574 + ox.y * 0.819;
    float clouds = thinLensFbm(vec2(rx * 0.00115 + 41.7, rz * 0.00115 - 18.3), 5.0);
    float mid = thinLensFbm(vec2(rx * 0.0038 - 12.4, rz * 0.0038 + 7.9), 3.0);
    float detail = thinLensFbm(vec2(rx * 0.012 - 27.1, rz * 0.012 + 63.4), 2.0);
    float n = clouds * 0.62 + mid * 0.28 + detail * 0.1;
    n = pow(clamp((n - 0.38) / 0.62, 0.0, 1.0), 1.85);
    return 0.08 + n * 1.27;
  }

  float thinLensGrassTintNoise(vec2 worldXZ) {
    vec2 ox = worldXZ + vec2(-920.0, 1840.0);
    float broad = thinLensFbm(vec2(ox.x * 0.00078 + 8.3, ox.y * 0.00078 - 5.1), 4.0);
    float mid = thinLensFbm(vec2(ox.x * 0.0021 - 3.4, ox.y * 0.0021 + 11.2), 3.0);
    float ripples = thinLensFbm(vec2(ox.x * 0.0055 + 19.7, ox.y * 0.0055 - 8.6), 2.0);
    float t = broad * 0.58 + mid * 0.3 + ripples * 0.12;
    t = 0.5 + (t - 0.5) * 0.92;
    return clamp(t, 0.0, 1.0);
  }

  float thinLensGrassMoisture(vec2 worldXZ) {
    vec2 ox = worldXZ + vec2(410.0, -1330.0);
    float broad = thinLensFbm(vec2(ox.x * 0.00095 - 2.1, ox.y * 0.00095 + 6.8), 3.0);
    float detail = thinLensFbm(vec2(ox.x * 0.0034 + 14.2, ox.y * 0.0034 - 9.5), 2.0);
    return clamp(broad * 0.7 + detail * 0.3, 0.0, 1.0);
  }

  const float THIN_LENS_LAWN_HALF = float(${LAWN_HALF});
`;
