'use client';

import { useEffect, useRef } from 'react';

import { prefersReducedMotion } from '@/utils/reduceMotion';

import { fieldCameraSensorRuntime } from './fieldCameraSensorRuntime';
import {
  fieldCameraShutterEffectMs,
  fieldCameraShutterFlashAmounts,
  fieldCameraShutterFlashState,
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
    const holdMs = fieldCameraShutterFlashState.exposureHoldMs;
    const startedAt = fieldCameraShutterFlashState.startedAt;
    const durationMs = fieldCameraShutterEffectMs(holdMs, reducedMotion);
    let frame = 0;

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      const amounts = fieldCameraShutterFlashAmounts(
        elapsed,
        holdMs,
        reducedMotion,
      );
      fieldCameraShutterFlashState.dim = amounts.dim;
      fieldCameraShutterFlashState.overlay = amounts.overlay;
      node.style.opacity = String(amounts.overlay);
      fieldCameraSensorRuntime.invalidate?.();

      if (elapsed < durationMs) {
        frame = requestAnimationFrame(tick);
        return;
      }

      fieldCameraShutterFlashState.dim = 0;
      fieldCameraShutterFlashState.overlay = 0;
      fieldCameraShutterFlashState.startedAt = 0;
      node.style.opacity = '0';
      fieldCameraSensorRuntime.invalidate?.();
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
