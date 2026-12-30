/**
 * Shared sun-flare drive state and Shadertoy 4sX3Rs overlay.
 * Occlusion and aim fade are written by {@link ThinLensLensFlareDrive}.
 *
 * @see https://www.shadertoy.com/view/4sX3Rs
 */

import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/** Written each frame before EffectComposer renders. */
export const thinLensProceduralLensFlareState = {
  /** Sun in NDC (−1–1). Shader UV uses `lensNdc * 0.5` so the frame center is 0. */
  lensNdc: new Vector2(0, 0),
  flareStrength: 0,
  flareSunOcclusion: 1,
  flareApertureGain: 0.5,
  screenRes: new Vector2(1, 1),
};

/**
 * Overlay gain after the wide Shadertoy lobe is rolled off. The raw shader is
 * authored on black; adding the full f0 pedestal clips a daylight sky.
 */
const LENS_FLARE_EXPOSURE = 0.70;

/**
 * Port of musk / icecool 4sX3Rs. `iChannel0` noise is replaced with value
 * noise that uses a non-sine hash so long-running `time` cannot band.
 *
 * UV stays in viewfinder space, so ghosts and corona keep the same frame size
 * at every focal length. Extra veiling glare follows look angle, not zoom.
 */
const SHADERTOY_LENS_FLARE_FRAGMENT = /* glsl */ `
uniform vec2 uLensNdc;
uniform float uVisibility;
uniform float uExposure;

float tlFlareHash(vec2 p) {
  p = mod(p, vec2(256.0));
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(float t) {
  t = mod(t, 256.0);
  float i = floor(t);
  float f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  return mix(tlFlareHash(vec2(i, 0.0)), tlFlareHash(vec2(i + 1.0, 0.0)), f);
}

float noise(vec2 t) {
  // Slow drift only: the old 1:1 time offset boiled the corona.
  vec2 p = t + vec2(mod(time * 0.11, 64.0));
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = tlFlareHash(i);
  float b = tlFlareHash(i + vec2(1.0, 0.0));
  float c = tlFlareHash(i + vec2(0.0, 1.0));
  float d = tlFlareHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 lensflare(vec2 uv, vec2 pos, out float corona) {
  vec2 main = uv - pos;
  vec2 uvd = uv * (length(uv));

  float ang = atan(main.y, main.x);
  float dist = length(main);
  dist = pow(max(dist, 1e-5), 0.1);
  // Broader, slower corona: fewer angular lobes, weaker noise warp.
  float n = noise(vec2((ang - time / 38.0) * 6.5, dist * 10.0));

  float f0 = 1.0 / (length(uv - pos) * 16.0 + 1.0);
  f0 = f0 + f0 * (sin((ang + time / 72.0 + noise(abs(ang) + n / 2.0) * 0.65) * 8.0) * 0.055 + dist * 0.08 + 0.8);
  corona = f0;

  float f2 = max(1.0 / (1.0 + 32.0 * pow(length(uvd + 0.8 * pos), 2.0)), 0.0) * 0.25;
  float f22 = max(1.0 / (1.0 + 32.0 * pow(length(uvd + 0.85 * pos), 2.0)), 0.0) * 0.23;
  float f23 = max(1.0 / (1.0 + 32.0 * pow(length(uvd + 0.9 * pos), 2.0)), 0.0) * 0.21;

  vec2 uvx = mix(uv, uvd, -0.5);

  float f4 = max(0.01 - pow(length(uvx + 0.4 * pos), 2.4), 0.0) * 6.0;
  float f42 = max(0.01 - pow(length(uvx + 0.45 * pos), 2.4), 0.0) * 5.0;
  float f43 = max(0.01 - pow(length(uvx + 0.5 * pos), 2.4), 0.0) * 3.0;

  uvx = mix(uv, uvd, -0.4);

  float f5 = max(0.01 - pow(length(uvx + 0.2 * pos), 5.5), 0.0) * 2.0;
  float f52 = max(0.01 - pow(length(uvx + 0.4 * pos), 5.5), 0.0) * 2.0;
  float f53 = max(0.01 - pow(length(uvx + 0.6 * pos), 5.5), 0.0) * 2.0;

  uvx = mix(uv, uvd, -0.5);

  float f6 = max(0.01 - pow(length(uvx - 0.3 * pos), 1.6), 0.0) * 6.0;
  float f62 = max(0.01 - pow(length(uvx - 0.325 * pos), 1.6), 0.0) * 3.0;
  float f63 = max(0.01 - pow(length(uvx - 0.35 * pos), 1.6), 0.0) * 5.0;

  vec3 c = vec3(0.0);
  // f2 is a wide on-axis lobe; keep the RGB split but stop it flooding sky.
  c.r += f2 * 0.42 + f4 + f5 + f6;
  c.g += f22 * 0.42 + f42 + f52 + f62;
  c.b += f23 * 0.42 + f43 + f53 + f63;
  return c;
}

vec3 cc(vec3 color, float factor, float factor2) {
  float w = color.x + color.y + color.z;
  return mix(color, vec3(w) * factor, clamp(w * factor2, 0.0, 1.0));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uVisibility <= 0.001) {
    outputColor = inputColor;
    return;
  }

  vec2 flareUv = uv - 0.5;
  flareUv.x *= aspect;

  vec2 pos = uLensNdc * 0.5;
  pos.x *= aspect;

  float corona = 0.0;
  vec3 ghosts = lensflare(flareUv, pos, corona);
  float radialCore = length(flareUv - pos);
  float pedestal = 1.0 / (radialCore * 16.0 + 1.0);
  float spikes = max(corona - pedestal * 1.78, 0.0);
  float core = pow(1.0 / (radialCore * 42.0 + 1.0), 1.35);
  // Soft circular bloom with no hard rim. Size stays locked to the frame.
  float halo = 1.0 / (1.0 + radialCore * radialCore * 16.0);
  halo *= halo;

  // Daylight composite: tight core, wide halo, Shadertoy spikes/ghosts.
  vec3 flare = ghosts * 2.15 + vec3(core * 0.86 + halo * 0.18 + spikes * 1.45);
  flare = vec3(1.4, 1.2, 1.0) * flare;
  flare = cc(flare, 0.5, 0.1);
  flare *= uExposure * uVisibility;
  vec3 lit = inputColor.rgb + flare * (vec3(1.0) - 0.22 * inputColor.rgb);

  // Mild veiling from look angle / sun proximity. Zoom does not raise this.
  float towardSun = 1.0 / (radialCore * 1.8 + 1.0);
  float glare = uVisibility * towardSun;
  vec3 warmWhite = vec3(1.0, 0.982, 0.945);
  lit += warmWhite * glare * 0.08;
  lit *= 1.0 + glare * 0.10;
  lit = min(lit, vec3(1.0));

  outputColor = vec4(lit, inputColor.a);
}
`;

export class ThinLensShadertoyLensFlareEffect extends Effect {
  constructor() {
    super('ThinLensShadertoyLensFlareEffect', SHADERTOY_LENS_FLARE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uLensNdc', new Uniform(new Vector2(0, 0))],
        ['uVisibility', new Uniform(0)],
        ['uExposure', new Uniform(LENS_FLARE_EXPOSURE)],
      ]),
    });
  }

  update(): void {
    const flare = thinLensProceduralLensFlareState;
    const lens = this.uniforms.get('uLensNdc');
    if (lens?.value instanceof Vector2) {
      lens.value.copy(flare.lensNdc);
    }

    const visibility = this.uniforms.get('uVisibility');
    if (visibility) {
      visibility.value = Math.min(
        1,
        Math.max(
          0,
          flare.flareStrength * flare.flareSunOcclusion * flare.flareApertureGain,
        ),
      );
    }

    const exposure = this.uniforms.get('uExposure');
    if (exposure) exposure.value = LENS_FLARE_EXPOSURE;
  }
}

export const ThinLensShadertoyLensFlare = createEffectComponent(
  ThinLensShadertoyLensFlareEffect,
);
