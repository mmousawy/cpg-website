/**
 * Lens-flare uniforms for {@link ThinLensShutterDimEffect} (Eke / Shadertoy lsBGDK).
 * @see https://www.shadertoy.com/view/lsBGDK
 */

import { Vector2 } from 'three';

import {
  FOG_SKY_MASK_END,
  FOG_SKY_MASK_START,
} from './thinLensAtmosphericFogEffect';

/** Match atmospheric fog: backdrop hills sit below the sky sphere (~14k). */
export const FLARE_GEOMETRY_DEPTH_MAX = FOG_SKY_MASK_START - 320;
export const FLARE_SKY_DEPTH_MIN = FOG_SKY_MASK_END;

/** Written each frame before EffectComposer renders. */
export const thinLensProceduralLensFlareState = {
  /** Sun in framebuffer UV (0–1, origin bottom-left), matches post `uv`. */
  lensPosition: new Vector2(0.5, 0.5),
  flareStrength: 0,
  flareSunOcclusion: 1,
  flareGeomScale: 0.72,
  flareApertureGain: 0.5,
  screenRes: new Vector2(1, 1),
};
