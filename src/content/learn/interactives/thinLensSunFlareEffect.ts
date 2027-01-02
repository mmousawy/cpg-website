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
  focalLength: 16,
  screenRes: new Vector2(1, 1),
};

/** Display gain on top of the ACES meadow. Tuned so corona and RGB ghosts stay readable. */
const LENS_FLARE_EXPOSURE = 0.38;
/** Wide-angle reference: corona size at 16 mm matches the original viewfinder UV. */
const FLARE_ZOOM_REF_MM = 16;

/**
 * Direct port of musk / icecool 4sX3Rs. `iChannel0` noise is replaced with
 * value noise so both `noise(float)` and `noise(vec2)` exist in this pass.
 *
 * Ghosts stay in viewfinder space. The sun corona is evaluated in zoom-scaled
 * UV so it grows with the projected sky disk.
 */
const SHADERTOY_LENS_FLARE_FRAGMENT = /* glsl */ `
uniform vec2 uLensNdc;
uniform float uVisibility;
uniform float uExposure;
uniform float uFocalLength;

float tlFlareHash(float n) {
  return fract(sin(n) * 43758.5453123);
}

float tlFlareHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(float t) {
  float i = floor(t);
  float f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  return mix(tlFlareHash(i), tlFlareHash(i + 1.0), f);
}

float noise(vec2 t) {
  vec2 p = t + vec2(time);
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = tlFlareHash(i);
  float b = tlFlareHash(i + vec2(1.0, 0.0));
  float c = tlFlareHash(i + vec2(0.0, 1.0));
  float d = tlFlareHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 lensflare(vec2 uv, vec2 pos, float zoomScale) {
  vec2 uvd = uv * (length(uv));

  // Sun-local UV: divide the offset by zoom so the corona tracks the disk.
  vec2 sunUv = pos + (uv - pos) / max(zoomScale, 1.0);
  vec2 main = sunUv - pos;
  float ang = atan(main.y, main.x);
  float dist = length(main);
  dist = pow(dist, 0.1);
  float n = noise(vec2((ang - time / 9.0) * 16.0, dist * 32.0));

  float f0 = 1.0 / (length(sunUv - pos) * 16.0 + 1.0);
  f0 = f0 + f0 * (sin((ang + time / 18.0 + noise(abs(ang) + n / 2.0) * 2.0) * 12.0) * 0.1 + dist * 0.1 + 0.8);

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
  c.r += f2 + f4 + f5 + f6;
  c.g += f22 + f42 + f52 + f62;
  c.b += f23 + f43 + f53 + f63;
  c += vec3(f0);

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

  float zoomScale = max(uFocalLength, 16.0) / 16.0;
  vec3 color = vec3(1.4, 1.2, 1.0) * lensflare(flareUv, pos, zoomScale);
  color = cc(color, 0.5, 0.1);
  color *= uExposure * uVisibility;

  outputColor = vec4(inputColor.rgb + color, inputColor.a);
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
        ['uFocalLength', new Uniform(FLARE_ZOOM_REF_MM)],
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

    const focalLength = this.uniforms.get('uFocalLength');
    if (focalLength) {
      focalLength.value = Math.max(flare.focalLength, FLARE_ZOOM_REF_MM);
    }
  }
}

export const ThinLensShadertoyLensFlare = createEffectComponent(
  ThinLensShadertoyLensFlareEffect,
);
