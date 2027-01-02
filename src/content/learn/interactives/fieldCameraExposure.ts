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
/** Display gain per ISO stop — high ISO should read as a clear brightness lift. */
const ISO_GAIN_PER_STOP = 0.32;

/**
 * Exposure brightness for the live sensor view. Aperture still drives
 * depth of field separately; shutter stays soft, ISO lifts the scene hard.
 */
export function fieldCameraExposureBrightness(
  fNumber: number,
  shutterSec: number,
  iso: number,
): number {
  const aperture = apertureBrightnessMultiplier(fNumber);
  const shutterStops = Math.log2(Math.max(shutterSec, 1e-6) / SHUTTER_REF);
  const isoStops = Math.log2(Math.max(iso, 1) / ISO_REF);
  const shutterVisual = 2 ** (Math.tanh(shutterStops / 3.2) * 0.9);
  const isoVisual = 2 ** (isoStops * ISO_GAIN_PER_STOP);
  return Math.min(3.4, Math.max(0.28, aperture * shutterVisual * isoVisual));
}

/**
 * Scene sun/fill gain for the 3D meadow. Follows exposure so high ISO
 * actually brightens the live view, with a soft curve so the sun disk holds.
 */
export function fieldCameraSceneLightScale(postExposure: number): number {
  const e = Math.max(0.28, Math.min(3.4, postExposure));
  return Math.max(0.28, 0.81 * e ** 0.72);
}
