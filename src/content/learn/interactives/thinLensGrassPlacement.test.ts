import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';

import {
  GRASS_CLIPMAP_INNER_SHARE,
  GRASS_CLIPMAP_MID_SHARE,
  GRASS_FADE_WIDE_M,
  GRASS_RADIUS_BENCH_M,
  GRASS_RADIUS_MAX_M,
  GRASS_RADIUS_MID_M,
  GRASS_RADIUS_WIDE_M,
  grassClipmapWrapHalfScene,
  grassViewRadiusScene,
  grassWorldInScreen,
} from './thinLensGrassPlacement';
import { FOCAL_LENGTH_LIMITS, GROUND_Y, WORLD_UNITS_PER_METER } from './thinLensSceneShared';

function liveCamera(pitch = -0.18) {
  const camera = new PerspectiveCamera(50, 3 / 2, 2, 8000);
  camera.position.set(0, GROUND_Y + WORLD_UNITS_PER_METER * 1.8, 0);
  camera.up.set(0, 1, 0);
  camera.lookAt(
    camera.position.x - Math.cos(pitch) * 200,
    camera.position.y + Math.sin(pitch) * 200,
    camera.position.z,
  );
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

describe('grass view radius', () => {
  it('starts larger than the old wrap and grows with focal length', () => {
    const wide = grassViewRadiusScene(FOCAL_LENGTH_LIMITS.min, false);
    const zoomed = grassViewRadiusScene(48, false);
    const capped = grassViewRadiusScene(FOCAL_LENGTH_LIMITS.max, false);
    expect(wide).toBeCloseTo(GRASS_FADE_WIDE_M * WORLD_UNITS_PER_METER, 5);
    expect(wide).toBeGreaterThan(GRASS_RADIUS_WIDE_M * WORLD_UNITS_PER_METER);
    expect(zoomed).toBeGreaterThan(wide);
    expect(capped).toBeCloseTo(GRASS_RADIUS_MAX_M * WORLD_UNITS_PER_METER, 5);
    expect(grassViewRadiusScene(16, true)).toBeCloseTo(
      GRASS_RADIUS_BENCH_M * WORLD_UNITS_PER_METER,
      5,
    );
  });

  it('keeps clipmap wraps fixed while zoom only lengthens fade radius', () => {
    const inner = grassClipmapWrapHalfScene(0.1, false);
    const mid = grassClipmapWrapHalfScene(GRASS_CLIPMAP_INNER_SHARE + 0.01, false);
    const outer = grassClipmapWrapHalfScene(
      GRASS_CLIPMAP_INNER_SHARE + GRASS_CLIPMAP_MID_SHARE + 0.01,
      false,
    );
    expect(inner).toBeCloseTo(GRASS_RADIUS_WIDE_M * WORLD_UNITS_PER_METER, 5);
    expect(mid).toBeCloseTo(GRASS_RADIUS_MID_M * WORLD_UNITS_PER_METER, 5);
    expect(outer).toBeCloseTo(GRASS_RADIUS_MAX_M * WORLD_UNITS_PER_METER, 5);
    expect(grassClipmapWrapHalfScene(0.1, false)).toBe(inner);
    expect(grassViewRadiusScene(80, false)).toBeGreaterThan(inner);
    expect(grassClipmapWrapHalfScene(0.2, true)).toBeCloseTo(inner, 5);
  });
});

describe('grass screen cull', () => {
  it('keeps ground in front of the live camera and rejects ground behind it', () => {
    const camera = liveCamera();
    expect(grassWorldInScreen(camera, -40, GROUND_Y, 0)).toBe(true);
    expect(grassWorldInScreen(camera, 80, GROUND_Y, 0)).toBe(false);
  });
});
