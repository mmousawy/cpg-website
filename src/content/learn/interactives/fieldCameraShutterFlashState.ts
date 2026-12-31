/** Live-view shutter flash: exposure dim in post, plus a black overlay during exposure. */

export const FIELD_CAMERA_SHUTTER_FADE_OUT_MS = 45;
/** Default hold when no exposure time is configured (tests / fallback). */
export const FIELD_CAMERA_SHUTTER_HOLD_MS = 50;
export const FIELD_CAMERA_SHUTTER_FADE_IN_MS = 70;

/** Fast shutters still need a perceptible viewfinder blackout. */
export const FIELD_CAMERA_SHUTTER_MIN_HOLD_MS = 32;

export function fieldCameraShutterExposureHoldMs(shutterSec: number): number {
  const ms = shutterSec * 1000;
  return Math.max(FIELD_CAMERA_SHUTTER_MIN_HOLD_MS, ms);
}

export function fieldCameraShutterEffectMs(
  exposureHoldMs: number,
  reducedMotion = false,
): number {
  if (reducedMotion) return exposureHoldMs;
  return FIELD_CAMERA_SHUTTER_FADE_OUT_MS
    + exposureHoldMs
    + FIELD_CAMERA_SHUTTER_FADE_IN_MS;
}

/** @deprecated Use {@link fieldCameraShutterEffectMs} with {@link fieldCameraShutterFlashState.exposureHoldMs}. */
export const FIELD_CAMERA_SHUTTER_EFFECT_MS = fieldCameraShutterEffectMs(
  FIELD_CAMERA_SHUTTER_HOLD_MS,
);

export const fieldCameraShutterFlashState = {
  dim: 0,
  overlay: 0,
  /** Set synchronously before bumping `shutterSignal`. */
  exposureHoldMs: FIELD_CAMERA_SHUTTER_HOLD_MS,
  /** Shared timeline origin for overlay + post dim (`0` = idle). */
  startedAt: 0,
};

/** Keep a hint of the live view while exposure bottoms out. */
const DARK_EXPOSURE_DIM = 0.92;

function easeIn(t: number): number {
  return t * t;
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

export function fieldCameraShutterFlashAmounts(
  elapsedMs: number,
  exposureHoldMs: number,
  reducedMotion = false,
): { dim: number; overlay: number } {
  if (reducedMotion) {
    if (elapsedMs < exposureHoldMs) {
      return { dim: 1, overlay: 1 };
    }
    return { dim: 0, overlay: 0 };
  }

  if (elapsedMs <= 0) return { dim: 0, overlay: 0 };

  if (elapsedMs < FIELD_CAMERA_SHUTTER_FADE_OUT_MS) {
    const t = easeIn(elapsedMs / FIELD_CAMERA_SHUTTER_FADE_OUT_MS);
    return { dim: DARK_EXPOSURE_DIM * t, overlay: 0 };
  }

  const holdEnd = FIELD_CAMERA_SHUTTER_FADE_OUT_MS + exposureHoldMs;
  if (elapsedMs < holdEnd) {
    return { dim: DARK_EXPOSURE_DIM, overlay: 1 };
  }

  const effectMs = fieldCameraShutterEffectMs(exposureHoldMs);
  if (elapsedMs < effectMs) {
    const t = easeOut(
      (elapsedMs - holdEnd) / FIELD_CAMERA_SHUTTER_FADE_IN_MS,
    );
    return {
      dim: DARK_EXPOSURE_DIM * (1 - t),
      overlay: 1 - t,
    };
  }

  return { dim: 0, overlay: 0 };
}
