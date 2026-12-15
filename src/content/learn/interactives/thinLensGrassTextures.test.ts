import { describe, expect, it } from 'vitest';

import { grassHeightDeltasFromGrid } from './thinLensGrassTextures';
import { terrainOffsetY } from './thinLensTerrain';

describe('grass height slopes', () => {
  it('matches a linear slope sampled at ± one texel', () => {
    const size = 32;
    const fieldSize = 320;
    const heights = new Float32Array(size * size);
    const half = fieldSize / 2;
    for (let j = 0; j < size; j += 1) {
      for (let i = 0; i < size; i += 1) {
        const x = -half + (i / (size - 1)) * fieldSize;
        heights[j * size + i] = 0.25 * x;
      }
    }

    const { nx, nz } = grassHeightDeltasFromGrid(heights, size, 10, 12, fieldSize);
    const eps = fieldSize / size;
    expect(nx).toBeCloseTo(-0.5 * eps, 5);
    expect(nz).toBeCloseTo(0, 5);
  });

  it('stays close to finite differences of the real terrain', () => {
    const size = 448;
    const fieldSize = 5200;
    const half = fieldSize / 2;
    const i = 210;
    const j = 190;
    const heights = new Float32Array(size * size);
    const at = (ii: number, jj: number) => terrainOffsetY(
      -half + (ii / (size - 1)) * fieldSize,
      -half + (jj / (size - 1)) * fieldSize,
    );
    heights[j * size + (i - 1)] = at(i - 1, j);
    heights[j * size + (i + 1)] = at(i + 1, j);
    heights[(j - 1) * size + i] = at(i, j - 1);
    heights[(j + 1) * size + i] = at(i, j + 1);

    const { nx, nz } = grassHeightDeltasFromGrid(heights, size, i, j, fieldSize);
    const x = -half + (i / (size - 1)) * fieldSize;
    const z = -half + (j / (size - 1)) * fieldSize;
    const eps = fieldSize / size;
    const expectedNx = terrainOffsetY(x - eps, z) - terrainOffsetY(x + eps, z);
    const expectedNz = terrainOffsetY(x, z - eps) - terrainOffsetY(x, z + eps);
    expect(Math.abs(nx - expectedNx)).toBeLessThan(Math.max(0.4, Math.abs(expectedNx) * 0.15));
    expect(Math.abs(nz - expectedNz)).toBeLessThan(Math.max(0.4, Math.abs(expectedNz) * 0.15));
  });
});
