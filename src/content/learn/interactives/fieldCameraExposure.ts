import { apertureBrightnessMultiplier } from './thinLensMath';

/** Shutter marks shared by the field-camera letterbox HUD. */
export const FIELD_SHUTTER_LABELS = [
  '1/4000',
  '1/2000',
  '1/1000',
  '1/500',
  '1/250',
  '1/125',
  '1/60',
  '1/30',
  '1/15',
  '1/8',
  '1/4',
  '1/2',
  '1s',
] as const;

export const FIELD_SHUTTER_SECONDS = [
  1 / 4000,
  1 / 2000,
  1 / 1000,
  1 / 500,
  1 / 250,
  1 / 125,
  1 / 60,
  1 / 30,
  1 / 15,
  1 / 8,
  1 / 4,
  1 / 2,
  1,
] as const;

export const FIELD_ISO_STOPS = [100, 200, 400, 800, 1600, 3200, 6400] as const;

export const FIELD_SHUTTER_DEFAULT_INDEX = 5;
export const FIELD_ISO_DEFAULT_INDEX = 1;

const SHUTTER_REF = 1 / 125;
const ISO_REF = 200;

/**
 * Soft exposure brightness for the live sensor view. Aperture still drives
 * depth of field separately; shutter and ISO only lift or crush the grade.
 */
export function fieldCameraExposureBrightness(
  fNumber: number,
  shutterSec: number,
  iso: number,
): number {
  const aperture = apertureBrightnessMultiplier(fNumber);
  const shutterStops = Math.log2(Math.max(shutterSec, 1e-6) / SHUTTER_REF);
  const isoStops = Math.log2(Math.max(iso, 1) / ISO_REF);
  const visual = 2 ** (Math.tanh((shutterStops + isoStops) / 3.2) * 0.9);
  return Math.min(1.5, Math.max(0.5, aperture * visual));
}

/**
 * Scene sun/fill gain for the 3D meadow. Post ({@link fieldCameraExposureBrightness})
 * already encodes the exposure triangle; pushing the same factor into lights washes
 * highlights and flattens color before DoF / flare / grade.
 */
export function fieldCameraSceneLightScale(postExposure: number): number {
  const e = Math.max(0.5, Math.min(1.5, postExposure));
  const t = (e - 0.5) / 1.0;
  return 0.7 + t * 0.22;
}
