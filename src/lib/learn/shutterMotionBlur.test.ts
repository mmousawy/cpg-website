import { describe, expect, it } from 'vitest';

import {
  SHARP_BIRDS_SHUTTER_SEC,
  SHARP_CLOUDS_SHUTTER_SEC,
  SHARP_FOLIAGE_SHUTTER_SEC,
  cloudMotionBlurStdX,
  foliageSwayDeg,
  shutterMotionBlurStdX,
  WATERFALL_VARIANT,
  waterfallVariantForShutter,
} from './shutterMotionBlur';

describe('shutterMotionBlurStdX', () => {
  it('is sharp at 1/500 and faster', () => {
    expect(shutterMotionBlurStdX(SHARP_BIRDS_SHUTTER_SEC)).toBe(0);
    expect(shutterMotionBlurStdX(1 / 4000)).toBe(0);
    expect(shutterMotionBlurStdX(1 / 1000)).toBe(0);
  });

  it('is strong at slow shutter', () => {
    expect(shutterMotionBlurStdX(1)).toBeGreaterThan(30);
  });

  it('increases only below 1/500', () => {
    expect(shutterMotionBlurStdX(1 / 60)).toBeGreaterThan(shutterMotionBlurStdX(1 / 500));
    expect(shutterMotionBlurStdX(1 / 250)).toBeGreaterThan(0);
  });
});

describe('cloudMotionBlurStdX', () => {
  it('stays sharp through 1/15', () => {
    expect(cloudMotionBlurStdX(SHARP_CLOUDS_SHUTTER_SEC)).toBe(0);
    expect(cloudMotionBlurStdX(1 / 500)).toBe(0);
    expect(cloudMotionBlurStdX(1 / 30)).toBe(0);
  });

  it('is only a slight smear at 1s, weaker than birds', () => {
    expect(cloudMotionBlurStdX(1)).toBeGreaterThan(3);
    expect(cloudMotionBlurStdX(1)).toBeLessThan(8);
    expect(cloudMotionBlurStdX(1)).toBeLessThan(shutterMotionBlurStdX(1) / 4);
  });

  it('increases on long exposures', () => {
    expect(cloudMotionBlurStdX(1 / 4)).toBeGreaterThan(cloudMotionBlurStdX(1 / 15));
    expect(cloudMotionBlurStdX(1)).toBeGreaterThan(cloudMotionBlurStdX(1 / 4));
  });
});

describe('foliageSwayDeg', () => {
  it('stays sharp through 1/60', () => {
    expect(foliageSwayDeg(SHARP_FOLIAGE_SHUTTER_SEC)).toBe(0);
    expect(foliageSwayDeg(1 / 500)).toBe(0);
    expect(foliageSwayDeg(1 / 125)).toBe(0);
  });

  it('is a slight sway at 1s, weaker than bird streaks', () => {
    expect(foliageSwayDeg(1)).toBeGreaterThan(1.8);
    expect(foliageSwayDeg(1)).toBeLessThan(3.5);
    expect(foliageSwayDeg(1)).toBeLessThan(shutterMotionBlurStdX(1) / 4);
  });

  it('increases as the shutter slows', () => {
    expect(foliageSwayDeg(1 / 15)).toBeGreaterThan(foliageSwayDeg(1 / 60));
    expect(foliageSwayDeg(1)).toBeGreaterThan(foliageSwayDeg(1 / 15));
  });
});

describe('waterfallVariantForShutter', () => {
  it('maps the seven shutter bands', () => {
    expect(waterfallVariantForShutter(1 / 4000)).toBe(WATERFALL_VARIANT.frozen);
    expect(waterfallVariantForShutter(1 / 2000)).toBe(WATERFALL_VARIANT.frozen);
    expect(waterfallVariantForShutter(1 / 1000)).toBe(WATERFALL_VARIANT.frozen);
    expect(waterfallVariantForShutter(1 / 500)).toBe(WATERFALL_VARIANT.textured);
    expect(waterfallVariantForShutter(1 / 250)).toBe(WATERFALL_VARIANT.textured);
    expect(waterfallVariantForShutter(1 / 125)).toBe(WATERFALL_VARIANT.textured);
    expect(waterfallVariantForShutter(1 / 60)).toBe(WATERFALL_VARIANT.shortStreaks);
    expect(waterfallVariantForShutter(1 / 30)).toBe(WATERFALL_VARIANT.shortStreaks);
    expect(waterfallVariantForShutter(1 / 15)).toBe(WATERFALL_VARIANT.silk);
    expect(waterfallVariantForShutter(1 / 8)).toBe(WATERFALL_VARIANT.foamStreaks);
    expect(waterfallVariantForShutter(1 / 4)).toBe(WATERFALL_VARIANT.foamStreaks);
    expect(waterfallVariantForShutter(1 / 2)).toBe(WATERFALL_VARIANT.smooth);
    expect(waterfallVariantForShutter(1)).toBe(WATERFALL_VARIANT.whiteVeil);
  });
});
