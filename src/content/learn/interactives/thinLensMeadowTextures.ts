/**
 * Runtime-generated tiling maps for meadow ground, grass blades, and rolling
 * cloud shadows. Vertex colors stay on the coarse terrain mesh; color textures
 * fill in meter-scale hue that those vertices cannot resolve.
 */

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
} from 'three';

export const MEADOW_COLOR_MAP_SIZE = 256;
export const CLOUD_SHADOW_MAP_SIZE = 512;

type Rgb = readonly [number, number, number];

function texHash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function wrapIndex(i: number, period: number) {
  return ((i % period) + period) % period;
}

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
  const a = texHash(ix0 + seed * 17.1, iz0 - seed * 9.3);
  const b = texHash(ix1 + seed * 17.1, iz0 - seed * 9.3);
  const c = texHash(ix0 + seed * 17.1, iz1 - seed * 9.3);
  const d = texHash(ix1 + seed * 17.1, iz1 - seed * 9.3);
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

function lerpRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}

/** tiling fBm sits near 0.5; stretch it so dry/lush islands actually appear. */
function contrast(t: number, amount: number) {
  return clamp01(0.5 + (t - 0.5) * amount);
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function packRgb(data: Uint8Array, idx: number, col: Rgb) {
  data[idx] = Math.round(clamp01(col[0]) * 255);
  data[idx + 1] = Math.round(clamp01(col[1]) * 255);
  data[idx + 2] = Math.round(clamp01(col[2]) * 255);
  data[idx + 3] = 255;
}

const GROUND_DRY: Rgb = [0x6a / 255, 0x5a / 255, 0x38 / 255];
const GROUND_OLIVE: Rgb = [0x48 / 255, 0x56 / 255, 0x3e / 255];
const GROUND_LUSH: Rgb = [0x32 / 255, 0x64 / 255, 0x46 / 255];
const GROUND_SOIL: Rgb = [0x56 / 255, 0x48 / 255, 0x32 / 255];
const GROUND_LOW: Rgb = [0x3c / 255, 0x48 / 255, 0x36 / 255];

const GRASS_STRAW: Rgb = [0.42, 0.40, 0.30];
const GRASS_OLIVE: Rgb = [0.32, 0.38, 0.29];
const GRASS_LUSH: Rgb = [0.28, 0.39, 0.29];
const GRASS_HOLLOW: Rgb = [0.26, 0.34, 0.27];

/** Display-sRGB meadow albedo. Sample with RepeatWrapping in world XZ. */
export function bakeMeadowGroundAlbedoRgba(size = MEADOW_COLOR_MAP_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = i / size;
      const v = j / size;
      const broad = contrast(tilingFbm(u, v, 4, 2.1, 4), 1.95);
      const mid = contrast(tilingFbm(u + 0.21, v - 0.17, 8, 5.4, 4), 1.8);
      const fine = contrast(tilingFbm(u - 0.33, v + 0.27, 16, 9.2, 3), 1.7);
      const moist = contrast(tilingFbm(u + 0.51, v + 0.08, 6, 3.3, 3), 1.75);
      const t = broad * 0.58 + mid * 0.42;
      let col = t < 0.5
        ? lerpRgb(GROUND_DRY, GROUND_OLIVE, t * 2)
        : lerpRgb(GROUND_OLIVE, GROUND_LUSH, (t - 0.5) * 2);
      col = lerpRgb(col, GROUND_LUSH, moist * 0.22);
      col = lerpRgb(col, GROUND_LOW, smoothstep(0.55, 0.86, mid) * 0.22);
      col = lerpRgb(col, GROUND_SOIL, smoothstep(0.58, 0.88, fine) * 0.28);
      const grain = (fine - 0.5) * 0.07;
      col = [
        clamp01(col[0] + grain),
        clamp01(col[1] + grain * 0.72),
        clamp01(col[2] + grain * 0.28),
      ];
      packRgb(data, (j * size + i) * 4, col);
    }
  }
  return data;
}

/** Display-sRGB blade color. Mix with the baked variety field, do not replace it. */
export function bakeGrassAlbedoRgba(size = MEADOW_COLOR_MAP_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = i / size;
      const v = j / size;
      const variety = contrast(tilingFbm(u, v, 6, 1.7, 4), 1.45);
      const moist = contrast(tilingFbm(u + 0.29, v - 0.41, 8, 6.6, 3), 1.4);
      const grain = contrast(tilingFbm(u - 0.18, v + 0.37, 18, 11.4, 3), 1.35);
      let col = variety < 0.5
        ? lerpRgb(GRASS_STRAW, GRASS_OLIVE, variety * 2)
        : lerpRgb(GRASS_OLIVE, GRASS_LUSH, (variety - 0.5) * 2);
      col = lerpRgb(col, GRASS_HOLLOW, moist * 0.18);
      const luma = col[0] * 0.299 + col[1] * 0.587 + col[2] * 0.114;
      col = lerpRgb([luma, luma, luma], col, 0.74);
      const lift = (grain - 0.5) * 0.05;
      col = [
        clamp01(col[0] + lift * 0.85),
        clamp01(col[1] + lift),
        clamp01(col[2] + lift * 0.55),
      ];
      packRgb(data, (j * size + i) * 4, col);
    }
  }
  return data;
}

/**
 * Tiling grayscale cloud coverage. White is overcast, black is open sky.
 * Domain-warped fBm keeps banks large and connected instead of speckled.
 */
export function bakeCloudShadowRgba(size = CLOUD_SHADOW_MAP_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = i / size;
      const v = j / size;
      const warpX = tilingFbm(u, v, 3, 1.3, 4) - 0.5;
      const warpZ = tilingFbm(u + 0.37, v - 0.19, 3, 4.8, 4) - 0.5;
      const uu = u + warpX * 0.2;
      const vv = v + warpZ * 0.2;
      const broad = tilingFbm(uu, vv, 3, 2.4, 4);
      const mid = tilingFbm(uu + 0.11, vv - 0.07, 5, 7.1, 3);
      let cover = contrast(broad * 0.76 + mid * 0.24, 1.35);
      cover = smoothstep(0.22, 0.82, cover);
      const g = Math.round(clamp01(cover) * 255);
      const idx = (j * size + i) * 4;
      data[idx] = g;
      data[idx + 1] = g;
      data[idx + 2] = g;
      data[idx + 3] = 255;
    }
  }
  blurCloudCoverage(data, size, 7);
  return data;
}

/** Separable wrap blur so the projected banks keep a wide, soft penumbra. */
function blurCloudCoverage(data: Uint8Array, size: number, radius: number) {
  const tmp = new Uint8Array(data.length);
  const span = radius * 2 + 1;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) {
        sum += data[(j * size + wrapIndex(i + k, size)) * 4]!;
      }
      const g = Math.round(sum / span);
      const idx = (j * size + i) * 4;
      tmp[idx] = g;
      tmp[idx + 1] = g;
      tmp[idx + 2] = g;
      tmp[idx + 3] = 255;
    }
  }
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) {
        sum += tmp[(wrapIndex(j + k, size) * size + i) * 4]!;
      }
      const g = Math.round(sum / span);
      const idx = (j * size + i) * 4;
      data[idx] = g;
      data[idx + 1] = g;
      data[idx + 2] = g;
      data[idx + 3] = 255;
    }
  }
}

function colorTextureFromRgba(data: Uint8Array, size: number): DataTexture {
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

let groundAlbedo: DataTexture | null = null;
let grassAlbedo: DataTexture | null = null;
let cloudShadowMap: DataTexture | null = null;

export function getMeadowGroundAlbedoTexture(): DataTexture {
  if (!groundAlbedo) {
    groundAlbedo = colorTextureFromRgba(bakeMeadowGroundAlbedoRgba(), MEADOW_COLOR_MAP_SIZE);
  }
  return groundAlbedo;
}

export function getGrassAlbedoTexture(): DataTexture {
  if (!grassAlbedo) {
    grassAlbedo = colorTextureFromRgba(bakeGrassAlbedoRgba(), MEADOW_COLOR_MAP_SIZE);
  }
  return grassAlbedo;
}

export function getCloudShadowTexture(): DataTexture {
  if (!cloudShadowMap) {
    cloudShadowMap = colorTextureFromRgba(bakeCloudShadowRgba(), CLOUD_SHADOW_MAP_SIZE);
  }
  return cloudShadowMap;
}

/** Build meadow color maps and the rolling cloud shadow tile before the first frame. */
export function warmMeadowColorTextures(): void {
  getMeadowGroundAlbedoTexture();
  getGrassAlbedoTexture();
  getCloudShadowTexture();
}
