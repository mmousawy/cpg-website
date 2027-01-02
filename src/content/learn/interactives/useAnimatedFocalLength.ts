'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { FOCAL_LENGTH_LIMITS, clamp } from './thinLensSceneShared';

/** Higher = snappier zoom settle. */
const ZOOM_EASING = 14;
const SETTLE_EPS = 0.04;

/**
 * One zoom “click” in mm — small at wide (≈1 mm at 16 mm), larger as you
 * go tele so each step stays a similar relative FOV change.
 */
export function focalLengthZoomStepMm(focalLength: number): number {
  const fl = Math.max(focalLength, FOCAL_LENGTH_LIMITS.min);
  return Math.max(1, fl * 0.06);
}

/**
 * Focal length with a target + eased display value so zoom steps animate
 * instead of jumping.
 */
export function useAnimatedFocalLength(initialMm: number) {
  const [focalLength, setFocalLengthState] = useState(() => (
    clamp(initialMm, FOCAL_LENGTH_LIMITS.min, FOCAL_LENGTH_LIMITS.max)
  ));
  const displayRef = useRef(focalLength);
  const targetRef = useRef(focalLength);

  const setFocalLength = useCallback((mm: number) => {
    targetRef.current = clamp(mm, FOCAL_LENGTH_LIMITS.min, FOCAL_LENGTH_LIMITS.max);
  }, []);

  const nudgeFocalLength = useCallback((deltaMm: number) => {
    targetRef.current = clamp(
      targetRef.current + deltaMm,
      FOCAL_LENGTH_LIMITS.min,
      FOCAL_LENGTH_LIMITS.max,
    );
  }, []);

  /** Nudge by ±N proportional steps at the current target focal length. */
  const nudgeFocalLengthSteps = useCallback((steps: number) => {
    const stepMm = focalLengthZoomStepMm(targetRef.current);
    targetRef.current = clamp(
      targetRef.current + steps * stepMm,
      FOCAL_LENGTH_LIMITS.min,
      FOCAL_LENGTH_LIMITS.max,
    );
  }, []);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = targetRef.current;
      const current = displayRef.current;
      const delta = target - current;
      if (Math.abs(delta) <= SETTLE_EPS) {
        if (current !== target) {
          displayRef.current = target;
          setFocalLengthState(target);
        }
        return;
      }
      const next = current + delta * (1 - Math.exp(-ZOOM_EASING * dt));
      displayRef.current = next;
      setFocalLengthState(next);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return {
    focalLength,
    focalLengthTarget: targetRef,
    setFocalLength,
    nudgeFocalLength,
    nudgeFocalLengthSteps,
  };
}
