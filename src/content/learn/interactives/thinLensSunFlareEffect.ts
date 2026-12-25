/**
 * Shared sun-flare drive state for the sensor {@link LensFlareEffect}.
 * Occlusion and aim fade are written by {@link ThinLensLensFlareDrive}.
 */

import { Vector2 } from 'three';

/** Written each frame before EffectComposer renders. */
export const thinLensProceduralLensFlareState = {
  /** Sun in NDC (−1–1), matching the pmndrs LensFlare `lensPosition` uniform. */
  lensNdc: new Vector2(0, 0),
  flareStrength: 0,
  flareSunOcclusion: 1,
  flareApertureGain: 0.5,
  screenRes: new Vector2(1, 1),
};
