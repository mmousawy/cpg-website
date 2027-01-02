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

function wrapIndex(i: number, period: number) {
  return ((i % period) + period) % period;
}

/** Smooth tiling value noise on a wrapping integer lattice. */
function tilingValueNoise(u: number, v: number, period: number, seed: number) {
  const x = u * period;
  const z = v * period;
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const ix0 = wrapIndex(x0, period);
  const iz0 = wrapIndex(z0, period);
  const ix1 = wrapIndex(x0 + 1, period);
  const iz1 = wrapIndex(z0 + 1, period);
  const a = grassTexHash(ix0 + seed * 17.1, iz0 - seed * 9.3);
  const b = grassTexHash(ix1 + seed * 17.1, iz0 - seed * 9.3);
  const c = grassTexHash(ix0 + seed * 17.1, iz1 - seed * 9.3);
  const d = grassTexHash(ix1 + seed * 17.1, iz1 - seed * 9.3);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function tilingFbm(u: number, v: number, basePeriod: number, seed: number, octaves: number) {
  let amp = 1;
  let period = basePeriod;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * tilingValueNoise(u, v, period, seed + i * 3.7);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / Math.max(norm, 1e-6);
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

/** Smooth tiling fBm for wind, clump mask, and blade height variation. */
export function bakeGrassNoiseRgba(): Uint8Array {
  const size = GRASS_NOISE_MAP_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = i / size;
      const v = j / size;
      const r = tilingFbm(u, v, 8, 1.2, 5);
      const g = tilingFbm(u + 0.37, v - 0.19, 8, 4.8, 5);
      const b = tilingFbm(u - 0.23, v + 0.41, 8, 8.1, 4);
      const idx = (j * size + i) * 4;
      data[idx] = Math.round(Math.min(255, Math.max(0, r * 255)));
      data[idx + 1] = Math.round(Math.min(255, Math.max(0, g * 255)));
      data[idx + 2] = Math.round(Math.min(255, Math.max(0, b * 255)));
      data[idx + 3] = 255;
    }
  }
  return data;
}
