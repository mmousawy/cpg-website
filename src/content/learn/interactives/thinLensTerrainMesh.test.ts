import { describe, expect, it } from 'vitest';

import {
  FAR_TERRAIN_HALF,
  NEAR_TERRAIN_HALF,
  RANGE_TERRAIN_HALF,
  terrainOffsetY,
} from './thinLensTerrain';
import {
  NEAR_GROUND_SEGMENTS,
  RANGE_RADIAL_SEGMENTS,
  terrainMeshOffsetY,
  terrainMeshPointAt,
  terrainMeshSample,
} from './thinLensTerrainMesh';

describe('terrain mesh height', () => {
  it('matches terrainOffsetY on valley grid vertices', () => {
    const step = (NEAR_TERRAIN_HALF * 2) / NEAR_GROUND_SEGMENTS;
    for (const [ix, iz] of [[0, 0], [18, 41], [56, 56], [112, 112]] as const) {
      const x = -NEAR_TERRAIN_HALF + ix * step;
      const z = -NEAR_TERRAIN_HALF + iz * step;
      expect(terrainMeshOffsetY(x, z)).toBeCloseTo(terrainOffsetY(x, z), 5);
    }
  });

  it('matches terrainOffsetY on range-ring vertices', () => {
    const ring = 7;
    const half = NEAR_TERRAIN_HALF
      + (RANGE_TERRAIN_HALF - NEAR_TERRAIN_HALF) * (ring / RANGE_RADIAL_SEGMENTS);
    for (const edge of [0, 40, 112, 250, 447]) {
      const { x, z } = terrainMeshPointAt(half, edge);
      expect(terrainMeshOffsetY(x, z)).toBeCloseTo(terrainOffsetY(x, z), 4);
    }
  });

  it('matches triangle interpolation at valley cell centers and edges', () => {
    const step = (NEAR_TERRAIN_HALF * 2) / NEAR_GROUND_SEGMENTS;
    const ix = 33;
    const iz = 47;
    const x0 = -NEAR_TERRAIN_HALF + ix * step;
    const z0 = -NEAR_TERRAIN_HALF + iz * step;
    const y00 = terrainOffsetY(x0, z0);
    const y10 = terrainOffsetY(x0 + step, z0);
    const y11 = terrainOffsetY(x0 + step, z0 + step);

    expect(terrainMeshOffsetY(x0 + step * 0.5, z0)).toBeCloseTo((y00 + y10) * 0.5, 5);
    expect(terrainMeshOffsetY(x0 + step, z0 + step * 0.5)).toBeCloseTo(
      (y10 + y11) * 0.5,
      5,
    );
    expect(terrainMeshOffsetY(x0 + step * 0.5, z0 + step * 0.5)).toBeCloseTo(
      (y00 + y11) * 0.5,
      5,
    );
  });

  it('interpolates a valley cell on the same diagonal as the ground mesh', () => {
    const step = (NEAR_TERRAIN_HALF * 2) / NEAR_GROUND_SEGMENTS;
    const ix = 40;
    const iz = 51;
    const x0 = -NEAR_TERRAIN_HALF + ix * step;
    const z0 = -NEAR_TERRAIN_HALF + iz * step;
    const y00 = terrainOffsetY(x0, z0);
    const y10 = terrainOffsetY(x0 + step, z0);
    const y01 = terrainOffsetY(x0, z0 + step);
    const y11 = terrainOffsetY(x0 + step, z0 + step);

    const midAbdX = x0 + step * 0.7;
    const midAbdZ = z0 + step * 0.2;
    const expectedAbd = y00 + 0.7 * (y10 - y00) + 0.2 * (y11 - y10);
    expect(terrainMeshOffsetY(midAbdX, midAbdZ)).toBeCloseTo(expectedAbd, 5);

    const midAdcX = x0 + step * 0.2;
    const midAdcZ = z0 + step * 0.7;
    const expectedAdc = y00 + 0.7 * (y01 - y00) + 0.2 * (y11 - y01);
    expect(terrainMeshOffsetY(midAdcX, midAdcZ)).toBeCloseTo(expectedAdc, 5);
  });

  it('stays on a range-ring facet between foothill vertices', () => {
    const ring = 4;
    const innerHalf = NEAR_TERRAIN_HALF
      + (RANGE_TERRAIN_HALF - NEAR_TERRAIN_HALF) * (ring / RANGE_RADIAL_SEGMENTS);
    const outerHalf = NEAR_TERRAIN_HALF
      + (RANGE_TERRAIN_HALF - NEAR_TERRAIN_HALF) * ((ring + 1) / RANGE_RADIAL_SEGMENTS);
    const a = terrainMeshPointAt(innerHalf, 20);
    const b = terrainMeshPointAt(innerHalf, 21);
    const d = terrainMeshPointAt(outerHalf, 21);
    const x = (a.x + b.x + d.x) / 3;
    const z = (a.z + b.z + d.z) / 3;
    const expected = (
      terrainOffsetY(a.x, a.z)
      + terrainOffsetY(b.x, b.z)
      + terrainOffsetY(d.x, d.z)
    ) / 3;
    expect(terrainMeshOffsetY(x, z)).toBeCloseTo(expected, 4);
  });

  it('returns an upward facet normal', () => {
    const sample = terrainMeshSample(120, -80);
    expect(sample.ny).toBeGreaterThan(0.2);
    expect(Math.hypot(sample.nx, sample.ny, sample.nz)).toBeCloseTo(1, 5);
  });

  it('covers the far backdrop rings', () => {
    const { x, z } = terrainMeshPointAt(FAR_TERRAIN_HALF, 10);
    expect(terrainMeshOffsetY(x, z)).toBeCloseTo(terrainOffsetY(x, z), 4);
  });

  it('stays on foothill facets away from the valley rim', () => {
    const samples: Array<[number, number]> = [
      [NEAR_TERRAIN_HALF + 180, 40],
      [-NEAR_TERRAIN_HALF - 260, -90],
      [70, RANGE_TERRAIN_HALF - 120],
    ];
    for (const [x, z] of samples) {
      const sample = terrainMeshSample(x, z);
      expect(Number.isFinite(sample.y)).toBe(true);
      expect(sample.ny).toBeGreaterThan(0.15);
    }
  });
});
