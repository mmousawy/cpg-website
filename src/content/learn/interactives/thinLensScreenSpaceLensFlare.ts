/**
 * Screen-space lens flare after John Chapman (GDC / blog pseudo lens flare).
 * @see https://john-chapman.github.io/2017/11/05/pseudo-lens-flare.html
 */

import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/** Unused legacy path — strength kept for the Chapman flare if re-enabled. */
const thinLensSunFlareState = { strength: 0 };

const GHOST_COUNT = 7;

const SCREEN_SPACE_LENS_FLARE_FRAGMENT = /* glsl */ `
uniform float flareIntensity;
uniform float ghostDispersal;
uniform float ghostThreshold;
uniform float haloWidth;
uniform float chromaDistortion;

vec3 tlThreshold(vec3 rgb, float t) {
  return max(rgb - vec3(t), vec3(0.0));
}

vec3 tlTextureDistorted(vec2 texcoord, vec2 direction, vec3 distortion) {
  return vec3(
    texture2D(inputBuffer, texcoord + direction * distortion.r).r,
    texture2D(inputBuffer, texcoord + direction * distortion.g).g,
    texture2D(inputBuffer, texcoord + direction * distortion.b).b
  );
}

vec3 tlLensColorGradient(float radial01) {
  return mix(vec3(1.0, 0.82, 0.48), vec3(0.45, 0.58, 0.98), clamp(radial01, 0.0, 1.0));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = inputColor.rgb;
  if (flareIntensity <= 1e-5) {
    outputColor = inputColor;
    return;
  }

  vec2 texcoord = vec2(1.0) - uv;
  vec2 ghostVec = (vec2(0.5) - texcoord) * ghostDispersal;
  vec2 texelSize = vec2(1.0) / resolution;
  vec3 distortion = vec3(-texelSize.x * chromaDistortion, 0.0, texelSize.x * chromaDistortion);

  vec2 dir = ghostVec;
  if (length(dir) < 1e-5) {
    dir = vec2(0.12, 0.04);
  }
  dir = normalize(dir);

  vec3 features = vec3(0.0);
  float edgeLen = length(vec2(0.5));

  for (int i = 0; i < ${GHOST_COUNT}; i++) {
    vec2 offset = fract(texcoord + ghostVec * float(i));
    float weight = length(vec2(0.5) - offset) / edgeLen;
    weight = pow(1.0 - weight, 10.0);
    vec3 s = tlTextureDistorted(offset, dir, distortion);
    s = tlThreshold(s, ghostThreshold);
    features += s * weight;
  }

  vec2 haloVec = dir * haloWidth;
  vec2 haloCoord = fract(texcoord + haloVec);
  float haloWeight = length(vec2(0.5) - haloCoord) / edgeLen;
  haloWeight = pow(1.0 - haloWeight, 5.0);
  vec3 halo = tlTextureDistorted(haloCoord, dir, distortion * 1.35);
  features += tlThreshold(halo, ghostThreshold * 0.92) * haloWeight * 1.15;

  float radial = length(texcoord - vec2(0.5)) / edgeLen;
  features *= tlLensColorGradient(radial);

  vec3 blurred = features * 0.42;
  blurred += tlThreshold(texture2D(inputBuffer, fract(texcoord + ghostVec * 0.5)).rgb, ghostThreshold) * 0.16;
  blurred += tlThreshold(texture2D(inputBuffer, fract(texcoord + ghostVec * 2.2)).rgb, ghostThreshold) * 0.14;
  blurred += tlThreshold(texture2D(inputBuffer, fract(texcoord + ghostVec * 3.6)).rgb, ghostThreshold) * 0.11;
  blurred += tlThreshold(texture2D(inputBuffer, fract(texcoord - ghostVec * 0.35)).rgb, ghostThreshold) * 0.09;
  features = blurred;

  col += features * flareIntensity;
  outputColor = vec4(col, inputColor.a);
}
`;

export class ThinLensScreenSpaceLensFlareEffect extends Effect {
  constructor() {
    super('ThinLensScreenSpaceLensFlareEffect', SCREEN_SPACE_LENS_FLARE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['flareIntensity', new Uniform(0)],
        ['ghostDispersal', new Uniform(0.36)],
        ['ghostThreshold', new Uniform(0.62)],
        ['haloWidth', new Uniform(0.52)],
        ['chromaDistortion', new Uniform(2.8)],
      ]),
    });
  }

  update() {
    const intensity = this.uniforms.get('flareIntensity');
    if (!intensity) return;

    const s = thinLensSunFlareState.strength;
    intensity.value = s * 0.28;

    const threshold = this.uniforms.get('ghostThreshold');
    if (threshold) {
      threshold.value = 0.72 - s * 0.22;
    }

    const dispersal = this.uniforms.get('ghostDispersal');
    if (dispersal) {
      dispersal.value = 0.28 + s * 0.14;
    }
  }
}

export const ThinLensScreenSpaceLensFlare = createEffectComponent(
  ThinLensScreenSpaceLensFlareEffect,
);
