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
 * Far coverage reaches 1 at this disc radius (px). Stock composite/mask
 * saturate at ~1 px because they clamp `coc * bokehScale`; this knee keeps
 * far blur fading in while radius still grows with CoC.
 */
export const DOF_COVERAGE_FULL_PX = 6;

/**
 * Soft ceiling on CoC buffer magnitude. Keep at 1 so thin-lens growth with
 * distance is not flattened — physical CoC already asymptotes as s→∞.
 * Stability comes from gather UV clamp / soft fill, not this cap.
 */
export const DOF_COC_MAGNITUDE_CAP = 1;

/** Sensor camera far plane (matches dual-canvas live view). */
export const SENSOR_CLIP_FAR = 32000;

export const DOF_SHARP_COC_MM = FOCUS_BAND_COC_MM;

/** Fully sharp within this axial distance of focus (metres). */
export const DOF_FOCUS_PLANE_DEADBAND_M = 0.38;
/** Additional metres beyond deadband where near CoC eases in (avoids thin DOF lines on the lawn). */
export const DOF_FOCUS_PLANE_RAMP_M = 1.15;
/**
 * Far CoC/radius eases over a longer axial span so background discs grow with
 * defocus instead of jumping to the far-field radius just past the near ramp.
 * Distant background beyond this span still reaches the previous far blur.
 */
export const DOF_FOCUS_PLANE_FAR_RAMP_M = 16.0;

/**
 * Subject distance contract for the live sensor (postprocessing 6.39):
 * - CoC pass: `length(viewPosition)` (scene units) via `CircleOfConfusionMaterial.focusDistance`
 * - Right-click: `Raycaster` `hit.distance` (same units) → metres for the focus slider
 * Do not use ground-plane or per-pixel lawn rays here; they desync pick distance from CoC.
 */

/** Baseline |ΔviewZ| (m) for same-surface scatter (slopes, gentle curvature). */
export const DOF_DEPTH_SCATTER_MIN_ALLOW_M = 0.12;
export const DOF_DEPTH_SCATTER_MAX_ALLOW_M = 0.65;
/** Cap disk-based span so huge CoC does not open multi-metre cross-depth windows. */
export const DOF_DEPTH_DISK_SPAN_CAP_M = 1.65;
/** Minimum gather weight so silhouettes never go fully transparent. */
export const DOF_DEPTH_GATHER_WEIGHT_FLOOR = 0.22;

/**
 * GLSL gather coherence (include after `<common>`). Near pass rejects samples
 * farther than the center; far pass rejects nearer samples — no hard zero.
 */
export function bokehDepthGatherCoherenceGlsl(foreground: boolean): string {
  const deltaM = foreground
    ? 'float deltaM=max(0.0,(thinLensBokehViewZ(centerUv)-thinLensBokehViewZ(sampleUv))*metersPerScene);'
    : 'float deltaM=max(0.0,(thinLensBokehViewZ(sampleUv)-thinLensBokehViewZ(centerUv))*metersPerScene);';
  return `#include <packing>
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
uniform float cameraNear;
uniform float cameraFar;
uniform float metersPerScene;
float thinLensBokehReadDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
float depth=unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
float depth=texture2D(depthBuffer,uv).r;
#endif
#if defined(USE_LOGARITHMIC_DEPTH_BUFFER) || defined(LOG_DEPTH)
float d=pow(2.0,depth*log2(cameraFar+1.0))-1.0;
float a=cameraFar/(cameraFar-cameraNear);
float b=cameraFar*cameraNear/(cameraNear-cameraFar);
depth=a+b/d;
#elif defined(USE_REVERSED_DEPTH_BUFFER)
depth=1.0-depth;
#endif
return depth;}
float thinLensBokehViewZ(const in vec2 uv){
float depth=thinLensBokehReadDepth(uv);
#ifdef PERSPECTIVE_CAMERA
return perspectiveDepthToViewZ(depth,cameraNear,cameraFar);
#else
return orthographicDepthToViewZ(depth,cameraNear,cameraFar);
#endif
}
float depthGatherCoherence(vec2 centerUv,vec2 sampleUv,float centerPx){
${deltaM}
float t=clamp(centerPx/max(scale,1.0),0.0,1.0);
float allowM=mix(${DOF_DEPTH_SCATTER_MIN_ALLOW_M},${DOF_DEPTH_SCATTER_MAX_ALLOW_M},t);
float zAbs=max(abs(thinLensBokehViewZ(centerUv)),1.0e-3);
float diskSpanM=clamp(centerPx,0.0,scale)*length(texelSize)*zAbs/max(metersPerScene,1.0e-6);
allowM=max(allowM,min(diskSpanM*0.55,${DOF_DEPTH_DISK_SPAN_CAP_M}));
float coh=1.0-smoothstep(allowM*0.4,allowM*1.05,deltaM);
return mix(${DOF_DEPTH_GATHER_WEIGHT_FLOOR},1.0,coh);
}`;
}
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
  if (brightness <= 0) {
    return { brightnessOffset: -0.85, contrast: -0.2 };
  }
  const brightnessOffset = -0.06 + (brightness - 1) * 0.2;
  const contrast = 0.04 + Math.max(0, brightness - 1) * 0.1;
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

/**
 * Far-field composite coverage from CoC magnitude and bokeh scale.
 * `smoothstep(0, coverageFullPx, cocMagnitude * bokehScale)`.
 */
export function thinLensFarDofCoverage(params: {
  cocMagnitude: number;
  bokehScale?: number;
  coverageFullPx?: number;
}): number {
  const radiusPx =
    Math.max(params.cocMagnitude, 0) *
    (params.bokehScale ?? SENSOR_BOKEH_CAP_PX);
  const full = Math.max(params.coverageFullPx ?? DOF_COVERAGE_FULL_PX, 1e-4);
  const t = Math.min(Math.max(radiusPx / full, 0), 1);
  return t * t * (3 - 2 * t);
}

/** Linear mask strength so far RGB/alpha saturate at {@link DOF_COVERAGE_FULL_PX}. */
export function thinLensFarMaskStrength(
  bokehScale = SENSOR_BOKEH_CAP_PX,
  coverageFullPx = DOF_COVERAGE_FULL_PX,
): number {
  return Math.max(bokehScale, 0) / Math.max(coverageFullPx, 1e-4);
}
