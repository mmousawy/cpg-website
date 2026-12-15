import { describe, it, expect } from 'vitest';

import {
  FOCUS_BAND_COC_MM,
  FOCUS_SLIDER_FAR_METERS,
  FOCUS_SLIDER_INFINITY_T,
  FOCAL_LENGTH_LIMITS,
  FOV_INFINITY_DEPTH,
  MIN_FOCUS_METERS,
  NEAR_TREE_GAP,
  TREE_DISPLAY_HEIGHT,
  TREE_HEIGHT_METERS,
  WORLD_UNITS_PER_METER,
  focusAreaBandScene,
  focusAreaHalfDepth,
  focusSliderTFromMeters,
  focusTravelForMeters,
  infinityFocusBandScene,
  metersFromFocusSliderT,
  metersToScene,
  sceneToMeters,
} from './thinLensSceneShared';
import { circleOfConfusionMm, classicDepthOfField } from './thinLensMath';

describe('focus / world scale', () => {
  it('treats drawn trees as about 10 m tall', () => {
    expect(WORLD_UNITS_PER_METER).toBeCloseTo(
      TREE_DISPLAY_HEIGHT / TREE_HEIGHT_METERS,
      8,
    );
    expect(sceneToMeters(TREE_DISPLAY_HEIGHT)).toBeCloseTo(10, 5);
    expect(sceneToMeters(NEAR_TREE_GAP)).toBeGreaterThan(10);
    expect(sceneToMeters(NEAR_TREE_GAP)).toBeLessThan(15);
  });

  it('maps focus exponentially from 30 cm to 500 m then infinity', () => {
    expect(MIN_FOCUS_METERS).toBeCloseTo(0.3, 5);
    expect(FOCUS_SLIDER_FAR_METERS).toBe(500);

    expect(metersFromFocusSliderT(0, MIN_FOCUS_METERS)).toBeCloseTo(0.3, 5);
    const midT = FOCUS_SLIDER_INFINITY_T * 0.5;
    expect(metersFromFocusSliderT(midT, MIN_FOCUS_METERS)).toBeCloseTo(
      Math.sqrt(0.3 * 500),
      5,
    );
    expect(
      metersFromFocusSliderT(FOCUS_SLIDER_INFINITY_T - 1e-4, MIN_FOCUS_METERS),
    ).toBeCloseTo(500, 0);
    expect(metersFromFocusSliderT(FOCUS_SLIDER_INFINITY_T, MIN_FOCUS_METERS)).toBeNull();
    expect(metersFromFocusSliderT(1, MIN_FOCUS_METERS)).toBeNull();
    expect(focusTravelForMeters(FOCAL_LENGTH_LIMITS.min, null)).toBe(0);
    expect(focusSliderTFromMeters(null, MIN_FOCUS_METERS)).toBe(1);
    expect(focusSliderTFromMeters(500, MIN_FOCUS_METERS)).toBeCloseTo(
      FOCUS_SLIDER_INFINITY_T,
      5,
    );
    expect(focusSliderTFromMeters(5, MIN_FOCUS_METERS)).toBeGreaterThan(0.3);
    expect(focusSliderTFromMeters(5, MIN_FOCUS_METERS)).toBeLessThan(
      FOCUS_SLIDER_INFINITY_T,
    );
  });

  it('matches classic thin-lens DoF near/far for the amber band', () => {
    const focusM = 5;
    const fNumber = 2.8;
    const fl = 50;
    const slab = classicDepthOfField({
      focalLength: fl,
      fNumber,
      focusDistance: focusM * 1000,
      circleOfConfusion: FOCUS_BAND_COC_MM,
    });
    const band = focusAreaBandScene(metersToScene(focusM), fNumber, fl);
    expect(sceneToMeters(band.focus)).toBeCloseTo(focusM, 5);
    expect(sceneToMeters(band.near)).toBeCloseTo(slab.nearDistance / 1000, 4);
    expect(sceneToMeters(band.far)).toBeCloseTo(
      Math.min(slab.farDistance / 1000, sceneToMeters(FOV_INFINITY_DEPTH)),
      3,
    );
  });

  it('opens the amber far plane to the FOV tip past hyperfocal', () => {
    const tele = focusAreaBandScene(metersToScene(3), 5.6, 200);
    expect(tele.far).toBeGreaterThan(tele.focus);
    expect(tele.far).toBeLessThan(FOV_INFINITY_DEPTH);

    const widePastH = focusAreaBandScene(metersToScene(20), 2.8, 16);
    expect(widePastH.far).toBe(FOV_INFINITY_DEPTH);
  });

  it('uses hyperfocal near for ∞ focus', () => {
    const fl = 35;
    const fNumber = 5.6;
    const slab = classicDepthOfField({
      focalLength: fl,
      fNumber,
      focusDistance: Number.POSITIVE_INFINITY,
      circleOfConfusion: FOCUS_BAND_COC_MM,
    });
    const atInf = focusAreaBandScene(null, fNumber, fl);
    expect(sceneToMeters(atInf.near)).toBeCloseTo(slab.nearDistance / 1000, 4);
    expect(atInf.far).toBe(FOV_INFINITY_DEPTH);
    expect(atInf.focus).toBe(atInf.far);

    const infBand = infinityFocusBandScene(fNumber, fl);
    expect(infBand.near).toBeCloseTo(atInf.near, 5);
  });

  it('draws a deeper far slab on wide glass than tele at the same focus', () => {
    const focus = metersToScene(8);
    const wide = focusAreaBandScene(focus, 1.4, 16);
    const tele = focusAreaBandScene(focus, 5.6, 300);
    expect(wide.far - wide.focus).toBeGreaterThan(tele.far - tele.focus);
    expect(wide.farSoftness).toBeGreaterThan(tele.farSoftness);
  });

  it('widens the ortho focus band when stopping down', () => {
    const focus = metersToScene(5);
    const wide = focusAreaHalfDepth(focus, 1.4, 50);
    const mid = focusAreaHalfDepth(focus, 5.6, 50);
    const narrow = focusAreaHalfDepth(focus, 16, 50);
    expect(mid).toBeGreaterThan(wide);
    expect(narrow).toBeGreaterThan(mid);
  });

  it('keeps a wide sharp CoC window at 25 m focus on the sensor', () => {
    const sharpMm = 0.03;
    const atFocus = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 5.6,
      subjectDistanceM: 25,
      focusDistanceM: 25,
    });
    const tenMetersOff = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 5.6,
      subjectDistanceM: 15,
      focusDistanceM: 25,
    });
    const closeFocusFarSubject = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 2.8,
      subjectDistanceM: 12,
      focusDistanceM: 0.5,
    });
    expect(atFocus).toBeLessThan(sharpMm);
    expect(tenMetersOff).toBeLessThan(sharpMm);
    expect(closeFocusFarSubject).toBeGreaterThan(0.5);
  });

});
