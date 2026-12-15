import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform } from 'three';

import { fieldCameraShutterFlashState } from './fieldCameraShutterFlashState';
import {
  FLARE_GEOMETRY_DEPTH_MAX,
  FLARE_SKY_DEPTH_MIN,
  thinLensProceduralLensFlareState,
} from './thinLensSunFlareEffect';

/**
 * Peter Eke lens flare (Shadertoy lsBGDK) + shutter dim. Flare is screen-space
 * (drawn over the whole frame, including trees). Depth only picks the blend:
 * sky dome gets full iris color; geometry gets capped warm gray so hue is not
 * replaced. Sky depth band matches fog. Sun tint is warm yellow.
 */
const SENSOR_FINALE_FRAGMENT = /* glsl */ `
uniform float uDim;
uniform vec2 lensPosition;
uniform float flareStrength;
uniform float flareGeomScale;
uniform float flareApertureGain;
uniform float flareSunOcclusion;
uniform float uFlareGeomDepthMax;
uniform float uFlareSkyDepthMin;

float tlFlareHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float tlFlareNoise(vec2 t) {
  vec2 i = floor(t);
  vec2 f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  float a = tlFlareHash(i);
  float b = tlFlareHash(i + vec2(1.0, 0.0));
  float c = tlFlareHash(i + vec2(0.0, 1.0));
  float d = tlFlareHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float tlFlareNoise1d(float t) {
  return tlFlareNoise(vec2(t, 0.0));
}

vec2 tlFlareShadertoyUv(vec2 uv01) {
  float aspect = resolution.x / max(resolution.y, 1.0);
  return vec2((uv01.x - 0.5) * aspect, uv01.y - 0.5);
}

/** Broad sun glow (f0). Not the iris ghosts. */
float tlFlareHalo(vec2 uv, vec2 pos) {
  vec2 main = uv - pos;
  float ang = atan(main.x, main.y);
  float dist = pow(length(main), 0.1);
  float f0 = 1.0 / (length(main) * 16.0 + 1.0);
  f0 = f0 + f0 * (sin(tlFlareNoise1d(sin(ang * 2.0 + pos.x) * 4.0 - cos(ang * 3.0 + pos.y)) * 16.0) * 0.1 + dist * 0.1 + 0.8);
  return f0;
}

/** Chromatic iris ghosts (f2-f6), same pos as the Shadertoy example. */
vec3 tlFlareGhosts(vec2 uv, vec2 pos) {
  vec2 uvd = uv * length(uv);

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
  c = c * 1.3 - vec3(length(uvd) * 0.05);
  return c;
}

vec3 tlFlareCc(vec3 color, float factor, float factor2) {
  float w = color.x + color.y + color.z;
  return mix(color, vec3(w) * factor, w * factor2);
}

/** Warm sun disk / iris (slightly yellow, not blue-white). */
vec3 tlFlareSunTint(vec3 rgb) {
  return rgb * vec3(1.52, 1.34, 0.84);
}

float tlFlareLuma(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

vec3 tlFlareWarmGray(float luma) {
  return vec3(luma) * vec3(1.07, 1.0, 0.9);
}

/** Screen-style lift — keeps hue on dark foliage better than additive gray. */
vec3 tlFlareScreen(vec3 base, vec3 flare) {
  return 1.0 - (1.0 - base) * (1.0 - flare);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec3 col = inputColor.rgb;

  float occl = clamp(flareSunOcclusion, 0.0, 1.0);
  if (flareStrength > 1e-5 && occl > 0.001) {
    vec2 flareUV = tlFlareShadertoyUv(uv);
    vec2 sunPos = tlFlareShadertoyUv(lensPosition);
    // Halo stays on the sun. Aperture only spreads the iris ghosts along that axis.
    vec2 ghostPos = sunPos * clamp(flareGeomScale, 0.65, 1.25);

    vec3 ghosts = tlFlareGhosts(flareUV, ghostPos);
    float halo = tlFlareHalo(flareUV, sunPos);
    float grain = tlFlareNoise(uv * resolution) * 0.015;

    vec3 ghostRgb = max(vec3(1.4, 1.2, 1.0) * max(ghosts, vec3(0.0)) - vec3(grain), vec3(0.0));
    ghostRgb = max(tlFlareCc(ghostRgb, 0.48, 0.12), vec3(0.0));
    ghostRgb = tlFlareSunTint(ghostRgb);

    vec3 haloRgb = max(vec3(1.4, 1.2, 1.0) * halo - vec3(grain), vec3(0.0));
    haloRgb = max(tlFlareCc(haloRgb, 0.46, 0.14), vec3(0.0));
    haloRgb = tlFlareSunTint(haloRgb);

    float viewZ = getViewZ(depth);
    float eyeDist = max(-viewZ, 0.0);
    float sky = smoothstep(uFlareGeomDepthMax, uFlareSkyDepthMin, eyeDist);

    float ghostPeak = max(ghosts.r, max(ghosts.g, ghosts.b));
    // Screen-space overlay: cores sit on geometry as well as sky.
    float ghostVis = smoothstep(0.06, 0.28, ghostPeak);

    float gain = flareStrength * flareApertureGain * occl;
    vec3 ghostAdd = ghostRgb * gain * 1.35 * ghostVis;
    vec3 haloAdd = haloRgb * gain * 0.58;

    float sceneLuma = tlFlareLuma(max(col, vec3(0.0)));
    float ghostLuma = tlFlareLuma(ghostAdd);
    float geomGhostL = min(ghostLuma, sceneLuma * 0.52 + 0.02);
    vec3 geomGhost = tlFlareWarmGray(geomGhostL);
    col = mix(tlFlareScreen(col, geomGhost), col + ghostAdd, sky);

    float haloLuma = tlFlareLuma(haloAdd);
    float geomHaloL = min(haloLuma, sceneLuma * 0.68 + 0.028);
    vec3 geomHalo = tlFlareWarmGray(geomHaloL);
    col = mix(tlFlareScreen(col, geomHalo), col + haloAdd, sky);
  }

  if (uDim > 0.001) {
    float shade = mix(1.0, 0.42, clamp(uDim, 0.0, 1.0));
    col *= shade;
  }

  outputColor = vec4(col, inputColor.a);
}
`;

export class ThinLensShutterDimEffect extends Effect {
  constructor() {
    super('ThinLensShutterDimEffect', SENSOR_FINALE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['uDim', new Uniform(0)],
        ['lensPosition', new Uniform(thinLensProceduralLensFlareState.lensPosition)],
        ['flareStrength', new Uniform(0)],
        ['flareGeomScale', new Uniform(0.72)],
        ['flareApertureGain', new Uniform(0.5)],
        ['flareSunOcclusion', new Uniform(1)],
        ['uFlareGeomDepthMax', new Uniform(FLARE_GEOMETRY_DEPTH_MAX)],
        ['uFlareSkyDepthMin', new Uniform(FLARE_SKY_DEPTH_MIN)],
      ]),
    });
  }

  update(): void {
    const dim = this.uniforms.get('uDim');
    if (dim) dim.value = fieldCameraShutterFlashState.dim;

    const flare = thinLensProceduralLensFlareState;
    const lensPosition = this.uniforms.get('lensPosition');
    const flareStrength = this.uniforms.get('flareStrength');
    const flareGeomScale = this.uniforms.get('flareGeomScale');
    const flareApertureGain = this.uniforms.get('flareApertureGain');
    const flareSunOcclusion = this.uniforms.get('flareSunOcclusion');
    if (lensPosition) lensPosition.value.copy(flare.lensPosition);
    if (flareStrength) flareStrength.value = flare.flareStrength;
    if (flareGeomScale) flareGeomScale.value = flare.flareGeomScale;
    if (flareApertureGain) flareApertureGain.value = flare.flareApertureGain;
    if (flareSunOcclusion) flareSunOcclusion.value = flare.flareSunOcclusion;
  }
}

export const ThinLensShutterDim = createEffectComponent(ThinLensShutterDimEffect);
