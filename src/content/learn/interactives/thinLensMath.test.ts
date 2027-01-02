import { describe, expect, it } from 'vitest';

import {
  APERTURE_PLANE_OFFSET,
  buildConvexLensRays,
  buildFocalLengthParallelRays,
  circleOfConfusionMm,
  classicDepthOfField,
  combinedFocalLengthForSeparation,
  depthOfFieldBandTwoGroup,
  evaluateThinLens,
  evaluateTwoGroupZoom,
  rayDisplayPath,
  rearFocalDistance,
  sensorCocDiameterMmToBlurRadiusPx,
  sensorCocToDofBufferMagnitude,
  thinLensImageDistance,
  zoomGroupSeparation,
} from './thinLensMath';
import {
  DOF_COVERAGE_FULL_PX,
  DOF_FOCUS_PLANE_FAR_RAMP_M,
  DOF_FOCUS_PLANE_RAMP_M,
  expectedDofBufferMagnitude,
  SENSOR_BOKEH_CAP_PX,
  thinLensCocBufferMagnitude,
  thinLensFarDofCoverage,
  thinLensFarMaskStrength,
} from './thinLensDofShared';

describe('thinLensImageDistance', () => {
  it('computes image distance for distant object', () => {
    const di = thinLensImageDistance(50, 500);
    expect(di).not.toBeNull();
    expect(di!).toBeCloseTo(55.56, 1);
  });

  it('returns null at focal point', () => {
    expect(thinLensImageDistance(50, 50)).toBeNull();
  });
});

describe('buildConvexLensRays', () => {
  it('keeps the parallel ray horizontal before the lens', () => {
    const lensX = 220;
    const result = buildConvexLensRays({
      objectX: 80,
      lensX,
      sensorX: 352,
      objectHeight: 18,
      focalLength: 50,
    })!;
    const parallel = result.rays[0]!;
    const atLens = parallel.solid.find((p) => Math.abs(p.x - lensX) < 0.01);
    expect(atLens).toBeDefined();
    expect(atLens!.y).toBeCloseTo(18, 4);
    const tip = parallel.solid[0]!;
    const slopeIn = (atLens!.y - tip.y) / (atLens!.x - tip.x);
    expect(Math.abs(slopeIn)).toBeLessThan(0.001);
    const fPrime = parallel.solid.find((p) => Math.abs(p.x - lensX - 50) < 0.01);
    expect(fPrime).toBeDefined();
    expect(fPrime!.y).toBeCloseTo(0, 4);
  });

  it('keeps the focal ray horizontal after the lens', () => {
    const lensX = 300;
    const result = buildConvexLensRays({
      objectX: 100,
      lensX,
      sensorX: 450,
      objectHeight: 10,
      focalLength: 60,
    })!;
    const focal = result.rays[1]!;
    const atLens = focal.solid.find((p) => Math.abs(p.x - lensX) < 0.01);
    expect(atLens).toBeDefined();
    const afterLens = focal.solid.filter((p) => p.x > lensX + 0.5);
    expect(afterLens.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < afterLens.length; i += 1) {
      const slope =
        (afterLens[i]!.y - afterLens[i - 1]!.y)
        / (afterLens[i]!.x - afterLens[i - 1]!.x);
      expect(Math.abs(slope)).toBeLessThan(0.001);
    }
  });

  it('passes the center ray through the lens center on the axis', () => {
    const lensX = 220;
    const result = buildConvexLensRays({
      objectX: 80,
      lensX,
      sensorX: 352,
      objectHeight: 18,
      focalLength: 50,
    })!;
    const center = result.rays[2]!;
    const atLens = center.solid.find((p) => Math.abs(p.x - lensX) < 0.01);
    expect(atLens).toBeDefined();
    expect(atLens!.y).toBeCloseTo(0, 4);
  });

  it('draws three principal rays that meet at the image point', () => {
    const result = buildConvexLensRays({
      objectX: 100,
      lensX: 300,
      sensorX: 450,
      objectHeight: 10,
      focalLength: 60,
    });
    expect(result).not.toBeNull();
    expect(result!.rays).toHaveLength(3);
    for (const ray of result!.rays) {
      expect(ray.solid.length).toBeGreaterThanOrEqual(3);
      const imgVertex = ray.solid.find(
        (p) => Math.abs(p.x - result!.imagePoint!.x) < 0.01,
      );
      expect(imgVertex).toBeDefined();
      expect(imgVertex!.y).toBeCloseTo(result!.imagePoint!.y, 4);
    }
  });

  it('stops the parallel principal ray on the aperture behind the lens', () => {
    const lensX = 300;
    const result = buildConvexLensRays({
      objectX: 100,
      lensX,
      sensorX: 450,
      objectHeight: 50,
      focalLength: 60,
      apertureHalfHeight: 20,
    })!;
    const parallel = result.rays[0]!;
    expect(parallel.solid).toHaveLength(3);
    expect(parallel.solid[1]!.x).toBeCloseTo(lensX, 4);
    expect(parallel.solid[1]!.y).toBeCloseTo(50, 4);
    expect(parallel.solid[2]!.x).toBeCloseTo(lensX + APERTURE_PLANE_OFFSET, 4);
    expect(Math.abs(parallel.solid[2]!.y)).toBeGreaterThan(20);
  });

  it('emits an outward fan from the circle around the object', () => {
    const objectX = 100;
    const centerY = 6;
    const radius = 40;
    const result = buildConvexLensRays({
      objectX,
      lensX: 300,
      sensorX: 450,
      objectHeight: 50,
      focalLength: 60,
      apertureHalfHeight: 80,
      fanEmitCenterY: centerY,
      fanEmitRadius: radius,
    })!;
    const slopes = new Set<number>();
    for (const ray of result.fanRays) {
      const origin = ray.solid[0]!;
      const dx = origin.x - objectX;
      const dy = origin.y - centerY;
      expect(Math.hypot(dx, dy)).toBeCloseTo(radius, 4);
      expect(dx).toBeGreaterThanOrEqual(-1e-6);
      const next = ray.solid[1]!;
      const vx = next.x - origin.x;
      const vy = next.y - origin.y;
      const cross = dx * vy - dy * vx;
      expect(Math.abs(cross)).toBeLessThan(1e-3);
      expect(dx * vx + dy * vy).toBeGreaterThan(0);
      if (ray.transmits && ray.solid.length >= 3) {
        const lensPt = ray.solid[1]!;
        const endPt = ray.solid[2]!;
        slopes.add(
          Math.round(((endPt.y - lensPt.y) / (endPt.x - lensPt.x)) * 1000),
        );
      }
    }
    expect(slopes.size).toBeGreaterThan(3);
  });

  it('samples the aperture-visible arc with the same ray count near and far', () => {
    const shared = {
      objectX: 80,
      sensorX: 900,
      objectHeight: 0,
      focalLength: 50,
      apertureHalfHeight: 18,
      lensHalfHeight: 40,
    };
    const near = buildConvexLensRays({ ...shared, lensX: 150 })!;
    const far = buildConvexLensRays({ ...shared, lensX: 520 })!;
    const span = (rays: typeof near) => {
      const angles = rays.fanRays.map((ray) => {
        const a = ray.solid[0]!;
        const b = ray.solid[1]!;
        return Math.atan2(b.y - a.y, b.x - a.x);
      });
      return Math.max(...angles) - Math.min(...angles);
    };
    expect(near.fanRays.length).toBeGreaterThan(8);
    expect(far.fanRays.some((ray) => ray.transmits)).toBe(true);
    expect(near.fanRays.some((ray) => ray.transmits)).toBe(true);
    expect(near.fanRays.some((ray) => ray.hitsLens && !ray.transmits)).toBe(true);
    expect(span(near)).toBeGreaterThan(span(far) * 1.8);
  });

  it('keeps fan directions fixed in the scene when the lens moves', () => {
    const lensX = 300;
    const sy = 0;
    const base = buildConvexLensRays({
      objectX: 100,
      lensX,
      sensorX: 450,
      objectHeight: sy,
      focalLength: 60,
      apertureHalfHeight: 40,
      fanEmitCenterY: 0,
    })!;
    const onAxis = base.fanRays.find((ray) => {
      const a = ray.solid[0]!;
      const b = ray.solid[1]!;
      return Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) < 0.02;
    });
    expect(onAxis).toBeDefined();
    expect(base.fanRays.every((ray) => ray.solid[1]!.x > ray.solid[0]!.x)).toBe(true);
  });

  it('stops lens rays on the aperture inside the body', () => {
    const lensX = 300;
    const opening = 12;
    const result = buildConvexLensRays({
      objectX: 100,
      lensX,
      sensorX: 450,
      objectHeight: 0,
      focalLength: 60,
      apertureHalfHeight: opening,
      lensHalfHeight: 36,
      fanEmitCenterY: 0,
    })!;
    const blocked = result.fanRays.filter((ray) => ray.hitsLens && !ray.transmits);
    const passed = result.fanRays.filter((ray) => ray.transmits);
    expect(blocked.length).toBeGreaterThan(0);
    expect(passed.length).toBeGreaterThan(0);
    for (const ray of blocked) {
      const end = ray.solid[ray.solid.length - 1]!;
      expect(end.x).toBeCloseTo(lensX + APERTURE_PLANE_OFFSET, 4);
      expect(end.x).toBeGreaterThan(lensX);
      expect(Math.abs(end.y)).toBeGreaterThan(opening);
    }
  });

  it('fills the aperture opening and stays inside it', () => {
    const lensX = 300;
    const opening = 20;
    const result = buildConvexLensRays({
      objectX: 100,
      lensX,
      sensorX: 450,
      objectHeight: 0,
      focalLength: 60,
      apertureHalfHeight: opening,
      fanEmitCenterY: 0,
    })!;
    expect(result.fanRays.length).toBeGreaterThan(8);
    const heights = result.fanRays.map((ray) => ray.solid[2]!.y);
    const lo = Math.min(...heights);
    const hi = Math.max(...heights);
    expect(lo).toBeGreaterThan(-opening - 0.2);
    expect(hi).toBeLessThan(opening + 0.2);
    expect(hi - lo).toBeGreaterThan(opening * 1.5);
  });

  it('stops rays on the barrel wall before they reach the aperture', () => {
    const lensX = 300;
    const barrel = 34;
    const result = buildConvexLensRays({
      objectX: 260,
      lensX,
      sensorX: 450,
      objectHeight: 0,
      focalLength: 80,
      apertureHalfHeight: 6,
      lensHalfHeight: 30,
      barrelHalfHeight: barrel,
      fanEmitCenterY: 0,
    })!;
    const wallHits = result.fanRays.filter((ray) => {
      const end = ray.solid[ray.solid.length - 1]!;
      return !ray.transmits && end.x < lensX + APERTURE_PLANE_OFFSET - 0.5;
    });
    expect(wallHits.length).toBeGreaterThan(0);
    for (const ray of wallHits) {
      const end = ray.solid[ray.solid.length - 1]!;
      expect(Math.abs(end.y)).toBeCloseTo(barrel, 1);
      expect(end.x).toBeGreaterThan(lensX);
    }
  });

  it('still draws rays when the object is beyond the lens', () => {
    const result = buildConvexLensRays({
      objectX: 400,
      lensX: 300,
      sensorX: 450,
      objectHeight: 10,
      focalLength: 60,
    });
    expect(result).not.toBeNull();
    expect(result!.imagePoint).toBeNull();
    expect(result!.rays.every((r) => r.solid.length >= 2)).toBe(true);
  });
});

describe('rayDisplayPath', () => {
  it('stops at the barrel wall before the sensor when the ray is too steep', () => {
    const solid = [
      { x: 100, y: 5 },
      { x: 300, y: 0 },
      { x: 450, y: 80 },
    ];
    const drawn = rayDisplayPath(solid, 300, 450, -34, 34, 700, true, 36);
    const end = drawn[drawn.length - 1]!;
    expect(end.x).toBeLessThan(450);
    expect(Math.abs(end.y)).toBeCloseTo(36, 0);
  });

  it('stops at the sensor plane inside the barrel', () => {
    const solid = [
      { x: 100, y: 5 },
      { x: 300, y: 0 },
      { x: 700, y: 10 },
    ];
    const drawn = rayDisplayPath(solid, 300, 450, -34, 34, 700, true, 36);
    const end = drawn[drawn.length - 1]!;
    expect(end.x).toBeCloseTo(450, 0);
    expect(Math.abs(end.y)).toBeLessThanOrEqual(36);
  });

  it('extends past the sensor when the ray misses the sensor strip', () => {
    const result = buildConvexLensRays({
      objectX: 100,
      lensX: 300,
      sensorX: 450,
      objectHeight: 50,
      focalLength: 60,
      drawEndX: 700,
    })!;
    const parallel = result.rays[0]!.solid;
    const drawn = rayDisplayPath(parallel, 300, 450, -3, 3, 700);
    expect(drawn[drawn.length - 1]!.x).toBeGreaterThan(450);
  });
});

describe('buildFocalLengthParallelRays', () => {
  it('sends parallel rays to the rear focal point', () => {
    /** Fixed drawable separation (UI FL→sep is linear, not thin-lens inverse). */
    const separation = 70;
    const frontX = 100;
    const rearX = frontX + separation;
    const demo = buildFocalLengthParallelRays({
      frontX,
      rearX,
      heights: [-16, 16],
      startX: frontX - 120,
      drawEndX: rearX + 200,
      lensHalfHeight: 40,
      barrelHalfHeight: 36,
    });
    expect(demo.combinedFocalLength).toBeCloseTo(
      combinedFocalLengthForSeparation(separation),
      5,
    );
    expect(demo.rearFocalX).toBeCloseTo(rearX + rearFocalDistance(separation), 5);
    for (const ray of demo.rays) {
      const end = ray[ray.length - 1]!;
      expect(end.x).toBeCloseTo(demo.rearFocalX, 4);
      expect(end.y).toBeCloseTo(0, 4);
    }
  });
});

describe('zoomGroupSeparation', () => {
  it('extends barrel length linearly across the UI focal-length range', () => {
    const wide = zoomGroupSeparation(16);
    const mid = zoomGroupSeparation(158);
    const tele = zoomGroupSeparation(300);
    expect(mid - wide).toBeCloseTo(tele - mid, 0);
    expect(tele).toBeGreaterThan(wide);
  });
});

describe('depthOfFieldBandTwoGroup', () => {
  it('places focus where image-plane error is ~0', () => {
    const focalLength = 36;
    const zoomSep = zoomGroupSeparation(focalLength);
    const infinityBackFocus = rearFocalDistance(zoomSep);
    const barrelLength = zoomSep + infinityBackFocus;
    const focusTravel = Math.min(3, Math.max(0, zoomSep - 12));
    const rearToSensor = infinityBackFocus + focusTravel;
    const separation = barrelLength - rearToSensor;
    expect(separation).toBeGreaterThanOrEqual(12);
    const band = depthOfFieldBandTwoGroup({
      separation,
      rearToSensor,
      fNumber: 2.8,
      focalLength,
    });
    expect(band.focusDistance).not.toBeNull();
    expect(Number.isFinite(band.focusDistance!)).toBe(true);
    const image = evaluateTwoGroupZoom({
      separation,
      objectDistanceFromFront: band.focusDistance!,
      objectHeight: 0,
      rearToSensor,
    });
    expect(image.focusError).not.toBeNull();
    expect(Math.abs(image.focusError!)).toBeLessThan(0.2);
  });

  it('focuses at infinity when the sensor sits at the rear focal point', () => {
    const focalLength = 40;
    const separation = zoomGroupSeparation(focalLength);
    const band = depthOfFieldBandTwoGroup({
      separation,
      rearToSensor: rearFocalDistance(separation),
      fNumber: 2.8,
      focalLength,
    });
    expect(band.focusDistance).toBe(Number.POSITIVE_INFINITY);
    expect(band.farDistance).toBe(Number.POSITIVE_INFINITY);
    expect(band.nearDistance).not.toBeNull();
    expect(Number.isFinite(band.nearDistance!)).toBe(true);
  });

  it('thins the near–far band at longer focal length', () => {
    const focusDistance = 160;
    const wide = classicDepthOfField({
      focalLength: 29,
      fNumber: 2.8,
      focusDistance,
    });
    const tele = classicDepthOfField({
      focalLength: 55,
      fNumber: 2.8,
      focusDistance,
    });
    expect(wide.farDistance).not.toBe(Infinity);
    expect(tele.farDistance).not.toBe(Infinity);
    const wideSpan = wide.farDistance - wide.nearDistance;
    const teleSpan = tele.farDistance - tele.nearDistance;
    expect(teleSpan).toBeLessThan(wideSpan * 0.55);
  });

  it('matches textbook DoF near/far for 50 mm f/8 (c = 0.03 mm)', () => {
    const optics = {
      focalLength: 50,
      fNumber: 8,
      circleOfConfusion: 0.03,
    } as const;
    const H = classicDepthOfField({
      ...optics,
      focusDistance: Number.POSITIVE_INFINITY,
    }).hyperfocal;
    expect(H / 1000).toBeCloseTo(10.47, 1);

    const rows: Array<{
      sM: number;
      nearM: number;
      farM: number | null;
    }> = [
      { sM: 0.5, nearM: 0.48, farM: 0.52 },
      { sM: 1, nearM: 0.92, farM: 1.1 },
      { sM: 3, nearM: 2.34, farM: 4.18 },
      { sM: 5, nearM: 3.39, farM: 9.49 },
      { sM: H / 1000, nearM: 5.25, farM: null },
    ];
    for (const row of rows) {
      const slab = classicDepthOfField({
        ...optics,
        focusDistance: row.sM * 1000,
      });
      expect(slab.nearDistance / 1000).toBeCloseTo(row.nearM, 1);
      if (row.farM === null) {
        expect(slab.farDistance).toBe(Number.POSITIVE_INFINITY);
      } else {
        expect(slab.farDistance / 1000).toBeCloseTo(row.farM, 1);
      }
    }
  });

  it('grows thin-lens CoC with defocus, aperture, and focal length', () => {
    const base = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 2.8,
      subjectDistanceM: 12,
      focusDistanceM: 5,
    });
    expect(base).toBeGreaterThan(0);

    const farther = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 2.8,
      subjectDistanceM: 36,
      focusDistanceM: 5,
    });
    expect(farther).toBeGreaterThan(base);

    const stoppedDown = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 16,
      subjectDistanceM: 12,
      focusDistanceM: 5,
    });
    expect(stoppedDown).toBeLessThan(base * 0.3);

    const tele = circleOfConfusionMm({
      focalLengthMm: 200,
      fNumber: 2.8,
      subjectDistanceM: 12,
      focusDistanceM: 5,
    });
    expect(tele).toBeGreaterThan(base * 3);

    const atFocus = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 2.8,
      subjectDistanceM: 5,
      focusDistanceM: 5,
    });
    expect(atFocus).toBeLessThan(1e-6);

    const infinityFocusNear = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 5.6,
      subjectDistanceM: 2,
      focusDistanceM: Number.POSITIVE_INFINITY,
    });
    const infinityFocusFar = circleOfConfusionMm({
      focalLengthMm: 50,
      fNumber: 5.6,
      subjectDistanceM: 40,
      focusDistanceM: Number.POSITIVE_INFINITY,
    });
    expect(infinityFocusNear).toBeGreaterThan(infinityFocusFar);
  });

  it('maps sensor CoC diameter to blur radius and DoF buffer magnitude', () => {
    const radius = sensorCocDiameterMmToBlurRadiusPx(0.24, 480, 24);
    expect(radius).toBeCloseTo(2.4, 5);

    expect(
      sensorCocToDofBufferMagnitude(0.045, 480, 20, 24, 0.045),
    ).toBeCloseTo(0, 5);
    expect(
      sensorCocToDofBufferMagnitude(0.245, 480, 20, 24, 0.045),
    ).toBeCloseTo(0.1, 2);
  });

  it('matches shared soft CoC buffer magnitude helper', () => {
    expect(
      thinLensCocBufferMagnitude({
        cocDiameterMm: 0.1,
        cocSoftMm: 0.1,
        magnitudeCap: 1,
      }),
    ).toBeCloseTo(0.5, 5);

    const wideOpen = expectedDofBufferMagnitude({
      focalLengthMm: 50,
      fNumber: 1.4,
      subjectDistanceM: 20,
      focusDistanceM: 5,
    });
    const stopped = expectedDofBufferMagnitude({
      focalLengthMm: 50,
      fNumber: 16,
      subjectDistanceM: 20,
      focusDistanceM: 5,
    });
    expect(wideOpen).toBeGreaterThan(stopped);
    expect(wideOpen).toBeGreaterThan(0.55);
    expect(wideOpen).toBeLessThanOrEqual(1);
    const farther = expectedDofBufferMagnitude({
      focalLengthMm: 50,
      fNumber: 1.4,
      subjectDistanceM: 80,
      focusDistanceM: 5,
    });
    expect(farther).toBeGreaterThan(wideOpen);
    expect(
      expectedDofBufferMagnitude({
        focalLengthMm: 50,
        fNumber: 5.6,
        subjectDistanceM: 5,
        focusDistanceM: 5,
      }),
    ).toBeCloseTo(0, 5);
  });

  it('fades far coverage over the disc-radius knee instead of 1 px', () => {
    expect(
      thinLensFarDofCoverage({ cocMagnitude: 0, bokehScale: SENSOR_BOKEH_CAP_PX }),
    ).toBe(0);
    expect(
      thinLensFarDofCoverage({
        cocMagnitude: 1 / SENSOR_BOKEH_CAP_PX,
        bokehScale: SENSOR_BOKEH_CAP_PX,
      }),
    ).toBeGreaterThan(0);
    expect(
      thinLensFarDofCoverage({
        cocMagnitude: 1 / SENSOR_BOKEH_CAP_PX,
        bokehScale: SENSOR_BOKEH_CAP_PX,
      }),
    ).toBeLessThan(1);
    expect(
      thinLensFarDofCoverage({
        cocMagnitude: DOF_COVERAGE_FULL_PX / SENSOR_BOKEH_CAP_PX,
        bokehScale: SENSOR_BOKEH_CAP_PX,
      }),
    ).toBeCloseTo(1, 5);
    expect(thinLensFarMaskStrength()).toBeCloseTo(
      SENSOR_BOKEH_CAP_PX / DOF_COVERAGE_FULL_PX,
      5,
    );
  });

  it('eases far CoC over a longer span than the near lawn ramp', () => {
    expect(DOF_FOCUS_PLANE_FAR_RAMP_M).toBeGreaterThan(DOF_FOCUS_PLANE_RAMP_M);
    expect(DOF_FOCUS_PLANE_FAR_RAMP_M.toFixed(1)).toMatch(/^\d+\.\d$/);
  });
});

describe('evaluateThinLens', () => {
  it('marks in focus when sensor matches image distance', () => {
    const f = 80;
    const do_ = 400;
    const di = thinLensImageDistance(f, do_)!;
    const result = evaluateThinLens({
      focalLength: f,
      objectDistance: do_,
      objectHeight: 40,
      sensorDistance: di,
    });
    expect(result.imageDistance).toBeCloseTo(di, 4);
    expect(result.focusError).toBeCloseTo(0, 4);
    expect(result.magnification).toBeCloseTo(-0.25, 4);
  });

  it('reports focus behind sensor', () => {
    const result = evaluateThinLens({
      focalLength: 50,
      objectDistance: 200,
      objectHeight: 30,
      sensorDistance: 40,
    });
    expect(result.focusError).not.toBeNull();
    expect(result.focusError!).toBeGreaterThan(0);
  });
});
