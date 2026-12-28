/**
 * Bake deterministic field-camera grass maps into `public/learn/grass/`.
 * Run with `pnpm bake:field-camera-grass`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

import {
  GRASS_MAP_SIZE,
  GRASS_NOISE_MAP_SIZE,
  bakeGrassBladeVarietyRgba,
  bakeGrassHeightRgba,
  bakeGrassNoiseRgba,
} from '../src/content/learn/interactives/thinLensGrassBake';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(ROOT, '../public/learn/grass');

async function writePng(
  fileName: string,
  data: Uint8Array,
  size: number,
) {
  await sharp(Buffer.from(data), {
    raw: { width: size, height: size, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT_DIR, fileName));
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const height = bakeGrassHeightRgba();
  fs.writeFileSync(
    path.join(OUT_DIR, 'grass-height.bin'),
    Buffer.from(height.buffer, height.byteOffset, height.byteLength),
  );

  await writePng('grass-variety.png', bakeGrassBladeVarietyRgba(), GRASS_MAP_SIZE);
  await writePng('grass-noise.png', bakeGrassNoiseRgba(), GRASS_NOISE_MAP_SIZE);

  const files = ['grass-height.bin', 'grass-variety.png', 'grass-noise.png'];
  for (const file of files) {
    const stat = fs.statSync(path.join(OUT_DIR, file));
    console.log(`${file}: ${stat.size} bytes`);
  }
}

await main();
