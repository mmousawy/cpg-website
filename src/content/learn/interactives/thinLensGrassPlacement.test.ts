import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';

import {
  GRASS_FADE_START,
  GRASS_FADE_WIDE_M,
  GRASS_RADIUS_MAX_M,
  GRASS_SCREEN_MARGIN,
  grassViewRadiusScene,
  grassWrapHalfScene,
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
  it('tracks the live crop and grows with focal length up to the cap', () => {
    const wide = grassViewRadiusScene(FOCAL_LENGTH_LIMITS.min);
    const zoomed = grassViewRadiusScene(48);
    const capped = grassViewRadiusScene(FOCAL_LENGTH_LIMITS.max);
    expect(wide).toBeCloseTo(GRASS_FADE_WIDE_M * WORLD_UNITS_PER_METER, 5);
    expect(wide).toBeLessThan(grassWrapHalfScene());
    expect(wide).toBeLessThan(140 * WORLD_UNITS_PER_METER);
    expect(zoomed).toBeGreaterThan(wide);
    expect(capped).toBeCloseTo(GRASS_RADIUS_MAX_M * WORLD_UNITS_PER_METER, 5);
    expect(GRASS_RADIUS_MAX_M).toBeLessThanOrEqual(170);
    expect(GRASS_FADE_START).toBeGreaterThanOrEqual(0.5);
    expect(GRASS_FADE_START).toBeLessThanOrEqual(0.62);
  });

  it('keeps one wrap fixed while zoom only lengthens fade radius', () => {
    const wrap = grassWrapHalfScene();
    expect(wrap).toBeCloseTo(GRASS_RADIUS_MAX_M * WORLD_UNITS_PER_METER, 5);
    expect(grassWrapHalfScene()).toBe(wrap);
    expect(grassViewRadiusScene(80)).toBeGreaterThan(grassViewRadiusScene(16));
    expect(grassViewRadiusScene(80)).toBeLessThanOrEqual(wrap);
  });
});

describe('grass screen cull', () => {
  it('keeps ground in front of the live camera and rejects ground behind it', () => {
    const camera = liveCamera();
    expect(grassWorldInScreen(camera, -40, GROUND_Y, 0)).toBe(true);
    expect(grassWorldInScreen(camera, 80, GROUND_Y, 0)).toBe(false);
    expect(GRASS_SCREEN_MARGIN).toBeGreaterThanOrEqual(1.05);
    expect(GRASS_SCREEN_MARGIN).toBeLessThanOrEqual(1.08);
  });
});
