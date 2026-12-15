'use client';

import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';

import {
  thinLensFogDensity,
  ThinLensAtmosphericFog,
  type ThinLensAtmosphericFogEffect,
} from './thinLensAtmosphericFogEffect';

/** Per-composer atmospheric haze (depth-based; does not touch scene materials). */
export default function ThinLensAtmosphericFogPass({ bench }: { bench: boolean }) {
  const effectRef = useRef<ThinLensAtmosphericFogEffect>(null);
  const densityRef = useRef(thinLensFogDensity(bench));

  useLayoutEffect(() => {
    densityRef.current = thinLensFogDensity(bench);
  }, [bench]);

  useFrame(() => {
    const uniform = effectRef.current?.uniforms.get('fogDensity');
    if (uniform) uniform.value = densityRef.current;
  });

  return (
    <ThinLensAtmosphericFog
      ref={effectRef}
    />
  );
}
