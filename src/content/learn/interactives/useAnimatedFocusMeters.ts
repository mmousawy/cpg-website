'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  focusSliderTFromMeters,
  metersFromFocusSliderT,
  minFocusMeters,
} from './thinLensSceneShared';

/** Higher = snappier focus rack. */
const FOCUS_EASING = 12;
const SETTLE_T = 0.0015;

/**
 * Subject distance with eased display value so click-to-focus and slider moves
 * rack smoothly instead of popping. Interpolation happens in slider-t space
 * (log metres) so near and far transitions feel even.
 */
export function useAnimatedFocusMeters(
  initialMeters: number | null,
  focalLength: number,
) {
  const minMRef = useRef(minFocusMeters(focalLength));
  const initialT = focusSliderTFromMeters(initialMeters, minMRef.current);
  const displayTRef = useRef(initialT);
  const targetTRef = useRef(initialT);
  const [focusMeters, setFocusMetersState] = useState<number | null>(() => (
    metersFromFocusSliderT(initialT, minMRef.current)
  ));
  const [focusSettled, setFocusSettled] = useState(true);

  const setFocusMeters = useCallback((meters: number | null) => {
    const nextTarget = focusSliderTFromMeters(meters, minMRef.current);
    if (Math.abs(nextTarget - displayTRef.current) > SETTLE_T) {
      setFocusSettled(false);
    }
    targetTRef.current = nextTarget;
  }, []);

  useEffect(() => {
    const prevMin = minMRef.current;
    const nextMin = minFocusMeters(focalLength);
    if (nextMin === prevMin) return;

    const targetM = metersFromFocusSliderT(targetTRef.current, prevMin);
    const displayM = metersFromFocusSliderT(displayTRef.current, prevMin);
    minMRef.current = nextMin;

    const clampMin = (m: number | null) => {
      if (m === null || !Number.isFinite(m)) return m;
      return Math.max(m, nextMin);
    };
    targetTRef.current = focusSliderTFromMeters(clampMin(targetM), nextMin);
    displayTRef.current = focusSliderTFromMeters(clampMin(displayM), nextMin);
    setFocusMetersState(metersFromFocusSliderT(displayTRef.current, nextMin));
  }, [focalLength]);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = targetTRef.current;
      const current = displayTRef.current;
      const delta = target - current;
      if (Math.abs(delta) <= SETTLE_T) {
        if (current !== target) {
          displayTRef.current = target;
          setFocusMetersState(
            metersFromFocusSliderT(target, minMRef.current),
          );
        }
        setFocusSettled(true);
        return;
      }
      setFocusSettled(false);
      const next = current + delta * (1 - Math.exp(-FOCUS_EASING * dt));
      displayTRef.current = next;
      setFocusMetersState(metersFromFocusSliderT(next, minMRef.current));
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return {
    focusMeters,
    focusSettled,
    setFocusMeters,
  };
}
