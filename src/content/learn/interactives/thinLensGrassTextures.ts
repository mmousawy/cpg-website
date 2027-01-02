import {
  ClampToEdgeWrapping,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  Texture,
  TextureLoader,
} from 'three';

import {
  GRASS_HEIGHT_MAP_URL,
  GRASS_MAP_SIZE,
  GRASS_NOISE_MAP_SIZE,
  GRASS_NOISE_MAP_URL,
  GRASS_VARIETY_MAP_URL,
} from './thinLensGrassBake';

export {
  GRASS_FIELD_HALF,
  GRASS_HEIGHT_MAP_URL,
  GRASS_LAWN_BOUNDS,
  GRASS_MAP_SIZE,
  GRASS_NOISE_MAP_URL,
  GRASS_VARIETY_MAP_URL,
  grassHeightDeltasFromGrid,
} from './thinLensGrassBake';

export type GrassFieldTextures = {
  heightMap: DataTexture;
  bladeVarietyMap: Texture;
  noiseMap: Texture;
};

let grassFieldTextures: GrassFieldTextures | null = null;
let grassFieldTexturesPromise: Promise<GrassFieldTextures> | null = null;

export type GrassFieldLoadProgress = (fraction: number) => void;

function configureVarietyMap(texture: Texture) {
  texture.colorSpace = NoColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

function configureNoiseMap(texture: Texture) {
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

function heightMapFromBuffer(buffer: ArrayBuffer): DataTexture {
  const expected = GRASS_MAP_SIZE * GRASS_MAP_SIZE * 4;
  const data = new Float32Array(buffer);
  if (data.length !== expected) {
    throw new Error(
      `Grass height map has ${data.length} floats, expected ${expected}`,
    );
  }
  const texture = new DataTexture(
    data,
    GRASS_MAP_SIZE,
    GRASS_MAP_SIZE,
    RGBAFormat,
    FloatType,
  );
  texture.colorSpace = NoColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

function loadTexture(url: string): Promise<Texture> {
  const loader = new TextureLoader();
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

async function fetchArrayBufferWithProgress(
  url: string,
  onFraction?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}`);
  }
  const total = Number(response.headers.get('content-length') ?? 0);
  if (!response.body || total <= 0) {
    const buffer = await response.arrayBuffer();
    onFraction?.(1);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    received += value.byteLength;
    onFraction?.(Math.min(1, received / total));
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onFraction?.(1);
  return bytes.buffer;
}

/** Cached maps, or null until {@link loadGrassFieldTextures} resolves. */
export function getCachedGrassFieldTextures(): GrassFieldTextures | null {
  return grassFieldTextures;
}

/**
 * Load the prebaked meadow maps. Cached so sensor and bench share one set.
 */
export function loadGrassFieldTextures(
  onProgress?: GrassFieldLoadProgress,
): Promise<GrassFieldTextures> {
  if (grassFieldTextures) {
    onProgress?.(1);
    return Promise.resolve(grassFieldTextures);
  }
  if (grassFieldTexturesPromise) return grassFieldTexturesPromise;

  let heightFraction = 0;
  let varietyDone = 0;
  let noiseDone = 0;
  const report = () => {
    onProgress?.(heightFraction * 0.8 + varietyDone * 0.1 + noiseDone * 0.1);
  };

  grassFieldTexturesPromise = Promise.all([
    fetchArrayBufferWithProgress(GRASS_HEIGHT_MAP_URL, (fraction) => {
      heightFraction = fraction;
      report();
    }),
    loadTexture(GRASS_VARIETY_MAP_URL).then((texture) => {
      varietyDone = 1;
      report();
      return texture;
    }),
    loadTexture(GRASS_NOISE_MAP_URL).then((texture) => {
      noiseDone = 1;
      report();
      return texture;
    }),
  ]).then(([heightBuffer, variety, noise]) => {
    const varietyImage = variety.image as { width?: number } | undefined;
    if (varietyImage?.width && varietyImage.width !== GRASS_MAP_SIZE) {
      throw new Error(`Grass variety map is ${varietyImage.width}px, expected ${GRASS_MAP_SIZE}`);
    }
    const noiseImage = noise.image as { width?: number } | undefined;
    if (noiseImage?.width && noiseImage.width !== GRASS_NOISE_MAP_SIZE) {
      throw new Error(`Grass noise map is ${noiseImage.width}px, expected ${GRASS_NOISE_MAP_SIZE}`);
    }
    grassFieldTextures = {
      heightMap: heightMapFromBuffer(heightBuffer),
      bladeVarietyMap: configureVarietyMap(variety),
      noiseMap: configureNoiseMap(noise),
    };
    return grassFieldTextures;
  }).catch((error) => {
    grassFieldTexturesPromise = null;
    throw error;
  });

  return grassFieldTexturesPromise;
}
