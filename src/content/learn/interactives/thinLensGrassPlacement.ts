/**
 * Grass view radius and a screen-space visibility test. Blades wrap in world
 * space around the player; zoom lengthens the fade radius and the shader culls
 * anything outside the current view.
 */

import {
  type Camera,
  Matrix4,
} from 'three';

import {
  FOCAL_LENGTH_LIMITS,
  WORLD_UNITS_PER_METER,
} from './thinLensSceneShared';

/** Cap so a long crop still fills without covering the whole lawn. */
export const GRASS_RADIUS_MAX_M = 160;
/**
 * Live fade radius at 16 mm. Zoom grows this toward the wrap cap so farther
 * blades stay in place and become visible instead of sliding.
 */
export const GRASS_FADE_WIDE_M = 104;
/**
 * Fade-start share of the live radius. Blades dissolve over a long band
 * so the lawn edge does not pop against the ground.
 */
export const GRASS_FADE_START = 0.52;
/** Tight NDC pad so blades stay in camera space without popping at the frame. */
export const GRASS_SCREEN_MARGIN = 1.06;

const _viewProj = new Matrix4();

export function grassViewRadiusScene(focalLength: number): number {
  const wide = Math.max(FOCAL_LENGTH_LIMITS.min, 1);
  const scale = Math.max(focalLength, wide) / wide;
  const meters = Math.min(GRASS_RADIUS_MAX_M, GRASS_FADE_WIDE_M * scale);
  return meters * WORLD_UNITS_PER_METER;
}

/**
 * Wrap half-extent for live instances. Zoom changes fade radius only —
 * this wrap stays put so blades do not slide when focal length changes.
 */
export function grassWrapHalfScene(): number {
  return GRASS_RADIUS_MAX_M * WORLD_UNITS_PER_METER;
}

export function grassWorldInScreen(
  camera: Camera,
  x: number,
  y: number,
  z: number,
  margin = GRASS_SCREEN_MARGIN,
): boolean {
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  _viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const e = _viewProj.elements;
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
  const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
  const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
  const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
  if (cw <= 1e-5) return false;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  if (ndcZ < -1.15 || ndcZ > 1.15) return false;
  return Math.abs(ndcX) <= margin && Math.abs(ndcY) <= margin;
}
