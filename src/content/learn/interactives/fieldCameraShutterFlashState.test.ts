import { describe, expect, it } from 'vitest';

import {
  FIELD_CAMERA_SHUTTER_FADE_IN_MS,
  FIELD_CAMERA_SHUTTER_FADE_OUT_MS,
  FIELD_CAMERA_SHUTTER_MIN_HOLD_MS,
  fieldCameraShutterEffectMs,
  fieldCameraShutterExposureHoldMs,
  fieldCameraShutterFlashAmounts,
} from './fieldCameraShutterFlashState';

describe('fieldCameraShutterExposureHoldMs', () => {
  it('matches shutter seconds with a perceptible floor', () => {
    expect(fieldCameraShutterExposureHoldMs(1 / 4000)).toBe(
      FIELD_CAMERA_SHUTTER_MIN_HOLD_MS,
    );
    expect(fieldCameraShutterExposureHoldMs(1 / 125)).toBe(
      FIELD_CAMERA_SHUTTER_MIN_HOLD_MS,
    );
    expect(fieldCameraShutterExposureHoldMs(1 / 2)).toBe(500);
    expect(fieldCameraShutterExposureHoldMs(1)).toBe(1000);
  });
});

describe('fieldCameraShutterFlashAmounts', () => {
  it('holds the overlay closed through the exposure window', () => {
    const holdMs = 500;
    const midHold = FIELD_CAMERA_SHUTTER_FADE_OUT_MS + holdMs / 2;
    const { overlay } = fieldCameraShutterFlashAmounts(midHold, holdMs);
    expect(overlay).toBe(1);

    const effectMs = fieldCameraShutterEffectMs(holdMs);
    expect(
      fieldCameraShutterFlashAmounts(effectMs + 1, holdMs).overlay,
    ).toBe(0);
  });
});

describe('fieldCameraShutterEffectMs', () => {
  it('includes curtain fades around the exposure hold', () => {
    const holdMs = 200;
    expect(fieldCameraShutterEffectMs(holdMs)).toBe(
      FIELD_CAMERA_SHUTTER_FADE_OUT_MS + holdMs + FIELD_CAMERA_SHUTTER_FADE_IN_MS,
    );
  });
});
