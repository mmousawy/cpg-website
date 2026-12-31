/**
 * Clouds adapted from StillTravelling / Shadertoy tdSXzD (3D fBm + cloud mask).
 * Full atmosphere ray-march is skipped for perf; sky is gradient + cloud density.
 * Keep TL_GROUND_Y in sync with GROUND_Y in thinLensSceneShared.ts
 */

import {
  ShaderChunk,
  Vector2,
  Vector3,
  type DataTexture,
  type Material,
  type MeshStandardMaterial,
  type MeshLambertMaterial,
} from 'three';

import { getCloudShadowTexture } from './thinLensMeadowTextures';

/** Shared across every cloud-aware shader. */
export const cloudShadowTimeUniform = { value: 0 };

/** Per page load — offsets procedural cloud layout (declared in CLOUD_SHADOW_GLSL). */
export const cloudLayoutSeedUniform = { value: new Vector2() };

let cloudShadowMapUniform: { value: DataTexture } | null = null;

/** Shared scrolling grayscale tile sampled by every ground-level cloud shadow. */
export function getCloudShadowMapUniform(): { value: DataTexture } {
  if (!cloudShadowMapUniform) {
    cloudShadowMapUniform = { value: getCloudShadowTexture() };
  }
  return cloudShadowMapUniform;
}

let cloudLayoutSeedReady = false;

export function ensureCloudLayoutSeed(): void {
  if (cloudLayoutSeedReady) return;
  cloudLayoutSeedReady = true;
  cloudLayoutSeedUniform.value.set(
    40 + Math.random() * 14_000,
    40 + Math.random() * 14_000,
  );
}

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
uniform float uCloudTime;
uniform vec2 uCloudSeed;
uniform sampler2D uCloudMap;
const float TL_GROUND_Y = -70.0;
/** Sky + ground shadow coverage (lower = less cloud). Original Shadertoy: 0.38. */
const float TL_CLOUDY = 0.30;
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
  cld = smoothstep(0.50, 0.72, cld);
  cld *= cld * (5.0 * TL_RAINMULTI);
  return cld + TL_HAZE;
}

vec3 tlCloudWind(float t) {
  return vec3(t * 48.0, 0.0, t * 56.0);
}

vec3 tlCloudSeedShift() {
  return vec3(
    uCloudSeed.x,
    uCloudSeed.y * 0.37,
    uCloudSeed.x * 0.19 + uCloudSeed.y * 0.53
  ) * 920.0;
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
  float cld = tlCloudST(pos + tlCloudWind(t) + tlCloudSeedShift(), t) * TL_CLOUDY;
  cld *= sin(3.1415 * (h - TL_CLOUD_H0) / TL_CLOUD_H0) * TL_CLOUDY;
  return max(cld, 0.0);
}

// Softer macro shape for sky dome; ground shadows still use tlCloudST.
float tlCloudSTSky(vec3 p, float t) {
  float cld = tlFnoise3(p * TL_CLOUD_NOISE * 0.50, t) + TL_CLOUDY * 0.1;
  cld = smoothstep(0.34, 0.80, cld);
  cld *= cld * (3.0 * TL_RAINMULTI);
  return cld + TL_HAZE * 0.42;
}

float tlSampleCloudAtSky(vec3 pos, float t) {
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  float h = length(pos - planetC) - TL_R0;
  if (h <= TL_CLOUD_H0 || h >= TL_CLOUD_H1) return 0.0;
  float cld = tlCloudSTSky(pos + tlCloudWind(t) + tlCloudSeedShift(), t) * TL_CLOUDY;
  cld *= sin(3.1415 * (h - TL_CLOUD_H0) / TL_CLOUD_H0) * TL_CLOUDY;
  return max(cld, 0.0);
}

/** Wider tent filter — reduces spotty single-sample noise on the dome. */
float tlSampleCloudAtSkyFiltered(vec3 pos, vec3 rayD, float time) {
  vec3 tangent = normalize(cross(rayD, vec3(0.0, 1.0, 0.0)) + vec3(0.04, 0.0, 0.02));
  vec3 bitangent = normalize(cross(rayD, tangent));
  float r = 540.0;
  float s = tlSampleCloudAtSky(pos, time);
  s += tlSampleCloudAtSky(pos + tangent * r, time);
  s += tlSampleCloudAtSky(pos - tangent * r, time);
  s += tlSampleCloudAtSky(pos + bitangent * r, time);
  s += tlSampleCloudAtSky(pos - bitangent * r, time);
  return s * 0.2;
}

float tlPerlinFbm(vec2 p) {
  return tlNoise3(vec3(p.x, p.y, 0.0));
}

vec2 thinLensCloudDriftUv(vec2 worldXZ, float time) {
  vec2 seed = uCloudSeed * 0.00041;
  return worldXZ * 0.00105 + seed + vec2(time * 0.0038, time * 0.0022);
}

float thinLensCloudMapBlur(vec2 uv) {
  float r = 0.022;
  float s = texture2D(uCloudMap, uv).r * 0.28;
  s += texture2D(uCloudMap, uv + vec2( r,  0.0)).r * 0.12;
  s += texture2D(uCloudMap, uv + vec2(-r,  0.0)).r * 0.12;
  s += texture2D(uCloudMap, uv + vec2( 0.0,  r)).r * 0.12;
  s += texture2D(uCloudMap, uv + vec2( 0.0, -r)).r * 0.12;
  s += texture2D(uCloudMap, uv + vec2( r,  r) * 0.72).r * 0.06;
  s += texture2D(uCloudMap, uv + vec2(-r,  r) * 0.72).r * 0.06;
  s += texture2D(uCloudMap, uv + vec2( r, -r) * 0.72).r * 0.06;
  s += texture2D(uCloudMap, uv + vec2(-r, -r) * 0.72).r * 0.06;
  return s;
}

/** Scrolling 2D coverage: large banks plus a slower inner breakup. */
float thinLensCloudCoverWorld(vec2 worldXZ, float time) {
  vec2 uv = thinLensCloudDriftUv(worldXZ, time);
  float banks = thinLensCloudMapBlur(uv);
  float inner = thinLensCloudMapBlur(
    uv * 1.85 + vec2(time * 0.0016, -time * 0.0011) + 0.31
  );
  float cover = banks * 0.78 + inner * 0.22;
  return smoothstep(0.16, 0.78, cover);
}

/**
 * Shadertoy densities() cloud path: camera at 50 m, one sample through the 5–8 km shell.
 */
float thinLensCloudCoverSky(vec3 cameraPos, vec3 dir, float groundY, float time) {
  vec3 d = normalize(dir);
  if (d.y <= 0.0) return 0.0;
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  vec3 O = vec3(0.0, TL_CAM_H, 0.0);
  float t0 = tlEscape(O, d, TL_R0 + TL_CLOUD_H0, planetC);
  float t1 = tlEscape(O, d, TL_R0 + TL_CLOUD_H1, planetC);
  if (t0 < 0.0 || t1 < 0.0) return 0.0;
  vec3 p = O + d * mix(t0, t1, 0.5);
  float dens = tlSampleCloudAt(p, time);
  dens *= smoothstep(0.0, 0.28, d.y);
  return clamp(dens, 0.0, 1.0);
}

/**
 * Sky dome clouds: short view march through the shell + sun-beer, with
 * powder darkening on thin edges (no silhouette self-shadow outlines).
 */
vec4 thinLensCloudSkyMarch(vec3 cameraPos, vec3 dir, vec3 sun, float time) {
  vec3 d = normalize(dir);
  if (d.y <= 0.0) return vec4(0.0);
  vec3 planetC = vec3(0.0, -TL_R0, 0.0);
  vec3 sunD = normalize(sun);
  float t0 = tlEscape(cameraPos, d, TL_R0 + TL_CLOUD_H0, planetC);
  float t1 = tlEscape(cameraPos, d, TL_R0 + TL_CLOUD_H1, planetC);
  if (t0 < 0.0 || t1 < 0.0) return vec4(0.0);

  float horizonFade = smoothstep(0.0, 0.30, d.y);
  float cosViewSun = dot(d, sunD);
  float skySunSide = smoothstep(-0.38, 0.52, cosViewSun);
  float skyAway = smoothstep(0.12, -0.58, cosViewSun);
  float span = t1 - t0;
  float stepLen = span * 0.25;
  float sigma = 0.00019;
  // Stronger powder toward the sun; keep the far-sky gray and silver lobe.
  float powderAmt = mix(0.28, 0.70, skySunSide);

  float transmittance = 1.0;
  vec3 radiance = vec3(0.0);
  float peakDens = 0.0;

  for (float i = 0.0; i < 4.0; i += 1.0) {
    float ti = t0 + stepLen * (i + 0.5);
    vec3 p = cameraPos + d * ti;
    float dens = tlSampleCloudAtSky(p, time) * horizonFade;
    peakDens = max(peakDens, dens);

    float od = dens * sigma * stepLen;
    float scatterAmt = 1.0 - exp(-od);

    float sunAlong = tlSampleCloudAtSky(p + sunD * 460.0, time);
    sunAlong += tlSampleCloudAtSky(p + sunD * 920.0, time);
    float sunTrans = exp(-sunAlong * 0.28);
    float sunLight = mix(0.48, 1.0, sunTrans);
    // Thin samples scatter little light in; cores stay near full brightness.
    float powder = 1.0 - exp(-dens * 4.6);
    sunLight *= mix(1.0, powder, powderAmt);

    vec3 shellN = normalize(p - planetC);
    float hemi = mix(0.78, 1.0, pow(max(dot(shellN, sunD), 0.0), 0.28));
    hemi *= mix(0.78, 1.04, skySunSide);

    float phase = 1.0 + pow(max(cosViewSun, 0.0), 4.0) * 0.14;
    vec3 cloudCol = vec3(0.91, 0.94, 0.98) * sunLight * hemi * phase;
    cloudCol = mix(cloudCol * vec3(0.66, 0.69, 0.72), cloudCol, 1.0 - skyAway * 0.68);

    radiance += transmittance * scatterAmt * cloudCol;
    transmittance *= exp(-od);
  }

  float fade = smoothstep(0.03, 0.22, peakDens);
  float alpha = (1.0 - transmittance) * fade;
  radiance *= fade;
  alpha = clamp(alpha, 0.0, 0.94);
  if (alpha < 0.01) return vec4(0.0);

  vec3 albedo = radiance / max(alpha, 1e-4);
  float silver = pow(max(cosViewSun, 0.0), 5.0) * alpha * fade * 0.12;
  albedo = min(albedo + vec3(silver), vec3(1.22));
  float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
  albedo = mix(vec3(lum) * vec3(0.9, 0.92, 0.95), albedo, mix(0.58, 1.0, skySunSide));

  return vec4(albedo, alpha);
}

float thinLensCloudShadow(vec2 worldXZ, float time) {
  float dens = thinLensCloudCoverWorld(worldXZ, time);
  return mix(1.0, 0.60, dens);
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

/**
 * Three r182+ PCF is a 5-tap Vogel disk rotated by interleaved gradient
 * noise. On the live meadow that reads as grainy, crawling shadow edges.
 * Keep hardware comparison sampling, but average a fixed 16-tap disk.
 */
const STOCK_PCF_GETSHADOW = /* glsl */ `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
				vec2 radius = shadowRadius * texelSize;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;
			}
			return mix( 1.0, shadow, shadowIntensity );
		}`;

const STABLE_PCF_GETSHADOW = /* glsl */ `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
				vec2 radius = max( shadowRadius, 1.0 ) * texelSize;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 5, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 6, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 7, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 8, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 9, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 10, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 11, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 12, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 13, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 14, 16, 0.0 ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 15, 16, 0.0 ) * radius, shadowCoord.z ) )
				) * 0.0625;
			}
			return mix( 1.0, shadow, shadowIntensity );
		}`;

let stableShadowFilterInstalled = false;

/** Patch the shared PCF chunk before meadow / grass materials compile. */
export function installStableShadowFilter(): void {
  if (stableShadowFilterInstalled) return;
  const chunk = ShaderChunk.shadowmap_pars_fragment.replace(/\r\n/g, '\n');
  const stock = STOCK_PCF_GETSHADOW.replace(/\r\n/g, '\n');
  const stable = STABLE_PCF_GETSHADOW.replace(/\r\n/g, '\n');
  if (chunk.includes(stable)) {
    stableShadowFilterInstalled = true;
    return;
  }
  if (!chunk.includes(stock)) {
    if (chunk.includes('vogelDiskSample( 4, 5, phi )')) {
      console.warn('thinLensCloudShadows: PCF chunk changed; stable shadow filter was not installed.');
    }
    return;
  }
  ShaderChunk.shadowmap_pars_fragment = chunk.replace(stock, stable);
  stableShadowFilterInstalled = true;
}

installStableShadowFilter();

const DIR_SHADOW_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';

const DIR_SHADOW_CLOUD_COMPOSE = /* glsl */ `float tlMapShadow = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		directLight.color *= tlMapShadow * thinLensCloudShadow(vCloudWorldPos.xz, uCloudTime);`;

/**
 * Cloud dapples on Lambert / Standard. Tree shadow maps stay, but are lifted
 * so they aren’t much darker than the cloud layer.
 */
export function applyCloudShadows(material: Material): void {
  const mat = material as PatchableMaterial;
  // Material.clone() copies userData but not onBeforeCompile — reinstall the hook.
  if (mat.userData.thinLensCloudShadows && typeof mat.onBeforeCompile === 'function') {
    return;
  }
  mat.userData.thinLensCloudShadows = true;

  const prev = mat.onBeforeCompile?.bind(mat);
  mat.onBeforeCompile = (shader) => {
    prev?.(shader);
    shader.uniforms.uCloudTime = cloudShadowTimeUniform;
    shader.uniforms.uCloudSeed = cloudLayoutSeedUniform;
    shader.uniforms.uCloudMap = getCloudShadowMapUniform();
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
varying vec3 vCloudWorldPos;`,
      )
      .replace('#include <lights_fragment_begin>', lightsBegin);
  };

  mat.customProgramCacheKey = () => 'thinLensCloudShadows-v42-soft-slow-clouds';
}

export function cloudShadowMultiplyGlsl(
  worldXzExpr: string,
  timeUniform = 'uCloudTime',
): string {
  return `thinLensCloudShadow(${worldXzExpr}, ${timeUniform})`;
}

export type CloudAwareLambert = MeshLambertMaterial;
export type CloudAwareStandard = MeshStandardMaterial;
