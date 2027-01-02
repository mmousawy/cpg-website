/** Thin converging lens in arbitrary scene units (object left, sensor right). */

export type ThinLensScene = {
  /** Focal length (same units as distances). */
  focalLength: number;
  /** Object distance from lens (must be > 0, typically > focalLength for real image). */
  objectDistance: number;
  /** Object height above axis (signed; + = up). */
  objectHeight: number;
  /** Fixed sensor distance from lens (image side). */
  sensorDistance: number;
};

export type ThinLensResult = {
  imageDistance: number | null;
  imageHeight: number | null;
  magnification: number | null;
  focusError: number | null;
  /** Average height where chief rays strike the sensor plane. */
  sensorHitHeight: number | null;
};

const EPS = 1e-9;

/** Real-image side of the focal point — closer needs more extension (telephoto MF limit). */
export function minimumObjectDistance(focalLength: number): number {
  return focalLength * 1.05;
}

export function thinLensImageDistance(focalLength: number, objectDistance: number): number | null {
  if (focalLength <= 0 || objectDistance <= 0) {
    return null;
  }
  if (Math.abs(objectDistance - focalLength) < EPS) {
    return null;
  }
  const invDi = 1 / focalLength - 1 / objectDistance;
  if (Math.abs(invDi) < EPS) {
    return null;
  }
  return 1 / invDi;
}

export type LensPoint = { x: number; y: number };

export type PrincipalRayId = 'parallel' | 'focal' | 'center';

export type PrincipalRayPath = {
  id: PrincipalRayId;
  /** Solid segments in math coords (y up). */
  solid: LensPoint[];
  /** Dashed extension (virtual image branch). */
  dashed: LensPoint[];
};

/** Iris plane distance behind the lens, toward the sensor. */
export const APERTURE_PLANE_OFFSET = 16;

export type FanRayPath = {
  solid: LensPoint[];
  dashed: LensPoint[];
  /** Ray meets the lens glass. */
  hitsLens: boolean;
  /** Ray clears the iris opening and continues toward the sensor. */
  transmits: boolean;
};

export type ConvexLensRays = {
  rays: PrincipalRayPath[];
  /** Paraxial bundle from the object tip; blocked outside aperture. */
  fanRays: FanRayPath[];
  imagePoint: LensPoint | null;
  virtual: boolean;
};

/** Base count across the iris-clear arc. Extra rays fill the glass when stopped down. */
const FAN_VISIBLE_RAYS = 11;
const FAN_RAY_CAP = 22;
/** Two-group fan: fewer rays far away, denser when the lens subtends a wider angle. */
const TWO_GROUP_FAN_RAYS_MIN = 8;
const TWO_GROUP_FAN_RAYS_MAX = 16;
const TWO_GROUP_FAN_RAYS_REF_SPAN = 0.24;

/** tan(φ) interval for rays from `centerY` that cross `x = centerX + distance` within ±halfHeight. */
function tanIntervalAtPlane(
  centerY: number,
  distance: number,
  halfHeight: number,
): { min: number; max: number } | null {
  if (distance <= EPS || !(halfHeight > 0)) return null;
  let tanMin = (-halfHeight - centerY) / distance;
  let tanMax = (halfHeight - centerY) / distance;
  if (tanMin > tanMax) {
    const swap = tanMin;
    tanMin = tanMax;
    tanMax = swap;
  }
  if (!(tanMax > tanMin + 1e-6)) return null;
  return { min: tanMin, max: tanMax };
}

/**
 * Forward angles whose radial rays clear the iris after thin-lens refraction.
 * Height at the aperture is linear in tan(φ):
 * y = cy·(1 − d/f) + tan(φ)·(D·(1 − d/f) + d).
 */
function visibleEmitAngles(
  centerX: number,
  centerY: number,
  lensX: number,
  focalLength: number,
  apertureHalfHeight: number,
  lensHalfHeight: number,
  apertureOffset: number,
): { min: number; max: number } | null {
  const distanceToLens = lensX - centerX;
  if (distanceToLens <= EPS || focalLength <= EPS) return null;
  const offset = Math.max(apertureOffset, 0);
  const focusScale = 1 - offset / focalLength;
  const tanScale = distanceToLens * focusScale + offset;
  if (Math.abs(tanScale) < EPS) return null;

  const yBias = centerY * focusScale;
  let tanMin = (-apertureHalfHeight - yBias) / tanScale;
  let tanMax = (apertureHalfHeight - yBias) / tanScale;
  if (tanMin > tanMax) {
    const swap = tanMin;
    tanMin = tanMax;
    tanMax = swap;
  }

  const lensHit = Number.isFinite(lensHalfHeight)
    ? tanIntervalAtPlane(centerY, distanceToLens, lensHalfHeight)
    : null;
  if (lensHit) {
    tanMin = Math.max(tanMin, lensHit.min);
    tanMax = Math.min(tanMax, lensHit.max);
  }

  if (!(tanMax > tanMin + 1e-6)) return null;
  return { min: Math.atan(tanMin), max: Math.atan(tanMax) };
}

/** Angles that strike the glass, including rays the iris will stop. */
function lensStrikeAngles(
  centerX: number,
  centerY: number,
  lensX: number,
  lensHalfHeight: number,
): { min: number; max: number } | null {
  if (!Number.isFinite(lensHalfHeight)) return null;
  const hit = tanIntervalAtPlane(centerY, lensX - centerX, lensHalfHeight);
  if (!hit) return null;
  return { min: Math.atan(hit.min), max: Math.atan(hit.max) };
}

function yOnLine(x: number, x1: number, y1: number, x2: number, y2: number): number {
  if (Math.abs(x2 - x1) < EPS) return y1;
  const t = (x - x1) / (x2 - x1);
  return y1 + t * (y2 - y1);
}

/**
 * Point where the outgoing ray meets an iris blade, or null if it clears the gap.
 * `outgoing` is any later point on the refracted ray.
 */
function apertureStop(
  lensPt: LensPoint,
  outgoing: LensPoint,
  apertureOffset: number,
  apertureHalfHeight: number,
): LensPoint | null {
  const apertureX = lensPt.x + Math.max(apertureOffset, 0);
  if (outgoing.x <= lensPt.x + EPS) {
    return Math.abs(lensPt.y) > apertureHalfHeight + EPS ? lensPt : null;
  }
  const y = yOnLine(apertureX, lensPt.x, lensPt.y, outgoing.x, outgoing.y);
  if (Math.abs(y) <= apertureHalfHeight + EPS) return null;
  return { x: apertureX, y };
}

export function extendLineToX(points: LensPoint[], targetX: number): LensPoint[] {
  if (points.length < 2) return points;
  const a = points[points.length - 2];
  const b = points[points.length - 1];
  if (Math.abs(b.x - targetX) < EPS) return points;
  if (targetX <= b.x) return points;
  return [...points, { x: targetX, y: yOnLine(targetX, a.x, a.y, b.x, b.y) }];
}

/** Height on ray at x, using only segments on the image side of the lens (x ≥ lensX). */
export function yOnRayAtX(points: LensPoint[], x: number, lensX: number): number | null {
  if (x < lensX - EPS) return null;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const maxX = Math.max(a.x, b.x);
    if (maxX < lensX - EPS) continue;
    const minX = Math.min(a.x, b.x);
    if (x < minX - EPS || x > maxX + EPS) continue;
    return yOnLine(x, a.x, a.y, b.x, b.y);
  }
  return null;
}

function pathRefractsAtLens(points: LensPoint[], lensX: number): boolean {
  return points.some((p) => Math.abs(p.x - lensX) <= 0.5);
}

/** Stop a refracted ray at barrel walls or the sensor plane (inside the barrel volume). */
function clipRayInBarrel(
  points: LensPoint[],
  lensX: number,
  sensorX: number,
  barrelHalfHeight: number,
): LensPoint[] {
  let lensIdx = -1;
  for (let i = 0; i < points.length; i += 1) {
    if (Math.abs(points[i]!.x - lensX) <= 0.5) {
      lensIdx = i;
      break;
    }
  }
  if (lensIdx < 0) return points;

  const from = points[lensIdx]!;
  const end = points[points.length - 1]!;
  const dx = end.x - from.x;
  const dy = end.y - from.y;
  const hits: { t: number; x: number; y: number }[] = [];

  const consider = (t: number, x: number, y: number) => {
    if (t <= EPS) return;
    if (x < lensX - EPS || x > sensorX + EPS) return;
    if (Math.abs(y) > barrelHalfHeight + EPS) return;
    hits.push({ t, x, y });
  };

  if (dx > EPS) {
    const tSensor = (sensorX - from.x) / dx;
    consider(tSensor, sensorX, from.y + dy * tSensor);
  }

  if (Math.abs(dy) > EPS) {
    for (const wallY of [barrelHalfHeight, -barrelHalfHeight]) {
      const t = (wallY - from.y) / dy;
      consider(t, from.x + dx * t, wallY);
    }
  }

  if (hits.length === 0) return points.slice(0, lensIdx + 1);

  hits.sort((a, b) => a.t - b.t);
  const hit = hits[0]!;
  return [...points.slice(0, lensIdx + 1), { x: hit.x, y: hit.y }];
}

/** Truncate or extend the outgoing ray; arrow at sensor hit or at far end if the ray misses. */
export function rayDisplayPath(
  solid: LensPoint[],
  lensX: number,
  sensorX: number,
  sensorYMin: number,
  sensorYMax: number,
  drawEndX: number,
  truncateAtSensor = true,
  barrelHalfHeight?: number,
): LensPoint[] {
  if (solid.length < 2) return solid;
  const extended = extendLineToX(
    solid,
    Math.max(drawEndX, sensorX + 1),
  );
  if (sensorX <= lensX + EPS) return extended;
  if (!pathRefractsAtLens(extended, lensX)) {
    return extended;
  }

  if (barrelHalfHeight !== undefined && barrelHalfHeight > 0) {
    return clipRayInBarrel(extended, lensX, sensorX, barrelHalfHeight);
  }

  if (!truncateAtSensor) return extended;

  const yAtSensor = yOnRayAtX(extended, sensorX, lensX);
  if (yAtSensor === null) return extended;

  const hitsSensor =
    yAtSensor >= sensorYMin - EPS && yAtSensor <= sensorYMax + EPS;

  if (hitsSensor) {
    return truncatePathAtX(extended, sensorX, yAtSensor);
  }
  return extended;
}

function truncatePathAtX(points: LensPoint[], x: number, y: number): LensPoint[] {
  const at = { x, y };
  const out: LensPoint[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    out.push(p);
    if (i < points.length - 1) {
      const n = points[i + 1];
      const minX = Math.min(p.x, n.x);
      const maxX = Math.max(p.x, n.x);
      if (x > minX + EPS && x < maxX - EPS) {
        out.push(at);
        return out;
      }
    }
    if (p.x > x - EPS) return out;
  }
  if (out[out.length - 1].x < x - EPS) {
    out.push(at);
  }
  return out;
}

/**
 * Classic convex principal rays (HyperPhysics / textbook):
 * parallel → horizontal to lens, then through F′;
 * focal → through F, then horizontal after the lens;
 * center → straight through the lens vertex on the axis.
 */
function buildPrincipalRayPath(
  id: PrincipalRayId,
  objectX: number,
  sy: number,
  lensX: number,
  focalLength: number,
  imgPoint: LensPoint | null,
  drawEndX: number,
  virtual: boolean,
  apertureHalfHeight: number,
  lensHalfHeight: number,
  apertureOffset: number,
): PrincipalRayPath {
  const obj = { x: objectX, y: sy };
  const fLeftX = lensX - focalLength;
  const fPrimeX = lensX + focalLength;
  const solid: LensPoint[] = [];
  const dashed: LensPoint[] = [];

  const missSegment = (endX: number, endY: number) => {
    solid.push(obj, { x: endX, y: endY });
  };

  const blockedByAperture = (lensPt: LensPoint, outgoing: LensPoint) => {
    if (Math.abs(lensPt.y) > lensHalfHeight + EPS) return lensPt;
    return apertureStop(lensPt, outgoing, apertureOffset, apertureHalfHeight);
  };

  switch (id) {
    case 'parallel': {
      if (objectX >= lensX - EPS) {
        missSegment(drawEndX, sy);
        break;
      }
      const lensPt = { x: lensX, y: sy };
      solid.push(obj, lensPt);
      const fPrime = { x: fPrimeX, y: 0 };
      const blocked = blockedByAperture(lensPt, fPrime);
      if (blocked) {
        if (blocked.x > lensPt.x + EPS) solid.push(blocked);
        break;
      }
      if (virtual && imgPoint) {
        solid.push(...extendLineToX([lensPt, fPrime], drawEndX));
        dashed.push(lensPt, imgPoint, { x: objectX, y: sy });
        break;
      }
      if (imgPoint === null) {
        solid.push(...extendLineToX([lensPt, fPrime], drawEndX));
        break;
      }
      solid.push(...extendLineToX([lensPt, fPrime, imgPoint], drawEndX));
      break;
    }
    case 'focal': {
      if (objectX >= lensX - EPS) {
        missSegment(drawEndX, yOnLine(drawEndX, objectX, sy, fLeftX, 0));
        break;
      }
      const lensY = yOnLine(lensX, objectX, sy, fLeftX, 0);
      const lensPt = { x: lensX, y: lensY };
      solid.push(obj, lensPt);
      const blocked = blockedByAperture(lensPt, { x: drawEndX, y: lensY });
      if (blocked) {
        if (blocked.x > lensPt.x + EPS) solid.push(blocked);
        break;
      }
      if (virtual && imgPoint) {
        solid.push(...extendLineToX([lensPt, { x: drawEndX, y: lensY }], drawEndX));
        dashed.push(lensPt, imgPoint, { x: objectX, y: sy });
        break;
      }
      if (imgPoint === null) {
        solid.push(...extendLineToX([lensPt, { x: drawEndX, y: lensY }], drawEndX));
        break;
      }
      solid.push(
        ...extendLineToX(
          [lensPt, { x: imgPoint.x, y: lensY }],
          drawEndX,
        ),
      );
      break;
    }
    case 'center': {
      if (objectX >= lensX - EPS) {
        missSegment(drawEndX, yOnLine(drawEndX, objectX, sy, lensX, 0));
        break;
      }
      const lensPt = { x: lensX, y: 0 };
      solid.push(obj, lensPt);
      const blocked = blockedByAperture(lensPt, { x: lensX + 1, y: 0 });
      if (blocked) {
        if (blocked.x > lensPt.x + EPS) solid.push(blocked);
        break;
      }
      if (virtual && imgPoint) {
        const slope = (sy - imgPoint.y) / (objectX - imgPoint.x);
        solid.push({ x: drawEndX, y: lensPt.y + slope * (drawEndX - lensPt.x) });
        dashed.push(lensPt, imgPoint, { x: objectX, y: sy });
        break;
      }
      if (imgPoint === null) {
        solid.push(...extendLineToX([lensPt], drawEndX));
        break;
      }
      solid.push(...extendLineToX([lensPt, imgPoint], drawEndX));
      break;
    }
    default:
      break;
  }

  return { id, solid, dashed };
}

/**
 * Radial rays on the arc that strikes the glass. Rays that miss the iris
 * still enter the barrel and stop on the blades.
 */
function buildObjectFanRays(
  objectX: number,
  emitCenterY: number,
  emitRadius: number,
  lensX: number,
  focalLength: number,
  apertureHalfHeight: number,
  lensHalfHeight: number,
  apertureOffset: number,
  barrelHalfHeight: number,
  drawEndX: number,
): FanRayPath[] {
  const apertureSpan = visibleEmitAngles(
    objectX,
    emitCenterY,
    lensX,
    focalLength,
    apertureHalfHeight,
    lensHalfHeight,
    apertureOffset,
  );
  const lensSpan = lensStrikeAngles(objectX, emitCenterY, lensX, lensHalfHeight);
  const span = lensSpan ?? apertureSpan;
  if (span === null) return [];

  const apertureWidth = apertureSpan ? apertureSpan.max - apertureSpan.min : 0;
  const spanWidth = span.max - span.min;
  const clearFraction = spanWidth > EPS ? apertureWidth / spanWidth : 1;
  const count = Math.min(
    FAN_RAY_CAP,
    Math.max(FAN_VISIBLE_RAYS, Math.round(FAN_VISIBLE_RAYS / Math.max(clearFraction, 0.2))),
  );

  const rays: FanRayPath[] = [];
  const rimEmit = emitRadius > EPS;
  const inset = spanWidth * 0.004;

  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const angle = span.min + inset + t * (spanWidth - 2 * inset);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const obj: LensPoint = rimEmit
      ? {
        x: objectX + emitRadius * dirX,
        y: emitCenterY + emitRadius * dirY,
      }
      : { x: objectX, y: emitCenterY };
    const solid: LensPoint[] = [obj];
    const dashed: LensPoint[] = [];

    if (!(obj.x < lensX - EPS && dirX > EPS)) continue;

    const tHit = (lensX - obj.x) / dirX;
    const lensY = obj.y + dirY * tHit;
    const lensPt = { x: lensX, y: lensY };
    if (Math.abs(lensY) > lensHalfHeight + EPS) continue;

    const slopeOut = dirY / dirX - lensY / focalLength;
    const travel = Math.max(apertureOffset, 0);
    let stopT = travel;
    if (
      barrelHalfHeight > 0
      && Math.abs(slopeOut) > EPS
      && Math.abs(lensY) < barrelHalfHeight - EPS
    ) {
      const wallY = Math.sign(slopeOut) * barrelHalfHeight;
      const tWall = (wallY - lensY) / slopeOut;
      if (tWall > EPS && tWall < stopT) stopT = tWall;
    }
    const reachedAperture = stopT >= travel - EPS;
    const stopX = lensX + stopT;
    const stopY = lensY + slopeOut * stopT;
    const clears = reachedAperture && Math.abs(stopY) <= apertureHalfHeight + EPS;

    if (!clears) {
      solid.push(lensPt, { x: stopX, y: stopY });
      rays.push({ solid, dashed, transmits: false, hitsLens: true });
      continue;
    }

    solid.push(lensPt, { x: lensX + travel, y: stopY }, {
      x: drawEndX,
      y: stopY + slopeOut * (drawEndX - (lensX + travel)),
    });
    rays.push({ solid, dashed, transmits: true, hitsLens: true });
  }

  return rays;
}

export function buildConvexLensRays(params: {
  objectX: number;
  lensX: number;
  sensorX: number;
  objectHeight: number;
  focalLength: number;
  apertureHalfHeight?: number;
  /** Glass half-height. Rays outside this miss the lens. */
  lensHalfHeight?: number;
  /** Iris distance behind the lens. Defaults to `APERTURE_PLANE_OFFSET`. */
  apertureOffset?: number;
  /** Barrel interior half-height. Rays that leave it stop on the wall before the iris. */
  barrelHalfHeight?: number;
  drawEndX?: number;
  includePrincipalRays?: boolean;
  /** Circle center for fan origins (height above the optical axis). */
  fanEmitCenterY?: number;
  /** Circle radius. Origins sit on the lens-facing semicircle and leave radially. */
  fanEmitRadius?: number;
}): ConvexLensRays | null {
  const { objectX, lensX, objectHeight: h, focalLength: f } = params;
  const apertureHalfHeight = params.apertureHalfHeight ?? 32;
  const lensHalfHeight = params.lensHalfHeight ?? Number.POSITIVE_INFINITY;
  const apertureOffset = params.apertureOffset ?? APERTURE_PLANE_OFFSET;
  const barrelHalfHeight = params.barrelHalfHeight ?? 0;
  if (f <= 0) {
    return null;
  }

  const { sensorX } = params;
  const drawEndX = Math.max(params.drawEndX ?? sensorX, sensorX, lensX + f * 2);

  const rayIds: PrincipalRayPath['id'][] = ['parallel', 'focal', 'center'];
  const includePrincipalRays = params.includePrincipalRays !== false;

  if (objectX >= lensX - EPS) {
    const rays: PrincipalRayPath[] = includePrincipalRays
      ? rayIds.map((id) => ({
        id,
        solid: [
          { x: objectX, y: h },
          { x: drawEndX, y: h },
        ],
        dashed: [],
      }))
      : [];
    return {
      rays,
      fanRays: [],
      imagePoint: null,
      virtual: false,
    };
  }

  const objectDistance = lensX - objectX;
  const di = thinLensImageDistance(f, objectDistance);
  const virtual = di !== null && di < 0;
  const m = di !== null ? -di / objectDistance : 0;
  const imgX = di !== null ? lensX + di : lensX + f;
  const imgPoint = di !== null ? { x: imgX, y: m * h } : null;

  const rays: PrincipalRayPath[] = includePrincipalRays
    ? rayIds.map((id) =>
      buildPrincipalRayPath(
        id,
        objectX,
        h,
        lensX,
        f,
        imgPoint,
        drawEndX,
        virtual,
        apertureHalfHeight,
        lensHalfHeight,
        apertureOffset,
      ),
    )
    : [];

  const fanEmitCenterY = params.fanEmitCenterY ?? h;
  const fanEmitRadius = params.fanEmitRadius ?? 0;

  const fanRays = buildObjectFanRays(
    objectX,
    fanEmitCenterY,
    fanEmitRadius,
    lensX,
    f,
    apertureHalfHeight,
    lensHalfHeight,
    apertureOffset,
    barrelHalfHeight,
    drawEndX,
  );

  return {
    rays,
    fanRays,
    imagePoint: imgPoint,
    virtual,
  };
}

/** y on the chief (center) principal ray at the sensor plane. */
export function chiefRayHeightAtSensor(
  focalLength: number,
  objectDistance: number,
  objectHeight: number,
  sensorDistance: number,
): number | null {
  const frontLensX = 0;
  const objX = frontLensX - objectDistance;
  const di = thinLensImageDistance(focalLength, objectDistance);
  if (di === null || di < 0) {
    return null;
  }
  const imgY = (-di / objectDistance) * objectHeight;
  const imgX = frontLensX + di;
  const sensorX = frontLensX + sensorDistance;
  const lensY = 0;
  const slope = (imgY - lensY) / (imgX - frontLensX);
  return lensY + slope * (sensorX - frontLensX);
}

export function evaluateThinLens(scene: ThinLensScene): ThinLensResult {
  const { focalLength, objectDistance, objectHeight, sensorDistance } = scene;
  const imageDistance = thinLensImageDistance(focalLength, objectDistance);

  if (imageDistance === null) {
    return {
      imageDistance: null,
      imageHeight: null,
      magnification: null,
      focusError: null,
      sensorHitHeight: null,
    };
  }

  const magnification = -imageDistance / objectDistance;
  const imageHeight = magnification * objectHeight;
  const focusError = imageDistance - sensorDistance;

  const sensorHitHeight = chiefRayHeightAtSensor(
    focalLength,
    objectDistance,
    objectHeight,
    sensorDistance,
  );

  return {
    imageDistance,
    imageHeight,
    magnification,
    focusError,
    sensorHitHeight,
  };
}

export function objectDistanceLabel(doUnits: number): string {
  if (doUnits < 120) return 'Close';
  if (doUnits < 280) return 'Portrait';
  if (doUnits < 500) return 'Across the room';
  return 'Far';
}

/** Reference FL for DOF scaling — longer than this thins the sharp plane. */
const DOF_FOCAL_LENGTH_REF = 28;
/** Maps image-plane focus error → sensor-preview blur stdDeviation. */
const DEFOCUS_BLUR_GAIN = 0.85;

function defocusApertureScale(fNumber: number): number {
  return 5.6 / Math.max(fNumber, 1.2);
}

function defocusFocalLengthScale(focalLength: number): number {
  return Math.max(focalLength, 1) / DOF_FOCAL_LENGTH_REF;
}

export function focusState(
  focusError: number | null,
  focalLength: number,
): 'at-focal' | 'in-focus' | 'in-front' | 'behind' | 'unknown' {
  if (focusError === null) return 'at-focal';
  /** Shrinks with FL so telephoto “in focus” matches the thinner slab. */
  const tolerance = Math.max(0.1, 6 / Math.max(focalLength, 1));
  if (Math.abs(focusError) <= tolerance) return 'in-focus';
  return focusError > 0 ? 'behind' : 'in-front';
}

/**
 * Sensor-preview blur (SVG feGaussianBlur stdDeviation) from how far the
 * image plane sits from the sensor. Wider apertures (smaller f-number) and
 * longer focal lengths enlarge the circle of confusion for the same focus
 * error — a thinner focal plane at telephoto.
 */
export function sensorDefocusBlurStd(params: {
  focusError: number | null;
  fNumber: number;
  focalLength: number;
}): number {
  const { focusError, fNumber, focalLength } = params;
  const apertureScale = defocusApertureScale(fNumber);
  const flScale = defocusFocalLengthScale(focalLength);
  /** No formed image → treat as heavily defocused (uncapped). */
  if (focusError === null || !Number.isFinite(focusError)) {
    return 14 * apertureScale * flScale;
  }
  const error = Math.abs(focusError);
  if (error <= EPS) return 0;
  /**
   * No dead-zone slab: any image-plane miss softens immediately so nearby
   * subjects can be told apart. Gain rises with FL (shallower DOF).
   */
  return error * DEFOCUS_BLUR_GAIN * apertureScale * flScale;
}

/**
 * Image-plane |focusError| that still counts as acceptably sharp on the
 * sensor preview — shrinks with longer FL / wider aperture.
 */
export function acceptableFocusError(params: {
  fNumber: number;
  focalLength: number;
  sharpBlurStd?: number;
}): number {
  const sharp = params.sharpBlurStd ?? 0.55;
  const gain = DEFOCUS_BLUR_GAIN
    * defocusApertureScale(params.fNumber)
    * defocusFocalLengthScale(params.focalLength);
  return sharp / Math.max(gain, EPS);
}

/**
 * Object distance in front of the front glass that places the final image
 * `imageDistanceFromRear` behind the rear element. Returns null when no
 * real, finite subject distance produces that image distance.
 */
export function objectDistanceForRearImageDistance(params: {
  separation: number;
  imageDistanceFromRear: number;
}): number | null {
  const f1 = ZOOM_FRONT_FOCAL_LENGTH;
  const f2 = ZOOM_REAR_FOCAL_LENGTH;
  const { separation, imageDistanceFromRear: di2 } = params;
  if (!Number.isFinite(di2) || Math.abs(di2) < EPS) return null;

  const invDo2 = 1 / f2 - 1 / di2;
  let di1: number;
  if (Math.abs(invDo2) < EPS) {
    di1 = separation;
  } else {
    const do2 = 1 / invDo2;
    di1 = separation - do2;
  }
  if (!Number.isFinite(di1) || Math.abs(di1) < EPS) return null;

  const invDo1 = 1 / f1 - 1 / di1;
  if (Math.abs(invDo1) < EPS) return Number.POSITIVE_INFINITY;
  const do1 = 1 / invDo1;
  if (!Number.isFinite(do1) || do1 <= EPS) return null;
  return do1;
}

export type DepthOfFieldBand = {
  /** Front-glass → subject distance that is exactly in focus. */
  focusDistance: number | null;
  /** Closest acceptably sharp subject distance. */
  nearDistance: number | null;
  /** Farthest acceptably sharp subject distance (`Infinity` when unbounded). */
  farDistance: number | null;
};

/** Allow close conjugates after the playground metre scale was tightened. */
const DOF_SEARCH_MIN = 1;
const DOF_SEARCH_MAX = 6000;
const DOF_SEARCH_SAMPLES = 48;
/**
 * Scene-unit circle of confusion for the bench DOF marks. Sized so the
 * near–far span clearly thins across the playground’s focal-length range.
 */
const DOF_SCENE_CIRCLE_OF_CONFUSION = 0.42;

function twoGroupFocusErrorAt(
  separation: number,
  rearToSensor: number,
  objectDistanceFromFront: number,
): number | null {
  return evaluateTwoGroupZoom({
    separation,
    objectDistanceFromFront,
    objectHeight: 0,
    rearToSensor,
  }).focusError;
}

/** Log-spaced subject distances covering the playground working range. */
function dofSearchDistances(): number[] {
  const out: number[] = [];
  const logMin = Math.log(DOF_SEARCH_MIN);
  const logMax = Math.log(DOF_SEARCH_MAX);
  for (let i = 0; i < DOF_SEARCH_SAMPLES; i += 1) {
    const t = i / (DOF_SEARCH_SAMPLES - 1);
    out.push(Math.exp(logMin + t * (logMax - logMin)));
  }
  return out;
}

function refineObjectDistanceMinError(
  separation: number,
  rearToSensor: number,
  lo: number,
  hi: number,
): number {
  let bestD = lo;
  let bestAbs = Number.POSITIVE_INFINITY;
  for (let iter = 0; iter < 18; iter += 1) {
    const step = (hi - lo) / 8;
    for (let i = 0; i <= 8; i += 1) {
      const d = lo + step * i;
      const err = twoGroupFocusErrorAt(separation, rearToSensor, d);
      if (err === null) continue;
      const abs = Math.abs(err);
      if (abs < bestAbs) {
        bestAbs = abs;
        bestD = d;
      }
    }
    lo = Math.max(DOF_SEARCH_MIN, bestD - step);
    hi = Math.min(DOF_SEARCH_MAX, bestD + step);
  }
  return bestD;
}

/**
 * Sensor-side circle of confusion diameter in millimetres (thin lens):
 * `c = (f² / N) · |s − s_f| / [s (s_f − f)]` with f, s, s_f in metres.
 * Non-finite / huge `focusDistanceM` ≈ focus at infinity.
 */
export function circleOfConfusionMm(params: {
  focalLengthMm: number;
  fNumber: number;
  subjectDistanceM: number;
  focusDistanceM: number;
}): number {
  const f = Math.max(params.focalLengthMm, 1) / 1000;
  const N = Math.max(params.fNumber, 1.2);
  const s = Math.max(params.subjectDistanceM, f * 1.01);
  const sfRaw = params.focusDistanceM;
  const sf = Math.max(
    !Number.isFinite(sfRaw) || sfRaw <= 0 ? 1e6 : sfRaw,
    f * 1.01,
  );
  return ((f * f) / N) * (Math.abs(s - sf) / (s * (sf - f))) * 1000;
}

/**
 * Radius on the live-view panel (px) from a sensor-side CoC **diameter** (mm).
 * Matches mapping vertical sensor extent → framebuffer height.
 */
export function sensorCocDiameterMmToBlurRadiusPx(
  cocDiameterMm: number,
  viewportHeightPx: number,
  sensorHeightMm: number,
): number {
  const h = Math.max(sensorHeightMm, 1e-6);
  const vh = Math.max(viewportHeightPx, 1);
  return (Math.max(cocDiameterMm, 0) * 0.5 / h) * vh;
}

/**
 * Postprocessing CoC buffer magnitude in [0, 1] before `bokehScale` is applied.
 * Defocus below {@link cocSharpMm} is treated as sharp.
 */
export function sensorCocToDofBufferMagnitude(
  cocDiameterMm: number,
  viewportHeightPx: number,
  bokehCapPx: number,
  sensorHeightMm: number,
  cocSharpMm: number,
): number {
  const excess = Math.max(cocDiameterMm - cocSharpMm, 0);
  const radiusPx = sensorCocDiameterMmToBlurRadiusPx(
    excess,
    viewportHeightPx,
    sensorHeightMm,
  );
  return Math.min(1, radiusPx / Math.max(bokehCapPx, 1));
}

/**
 * Classic photography DoF around a focus distance (same length units for
 * `focalLength`, `focusDistance`, and `circleOfConfusion` — typically mm).
 *
 *   H  = f²/(N·c) + f
 *   D_N = H·s / (H + (s − f))
 *   D_F = H·s / (H − (s − f))   → ∞ when s ≥ H
 *
 * Close focus → thin, nearly symmetric slab. Past hyperfocal → far limit
 * opens to infinity while the near edge settles near H/2 at s = H.
 */
export function classicDepthOfField(params: {
  focalLength: number;
  fNumber: number;
  focusDistance: number;
  circleOfConfusion?: number;
}): {
  hyperfocal: number;
  nearDistance: number;
  farDistance: number;
} {
  const f = Math.max(params.focalLength, 1);
  const N = Math.max(params.fNumber, 1.2);
  const c = params.circleOfConfusion ?? DOF_SCENE_CIRCLE_OF_CONFUSION;
  const hyperfocal = (f * f) / (N * c) + f;
  /** Focused at infinity → sharp from the hyperfocal distance out. */
  if (!Number.isFinite(params.focusDistance) || params.focusDistance >= 1e8) {
    return {
      hyperfocal,
      nearDistance: hyperfocal,
      farDistance: Number.POSITIVE_INFINITY,
    };
  }
  const s = Math.max(params.focusDistance, f + 1);
  const nearDistance = (hyperfocal * s) / (hyperfocal + (s - f));
  if (s >= hyperfocal - EPS) {
    return {
      hyperfocal,
      nearDistance,
      farDistance: Number.POSITIVE_INFINITY,
    };
  }
  return {
    hyperfocal,
    nearDistance,
    farDistance: (hyperfocal * s) / (hyperfocal - (s - f)),
  };
}

/**
 * Near / focus / far subject distances for the current two-group focus
 * setting. Focus distance comes from the zoom groups; near/far use classic
 * DOF so focal length (∝ 1/f²) and aperture visibly change the band width.
 */
export function depthOfFieldBandTwoGroup(params: {
  separation: number;
  rearToSensor: number;
  fNumber: number;
  focalLength: number;
}): DepthOfFieldBand {
  const { separation, rearToSensor } = params;

  let focusDistance = objectDistanceForRearImageDistance({
    separation,
    imageDistanceFromRear: rearToSensor,
  });
  if (focusDistance !== null && !Number.isFinite(focusDistance)) {
    /** Conjugate is at infinity — keep it; do not fall back to a finite search. */
  } else if (
    focusDistance === null
    || focusDistance < DOF_SEARCH_MIN
    || focusDistance > DOF_SEARCH_MAX
  ) {
    const samples = dofSearchDistances();
    let bestD = samples[0]!;
    let bestAbs = Number.POSITIVE_INFINITY;
    let bestIndex = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const d = samples[i]!;
      const err = twoGroupFocusErrorAt(separation, rearToSensor, d);
      if (err === null) continue;
      const abs = Math.abs(err);
      if (abs < bestAbs) {
        bestAbs = abs;
        bestD = d;
        bestIndex = i;
      }
    }
    /**
     * Only accept the search when some subject distance actually focuses
     * well. Otherwise leave null (invalid mid-travel) instead of inventing
     * a few-cm “focus” that sticks the UI label.
     */
    if (bestAbs < 2) {
      const lo = samples[Math.max(0, bestIndex - 1)] ?? DOF_SEARCH_MIN;
      const hi = samples[Math.min(samples.length - 1, bestIndex + 1)] ?? DOF_SEARCH_MAX;
      focusDistance = refineObjectDistanceMinError(separation, rearToSensor, lo, hi);
    } else if (focusDistance !== null && focusDistance < DOF_SEARCH_MIN) {
      /** Keep the analytical close conjugate; do not invent a search floor. */
    } else {
      focusDistance = null;
    }
  }

  const slab = classicDepthOfField({
    focalLength: params.focalLength,
    fNumber: params.fNumber,
    focusDistance: focusDistance ?? DOF_SEARCH_MAX,
  });

  return {
    focusDistance,
    nearDistance: focusDistance !== null && Number.isFinite(focusDistance)
      ? Math.min(slab.nearDistance, focusDistance)
      : slab.nearDistance,
    farDistance: slab.farDistance,
  };
}

/**
 * Relative scene brightness from aperture area (reference ≈ f/5.6 → 1).
 * Physical ∝ 1/N² is compressed so wide-open stops stay bright without
 * washing the live view into low contrast.
 */
export function apertureBrightnessMultiplier(
  fNumber: number,
  referenceFNumber = 5.6,
): number {
  const raw = (referenceFNumber / Math.max(fNumber, 1.2)) ** 2;
  const stops = Math.log2(Math.max(raw, 1e-6));
  /** Soft knee: ~±0.9 stops of visual lift instead of full EV swing. */
  const visual = 2 ** (Math.tanh(stops / 3.2) * 0.9);
  return Math.min(1.5, Math.max(0.5, visual));
}

export type SensorFanExposure = {
  /** Fan rays that clear the iris. */
  transmittingRays: number;
  /** Of those, how many strike the sensor strip. */
  raysOnSensor: number;
  /** Mean hit height on the sensor (model y, axis = 0). */
  hitHeight: number | null;
  /** Half the vertical span of sensor hits — matches the drawn blur disk. */
  blurHalfHeight: number;
};

/**
 * Where the drawn fan actually lands on the sensor strip — same barrel clip as
 * the diagram. Empty when the bundle misses the chip or never clears the iris.
 */
export function sensorExposureFromFanRays(params: {
  fanRays: FanRayPath[];
  rearX: number;
  sensorX: number;
  sensorYMin: number;
  sensorYMax: number;
  barrelHalfHeight: number;
}): SensorFanExposure {
  const {
    fanRays,
    rearX,
    sensorX,
    sensorYMin,
    sensorYMax,
    barrelHalfHeight,
  } = params;
  const hits: number[] = [];
  let transmittingRays = 0;

  for (const ray of fanRays) {
    if (!ray.transmits || ray.solid.length < 2) continue;
    transmittingRays += 1;
    const displayed = rayDisplayPath(
      ray.solid,
      rearX,
      sensorX,
      sensorYMin,
      sensorYMax,
      sensorX + 40,
      true,
      barrelHalfHeight,
    );
    const end = displayed[displayed.length - 1];
    if (!end || Math.abs(end.x - sensorX) > 1) continue;
    if (end.y >= sensorYMin - EPS && end.y <= sensorYMax + EPS) {
      hits.push(end.y);
    }
  }

  if (hits.length === 0) {
    return {
      transmittingRays,
      raysOnSensor: 0,
      hitHeight: null,
      blurHalfHeight: 0,
    };
  }

  const hitHeight = hits.reduce((sum, y) => sum + y, 0) / hits.length;
  const spanHalf = (Math.max(...hits) - Math.min(...hits)) / 2;
  const fromMean = Math.max(...hits.map((y) => Math.abs(y - hitHeight)));
  return {
    transmittingRays,
    raysOnSensor: hits.length,
    hitHeight,
    blurHalfHeight: Math.max(spanHalf, fromMean),
  };
}

/**
 * Mild converging front group. Short enough that a normal subject is outside
 * its focal length, long enough that the bundle does not meet before the rear glass.
 */
export const ZOOM_FRONT_FOCAL_LENGTH = 78;
/** Rear group. Brings the still-converging bundle to a focus behind itself. */
export const ZOOM_REAR_FOCAL_LENGTH = 16;
/** Closest the element centers may sit, so the drawn lenses do not overlap. */
export const ZOOM_MIN_SEPARATION = 16;

export function combinedFocalLengthForSeparation(separation: number): number {
  const f1 = ZOOM_FRONT_FOCAL_LENGTH;
  const f2 = ZOOM_REAR_FOCAL_LENGTH;
  const inv = 1 / f1 + 1 / f2 - separation / (f1 * f2);
  return 1 / inv;
}

/** Playground slider range (photography-typical mm). */
export const ZOOM_FOCAL_LENGTH_UI_MIN = 16;
export const ZOOM_FOCAL_LENGTH_UI_MAX = 300;
/** Keep a little positive back-focus so the infinity stop stays drawable. */
const ZOOM_MIN_BACK_FOCUS = 4.5;
/**
 * Fraction of the optical separation range the 16–300 mm slider may use.
 * Caps tele barrel extension so the model does not stretch across the bench.
 */
const ZOOM_UI_SEPARATION_SPAN = 0.36;

export function zoomFocalLengthLimits(): { min: number; max: number } {
  return {
    min: ZOOM_FOCAL_LENGTH_UI_MIN,
    max: ZOOM_FOCAL_LENGTH_UI_MAX,
  };
}

/** Separations the two-group barrel can draw with a real infinity stop. */
export function zoomOpticalSeparationLimits(): { min: number; max: number } {
  const min = ZOOM_MIN_SEPARATION;
  let max = min;
  for (
    let sep = min;
    sep <= ZOOM_FRONT_FOCAL_LENGTH - 1;
    sep += 0.25
  ) {
    if (rearFocalDistance(sep) < ZOOM_MIN_BACK_FOCUS) break;
    max = sep;
  }
  return { min, max };
}

/**
 * Gap between the two elements for a UI focal-length setting.
 * Separation (and thus barrel length) moves linearly across the 16–300 mm
 * slider within a capped fraction of the optical range.
 */
export function zoomGroupSeparation(combinedFocalLength: number): number {
  const { min, max } = zoomOpticalSeparationLimits();
  if (!(combinedFocalLength > 0) || !Number.isFinite(combinedFocalLength)) {
    return min;
  }
  const t = Math.min(
    1,
    Math.max(
      0,
      (combinedFocalLength - ZOOM_FOCAL_LENGTH_UI_MIN)
      / (ZOOM_FOCAL_LENGTH_UI_MAX - ZOOM_FOCAL_LENGTH_UI_MIN),
    ),
  );
  const uiMax = min + (max - min) * ZOOM_UI_SEPARATION_SPAN;
  return min + t * (uiMax - min);
}

/** Infinity barrel length (front glass → sensor) for a UI focal length. */
export function zoomBarrelLength(combinedFocalLength: number): number {
  const sep = zoomGroupSeparation(combinedFocalLength);
  return sep + rearFocalDistance(sep);
}

function signedImageDistance(
  focalLength: number,
  objectDistance: number,
): number | null {
  if (!Number.isFinite(objectDistance) || Math.abs(objectDistance) < EPS) return null;
  const inv = 1 / focalLength - 1 / objectDistance;
  if (!Number.isFinite(inv) || Math.abs(inv) < EPS) return null;
  return 1 / inv;
}

/** Where axis-parallel rays meet, measured to the right of the rear element. */
export function rearFocalDistance(separation: number): number {
  const y = 1;
  const slope1 = -y / ZOOM_FRONT_FOCAL_LENGTH;
  const y2 = y + slope1 * separation;
  const slope2 = slope1 - y2 / ZOOM_REAR_FOCAL_LENGTH;
  if (Math.abs(slope2) < EPS) return Number.POSITIVE_INFINITY;
  return -y2 / slope2;
}

/**
 * Axis-parallel demo rays through the two groups. They meet on-axis at the
 * rear focal point — the distance that tracks the combined focal length.
 */
export function buildFocalLengthParallelRays(params: {
  frontX: number;
  rearX: number;
  /** Heights above/below the axis for the incoming parallel bundle. */
  heights: readonly number[];
  startX: number;
  drawEndX: number;
  lensHalfHeight: number;
  barrelHalfHeight: number;
}): {
  rays: LensPoint[][];
  rearFocalX: number;
  frontFocalX: number;
  combinedFocalLength: number;
  /** Rear principal plane (H′); F′ lies one focal length behind it. */
  rearPrincipalX: number;
} {
  const {
    frontX,
    rearX,
    heights,
    startX,
    drawEndX,
    lensHalfHeight,
    barrelHalfHeight,
  } = params;
  const separation = rearX - frontX;
  const combinedFocalLength = combinedFocalLengthForSeparation(separation);
  const backFocus = rearFocalDistance(separation);
  const rearFocalX = rearX + backFocus;
  const frontFocus = combinedFocalLength * (1 - separation / ZOOM_REAR_FOCAL_LENGTH);
  const frontFocalX = frontX - frontFocus;
  const rearPrincipalX = rearFocalX - combinedFocalLength;
  const rays: LensPoint[][] = [];

  for (const height of heights) {
    if (Math.abs(height) < EPS) {
      rays.push([
        { x: startX, y: 0 },
        { x: drawEndX, y: 0 },
      ]);
      continue;
    }
    if (Math.abs(height) > lensHalfHeight + EPS) continue;

    const origin = { x: startX, y: height };
    const frontPt = { x: frontX, y: height };
    const slopeAfterFront = -height / ZOOM_FRONT_FOCAL_LENGTH;
    const toRear = travelUntil(
      height,
      slopeAfterFront,
      rearX - frontX,
      barrelHalfHeight,
    );
    const rearApproach = { x: frontX + toRear.distance, y: toRear.y };
    if (toRear.hitWall || Math.abs(toRear.y) > lensHalfHeight + EPS) {
      rays.push([origin, frontPt, rearApproach]);
      continue;
    }
    const rearPt = { x: rearX, y: toRear.y };
    const slopeAfterRear = slopeAfterFront - toRear.y / ZOOM_REAR_FOCAL_LENGTH;
    let endX = drawEndX;
    let endY = toRear.y + slopeAfterRear * (drawEndX - rearX);
    /** Stop on the axis at F′ when the ray is heading toward it. */
    if (
      Number.isFinite(backFocus)
      && Math.abs(slopeAfterRear) > EPS
      && Math.sign(toRear.y) !== Math.sign(slopeAfterRear)
    ) {
      const tAxis = -toRear.y / slopeAfterRear;
      if (tAxis > EPS) {
        endX = rearX + tAxis;
        endY = 0;
      }
    }
    rays.push([origin, frontPt, rearPt, { x: endX, y: endY }]);
  }

  return {
    rays,
    rearFocalX,
    frontFocalX,
    combinedFocalLength,
    rearPrincipalX,
  };
}

export type TwoGroupImage = {
  separation: number;
  imageDistanceFromRear: number | null;
  imageHeight: number | null;
  magnification: number | null;
  virtual: boolean;
  /** Rear focal point, to the right of the rear element when positive. */
  rearFocalDistance: number;
  /** Front focal point, to the left of the front element when positive. */
  frontFocalDistance: number;
  focusError: number | null;
};

/** Successive imaging through the front glass, then the rear glass. */
export function evaluateTwoGroupZoom(params: {
  separation: number;
  objectDistanceFromFront: number;
  objectHeight: number;
  rearToSensor: number;
}): TwoGroupImage {
  const f1 = ZOOM_FRONT_FOCAL_LENGTH;
  const f2 = ZOOM_REAR_FOCAL_LENGTH;
  const separation = params.separation;
  const combinedFocalLength = combinedFocalLengthForSeparation(separation);
  const rearFocus = rearFocalDistance(separation);
  const frontFocus = combinedFocalLength * (1 - separation / f2);
  const empty: TwoGroupImage = {
    separation,
    imageDistanceFromRear: null,
    imageHeight: null,
    magnification: null,
    virtual: false,
    rearFocalDistance: rearFocus,
    frontFocalDistance: frontFocus,
    focusError: null,
  };
  const do1 = params.objectDistanceFromFront;
  if (do1 <= EPS) return empty;
  const di1 = signedImageDistance(f1, do1);
  if (di1 === null) return empty;
  const do2 = separation - di1;
  const di2 = signedImageDistance(f2, do2);
  if (di2 === null) return empty;
  const magnification = (-di1 / do1) * (-di2 / do2);
  return {
    separation,
    imageDistanceFromRear: di2,
    imageHeight: magnification * params.objectHeight,
    magnification,
    virtual: di2 < 0,
    rearFocalDistance: rearFocus,
    frontFocalDistance: frontFocus,
    focusError: di2 - params.rearToSensor,
  };
}

function travelUntil(
  y: number,
  slope: number,
  maxDistance: number,
  barrelHalfHeight: number,
): { distance: number; y: number; hitWall: boolean } {
  let distance = maxDistance;
  let hitWall = false;
  if (
    barrelHalfHeight > 0
    && Math.abs(slope) > EPS
    && Math.abs(y) < barrelHalfHeight - EPS
  ) {
    const wallY = Math.sign(slope) * barrelHalfHeight;
    const tWall = (wallY - y) / slope;
    if (tWall > EPS && tWall < distance) {
      distance = tWall;
      hitWall = true;
    }
  }
  return { distance, y: y + slope * distance, hitWall };
}

/**
 * Fan through two elements. Each surface bends with its own power.
 * Samples the radial arc that strikes the glass — wider (more rays) when closer
 * or zoomed in. Rays that miss the iris stop on the blades between the elements,
 * unless they leave the tube first.
 */
export function buildTwoGroupFanRays(params: {
  objectX: number;
  emitCenterY: number;
  emitRadius: number;
  frontX: number;
  rearX: number;
  /** Iris plane between the elements. Stays with the barrel, not the focusing group. */
  apertureX: number;
  apertureHalfHeight: number;
  lensHalfHeight: number;
  barrelHalfHeight: number;
  drawEndX: number;
}): FanRayPath[] {
  const {
    objectX,
    emitCenterY,
    emitRadius,
    frontX,
    rearX,
    apertureX,
    apertureHalfHeight,
    lensHalfHeight,
    barrelHalfHeight,
    drawEndX,
  } = params;
  const span = lensStrikeAngles(objectX, emitCenterY, frontX, lensHalfHeight);
  if (span === null || rearX <= frontX + EPS) return [];

  const spanWidth = span.max - span.min;
  const count = Math.min(
    TWO_GROUP_FAN_RAYS_MAX,
    Math.max(
      TWO_GROUP_FAN_RAYS_MIN,
      Math.round(
        TWO_GROUP_FAN_RAYS_MIN * (spanWidth / Math.max(TWO_GROUP_FAN_RAYS_REF_SPAN, EPS)),
      ),
    ),
  );
  const inset = spanWidth * 0.004;
  const gap = rearX - frontX;
  const rimEmit = emitRadius > EPS;
  const rays: FanRayPath[] = [];

  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const angle = span.min + inset + t * (spanWidth - 2 * inset);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const origin: LensPoint = rimEmit
      ? {
        x: objectX + emitRadius * dirX,
        y: emitCenterY + emitRadius * dirY,
      }
      : { x: objectX, y: emitCenterY };
    if (!(origin.x < frontX - EPS && dirX > EPS)) continue;

    const yFront = origin.y + (dirY / dirX) * (frontX - origin.x);
    if (Math.abs(yFront) > lensHalfHeight + EPS) continue;
    const frontPt = { x: frontX, y: yFront };
    const slopeAfterFront = dirY / dirX - yFront / ZOOM_FRONT_FOCAL_LENGTH;
    const irisDistance = Math.min(
      Math.max(apertureX - frontX, EPS),
      gap - EPS,
    );
    const toIris = travelUntil(yFront, slopeAfterFront, irisDistance, barrelHalfHeight);
    const irisPt = { x: frontX + toIris.distance, y: toIris.y };
    if (toIris.hitWall || Math.abs(toIris.y) > apertureHalfHeight + EPS) {
      rays.push({
        solid: [origin, frontPt, irisPt],
        dashed: [],
        transmits: false,
        hitsLens: true,
      });
      continue;
    }

    const toRear = travelUntil(
      toIris.y,
      slopeAfterFront,
      rearX - irisPt.x,
      barrelHalfHeight,
    );
    const yRear = toRear.y;
    const rearApproach = { x: irisPt.x + toRear.distance, y: yRear };
    if (toRear.hitWall || Math.abs(yRear) > lensHalfHeight + EPS) {
      rays.push({
        solid: [origin, frontPt, irisPt, rearApproach],
        dashed: [],
        transmits: false,
        hitsLens: true,
      });
      continue;
    }

    const rearPt = { x: rearX, y: yRear };
    const slopeAfterRear = slopeAfterFront - yRear / ZOOM_REAR_FOCAL_LENGTH;
    rays.push({
      solid: [
        origin,
        frontPt,
        irisPt,
        rearPt,
        {
          x: drawEndX,
          y: yRear + slopeAfterRear * (drawEndX - rearX),
        },
      ],
      dashed: [],
      transmits: true,
      hitsLens: true,
    });
  }

  return rays;
}
