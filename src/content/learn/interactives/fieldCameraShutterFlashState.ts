/** Live-view shutter flash: exposure dim in post, plus a short black overlay. */
export const fieldCameraShutterFlashState = {
  dim: 0,
  overlay: 0,
};

export const FIELD_CAMERA_SHUTTER_FADE_OUT_MS = 45;
export const FIELD_CAMERA_SHUTTER_HOLD_MS = 50;
export const FIELD_CAMERA_SHUTTER_FADE_IN_MS = 70;
export const FIELD_CAMERA_SHUTTER_EFFECT_MS =
  FIELD_CAMERA_SHUTTER_FADE_OUT_MS
  + FIELD_CAMERA_SHUTTER_HOLD_MS
  + FIELD_CAMERA_SHUTTER_FADE_IN_MS;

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
  reducedMotion = false,
): { dim: number; overlay: number } {
  if (reducedMotion) {
    if (elapsedMs < FIELD_CAMERA_SHUTTER_HOLD_MS) {
      return { dim: 1, overlay: 1 };
    }
    return { dim: 0, overlay: 0 };
  }

  if (elapsedMs <= 0) return { dim: 0, overlay: 0 };

  if (elapsedMs < FIELD_CAMERA_SHUTTER_FADE_OUT_MS) {
    const t = easeIn(elapsedMs / FIELD_CAMERA_SHUTTER_FADE_OUT_MS);
    return { dim: DARK_EXPOSURE_DIM * t, overlay: 0 };
  }

  const holdEnd = FIELD_CAMERA_SHUTTER_FADE_OUT_MS + FIELD_CAMERA_SHUTTER_HOLD_MS;
  if (elapsedMs < holdEnd) {
    return { dim: DARK_EXPOSURE_DIM, overlay: 1 };
  }

  if (elapsedMs < FIELD_CAMERA_SHUTTER_EFFECT_MS) {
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
