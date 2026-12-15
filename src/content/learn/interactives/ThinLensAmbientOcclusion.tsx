'use client';

/**
 * Contact-scale SSAO for the thin-lens world.
 * The kernel stays short so it darkens stump/ground creases and
 * foliage pockets without painting a second shadow under the canopy.
 */

import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposerContext, SSAO } from '@react-three/postprocessing';
import { useContext, useLayoutEffect, useRef } from 'react';
import { type SSAOEffect } from 'postprocessing';
import { type Material } from 'three';

import { WORLD_UNITS_PER_METER } from './thinLensSceneShared';

/** How far a surface can occlude, in metres. Trunk-to-ground, not canopy. */
const CONTACT_REACH_METERS = 0.85;
const CONTACT_FALLOFF_METERS = 0.4;

type NormalPassShape = {
  renderPass?: { overrideMaterial?: Material | null };
};

function normalPassOverrideMaterial(composer: unknown): Material | null {
  const normalPass = (composer as { normalPass?: NormalPassShape } | null)?.normalPass;
  return normalPass?.renderPass?.overrideMaterial ?? null;
}

/** MeshNormalMaterial defaults fog on; meadow fog breaks the normal buffer without this. */
function disableNormalOverrideFog(material: Material | null): void {
  if (!material) return;
  const withFog = material as Material & { fog: boolean };
  if (withFog.fog) withFog.fog = false;
}

export function ThinLensAmbientOcclusion() {
  const effectRef = useRef<SSAOEffect>(null);
  const camera = useThree((state) => state.camera);
  const composer = useContext(EffectComposerContext);
  const composerRef = useRef(composer);

  useLayoutEffect(() => {
    composerRef.current = composer;
    disableNormalOverrideFog(normalPassOverrideMaterial(composer));
  }, [composer]);

  useFrame(() => {
    disableNormalOverrideFog(
      normalPassOverrideMaterial(composerRef.current),
    );

    const material = effectRef.current?.ssaoMaterial;
    if (!material) return;
    const span = Math.max(Math.abs(camera.far - camera.near), 1);
    material.proximityThreshold = (CONTACT_REACH_METERS * WORLD_UNITS_PER_METER) / span;
    material.proximityFalloff = (CONTACT_FALLOFF_METERS * WORLD_UNITS_PER_METER) / span;
  });

  return (
    <SSAO
      ref={effectRef}
      samples={12}
      rings={5}
      radius={0.05}
      intensity={3.4}
      bias={0.7}
      fade={0.4}
      luminanceInfluence={0.22}
      resolutionScale={0.5}
      depthAwareUpsampling
    />
  );
}
