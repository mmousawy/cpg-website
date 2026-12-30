/**
 * Grass view radius and a screen-space visibility test. Blades wrap in world
 * space around the player; zoom lengthens the radius and the shader culls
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

/** Inner live wrap at 16 mm — keeps the near lawn dense. */
export const GRASS_RADIUS_WIDE_M = 68;
/** Mid clipmap ring — fixed wrap so zoom can reveal farther blades in place. */
export const GRASS_RADIUS_MID_M = 136;
/** Cap so a 300 mm crop still fills without covering the whole lawn. */
export const GRASS_RADIUS_MAX_M = 240;
/**
 * Fade-start share of the live radius. Blades reach full density at 82% of
 * the radius and fade out smoothly, so nothing renders past the crop.
 */
export const GRASS_FADE_START = 0.68;
/** Bench wrap matches the live wide radius so the iso lawn stays dense. */
export const GRASS_RADIUS_BENCH_M = GRASS_RADIUS_WIDE_M;
export const GRASS_SCREEN_MARGIN = 1.55;
/** Share of live instances locked to the wide wrap. */
export const GRASS_CLIPMAP_INNER_SHARE = 0.58;
/** Share of live instances locked to the mid wrap. Remainder use the max wrap. */
export const GRASS_CLIPMAP_MID_SHARE = 0.25;

const _viewProj = new Matrix4();

export function grassViewRadiusScene(focalLength: number, bench: boolean): number {
  if (bench) return GRASS_RADIUS_BENCH_M * WORLD_UNITS_PER_METER;
  const wide = Math.max(FOCAL_LENGTH_LIMITS.min, 1);
  const scale = Math.max(focalLength, wide) / wide;
  const meters = Math.min(GRASS_RADIUS_MAX_M, GRASS_RADIUS_WIDE_M * scale);
  return meters * WORLD_UNITS_PER_METER;
}

/**
 * Wrap half-extent for a live instance. Zoom changes fade radius only —
 * these wraps stay put so blades do not slide when focal length changes.
 */
export function grassClipmapWrapHalfScene(hashX: number, bench: boolean): number {
  if (bench) return GRASS_RADIUS_BENCH_M * WORLD_UNITS_PER_METER;
  if (hashX < GRASS_CLIPMAP_INNER_SHARE) {
    return GRASS_RADIUS_WIDE_M * WORLD_UNITS_PER_METER;
  }
  if (hashX < GRASS_CLIPMAP_INNER_SHARE + GRASS_CLIPMAP_MID_SHARE) {
    return GRASS_RADIUS_MID_M * WORLD_UNITS_PER_METER;
  }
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
