/**
 * Deterministic grass map bakers. Runtime loads the committed files from
 * `public/learn/grass/`; this module is shared with the bake script.
 */

import {
  grassMoistureNoise,
  grassTintNoise,
  terrainOffsetY,
} from './thinLensTerrain';

/** Grass climbs the foothills; height fade strips it off the crests. */
export const GRASS_FIELD_HALF = 2600;
export const GRASS_FIELD_SIZE = GRASS_FIELD_HALF * 2;
export const GRASS_MAP_SIZE = 448;
export const GRASS_NOISE_MAP_SIZE = 256;

export const GRASS_HEIGHT_MAP_URL = '/learn/grass/grass-height.bin';
export const GRASS_VARIETY_MAP_URL = '/learn/grass/grass-variety.png';
export const GRASS_NOISE_MAP_URL = '/learn/grass/grass-noise.png';

/** World XZ ↔ height-map UV (lawn mesh footprint). */
export const GRASS_LAWN_BOUNDS = {
  minX: -GRASS_FIELD_HALF,
  maxX: GRASS_FIELD_HALF,
  minZ: -GRASS_FIELD_HALF,
  maxZ: GRASS_FIELD_HALF,
} as const;

function grassTexHash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function grassMapX(i: number, size = GRASS_MAP_SIZE) {
  return -GRASS_FIELD_HALF + (i / (size - 1)) * GRASS_FIELD_SIZE;
}

export function grassMapZ(j: number, size = GRASS_MAP_SIZE) {
  return -GRASS_FIELD_HALF + (j / (size - 1)) * GRASS_FIELD_SIZE;
}

/**
 * Central-difference slope matching the old per-texel `y(x±eps) − y(x∓eps)`
 * samples, using heights already stored on the grid. `eps` is one map texel
 * in the previous baker; neighbors sit one grid step apart.
 */
export function grassHeightDeltasFromGrid(
  heights: ArrayLike<number>,
  size: number,
  i: number,
  j: number,
  fieldSize: number,
): { nx: number; nz: number } {
  const i0 = Math.max(0, i - 1);
  const i1 = Math.min(size - 1, i + 1);
  const j0 = Math.max(0, j - 1);
  const j1 = Math.min(size - 1, j + 1);
  const xSpan = i1 - i0;
  const zSpan = j1 - j0;
  const eps = fieldSize / size;
  const step = fieldSize / (size - 1);
  const yL = heights[j * size + i0] ?? 0;
  const yR = heights[j * size + i1] ?? 0;
  const yD = heights[j0 * size + i] ?? 0;
  const yU = heights[j1 * size + i] ?? 0;
  return {
    nx: (yL - yR) * ((2 * eps) / (xSpan * step)),
    nz: (yD - yU) * ((2 * eps) / (zSpan * step)),
  };
}

function packSlopeChannel(delta: number) {
  const packed = Math.min(255, Math.max(0, delta * 2 + 128));
  return (packed / 255 - 0.5) * 3.15;
}

/**
 * Baked meadow height + slopes for grass roots.
 * R = terrain offset Y in scene units, G/B = the same gentle normal tilt the
 * blades used when height lived in an 8-bit map. Float so the dish rim does
 * not quantize the valley. Sampled with texelFetch (nearest) in the shader.
 */
export function bakeGrassHeightRgba(): Float32Array {
  const n = GRASS_MAP_SIZE;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j += 1) {
    const z = grassMapZ(j);
    for (let i = 0; i < n; i += 1) {
      heights[j * n + i] = terrainOffsetY(grassMapX(i), z);
    }
  }

  const data = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const { nx, nz } = grassHeightDeltasFromGrid(heights, n, i, j, GRASS_FIELD_SIZE);
      const idx = (j * n + i) * 4;
      data[idx] = heights[j * n + i] ?? 0;
      data[idx + 1] = packSlopeChannel(nx);
      data[idx + 2] = packSlopeChannel(nz);
      data[idx + 3] = 1;
    }
  }
  return data;
}

/**
 * Baked blade color field (same UV as the height map). **R** encodes dry/warm →
 * lush/cool (dark texels ≈ straw-orange blades, bright ≈ greener blades).
 */
export function bakeGrassBladeVarietyRgba(): Uint8Array {
  const n = GRASS_MAP_SIZE;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const x = grassMapX(i);
      const z = grassMapZ(j);
      const lushAxis = grassTintNoise(x, z);
      const moisture = grassMoistureNoise(x, z);
      const variety = lushAxis * 0.74 + moisture * 0.26;
      const packed = Math.round(Math.min(255, Math.max(0, variety * 255)));
      const idx = (j * n + i) * 4;
      data[idx] = packed;
      data[idx + 1] = packed;
      data[idx + 2] = packed;
      data[idx + 3] = 255;
    }
  }
  return data;
}

/** Tiling noise for wind, clump mask, and blade height variation. */
export function bakeGrassNoiseRgba(): Uint8Array {
  const size = GRASS_NOISE_MAP_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = i / size;
      const v = j / size;
      const r = grassTexHash(u * 41.2, v * 19.7);
      const g = grassTexHash(u * 23.1 + 4.2, v * 31.5 - 1.1);
      const b = grassTexHash(u * 11.7 - 2.8, v * 7.3 + 9.4);
      const idx = (j * size + i) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}
