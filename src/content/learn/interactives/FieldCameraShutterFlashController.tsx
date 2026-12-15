'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

import { fieldCameraShutterFlashState } from './fieldCameraShutterFlashState';

const FADE_DOWN_S = 0.1;
const HOLD_S = 0.05;
const FADE_UP_S = 0.16;

type Phase = 'idle' | 'fadeDown' | 'hold' | 'fadeUp';

export default function FieldCameraShutterFlashController({
  signal,
}: {
  signal: number;
}) {
  const lastSignalRef = useRef(signal);
  const phaseRef = useRef<Phase>('idle');
  const tRef = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => {
    if (signal === lastSignalRef.current) return;
    lastSignalRef.current = signal;
    if (busyRef.current) return;
    busyRef.current = true;
    phaseRef.current = 'fadeDown';
    tRef.current = 0;
  }, [signal]);

  useFrame((_, dt) => {
    const phase = phaseRef.current;
    if (phase === 'idle') {
      fieldCameraShutterFlashState.dim = 0;
      return;
    }

    tRef.current += dt;
    const t = tRef.current;

    if (phase === 'fadeDown') {
      const u = Math.min(1, t / FADE_DOWN_S);
      fieldCameraShutterFlashState.dim = u * u;
      if (u >= 1) {
        fieldCameraShutterFlashState.dim = 1;
        phaseRef.current = 'hold';
        tRef.current = 0;
      }
      return;
    }

    if (phase === 'hold') {
      fieldCameraShutterFlashState.dim = 1;
      if (t >= HOLD_S) {
        phaseRef.current = 'fadeUp';
        tRef.current = 0;
      }
      return;
    }

    if (phase === 'fadeUp') {
      const u = Math.min(1, t / FADE_UP_S);
      const eased = 1 - (1 - u) ** 2;
      fieldCameraShutterFlashState.dim = 1 - eased;
      if (u >= 1) {
        fieldCameraShutterFlashState.dim = 0;
        phaseRef.current = 'idle';
        busyRef.current = false;
        tRef.current = 0;
      }
    }
  });

  return null;
}
