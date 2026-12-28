import { describe, expect, it } from 'vitest';

import {
  MEADOW_COLOR_MAP_SIZE,
  bakeGrassAlbedoRgba,
  bakeMeadowGroundAlbedoRgba,
} from './thinLensMeadowTextures';

function meanChannel(data: Uint8Array, channel: number) {
  let sum = 0;
  const n = data.length / 4;
  for (let i = 0; i < n; i += 1) {
    sum += data[i * 4 + channel] ?? 0;
  }
  return sum / n;
}

describe('meadow generative color maps', () => {
  it('bakes deterministic ground and grass albedos', () => {
    const groundA = bakeMeadowGroundAlbedoRgba();
    const groundB = bakeMeadowGroundAlbedoRgba();
    const grassA = bakeGrassAlbedoRgba();
    const grassB = bakeGrassAlbedoRgba();
    expect(groundA).toEqual(groundB);
    expect(grassA).toEqual(grassB);
    expect(groundA.length).toBe(MEADOW_COLOR_MAP_SIZE * MEADOW_COLOR_MAP_SIZE * 4);
    expect(grassA.length).toBe(groundA.length);
  });

  it('keeps ground and grass in distinct meadow palettes', () => {
    const ground = bakeMeadowGroundAlbedoRgba();
    const grass = bakeGrassAlbedoRgba();
    expect(meanChannel(grass, 1)).toBeGreaterThan(meanChannel(ground, 1) - 4);
    expect(meanChannel(ground, 0)).toBeGreaterThan(20);
    expect(meanChannel(grass, 1)).toBeGreaterThan(meanChannel(grass, 0));
    expect(meanChannel(ground, 1)).toBeGreaterThan(meanChannel(ground, 2));
  });

  it('varies across the tile instead of filling a flat swatch', () => {
    const span = (data: Uint8Array, channel: number) => {
      let min = 255;
      let max = 0;
      for (let i = channel; i < data.length; i += 4) {
        const v = data[i] ?? 0;
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      return max - min;
    };
    expect(span(bakeMeadowGroundAlbedoRgba(), 0)).toBeGreaterThan(28);
    expect(span(bakeMeadowGroundAlbedoRgba(), 1)).toBeGreaterThan(16);
    expect(span(bakeGrassAlbedoRgba(), 0)).toBeGreaterThan(28);
    expect(span(bakeGrassAlbedoRgba(), 1)).toBeGreaterThan(16);
  });
});
