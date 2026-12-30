'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

import { prefersReducedMotion } from '@/utils/reduceMotion';

import {
  fieldCameraShutterFlashAmounts,
  fieldCameraShutterFlashState,
} from './fieldCameraShutterFlashState';

export default function FieldCameraShutterFlashController({
  signal,
}: {
  signal: number;
}) {
  const lastSignalRef = useRef(signal);
  const startedAtRef = useRef(0);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (signal === lastSignalRef.current) return;
    lastSignalRef.current = signal;
    startedAtRef.current = performance.now();
    reducedMotionRef.current = prefersReducedMotion();
    const start = fieldCameraShutterFlashAmounts(0, reducedMotionRef.current);
    fieldCameraShutterFlashState.dim = start.dim;
    fieldCameraShutterFlashState.overlay = start.overlay;
  }, [signal]);

  useFrame(() => {
    if (startedAtRef.current <= 0) {
      fieldCameraShutterFlashState.dim = 0;
      fieldCameraShutterFlashState.overlay = 0;
      return;
    }

    const amounts = fieldCameraShutterFlashAmounts(
      performance.now() - startedAtRef.current,
      reducedMotionRef.current,
    );
    fieldCameraShutterFlashState.dim = amounts.dim;
    fieldCameraShutterFlashState.overlay = amounts.overlay;
    if (amounts.dim <= 0 && amounts.overlay <= 0) {
      startedAtRef.current = 0;
    }
  });

  return null;
}
