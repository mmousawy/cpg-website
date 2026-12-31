import {
  classicDepthOfField,
  objectDistanceForRearImageDistance,
  rearFocalDistance,
  zoomBarrelLength,
  zoomFocalLengthLimits,
  zoomGroupSeparation,
} from './thinLensMath';

/**
 * Acceptable CoC (mm) shared by the ortho amber band and the sensor DoF
 * preview so near/far limits match. Slightly larger than the classic
 * 0.03 mm print criterion for bench readability without collapsing
 * hyperfocal so close that wide glass snaps to ∞ by ~2 m focus.
 */
export const FOCUS_BAND_COC_MM = 0.045;

/** Full-frame sensor height used to map CoC (mm) → live-view blur radius (px). */
export const SENSOR_FILM_HEIGHT_MM = 24;

export const TREE_OBJECT_SRC = '/learn/objects/tree-object.svg';
export const TREE_DISPLAY_HEIGHT = 88;
/** Real-world height the drawn trees represent. */
export const TREE_HEIGHT_METERS = 10;
/**
 * First-person eye / optical-axis height. Scene scale is anchored so
 * {@link TREE_DISPLAY_HEIGHT} ↔ {@link TREE_HEIGHT_METERS}.
 */
export const EYE_HEIGHT_METERS = 1.8;
export const GROUND_Y = -70;
export const TREE_TIP_Y = GROUND_Y + TREE_DISPLAY_HEIGHT;
export const TREE_CENTER_Y = GROUND_Y + TREE_DISPLAY_HEIGHT / 2;
/** Scene units per real metre (tree height is the reference). */
export const WORLD_UNITS_PER_METER = TREE_DISPLAY_HEIGHT / TREE_HEIGHT_METERS;
/**
 * Reference square used to derive the lawn size (kept large so LAWN_HALF
 * stays at a readable prop density / working distance).
 */
export const GROUND_SIZE = 7200;
export const GROUND_HALF = GROUND_SIZE / 2;
/**
 * Tree / grass lawn half-extent. Kept at 25% of the optical ground so prop
 * density stays readable without shrinking the FOV / focus range.
 */
export const LAWN_HALF = GROUND_HALF * 0.25;
/** Visible terrain mesh size — lawn plus a small crown pad. */
export const LAWN_MESH_PAD = 100;
export const LAWN_MESH_SIZE = LAWN_HALF * 2 + LAWN_MESH_PAD * 2;
export const LAWN_MESH_HALF = LAWN_MESH_SIZE / 2;
/** Inset so the body/barrel don’t sit in the sky wall. */
export const GROUND_EDGE_PAD = 48;
/** Initial gap from front glass to the near tree (~12.5 m at tree scale). */
export const NEAR_TREE_GAP = 110;

export const TREE_IDS = ['far', 'mid', 'near'] as const;
export type TreeId = (typeof TREE_IDS)[number];

export const TREE_INITIAL_GAP: Record<TreeId, number> = {
  far: 210,
  mid: 105,
  near: 0,
};

export const TREE_LATERAL_Z: Record<TreeId, number> = {
  far: -36,
  mid: 28,
  near: 0,
};

export const CAMERA_DEFAULT_LATERAL_Z = (
  TREE_LATERAL_Z.far + TREE_LATERAL_Z.mid + TREE_LATERAL_Z.near
) / TREE_IDS.length;

export const SENSOR_STRIP_INSET = 8;
export const CAMERA_BODY_HALF_HEIGHT = 28;
export const BARREL_HALF_HEIGHT = 20;
export const BARREL_RADIUS = 13;
export const LENS_DRAW_RADIUS = BARREL_RADIUS - 2;
/** Full-frame / classic stills sensor — matches the right-hand preview. */
export const SENSOR_PANEL_ASPECT = 3 / 2;
export const BODY_HALF_HEIGHT = 10;
export const BODY_HALF_DEPTH = BODY_HALF_HEIGHT * SENSOR_PANEL_ASPECT;
export const SENSOR_HALF_HEIGHT = 7.5;
export const SENSOR_HALF_WIDTH = SENSOR_HALF_HEIGHT * SENSOR_PANEL_ASPECT;
export const LENS_ELEMENT_RX = 6;
export const LENS_ELEMENT_RY = BARREL_HALF_HEIGHT - 2;
export const LENS_APERTURE_HALF_MIN = 4.5;
export const CAMERA_BODY_BACK_OVERHANG = 16;
export const CAMERA_BODY_FRONT_OVERHANG = 5;

export const APERTURE_F_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;

export const FOCAL_LENGTH_LIMITS = zoomFocalLengthLimits();
export const FOCUS_GROUP_MIN_SEPARATION = 12;
/** Closest subject distance the focus slider allows (30 cm). */
export const MIN_FOCUS_METERS = 0.3;
/**
 * Last finite focus mark before ∞. Slider is exponential from
 * {@link MIN_FOCUS_METERS} → this, then the final stop is infinity.
 */
export const FOCUS_SLIDER_FAR_METERS = 500;
/**
 * Drawable ∞ far mark in metres when converting {@link FOV_INFINITY_DEPTH}
 * (~500 m+ at tree scale). Amber ∞ band uses the scene FOV depth directly.
 */
export const FOCUS_INFINITY_BAND_FAR_METERS = 520;
/**
 * Slider t at/above this value is infinity. Finite exponential uses `[0, t)`.
 */
export const FOCUS_SLIDER_INFINITY_T = 0.98;
/** Default focus — mid bench, large focus slice. */
export const FOCUS_METERS_DEFAULT = 5;

/**
 * Drawn depth for the ortho FOV / focus frame. Must clear the last finite
 * focus mark (~500 m × tree scale) so the amber band does not clamp early.
 */
export const FOV_INFINITY_DEPTH = 4600;

/**
 * Focus-area half-depth (metres) for the amber bench slab — pedagogical
 * anchors (not the sensor CoC path).
 */
export const FOCUS_AREA_HALF_DEPTH_METERS = [
  { distance: 0.3, halfDepth: 0.025 },
  { distance: 5, halfDepth: 1.6 },
  { distance: 40, halfDepth: 14 },
] as const;

/** Reference f-number for the pedagogical focus-band thickness. */
export const FOCUS_BAND_REF_F_NUMBER = 5.6;
/** Reference focal length (mm) for focus-band thickness. */
export const FOCUS_BAND_REF_FOCAL_MM = 35;

/**
 * DoF-like scale for the ortho focus band: thicker when stopped down /
 * wider glass, thinner wide-open / tele — matches aperture on the sensor.
 */
export function focusBandOpticsScale(
  fNumber = FOCUS_BAND_REF_F_NUMBER,
  focalLengthMm = FOCUS_BAND_REF_FOCAL_MM,
): number {
  const apertureScale = Math.max(fNumber, 1.2) / FOCUS_BAND_REF_F_NUMBER;
  const flScale = (FOCUS_BAND_REF_FOCAL_MM / Math.max(focalLengthMm, 16)) ** 2;
  return Math.max(0.12, apertureScale * flScale);
}

/**
 * Infinity focus: classic thin-lens DoF — sharp from the hyperfocal distance
 * out. Far is capped at the drawable FOV depth.
 */
export function infinityFocusBandScene(
  fNumber = FOCUS_BAND_REF_F_NUMBER,
  focalLengthMm = FOCUS_BAND_REF_FOCAL_MM,
): {
  near: number;
  far: number;
  center: number;
  halfDepth: number;
  focus: number;
} {
  const slab = classicDepthOfField({
    focalLength: Math.max(focalLengthMm, 1),
    fNumber: Math.max(fNumber, 1.2),
    focusDistance: Number.POSITIVE_INFINITY,
    circleOfConfusion: FOCUS_BAND_COC_MM,
  });
  const near = metersToScene(Math.max(slab.nearDistance / 1000, MIN_FOCUS_METERS));
  const far = FOV_INFINITY_DEPTH;
  /** Peak the envelope toward the far rim — whole H→∞ slab reads as sharp. */
  const focus = far;
  return {
    near,
    far,
    focus,
    center: (near + far) * 0.5,
    halfDepth: Math.max(1, (far - near) * 0.5),
  };
}

export const VIEW_ZOOM_MIN = 0.45;
export const VIEW_ZOOM_MAX = 3.2;
/** Orthographic zoom at viewScale = 1. */
export const BENCH_ORTHO_ZOOM = 0.85;

export type TreePose = {
  worldX: number;
  lateralZ: number;
};

export type ThinLensTreeView = {
  id: TreeId;
  worldX: number;
  tipY: number;
  lateralZ: number;
  height: number;
};

export type ThinLensCameraView = {
  sensorX: number;
  frontLensX: number;
  rearLensX: number;
  barrelFrontX: number;
  apertureX: number;
  apertureHalfHeight: number;
  worldY: number;
  lateralZ: number;
  /**
   * Aim of the playground camera (and live view). `yaw`/`pitch` 0 = look −X,
   * level; positive yaw turns toward −Z; positive pitch looks up.
   * `roll` banks around the look axis (radians).
   */
  yaw: number;
  pitch: number;
  roll: number;
};

/** Look direction for the playground / live-view camera. */
export function playgroundLookDirection(
  yaw: number,
  pitch: number,
  out: { x: number; y: number; z: number },
) {
  const cosPitch = Math.cos(pitch);
  out.x = -cosPitch * Math.cos(yaw);
  out.y = Math.sin(pitch);
  out.z = -cosPitch * Math.sin(yaw);
  return out;
}

/** Inverse of {@link playgroundLookDirection}: yaw/pitch that look along `dir`. */
export function playgroundAimFromDirection(
  dir: { x: number; y: number; z: number },
): { yaw: number; pitch: number } {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const y = dir.y / len;
  return {
    yaw: Math.atan2(-dir.z / len, -dir.x / len),
    pitch: Math.asin(clamp(y, -1, 1)),
  };
}

/** Soft ceiling for terrain peaks (see thinLensTerrain TERRAIN_AMPLITUDE). */
const TERRAIN_AMPLITUDE_CEILING = 70;

/**
 * Optical-axis height above local terrain (not absolute world Y).
 * Default is standing eye level (~1.8 m); min is a crouched walk (~1.1 m).
 */
export const EYE_CROUCH_HEIGHT_METERS = 1.1;
export const CAMERA_HOVER_CROUCH = WORLD_UNITS_PER_METER * EYE_CROUCH_HEIGHT_METERS;
export const CAMERA_HOVER_MIN = CAMERA_HOVER_CROUCH;
export const CAMERA_HOVER_DEFAULT = WORLD_UNITS_PER_METER * EYE_HEIGHT_METERS;
export const CAMERA_HOVER_MAX = WORLD_UNITS_PER_METER * 12;
export const CAMERA_HOVER_STEP = WORLD_UNITS_PER_METER * 0.1;
export const CAMERA_HEIGHT_MIN = GROUND_Y + CAMERA_HOVER_MIN;
export const CAMERA_HEIGHT_MAX = GROUND_Y + TERRAIN_AMPLITUDE_CEILING + CAMERA_HOVER_MAX;
export const CAMERA_HEIGHT_DEFAULT = GROUND_Y + CAMERA_HOVER_DEFAULT;
export const CAMERA_HEIGHT_STEP = CAMERA_HOVER_STEP;
export const CAMERA_YAW_STEP = (5 * Math.PI) / 180;
export const CAMERA_PITCH_MIN = (-50 * Math.PI) / 180;
export const CAMERA_PITCH_MAX = (50 * Math.PI) / 180;
export const CAMERA_PITCH_STEP = (3 * Math.PI) / 180;

export function lensApertureHalfHeightForIndex(index: number) {
  const t = index / Math.max(APERTURE_F_STOPS.length - 1, 1);
  return LENS_ELEMENT_RY - t * (LENS_ELEMENT_RY - LENS_APERTURE_HALF_MIN);
}

export function focusTravelMaxForFocalLength(focalLength: number) {
  return Math.max(
    0,
    zoomGroupSeparation(focalLength) - FOCUS_GROUP_MIN_SEPARATION,
  );
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Worst-case body reach from the barrel-front pivot (longest zoom barrel). */
function meadowPivotBodyReach() {
  const barrelLength = zoomBarrelLength(FOCAL_LENGTH_LIMITS.max);
  const bodyReach = barrelLength + LENS_ELEMENT_RX + CAMERA_BODY_BACK_OVERHANG;
  const halfWidth = Math.max(BODY_HALF_DEPTH, BARREL_RADIUS);
  return Math.hypot(bodyReach, halfWidth) + GROUND_EDGE_PAD;
}

/**
 * Keep the aim pivot (barrel front) inside the meadow for any yaw. Inset uses
 * the longest barrel so zooming while walking does not shrink the playable area.
 */
export function clampCameraPivot(
  barrelFrontX: number,
  lateralZ: number,
  _focalLength: number,
): { barrelFrontX: number; lateralZ: number } {
  const limit = Math.max(0, LAWN_MESH_HALF - meadowPivotBodyReach());
  return {
    barrelFrontX: clamp(barrelFrontX, -limit, limit),
    lateralZ: clamp(lateralZ, -limit, limit),
  };
}

/** Sensor-plane X for a barrel-front pivot at the current zoom. */
export function sensorXFromPivot(barrelFrontX: number, focalLength: number) {
  return barrelFrontX + zoomBarrelLength(focalLength) + LENS_ELEMENT_RX;
}

/** Barrel-front pivot X for a sensor-plane pose at the current zoom. */
export function pivotFromSensorX(sensorX: number, focalLength: number) {
  return sensorX - zoomBarrelLength(focalLength) - LENS_ELEMENT_RX;
}

/**
 * Keep the camera body + barrel inside the visible meadow mesh for the
 * current zoom. `sensorX` is the sensor plane; the clamp is yaw-agnostic
 * via {@link clampCameraPivot}.
 */
export function clampCameraToGroundGrid(
  sensorX: number,
  lateralZ: number,
  focalLength: number,
): { sensorX: number; lateralZ: number } {
  const pivot = clampCameraPivot(
    pivotFromSensorX(sensorX, focalLength),
    lateralZ,
    focalLength,
  );
  return {
    sensorX: sensorXFromPivot(pivot.barrelFrontX, focalLength),
    lateralZ: pivot.lateralZ,
  };
}

/** Object distance (scene units) for a given internal-focus travel. */
export function focusDistanceSceneAtTravel(
  focalLength: number,
  focusTravel: number,
): number | null {
  const travelMax = focusTravelMaxForFocalLength(focalLength);
  const shift = clamp(focusTravel, 0, travelMax);
  const infinityBackFocus = rearFocalDistance(zoomGroupSeparation(focalLength));
  const barrelLength = zoomBarrelLength(focalLength);
  const rearToSensor = infinityBackFocus + shift;
  const separation = barrelLength - rearToSensor;
  return objectDistanceForRearImageDistance({
    separation,
    imageDistanceFromRear: rearToSensor,
  });
}

/**
 * Scene units per metre — anchored to tree height so a ~10 m tree matches
 * the drawn models. Focus metres then read correctly against the bench
 * (30 cm is next to the barrel; the near tree sits ~12 m out).
 * {@link WORLD_UNITS_PER_METER} is defined with the tree scale constants.
 */

export function sceneToMeters(sceneUnits: number) {
  return sceneUnits / WORLD_UNITS_PER_METER;
}

export function metersToScene(meters: number) {
  return meters * WORLD_UNITS_PER_METER;
}

export function formatFocusMeters(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '∞';
  if (meters < 1) return `${Math.max(1, Math.round(meters * 100))} cm`;
  if (meters < 10) return `${meters.toFixed(1)} m`;
  return `${Math.round(meters)} m`;
}

/**
 * Closest finite focus distance (metres) for the slider. Fixed so the control
 * does not jump when focal length changes; travel is clamped optically.
 */
export function minFocusMeters(_focalLength?: number): number {
  return MIN_FOCUS_METERS;
}

/**
 * Largest internal-focus travel where the front conjugate is still real and
 * monotonically closer as travel increases. Past this, the two-group barrel
 * hits a gap (null conjugates) before a non-physical close branch — binary
 * search must not walk into that gap.
 */
export function focusTravelUsableMax(focalLength: number): number {
  const travelMax = focusTravelMaxForFocalLength(focalLength);
  if (travelMax <= 0) return 0;

  let usable = 0;
  let prev: number | null = null;
  const steps = 64;
  for (let i = 1; i <= steps; i += 1) {
    const travel = (travelMax * i) / steps;
    const d = focusDistanceSceneAtTravel(focalLength, travel);
    if (d === null || !Number.isFinite(d) || d <= 0) break;
    if (prev !== null && d > prev * 1.002) break;
    prev = d;
    usable = travel;
  }
  return usable;
}

/**
 * Internal-focus travel for a desired subject distance in metres.
 * `null` / non-finite → infinity stop (travel 0).
 */
export function focusTravelForMeters(
  focalLength: number,
  meters: number | null,
): number {
  const travelMax = focusTravelUsableMax(focalLength);
  if (travelMax <= 0) return 0;
  if (meters === null || !Number.isFinite(meters) || meters <= 0) return 0;

  const target = metersToScene(Math.max(meters, MIN_FOCUS_METERS));
  const closest = focusDistanceSceneAtTravel(focalLength, travelMax);
  if (closest !== null && Number.isFinite(closest) && target <= closest) {
    return travelMax;
  }

  let lo = 0;
  let hi = travelMax;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) / 2;
    const d = focusDistanceSceneAtTravel(focalLength, mid);
    if (d === null || !Number.isFinite(d)) {
      /** Past the usable branch — pull travel back. */
      hi = mid;
      continue;
    }
    if (d > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Map a 0…1 slider to metres: exponential from 30 cm → {@link FOCUS_SLIDER_FAR_METERS},
 * with the final stop (`t ≥ {@link FOCUS_SLIDER_INFINITY_T}`) = infinity.
 */
export function metersFromFocusSliderT(
  t: number,
  minMeters: number,
): number | null {
  const u = clamp(t, 0, 1);
  if (u >= FOCUS_SLIDER_INFINITY_T) return null;
  const min = Math.max(minMeters, MIN_FOCUS_METERS);
  const far = Math.max(FOCUS_SLIDER_FAR_METERS, min * 2);
  /** Stretch [0, infinityT) onto the full exponential 0…1. */
  const v = u / FOCUS_SLIDER_INFINITY_T;
  return min * (far / min) ** v;
}

export function focusSliderTFromMeters(
  meters: number | null,
  minMeters: number,
): number {
  if (meters === null || !Number.isFinite(meters) || meters <= 0) return 1;
  const min = Math.max(minMeters, MIN_FOCUS_METERS);
  const far = Math.max(FOCUS_SLIDER_FAR_METERS, min * 2);
  const d = clamp(meters, min, far);
  const v = Math.log(d / min) / Math.log(far / min);
  return FOCUS_SLIDER_INFINITY_T * clamp(v, 0, 1);
}

/** Vertical FOV (degrees) for a perspective camera matching the sensor half-height. */
export function sensorVerticalFovDegrees(focalLength: number) {
  const f = Math.max(focalLength, 1);
  return (2 * Math.atan(SENSOR_HALF_HEIGHT / f) * 180) / Math.PI;
}

/** Half-height of the FOV frustum at a given depth past the barrel. */
export function frustumHalfHeightAtDepth(depth: number, focalLength: number) {
  const t = clamp(depth / FOV_INFINITY_DEPTH, 0, 1);
  const farHalfH = FOV_INFINITY_DEPTH * Math.tan(
    (sensorVerticalFovDegrees(focalLength) * Math.PI) / 360,
  );
  return SENSOR_HALF_HEIGHT + t * (farHalfH - SENSOR_HALF_HEIGHT);
}

export function frustumHalfWidthAtDepth(depth: number, focalLength: number) {
  return frustumHalfHeightAtDepth(depth, focalLength) * SENSOR_PANEL_ASPECT;
}

/**
 * Half-thickness of the amber focus slab. Log-lerps
 * {@link FOCUS_AREA_HALF_DEPTH_METERS}, then scales with aperture / FL.
 */
export function focusAreaHalfDepth(
  focusDistance: number | null,
  fNumber = FOCUS_BAND_REF_F_NUMBER,
  focalLengthMm = FOCUS_BAND_REF_FOCAL_MM,
): number {
  const anchors = FOCUS_AREA_HALF_DEPTH_METERS;
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  const optics = focusBandOpticsScale(fNumber, focalLengthMm);

  if (focusDistance === null || !Number.isFinite(focusDistance)) {
    return infinityFocusBandScene(fNumber, focalLengthMm).halfDepth;
  }

  const distanceM = Math.max(sceneToMeters(focusDistance), first.distance);
  let halfM: number;
  if (distanceM <= first.distance) {
    halfM = first.halfDepth;
  } else if (distanceM >= last.distance) {
    halfM = last.halfDepth * Math.min(1.35, distanceM / last.distance);
  } else {
    halfM = last.halfDepth;
    for (let i = 0; i < anchors.length - 1; i += 1) {
      const a = anchors[i]!;
      const b = anchors[i + 1]!;
      if (distanceM > b.distance) continue;
      const t = Math.log(distanceM / a.distance) / Math.log(b.distance / a.distance);
      halfM = a.halfDepth * (b.halfDepth / a.halfDepth) ** clamp(t, 0, 1);
      break;
    }
  }

  return metersToScene(halfM * optics);
}

export type FocusAreaBandScene = {
  near: number;
  focus: number;
  far: number;
  /** Soft falloff length on the near side of focus (scene units). */
  sigmaNear: number;
  /** Soft falloff length on the far side (scene units). */
  sigmaFar: number;
  /**
   * How gradual the far envelope is (from physical back/front span).
   * Deep DoF → ~1; razor tele slab → ~0.
   */
  farSoftness: number;
};

function bandSoftEdges(
  near: number,
  focus: number,
  far: number,
): Pick<FocusAreaBandScene, 'sigmaNear' | 'sigmaFar' | 'farSoftness'> {
  const frontSpan = Math.max(focus - near, metersToScene(0.05));
  const backSpan = Math.max(far - focus, metersToScene(0.05));
  const farSoftness = clamp(
    backSpan / (frontSpan + backSpan),
    0,
    1,
  );
  return {
    sigmaNear: Math.max(2, frontSpan * 0.45),
    sigmaFar: Math.max(2, backSpan * (0.35 + farSoftness * 0.5)),
    farSoftness,
  };
}

/**
 * Amber focus band = classic thin-lens DoF (same CoC criterion as the live
 * view physics). Near/far are where |CoC| reaches {@link FOCUS_BAND_COC_MM}.
 * Infinite far is drawn to {@link FOV_INFINITY_DEPTH}.
 */
export function focusAreaBandScene(
  focusDistance: number | null,
  fNumber = FOCUS_BAND_REF_F_NUMBER,
  focalLengthMm = FOCUS_BAND_REF_FOCAL_MM,
): FocusAreaBandScene {
  if (focusDistance === null || !Number.isFinite(focusDistance)) {
    const band = infinityFocusBandScene(fNumber, focalLengthMm);
    return {
      near: band.near,
      focus: band.focus,
      far: band.far,
      ...bandSoftEdges(band.near, band.focus, band.far),
    };
  }

  const focus = clamp(focusDistance, 0, FOV_INFINITY_DEPTH);
  const focusM = Math.max(sceneToMeters(focus), MIN_FOCUS_METERS);
  const slab = classicDepthOfField({
    focalLength: Math.max(focalLengthMm, 1),
    fNumber: Math.max(fNumber, 1.2),
    focusDistance: focusM * 1000,
    circleOfConfusion: FOCUS_BAND_COC_MM,
  });
  const near = clamp(
    metersToScene(Math.max(slab.nearDistance / 1000, MIN_FOCUS_METERS)),
    0,
    focus,
  );
  const farM = slab.farDistance;
  const far = !Number.isFinite(farM)
    ? FOV_INFINITY_DEPTH
    : clamp(metersToScene(farM / 1000), focus, FOV_INFINITY_DEPTH);
  return {
    near,
    focus,
    far,
    ...bandSoftEdges(near, focus, far),
  };
}
