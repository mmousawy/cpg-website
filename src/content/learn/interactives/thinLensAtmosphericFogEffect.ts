'use client';

import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Color, Uniform } from 'three';

/** Closer to the sky dome horizon tint than the old flat grey-blue. */
export const THIN_LENS_FOG_COLOR = new Color('#9cb4c8');

/**
 * Full fog through backdrop hills (~8.4k); only the sky sphere (~14k) drops out.
 */
export const FOG_SKY_MASK_START = 12_400;
export const FOG_SKY_MASK_END = 13_600;

/** Scene units are large; bench ortho sees farther backdrop. */
export const THIN_LENS_FOG_DENSITY_BENCH = 0.00036;

/** Live view — lighter haze; DoF carries near separation. */
export const THIN_LENS_FOG_DENSITY_SENSOR = 0.00026;

export function thinLensFogDensity(bench: boolean): number {
  return bench ? THIN_LENS_FOG_DENSITY_BENCH : THIN_LENS_FOG_DENSITY_SENSOR;
}

const ATMOSPHERIC_FOG_FRAGMENT = /* glsl */ `
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogSkyMaskStart;
uniform float fogSkyMaskEnd;

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float viewZ = getViewZ(depth);
  float eyeDist = max(-viewZ, 0.0);
  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * eyeDist * eyeDist);
  fogFactor = clamp(fogFactor, 0.0, 0.82);
  float skyMask = smoothstep(fogSkyMaskStart, fogSkyMaskEnd, eyeDist);
  fogFactor *= (1.0 - skyMask);
  vec3 col = mix(inputColor.rgb, fogColor, fogFactor);
  outputColor = vec4(col, inputColor.a);
}
`;

export class ThinLensAtmosphericFogEffect extends Effect {
  constructor() {
    super('ThinLensAtmosphericFogEffect', ATMOSPHERIC_FOG_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['fogColor', new Uniform(THIN_LENS_FOG_COLOR.clone())],
        ['fogDensity', new Uniform(THIN_LENS_FOG_DENSITY_BENCH)],
        ['fogSkyMaskStart', new Uniform(FOG_SKY_MASK_START)],
        ['fogSkyMaskEnd', new Uniform(FOG_SKY_MASK_END)],
      ]),
    });
  }
}

export const ThinLensAtmosphericFog = createEffectComponent(ThinLensAtmosphericFogEffect);
