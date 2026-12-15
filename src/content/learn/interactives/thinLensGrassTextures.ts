import {
  ClampToEdgeWrapping,
  DataTexture,
  FloatType,
  LinearFilter,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';

import {
  grassMoistureNoise,
  grassTintNoise,
  meadowSurfaceColor,
  terrainOffsetY,
} from './thinLensTerrain';

/** Grass climbs the foothills; height fade strips it off the crests. */
export const GRASS_FIELD_HALF = 2600;
const GRASS_FIELD_SIZE = GRASS_FIELD_HALF * 2;
export const GRASS_MAP_SIZE = 448;

export type GrassFieldTextures = {
  heightMap: DataTexture;
  bladeVarietyMap: DataTexture;
  noiseMap: DataTexture;
};

function grassTexHash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

let heightMapTexture: DataTexture | null = null;
let meadowTintTexture: DataTexture | null = null;
let bladeVarietyTexture: DataTexture | null = null;
let noiseTexture: DataTexture | null = null;
let grassFieldTextures: GrassFieldTextures | null = null;
let grassFieldTexturesPromise: Promise<GrassFieldTextures> | null = null;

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

/** World XZ ↔ height-map UV (lawn mesh footprint). */
export const GRASS_LAWN_BOUNDS = {
  minX: -GRASS_FIELD_HALF,
  maxX: GRASS_FIELD_HALF,
  minZ: -GRASS_FIELD_HALF,
  maxZ: GRASS_FIELD_HALF,
} as const;

/**
 * Baked meadow height + slopes for grass roots.
 * R = terrain offset Y in scene units, G/B = the same gentle normal tilt the
 * blades used when height lived in an 8-bit map. Float so the dish rim does
 * not quantize the valley. Sampled with texelFetch (nearest) in the shader.
 */
function grassMapX(i: number) {
  return -GRASS_FIELD_HALF + (i / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
}

function grassMapZ(j: number) {
  return -GRASS_FIELD_HALF + (j / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
}

function finishGrassHeightMap(heights: Float32Array): DataTexture {
  const n = GRASS_MAP_SIZE;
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
  const texture = new DataTexture(data, n, n, RGBAFormat, FloatType);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function finishGrassVarietyMap(variety: Uint8Array): DataTexture {
  const texture = new DataTexture(
    variety,
    GRASS_MAP_SIZE,
    GRASS_MAP_SIZE,
    RGBAFormat,
    UnsignedByteType,
  );
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Baked meadow height + slopes for grass roots.
 * R = terrain offset Y in scene units, G/B = the same gentle normal tilt the
 * blades used when height lived in an 8-bit map. Float so the dish rim does
 * not quantize the valley. Sampled with texelFetch (nearest) in the shader.
 *
 * One height sample per texel; slopes come from neighboring texels. Sampling
 * the full terrain five times per texel blocked the viewfinder for seconds.
 */
export function getGrassHeightMapTexture(): DataTexture {
  if (heightMapTexture) return heightMapTexture;

  const n = GRASS_MAP_SIZE;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j += 1) {
    const z = grassMapZ(j);
    for (let i = 0; i < n; i += 1) {
      heights[j * n + i] = terrainOffsetY(grassMapX(i), z);
    }
  }

  heightMapTexture = finishGrassHeightMap(heights);
  return heightMapTexture;
}

/**
 * Baked meadow RGB — same field as the turf mesh (`meadowSurfaceColor`) so
 * grass blades follow smooth color flow instead of unrelated noise channels.
 */
export function getGrassMeadowTintTexture(): DataTexture {
  if (meadowTintTexture) return meadowTintTexture;

  const data = new Uint8Array(GRASS_MAP_SIZE * GRASS_MAP_SIZE * 4);
  const half = GRASS_FIELD_HALF;

  for (let j = 0; j < GRASS_MAP_SIZE; j += 1) {
    for (let i = 0; i < GRASS_MAP_SIZE; i += 1) {
      const x = -half + (i / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
      const z = -half + (j / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
      const [r, g, b] = meadowSurfaceColor(x, z);
      const idx = (j * GRASS_MAP_SIZE + i) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }

  meadowTintTexture = new DataTexture(
    data,
    GRASS_MAP_SIZE,
    GRASS_MAP_SIZE,
    RGBAFormat,
    UnsignedByteType,
  );
  meadowTintTexture.wrapS = ClampToEdgeWrapping;
  meadowTintTexture.wrapT = ClampToEdgeWrapping;
  meadowTintTexture.minFilter = LinearFilter;
  meadowTintTexture.magFilter = LinearFilter;
  meadowTintTexture.needsUpdate = true;
  return meadowTintTexture;
}

/**
 * Baked blade color field (same UV as the height map). **R** encodes dry/warm →
 * lush/cool (dark texels ≈ straw-orange blades, bright ≈ greener blades).
 */
export function getGrassBladeVarietyTexture(): DataTexture {
  if (bladeVarietyTexture) return bladeVarietyTexture;

  const data = new Uint8Array(GRASS_MAP_SIZE * GRASS_MAP_SIZE * 4);
  const half = GRASS_FIELD_HALF;

  for (let j = 0; j < GRASS_MAP_SIZE; j += 1) {
    for (let i = 0; i < GRASS_MAP_SIZE; i += 1) {
      const x = -half + (i / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
      const z = -half + (j / (GRASS_MAP_SIZE - 1)) * GRASS_FIELD_SIZE;
      const lushAxis = grassTintNoise(x, z);
      const moisture = grassMoistureNoise(x, z);
      const variety = lushAxis * 0.74 + moisture * 0.26;
      const idx = (j * GRASS_MAP_SIZE + i) * 4;
      data[idx] = Math.round(Math.min(255, Math.max(0, variety * 255)));
      data[idx + 1] = data[idx];
      data[idx + 2] = data[idx];
      data[idx + 3] = 255;
    }
  }

  bladeVarietyTexture = new DataTexture(
    data,
    GRASS_MAP_SIZE,
    GRASS_MAP_SIZE,
    RGBAFormat,
    UnsignedByteType,
  );
  bladeVarietyTexture.wrapS = ClampToEdgeWrapping;
  bladeVarietyTexture.wrapT = ClampToEdgeWrapping;
  bladeVarietyTexture.minFilter = LinearFilter;
  bladeVarietyTexture.magFilter = LinearFilter;
  bladeVarietyTexture.needsUpdate = true;
  return bladeVarietyTexture;
}

/** Tiling noise for wind, clump mask, and blade height variation (reference `uNoiseTexture`). */
export function getGrassNoiseTexture(): DataTexture {
  if (noiseTexture) return noiseTexture;

  const size = 256;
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

  noiseTexture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  noiseTexture.wrapS = RepeatWrapping;
  noiseTexture.wrapT = RepeatWrapping;
  noiseTexture.minFilter = LinearFilter;
  noiseTexture.magFilter = LinearFilter;
  noiseTexture.needsUpdate = true;
  return noiseTexture;
}

const GRASS_BAKE_BUDGET_MS = 10;

/**
 * Bake grass maps across frames so the meadow can draw while heights cook.
 * One terrain sample per texel; variety noise shares that walk.
 */
export function loadGrassFieldTextures(): Promise<GrassFieldTextures> {
  if (grassFieldTextures) return Promise.resolve(grassFieldTextures);
  if (grassFieldTexturesPromise) return grassFieldTexturesPromise;

  grassFieldTexturesPromise = new Promise((resolve) => {
    const n = GRASS_MAP_SIZE;
    const heights = new Float32Array(n * n);
    const variety = new Uint8Array(n * n * 4);
    let row = 0;

    const step = () => {
      const t0 = performance.now();
      while (row < n && performance.now() - t0 < GRASS_BAKE_BUDGET_MS) {
        const z = grassMapZ(row);
        const rowBase = row * n;
        for (let i = 0; i < n; i += 1) {
          const x = grassMapX(i);
          heights[rowBase + i] = terrainOffsetY(x, z);
          const lush = grassTintNoise(x, z);
          const moisture = grassMoistureNoise(x, z);
          const packed = Math.round(Math.min(255, Math.max(0, (lush * 0.74 + moisture * 0.26) * 255)));
          const idx = (rowBase + i) * 4;
          variety[idx] = packed;
          variety[idx + 1] = packed;
          variety[idx + 2] = packed;
          variety[idx + 3] = 255;
        }
        row += 1;
      }

      if (row < n) {
        requestAnimationFrame(step);
        return;
      }

      heightMapTexture = finishGrassHeightMap(heights);
      bladeVarietyTexture = finishGrassVarietyMap(variety);
      grassFieldTextures = {
        heightMap: heightMapTexture,
        bladeVarietyMap: bladeVarietyTexture,
        noiseMap: getGrassNoiseTexture(),
      };
      resolve(grassFieldTextures);
    };

    requestAnimationFrame(step);
  });

  return grassFieldTexturesPromise;
}
