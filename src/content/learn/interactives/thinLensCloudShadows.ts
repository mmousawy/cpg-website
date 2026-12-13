/**
 * Clouds adapted from StillTravelling / Shadertoy tdSXzD (3D fBm + cloud mask).
 * Full atmosphere ray-march is skipped for perf; sky is gradient + cloud density.
 * Keep TL_GROUND_Y in sync with GROUND_Y in thinLensSceneShared.ts
 */

import {
  ShaderChunk,
  Vector3,
  type Material,
  type MeshStandardMaterial,
  type MeshLambertMaterial,
} from 'three';

/** Shared across every cloud-aware shader. */
export const cloudShadowTimeUniform = { value: 0 };

/** World-space sun direction (matches sky disk). Updated each frame. */
export const sunDirectionUniform = { value: new Vector3(0.22, 0.7, 0.82).normalize() };

/** 0.08 dusk → 1 noon. Drive lights + unlit shaders with the sky wave. */
export const sunDayFactorUniform = { value: 1 };

export function sunDayFactorFromY(sunY: number): number {
  return Math.min(1, Math.max(0.08, sunY * 1.55));
}

/**
 * Shadertoy mouse → Ds, as a slow elevation/azimuth wave (always above horizon).
 */
export function thinLensSunDirection(_time: number, target: Vector3): Vector3 {
  return target.set(0.22, 0.7, 0.82).normalize();
}

/**
 * @see https://www.shadertoy.com/view/tdSXzD — fnoise + cloud(), hash 3D noise (no iChannel0).
 */
export const CLOUD_SHADOW_GLSL = /* glsl */ `
const float TL_GROUND_Y = -70.0;
const float TL_CLOUDY = 0.5;
const float TL_HAZE = 0.1;
const float TL_RAINMULTI = 5.0;
const float TL_R0 = 6360e3;
const float TL_CAM_H = 5e1;
const float TL_CLOUD_H0 = 5e3;
const float TL_CLOUD_H1 = 8e3;
const float TL_CLOUD_NOISE = 2e-4;
const float TL_CLOUD_TIME = 0.07;

float tlHash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/** IQ-style value noise (replaces texture Lod in the original). */
float tlNoise3(vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = tlHash13(p + vec3(0.0, 0.0, 0.0));
  float n100 = tlHash13(p + vec3(1.0, 0.0, 0.0));
  float n010 = tlHash13(p + vec3(0.0, 1.0, 0.0));
  float n110 = tlHash13(p + vec3(1.0, 1.0, 0.0));
  float n001 = tlHash13(p + vec3(0.0, 0.0, 1.0));
  float n101 = tlHash13(p + vec3(1.0, 0.0, 1.0));
  float n011 = tlHash13(p + vec3(0.0, 1.0, 1.0));
  float n111 = tlHash13(p + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float tlFnoise3(vec3 p, float t) {
  t *= TL_CLOUD_TIME;
  p *= 0.25;
  float f = 0.0;
  f = 0.5000 * tlNoise3(p); p = p * 3.02; p.y -= t * 0.1;
  f += 0.2500 * tlNoise3(p); p = p * 3.03; p.y += t * 0.06;
  f += 0.1250 * tlNoise3(p); p = p * 3.01;
  f += 0.0625 * tlNoise3(p); p = p * 3.03;
  f += 0.03125 * tlNoise3(p); p = p * 3.02;
  f += 0.015625 * tlNoise3(p);
  return f;
}

/** Exact Shadertoy cloud() (tdSXzD). */
float tlCloudST(vec3 p, float t) {
  float cld = tlFnoise3(p * TL_CLOUD_NOISE, t) + TL_CLOUDY * 0.1;
  cld = smoothstep(0.44, 0.64, cld);
  cld *= cld * (5.0 * TL_RAINMULTI);
  return cld + TL_HAZE;
}

vec3 tlCloudWind(float t) {
  return vec3(t * 48.0, 0.0, t * 56.0);
}

/** Paused daytime sun (dynamic sky wave off). */
vec3 thinLensSunDir(float time) {
  return normalize(vec3(0.22, 0.70, 0.82));
}

/** Shadertoy escape() — far intersection with a sphere. */
float tlEscape(vec3 p, vec3 d, float radius, vec3 center) {
  vec3 v = p - center;
  float b = dot(v, d);
  float c = dot(v, v) - radius * radius;
  float det2 = b * b - c;
  if (det2 < 0.0) return -1.0;
  float det = sqrt(det2);
  float t1 = -b - det;
  float t2 = -b + det;
  return (t1 >= 0.0) ? t1 : t2;
}

float tlSampleCloudAt(vec3 pos, float t) {
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  float h = length(pos - planetC) - TL_R0;
  if (h <= TL_CLOUD_H0 || h >= TL_CLOUD_H1) return 0.0;
  float cld = tlCloudST(pos + tlCloudWind(t), t) * TL_CLOUDY;
  cld *= sin(3.1415 * (h - TL_CLOUD_H0) / TL_CLOUD_H0) * TL_CLOUDY;
  return max(cld, 0.0);
}

float tlPerlinFbm(vec2 p) {
  return tlNoise3(vec3(p.x, p.y, 0.0));
}

vec2 thinLensCloudDriftUv(vec2 worldXZ, float time) {
  return worldXZ * 0.00235 + vec2(time * 0.011, time * 0.0045);
}

float thinLensCloudBanksFromUv(vec2 uv) {
  return 0.0;
}

float thinLensCloudCoverWorld(vec2 worldXZ, float time) {
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  vec3 pos = vec3(worldXZ.x * 18.0, TL_CAM_H + TL_CLOUD_H0 + 800.0, worldXZ.y * 18.0);
  return clamp(tlSampleCloudAt(pos, time), 0.0, 1.0);
}

/**
 * Shadertoy densities() cloud path: camera at 50 m, hit the 5–8 km spherical
 * shell around the planet, sample cloud() along that segment.
 */
float thinLensCloudCoverSky(vec3 cameraPos, vec3 dir, float groundY, float time) {
  vec3 d = normalize(dir);
  if (d.y < 0.0) return 0.0;
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  vec3 O = vec3(0.0, TL_CAM_H, 0.0);
  float t0 = tlEscape(O, d, TL_R0 + TL_CLOUD_H0, planetC);
  float t1 = tlEscape(O, d, TL_R0 + TL_CLOUD_H1, planetC);
  if (t0 < 0.0 || t1 < 0.0) return 0.0;
  vec3 pA = O + d * mix(t0, t1, 0.25);
  vec3 pB = O + d * mix(t0, t1, 0.50);
  vec3 pC = O + d * mix(t0, t1, 0.75);
  float dens = (tlSampleCloudAt(pA, time) + tlSampleCloudAt(pB, time) + tlSampleCloudAt(pC, time)) / 3.0;
  return clamp(dens, 0.0, 1.0);
}

float thinLensCloudShadow(vec2 worldXZ, float time) {
  float dens = thinLensCloudCoverWorld(worldXZ, time);
  return mix(1.0, 0.74, dens);
}
`;

type PatchableMaterial = Material & {
  userData: Record<string, unknown>;
  onBeforeCompile?: (shader: {
    uniforms: Record<string, { value: unknown }>;
    vertexShader: string;
    fragmentShader: string;
  }) => void;
  customProgramCacheKey?: () => string;
};

const DIR_SHADOW_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';

const DIR_SHADOW_CLOUD_COMPOSE = /* glsl */ `float tlMapShadow = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		float tlDens = thinLensCloudCoverWorld(vCloudWorldPos.xz, uCloudTime);
		directLight.color *= tlMapShadow * mix(1.0, 0.74, tlDens);`;

/**
 * Cloud dapples on Lambert / Standard. Tree shadow maps stay, but are lifted
 * so they aren’t much darker than the cloud layer.
 */
export function applyCloudShadows(material: Material): void {
  const mat = material as PatchableMaterial;
  if (mat.userData.thinLensCloudShadows) return;
  mat.userData.thinLensCloudShadows = true;

  const prev = mat.onBeforeCompile?.bind(mat);
  mat.onBeforeCompile = (shader) => {
    prev?.(shader);
    shader.uniforms.uCloudTime = cloudShadowTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec3 vCloudWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
{
  vec4 cloudWp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  cloudWp = instanceMatrix * cloudWp;
  #endif
  vCloudWorldPos = (modelMatrix * cloudWp).xyz;
}`,
      );

    const lightsBegin = ShaderChunk.lights_fragment_begin.replace(
      DIR_SHADOW_LINE,
      DIR_SHADOW_CLOUD_COMPOSE,
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
${CLOUD_SHADOW_GLSL}
uniform float uCloudTime;
varying vec3 vCloudWorldPos;`,
      )
      .replace('#include <lights_fragment_begin>', lightsBegin);
  };

  mat.customProgramCacheKey = () => 'thinLensCloudShadows-v28-st';
}

export function cloudShadowMultiplyGlsl(
  worldXzExpr: string,
  timeUniform = 'uCloudTime',
): string {
  return `thinLensCloudShadow(${worldXzExpr}, ${timeUniform})`;
}

export type CloudAwareLambert = MeshLambertMaterial;
export type CloudAwareStandard = MeshStandardMaterial;
