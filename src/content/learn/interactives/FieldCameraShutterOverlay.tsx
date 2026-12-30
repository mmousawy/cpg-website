'use client';

import { useEffect, useRef } from 'react';

import { prefersReducedMotion } from '@/utils/reduceMotion';

import {
  FIELD_CAMERA_SHUTTER_EFFECT_MS,
  FIELD_CAMERA_SHUTTER_HOLD_MS,
  fieldCameraShutterFlashAmounts,
} from './fieldCameraShutterFlashState';

export default function FieldCameraShutterOverlay({
  signal,
}: {
  signal: number;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = overlayRef.current;
    if (!node) return;
    if (signal <= 0) {
      node.style.opacity = '0';
      return;
    }

    const reducedMotion = prefersReducedMotion();
    const durationMs = reducedMotion
      ? FIELD_CAMERA_SHUTTER_HOLD_MS
      : FIELD_CAMERA_SHUTTER_EFFECT_MS;
    const startedAt = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      const { overlay } = fieldCameraShutterFlashAmounts(elapsed, reducedMotion);
      node.style.opacity = String(overlay);
      if (elapsed < durationMs) {
        frame = requestAnimationFrame(tick);
        return;
      }
      node.style.opacity = '0';
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      node.style.opacity = '0';
    };
  }, [signal]);

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 z-40 bg-black opacity-0"
      aria-hidden
    />
  );
}
