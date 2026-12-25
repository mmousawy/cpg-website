'use client';

import { createEffectComponent, LensFlareEffect } from '@react-three/postprocessing';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BlendFunction } from 'postprocessing';
import {
  Color,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Sphere,
  Vector2,
  Vector3,
  type Object3D,
} from 'three';

import { sunDirectionUniform } from './thinLensCloudShadows';
import { GROUND_Y } from './thinLensSceneShared';
import { thinLensProceduralLensFlareState } from './thinLensSunFlareEffect';
import { terrainOffsetY } from './thinLensTerrain';

const LENS_FLARE_LUMA_GHOSTS =
  'float tlGhosts = ((f1+f2+f4+f5+f6)+(f1+f22+f42+f52+f62)+(f1+f23+f43+f53+f63))/3.0; c += vec3(tlGhosts);';

function patchLensFlareShader(source: string): string {
  const patched = source.replace(
    /c\.r\s*\+=\s*f1\+f2\+f4\+f5\+f6;\s*c\.g\s*\+=\s*f1\+f22\+f42\+f52\+f62;\s*c\.b\s*\+=\s*f1\+f23\+f43\+f53\+f63;/,
    LENS_FLARE_LUMA_GHOSTS,
  );
  if (patched === source || patched.includes('c.r+=f1+f2+f4+f5+f6')) {
    throw new Error('LensFlare shader chroma ghosts were not patched');
  }
  return patched;
}

/**
 * Stock pmndrs LensFlare, with the RGB-split iris ghosts collapsed to luma.
 * Those offsets otherwise draw a cyan/magenta/yellow rim on the sun disk.
 */
class ThinLensStdLensFlareEffect extends LensFlareEffect {
  constructor(options: ConstructorParameters<typeof LensFlareEffect>[0] = {}) {
    super(options);
    this.setFragmentShader(patchLensFlareShader(this.getFragmentShader()));
  }
}

const ThinLensComposerLensFlareEffect = createEffectComponent(ThinLensStdLensFlareEffect);

/**
 * Display-referred gain after ACES. Stock Color(20,20,20) is scaled by 20/256
 * in the shader. Near-neutral gain with a touch of warmth.
 */
const LENS_FLARE_COLOR_GAIN = new Color(20, 19, 16);

const _sunDir = new Vector3();
const _sunPoint = new Vector3();
const _forward = new Vector3();
const _projected = new Vector3();
const _sunNdc = new Vector2();
const _occlusionRay = new Raycaster();
const _skyCenter = new Vector3(0, GROUND_Y, 0);
const _skyHit = new Vector3();
const _skySphere = new Sphere(_skyCenter, 14_000);

const FLARE_STRENGTH_SMOOTH_TAU = 0.18;
/** Hide the flare quickly once something covers the sun. */
const FLARE_OCCLUSION_BLOCK_TAU = 0.04;
/** Reveal is still quick, just not a one-frame pop. */
const FLARE_OCCLUSION_CLEAR_TAU = 0.06;
const SUN_OCCLUSION_SKY_MARGIN = 80;
/** Above this Y the heightfield cannot meet an upward ray. */
const TERRAIN_CLEARANCE_Y = GROUND_Y + 1100;
const OCCLUDER_MESH_REFRESH_INTERVAL_S = 2.5;

type SunOccluder = {
  mesh: Mesh;
  localCenter: Vector3;
  localRadius: number;
};

const _occluderSphere = new Sphere();
const _toCenter = new Vector3();
const _rayHits: IntersectionHit[] = [];
const _candidates: { occluder: SunOccluder; entry: number }[] = [];

type IntersectionHit = { distance: number };

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  const t = Math.abs(denom) < 1e-6
    ? 0
    : Math.max(0, Math.min(1, (x - edge0) / denom));
  return t * t * (3 - 2 * t);
}

function apertureOpenFactor(fNumber: number): number {
  return smoothstep(22, 1.4, fNumber);
}

function objectSkipsSunOcclusion(object: Object3D): boolean {
  let obj: Object3D | null = object;
  while (obj) {
    if (obj.userData?.skipSunOcclusion) return true;
    obj = obj.parent;
  }
  return false;
}

function objectIsSkyDome(object: Object3D): boolean {
  let obj: Object3D | null = object;
  while (obj) {
    if (obj.userData?.skipFocusPick) return true;
    obj = obj.parent;
  }
  return false;
}

function collectSunOccluders(scene: { traverse: (cb: (o: Object3D) => void) => void }): SunOccluder[] {
  const occluders: SunOccluder[] = [];
  scene.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh) return;
    if (objectIsSkyDome(mesh) || objectSkipsSunOcclusion(mesh)) return;
    if (mesh.userData?.sunOcclusionTerrain) return;
    const geometry = mesh.geometry;
    if (!geometry) return;
    const instanced = mesh as InstancedMesh;
    if (instanced.isInstancedMesh) {
      if (!instanced.boundingSphere) instanced.computeBoundingSphere();
      const sphere = instanced.boundingSphere;
      if (!sphere || sphere.radius <= 0) return;
      occluders.push({
        mesh,
        localCenter: sphere.center.clone(),
        localRadius: sphere.radius,
      });
      return;
    }
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    if (!sphere || sphere.radius <= 0) return;
    occluders.push({
      mesh,
      localCenter: sphere.center.clone(),
      localRadius: sphere.radius,
    });
  });
  return occluders;
}

function objectIsVisible(object: Object3D): boolean {
  let obj: Object3D | null = object;
  while (obj) {
    if (!obj.visible) return false;
    obj = obj.parent;
  }
  return true;
}

function terrainBlocksRay(ray: { origin: Vector3; direction: Vector3 }, maxDistance: number): boolean {
  const origin = ray.origin;
  const direction = ray.direction;
  if (origin.y > TERRAIN_CLEARANCE_Y && direction.y >= 0) return false;

  let tMax = maxDistance;
  if (direction.y > 1e-3) {
    const tClear = (TERRAIN_CLEARANCE_Y - origin.y) / direction.y;
    if (tClear > 0) tMax = Math.min(tMax, tClear);
  }
  if (tMax < 4) return false;

  const steps = tMax < 800 ? 6 : 12;
  const t0 = 4;
  const dt = (tMax - t0) / steps;
  for (let i = 0; i <= steps; i += 1) {
    const t = t0 + dt * i;
    const x = origin.x + direction.x * t;
    const y = origin.y + direction.y * t;
    const z = origin.z + direction.z * t;
    if (y < GROUND_Y + terrainOffsetY(x, z)) return true;
  }
  return false;
}

function sphereEntryDistance(ray: { origin: Vector3; direction: Vector3 }, sphere: Sphere): number | null {
  const toCenter = _toCenter.subVectors(sphere.center, ray.origin);
  const radius = sphere.radius;
  const tca = toCenter.dot(ray.direction);
  const d2 = toCenter.dot(toCenter) - tca * tca;
  const radius2 = radius * radius;
  if (d2 > radius2) return null;
  const thc = Math.sqrt(radius2 - d2);
  const t0 = tca - thc;
  if (t0 >= 0) return t0;
  const t1 = tca + thc;
  if (t1 >= 0) return 0;
  return null;
}

function meshBlocksRay(mesh: Mesh, maxDistance: number): boolean {
  mesh.updateWorldMatrix(true, false);
  _occlusionRay.near = 0.05;
  _occlusionRay.far = maxDistance;
  _rayHits.length = 0;
  const hits = _occlusionRay.intersectObject(mesh, false, _rayHits as never);
  return hits.length > 0 && hits[0]!.distance < maxDistance;
}

function sunOcclusionFactor(
  camera: PerspectiveCamera,
  occluders: SunOccluder[],
  sunNdcX: number,
  sunNdcY: number,
): number {
  _sunNdc.set(sunNdcX, sunNdcY);
  _occlusionRay.setFromCamera(_sunNdc, camera);

  const skyHitPoint = _occlusionRay.ray.intersectSphere(_skySphere, _skyHit);
  if (skyHitPoint === null) return 1;
  const skyDist = _occlusionRay.ray.origin.distanceTo(skyHitPoint);
  const blockDistance = skyDist - SUN_OCCLUSION_SKY_MARGIN;
  if (blockDistance <= 0) return 1;

  _candidates.length = 0;
  for (let i = 0; i < occluders.length; i += 1) {
    const occluder = occluders[i]!;
    const mesh = occluder.mesh;
    if (!objectIsVisible(mesh)) continue;
    const e = mesh.matrixWorld.elements;
    const maxScale = Math.max(
      Math.hypot(e[0]!, e[1]!, e[2]!),
      Math.hypot(e[4]!, e[5]!, e[6]!),
      Math.hypot(e[8]!, e[9]!, e[10]!),
    );
    _occluderSphere.center.copy(occluder.localCenter).applyMatrix4(mesh.matrixWorld);
    _occluderSphere.radius = occluder.localRadius * maxScale;
    const entry = sphereEntryDistance(_occlusionRay.ray, _occluderSphere);
    if (entry === null || entry > blockDistance) continue;
    _candidates.push({ occluder, entry });
  }

  _candidates.sort((a, b) => a.entry - b.entry);
  for (let i = 0; i < _candidates.length; i += 1) {
    if (meshBlocksRay(_candidates[i]!.occluder.mesh, blockDistance)) return 0;
  }

  return terrainBlocksRay(_occlusionRay.ray, blockDistance) ? 0 : 1;
}

type ThinLensLensFlareDriveProps = {
  fNumber: number;
};

export function ThinLensLensFlareDrive({ fNumber }: ThinLensLensFlareDriveProps) {
  const { camera, scene, size } = useThree();
  const occludersRef = useRef<SunOccluder[]>([]);
  const lastOccluderRefreshRef = useRef(0);
  const cachedOcclusionRef = useRef(1);

  useFrame((state, delta) => {
    const flareState = thinLensProceduralLensFlareState;
    flareState.screenRes.set(size.width, size.height);

    const open = apertureOpenFactor(fNumber);
    flareState.flareApertureGain = 0.5 + open * 0.5;

    const now = state.clock.elapsedTime;
    if (
      occludersRef.current.length === 0
      || now - lastOccluderRefreshRef.current > OCCLUDER_MESH_REFRESH_INTERVAL_S
    ) {
      lastOccluderRefreshRef.current = now;
      occludersRef.current = collectSunOccluders(scene);
    }

    let target = 0;

    if (camera instanceof PerspectiveCamera) {
      camera.updateMatrixWorld();
      _sunDir.copy(sunDirectionUniform.value).normalize();
      camera.getWorldDirection(_forward);
      const alignment = _forward.dot(_sunDir);

      if (alignment > 0.04) {
        _sunPoint.copy(camera.position).addScaledVector(_sunDir, 500_000);
        _projected.copy(_sunPoint).project(camera);

        flareState.lensNdc.set(_projected.x, _projected.y);

        cachedOcclusionRef.current = sunOcclusionFactor(
          camera,
          occludersRef.current,
          _projected.x,
          _projected.y,
        );

        const aimFade = smoothstep(0.04, 0.2, alignment);
        const peakFactor = smoothstep(0.3, 0.94, alignment);

        const u01 = _projected.x * 0.5 + 0.5;
        const v01 = 1 - (_projected.y * 0.5 + 0.5);
        const inset = Math.min(u01, 1 - u01, v01, 1 - v01);
        const edgeFade = smoothstep(-0.22, 0.14, inset);

        target =
          aimFade *
          edgeFade *
          (0.62 + peakFactor * 0.38);
      } else {
        cachedOcclusionRef.current = 1;
      }
    }

    const smoothStrength = 1 - Math.exp(-delta / FLARE_STRENGTH_SMOOTH_TAU);
    const occlusionTau = cachedOcclusionRef.current < flareState.flareSunOcclusion
      ? FLARE_OCCLUSION_BLOCK_TAU
      : FLARE_OCCLUSION_CLEAR_TAU;
    const smoothOcclusion = 1 - Math.exp(-delta / occlusionTau);

    flareState.flareStrength += (target - flareState.flareStrength) * smoothStrength;
    flareState.flareSunOcclusion +=
      (cachedOcclusionRef.current - flareState.flareSunOcclusion) * smoothOcclusion;
  }, 1);

  return null;
}

/**
 * pmndrs LensFlare for the sensor composer. The stock `<LensFlare />` wrapper
 * raycasts the sky dome and treats it as a blocker, so this drives NDC position
 * and occlusion from {@link ThinLensLensFlareDrive} instead.
 *
 * The library shader already outputs `flare + input`. Keep `NORMAL` blend so
 * the scene is not added twice. Library `opacity` 0 is fully visible.
 * This pass runs after ACES so the ghosts stay visible on the mapped image.
 */
export function ThinLensComposerLensFlare() {
  const effectRef = useRef<ThinLensStdLensFlareEffect>(null);
  const { size } = useThree();
  const colorGain = useMemo(() => LENS_FLARE_COLOR_GAIN.clone(), []);
  /**
   * R3F reconstructs the effect whenever `args` identity changes. Looking
   * around re-renders the sensor canvas, so a fresh array would dispose and
   * recompile the flare shader every mouse move.
   */
  const args = useMemo(
    () => [{
      animated: false,
      secondaryGhosts: false,
      aditionalStreaks: false,
      starBurst: false,
      // flareSpeed > 0 tints the starburst with a rainbow spectrum.
      flareSpeed: 0,
      starPoints: 6,
      flareSize: 0.009,
      glareSize: 0.15,
      haloScale: 0.38,
      ghostScale: 0.42,
      colorGain,
    }] as [ConstructorParameters<typeof ThinLensStdLensFlareEffect>[0]],
    [colorGain],
  );

  useFrame(() => {
    const effect = effectRef.current;
    if (!effect) return;

    const flare = thinLensProceduralLensFlareState;
    effect.lensPosition.set(flare.lensNdc.x, flare.lensNdc.y, 0);
    effect.screenRes.set(size.width, size.height);

    const visibility = flare.flareStrength * flare.flareSunOcclusion * flare.flareApertureGain;
    effect.opacity = 1 - Math.min(1, Math.max(0, visibility));
    effect.enabled = visibility > 0.001;
  }, 1);

  return (
    <ThinLensComposerLensFlareEffect
      ref={effectRef}
      blendFunction={BlendFunction.NORMAL}
      args={args}
    />
  );
}
