/**
 * GPU canopy sway for meadow trees. Trunks stay planted; displacement is a
 * vertex-shader offset driven by the shared cloud clock and grass wind heading.
 */

import {
  BufferAttribute,
  Vector2,
  type BufferGeometry,
  type Material,
  type Matrix4,
} from 'three';

import { prefersReducedMotion } from '@/utils/reduceMotion';

import {
  cloudShadowTimeUniform,
  sunDirectionUniform,
} from './thinLensCloudShadows';

/** Crown travel in scene units at TREE_DISPLAY_HEIGHT (~10 cm). */
export const TREE_WIND_AMP = 0.92;
/**
 * Grass tip travel as a fraction of blade height. Quadratic height weighting
 * keeps roots planted; this stays a light breeze.
 */
export const GRASS_MAX_BEND_ANGLE = 0.4;
/** Slow noise drift used only to vary gust strength across the lawn. */
export const GRASS_WIND_SPEED = 0.018;

/** Shared across every swaying tree material. */
export const treeWindTimeUniform = cloudShadowTimeUniform;
export const treeWindAmpUniform = { value: TREE_WIND_AMP };
export const treeWindDirUniform = { value: new Vector2(Math.cos(0.85), Math.sin(0.85)) };
export const grassBendAngleUniform = { value: GRASS_MAX_BEND_ANGLE };
export const grassWindSpeedUniform = { value: GRASS_WIND_SPEED };

const TREE_HEIGHT_ATTR = 'aTreeHeight01';

const TREE_WIND_GLSL = /* glsl */ `
attribute float aTreeHeight01;
uniform float uTreeWindTime;
uniform float uTreeWindAmp;
uniform vec2 uTreeWindDir;

mat3 thinLensInverseMat3(mat3 m) {
  float a00 = m[0][0];
  float a01 = m[0][1];
  float a02 = m[0][2];
  float a10 = m[1][0];
  float a11 = m[1][1];
  float a12 = m[1][2];
  float a20 = m[2][0];
  float a21 = m[2][1];
  float a22 = m[2][2];
  float b01 = a22 * a11 - a12 * a21;
  float b11 = -a22 * a10 + a12 * a20;
  float b21 = a21 * a10 - a11 * a20;
  float det = a00 * b01 + a01 * b11 + a02 * b21;
  float invDet = 1.0 / (abs(det) < 1.0e-8 ? 1.0e-8 : det);
  return mat3(
    b01, (-a22 * a01 + a02 * a21), (a12 * a01 - a02 * a11),
    b11, (a22 * a00 - a02 * a20), (-a12 * a00 + a02 * a10),
    b21, (-a21 * a00 + a01 * a20), (a11 * a00 - a01 * a10)
  ) * invDet;
}

void thinLensApplyTreeWind(inout vec3 transformed) {
  float height01 = clamp(aTreeHeight01, 0.0, 1.0);
  float weight = height01 * height01;
  if (weight < 1.0e-5 || uTreeWindAmp < 1.0e-5) return;

  mat4 toWorld = modelMatrix;
  #ifdef USE_INSTANCING
  toWorld = modelMatrix * instanceMatrix;
  #endif

  vec3 worldPos = (toWorld * vec4(transformed, 1.0)).xyz;
  float phase = worldPos.x * 0.011 + worldPos.z * 0.009;
  float sway = sin(uTreeWindTime * 0.72 + phase) * 0.70
    + sin(uTreeWindTime * 1.05 + phase * 1.37) * 0.30;
  vec2 dir = uTreeWindDir;
  float dirLen = length(dir);
  dir = dirLen > 1.0e-4 ? dir / dirLen : vec2(1.0, 0.0);
  vec2 side = vec2(-dir.y, dir.x);
  float amp = uTreeWindAmp * weight;
  vec3 worldDelta = vec3(
    dir.x * sway * amp + side.x * sin(uTreeWindTime * 0.63 + phase * 0.8) * amp * 0.28,
    0.0,
    dir.y * sway * amp + side.y * sin(uTreeWindTime * 0.63 + phase * 0.8) * amp * 0.28
  );
  transformed += thinLensInverseMat3(mat3(toWorld)) * worldDelta;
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
 * Tree-space height 0 at the feet, 1 at the crown. Foliage meshes often have
 * local origins in the canopy, so this uses world Y after `matrixWorld`.
 */
export function bakeTreeHeightAttribute(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  footY: number,
  nativeHeight: number,
): void {
  if (geometry.getAttribute(TREE_HEIGHT_ATTR)) return;
  const position = geometry.getAttribute('position');
  if (!position) return;

  const height = Math.max(nativeHeight, 1e-3);
  const heights = new Float32Array(position.count);
  const e = matrixWorld.elements;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const worldY = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    heights[i] = Math.min(1, Math.max(0, (worldY - footY) / height));
  }
  geometry.setAttribute(TREE_HEIGHT_ATTR, new BufferAttribute(heights, 1));
}

/**
 * Vertex wind on Lambert / Standard. Call after {@link applyCloudShadows} so
 * displacement lands between `#include <begin_vertex>` and the cloud world-pos
 * block, and so the program cache key stays distinct from cloud-only shaders.
 */
export function applyTreeWind(material: Material): void {
  const mat = material as PatchableMaterial;
  if (mat.userData.thinLensTreeWind && typeof mat.onBeforeCompile === 'function') {
    return;
  }
  mat.userData.thinLensTreeWind = true;

  const prev = mat.onBeforeCompile?.bind(mat);
  mat.onBeforeCompile = (shader) => {
    prev?.(shader);
    shader.uniforms.uTreeWindTime = treeWindTimeUniform;
    shader.uniforms.uTreeWindAmp = treeWindAmpUniform;
    shader.uniforms.uTreeWindDir = treeWindDirUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
${TREE_WIND_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
thinLensApplyTreeWind(transformed);`,
      );
  };

  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () =>
    `${prevKey?.() ?? ''}|thinLensTreeWind-v2`;
  mat.needsUpdate = true;
}

/** Sun-based heading shared with grass (`atan2(sun.z, sun.x) + 0.35`). */
export function thinLensWindHeading(): number {
  const sun = sunDirectionUniform.value;
  return Math.atan2(sun.z, sun.x) + 0.35;
}

/** Advance wind direction and freeze sway when reduced motion is preferred. */
export function tickThinLensWind(): void {
  const heading = thinLensWindHeading();
  treeWindDirUniform.value.set(Math.cos(heading), Math.sin(heading));
  const motion = prefersReducedMotion() ? 0 : 1;
  treeWindAmpUniform.value = TREE_WIND_AMP * motion;
  grassBendAngleUniform.value = GRASS_MAX_BEND_ANGLE * motion;
  grassWindSpeedUniform.value = GRASS_WIND_SPEED * motion;
}
