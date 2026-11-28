import { describe, expect, it } from 'vitest';

import {
  APERTURE_PLANE_OFFSET,
  buildConvexLensRays,
  evaluateThinLens,
  rayDisplayPath,
  thinLensImageDistance,
} from './thinLensMath';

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
