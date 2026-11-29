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

/** Rays drawn across the arc that clears the iris. Lens-only rays are added around it. */
const FAN_VISIBLE_RAYS = 32;
const FAN_RAY_CAP = 96;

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

export function focusState(
  focusError: number | null,
  focalLength: number,
): 'at-focal' | 'in-focus' | 'in-front' | 'behind' | 'unknown' {
  if (focusError === null) return 'at-focal';
  const tolerance = focalLength * 0.02;
  if (Math.abs(focusError) <= tolerance) return 'in-focus';
  return focusError > 0 ? 'behind' : 'in-front';
}

/**
 * Mild converging front group. Short enough that a normal subject is outside
 * its focal length, long enough that the bundle does not meet before the rear glass.
 */
export const ZOOM_FRONT_FOCAL_LENGTH = 140;
/** Rear group. Brings the still-converging bundle to a focus behind itself. */
export const ZOOM_REAR_FOCAL_LENGTH = 28;
/** Closest the element centers may sit, so the drawn lenses do not overlap. */
export const ZOOM_MIN_SEPARATION = 30;

function combinedFocalLengthForSeparation(separation: number): number {
  const f1 = ZOOM_FRONT_FOCAL_LENGTH;
  const f2 = ZOOM_REAR_FOCAL_LENGTH;
  const inv = 1 / f1 + 1 / f2 - separation / (f1 * f2);
  return 1 / inv;
}

/** Slider ends: wide end keeps the glasses apart, long end keeps the focus behind the rear glass. */
export function zoomFocalLengthLimits(): { min: number; max: number } {
  const maxSeparation = ZOOM_FRONT_FOCAL_LENGTH - 40;
  return {
    min: Math.ceil(combinedFocalLengthForSeparation(ZOOM_MIN_SEPARATION)),
    max: Math.floor(combinedFocalLengthForSeparation(maxSeparation)),
  };
}

/** Gap between the two elements for a target combined focal length. */
export function zoomGroupSeparation(combinedFocalLength: number): number {
  const f1 = ZOOM_FRONT_FOCAL_LENGTH;
  const f2 = ZOOM_REAR_FOCAL_LENGTH;
  return f1 * f2 * (1 / f1 + 1 / f2 - 1 / combinedFocalLength);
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
 * Rays that miss the iris stop on the blades between the two elements,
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
  const count: number = FAN_VISIBLE_RAYS;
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
