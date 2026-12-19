/** Birds stay sharp at this shutter and faster (1/500 and above). */
export const SHARP_BIRDS_SHUTTER_SEC = 1 / 500;

/** Clouds drift slowly, so they stay sharp until long exposures. */
export const SHARP_CLOUDS_SHUTTER_SEC = 1 / 15;

/** Grass and trees sway in wind, so they stay sharp through typical handheld speeds. */
export const SHARP_FOLIAGE_SHUTTER_SEC = 1 / 60;

const SLOW_SHUTTER_SEC = 1;
/** Strong horizontal streak at 1s, tuned for a visible teaching demo. */
const MAX_MOTION_BLUR = 38;
/** Tiny cloud smear at 1s, far weaker than the bird streaks. */
const MAX_CLOUD_MOTION_BLUR = 5.2;
/** Tiny radial sway at 1s, in the same spirit as the cloud smear. */
const MAX_FOLIAGE_SWAY_DEG = 2.6;

/**
 * Horizontal motion-blur strength for moving subjects (birds).
 * Fast shutter (≥ 1/500) → sharp; slower → streaked toward 1s.
 */
export function shutterMotionBlurStdX(shutterSec: number): number {
  if (shutterSec <= SHARP_BIRDS_SHUTTER_SEC) {
    return 0;
  }
  const sharpLog = Math.log2(SHARP_BIRDS_SHUTTER_SEC);
  const slowLog = Math.log2(SLOW_SHUTTER_SEC);
  const current = Math.log2(shutterSec);
  if (slowLog === sharpLog) return 0;
  const progress = (current - sharpLog) / (slowLog - sharpLog);
  const eased = progress ** 1;
  return Math.max(0, Math.min(MAX_MOTION_BLUR, eased * MAX_MOTION_BLUR));
}

/**
 * Horizontal motion-blur strength for drifting clouds.
 * Fast and mid shutters stay sharp; long exposures get a slight smear.
 */
export function cloudMotionBlurStdX(shutterSec: number): number {
  if (shutterSec <= SHARP_CLOUDS_SHUTTER_SEC) {
    return 0;
  }
  const sharpLog = Math.log2(SHARP_CLOUDS_SHUTTER_SEC);
  const slowLog = Math.log2(SLOW_SHUTTER_SEC);
  const current = Math.log2(shutterSec);
  if (slowLog === sharpLog) return 0;
  const progress = (current - sharpLog) / (slowLog - sharpLog);
  return Math.max(0, Math.min(MAX_CLOUD_MOTION_BLUR, progress * MAX_CLOUD_MOTION_BLUR));
}

/**
 * Radial sway, in degrees, for grass, trees, and the person pivoting at the base.
 * Faster shutters stay sharp; slower shutters open a wider arc.
 */
export function foliageSwayDeg(shutterSec: number): number {
  if (shutterSec <= SHARP_FOLIAGE_SHUTTER_SEC) {
    return 0;
  }
  const sharpLog = Math.log2(SHARP_FOLIAGE_SHUTTER_SEC);
  const slowLog = Math.log2(SLOW_SHUTTER_SEC);
  const current = Math.log2(shutterSec);
  if (slowLog === sharpLog) return 0;
  const progress = (current - sharpLog) / (slowLog - sharpLog);
  return Math.max(0, Math.min(MAX_FOLIAGE_SWAY_DEG, progress * MAX_FOLIAGE_SWAY_DEG));
}

/** Drawn waterfall looks, from frozen spray to full silk. */
export const WATERFALL_VARIANT = {
  frozen: 0,
  textured: 1,
  shortStreaks: 2,
  silk: 3,
  foamStreaks: 4,
  smooth: 5,
  whiteVeil: 6,
} as const;

export type WaterfallVariant =
  (typeof WATERFALL_VARIANT)[keyof typeof WATERFALL_VARIANT];

const SHUTTER_EPS = 1e-12;

function shutterAtOrFaster(shutterSec: number, stop: number): boolean {
  return shutterSec <= stop + SHUTTER_EPS;
}

/**
 * Map shutter speed onto one of seven drawn waterfall looks.
 * Bands: 1/4000–1/1000, 1/500–1/125, 1/60–1/30, 1/15, 1/8–1/4, 1/2, 1s.
 */
export function waterfallVariantForShutter(
  shutterSec: number,
): WaterfallVariant {
  if (shutterAtOrFaster(shutterSec, 1 / 1000)) return WATERFALL_VARIANT.frozen;
  if (shutterAtOrFaster(shutterSec, 1 / 125)) return WATERFALL_VARIANT.textured;
  if (shutterAtOrFaster(shutterSec, 1 / 30)) return WATERFALL_VARIANT.shortStreaks;
  if (shutterAtOrFaster(shutterSec, 1 / 15)) return WATERFALL_VARIANT.silk;
  if (shutterAtOrFaster(shutterSec, 1 / 4)) return WATERFALL_VARIANT.foamStreaks;
  if (shutterAtOrFaster(shutterSec, 1 / 2)) return WATERFALL_VARIANT.smooth;
  return WATERFALL_VARIANT.whiteVeil;
}
