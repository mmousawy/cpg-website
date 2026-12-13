/**
 * Shared optics → DoF buffer mapping for WebGL postprocessing and WebGPU
 * DepthOfFieldNode paths.
 */

import {
  FOCUS_BAND_COC_MM,
  MIN_FOCUS_METERS,
  SENSOR_FILM_HEIGHT_MM,
  WORLD_UNITS_PER_METER,
  metersToScene,
  sceneToMeters,
} from './thinLensSceneShared';
import { circleOfConfusionMm } from './thinLensMath';

/** Infinity stand-in for the thin-lens focus distance (metres). */
export const SENSOR_FOCUS_INF_METERS = 1e6;

/**
 * Max bokeh disk radius (px) at full CoC. Sized for readable f/1.4 discs;
 * UV-clamped gather + soft fill keep far OOF stable at this radius.
 */
export const SENSOR_BOKEH_CAP_PX = 32;

/**
 * Soft ceiling on CoC buffer magnitude. Keep at 1 so thin-lens growth with
 * distance is not flattened — physical CoC already asymptotes as s→∞.
 * Stability comes from gather UV clamp / soft fill, not this cap.
 */
export const DOF_COC_MAGNITUDE_CAP = 1;

/** Sensor camera far plane (matches dual-canvas live view). */
export const SENSOR_CLIP_FAR = 32000;

export const DOF_SHARP_COC_MM = FOCUS_BAND_COC_MM;
/**
 * Soft knee for CoC→blur strength (mm). Slightly open so mid-distance OOF
 * still has headroom before the physical far-field asymptote; paired with a
 * larger bokehScale so wide-open discs stay big.
 */
export const DOF_SOFT_COC_MM = 0.16;
export const DOF_SENSOR_HEIGHT_MM = SENSOR_FILM_HEIGHT_MM;

export type ThinLensDofOptics = {
  focalLengthMm: number;
  fNumber: number;
  /** Subject focus in metres; null / non-finite → infinity. */
  focusDistanceScene: number | null;
  viewportHeightPx: number;
};

export function focusMetersFromSceneDistance(
  focusDistanceScene: number | null,
): number {
  if (focusDistanceScene === null || !Number.isFinite(focusDistanceScene)) {
    return SENSOR_FOCUS_INF_METERS;
  }
  return Math.max(sceneToMeters(focusDistanceScene), MIN_FOCUS_METERS);
}

/** View-space focus mark along the look axis (scene units). */
export function worldFocusDistanceFromMeters(focusMeters: number): number {
  if (focusMeters >= SENSOR_FOCUS_INF_METERS * 0.5) {
    return metersToScene(500);
  }
  return metersToScene(focusMeters);
}

export function metersPerSceneUnit(): number {
  return 1 / WORLD_UNITS_PER_METER;
}

/** Brightness/contrast offsets matching the previous EffectComposer grading. */
export function sensorExposureGrade(brightness: number): {
  brightnessOffset: number;
  contrast: number;
} {
  const brightnessOffset = brightness <= 0
    ? -0.85
    : Math.min(0.05, (brightness - 1) * 0.04);
  const contrast = brightness <= 0
    ? -0.2
    : 0.1 + Math.max(0, brightness - 1) * 0.28;
  return { brightnessOffset, contrast };
}

/**
 * CoC buffer magnitude matching the live-view GLSL shader:
 * `min(cocMm / (cocMm + softMm), DOF_COC_MAGNITUDE_CAP)`.
 */
export function thinLensCocBufferMagnitude(params: {
  cocDiameterMm: number;
  cocSoftMm?: number;
  magnitudeCap?: number;
}): number {
  const soft = Math.max(params.cocSoftMm ?? DOF_SOFT_COC_MM, 1e-4);
  const cocMm = Math.max(params.cocDiameterMm, 0);
  const raw = cocMm / (cocMm + soft);
  return Math.min(raw, params.magnitudeCap ?? DOF_COC_MAGNITUDE_CAP);
}

/**
 * Expected CoC buffer magnitude [0, 1] for a subject at `subjectDistanceM`.
 */
export function expectedDofBufferMagnitude(params: {
  focalLengthMm: number;
  fNumber: number;
  subjectDistanceM: number;
  focusDistanceM: number;
  cocSoftMm?: number;
}): number {
  const cocMm = circleOfConfusionMm({
    focalLengthMm: params.focalLengthMm,
    fNumber: params.fNumber,
    subjectDistanceM: params.subjectDistanceM,
    focusDistanceM: params.focusDistanceM,
  });
  return thinLensCocBufferMagnitude({
    cocDiameterMm: cocMm,
    cocSoftMm: params.cocSoftMm,
  });
}
