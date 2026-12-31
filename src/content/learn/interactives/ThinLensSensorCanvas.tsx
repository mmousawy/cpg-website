'use client';

/**
 * Live-view sensor panel — WebGL postprocessing DoF with thin-lens CoC.
 */

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  BrightnessContrast,
  DepthOfField,
  EffectComposer,
  SMAA,
  ToneMapping,
} from '@react-three/postprocessing';
import { memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ShaderMaterial } from 'three';
import {
  BlendFunction,
  KernelSize,
  ToneMappingMode,
  type DepthOfFieldEffect,
} from 'postprocessing';
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera as ThreePerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';

import { waitAnimationFrames } from './fieldCameraCapture';
import FieldCameraCaptureDriver from './FieldCameraCaptureDriver';
import FieldCameraSensorInvalidateBridge from './FieldCameraSensorInvalidateBridge';
import { fieldCameraSensorRuntime } from './fieldCameraSensorRuntime';
import { getFieldCameraCaptureRequest } from './fieldCameraCapture';
import ThinLensAtmosphericFogPass from './ThinLensAtmosphericFogPass';
import {
  ThinLensIsoNoise,
  type ThinLensIsoNoiseEffect,
} from './thinLensIsoNoiseEffect';
import { ThinLensShutterDim } from './thinLensShutterDimEffect';
import { ThinLensComposerLensFlare, ThinLensLensFlareDrive } from './ThinLensSunFlarePass';
import ThinLensWorld from './ThinLensWorld';
import { THIN_LENS_SENSOR_GL_PROPS } from './ThinLensWebGLSupport';
import {
  fieldCameraSceneLightScale,
} from './fieldCameraExposure';
import { apertureBrightnessMultiplier } from './thinLensMath';
import {
  DOF_COC_MAGNITUDE_CAP,
  DOF_COVERAGE_FULL_PX,
  DOF_FOCUS_PLANE_DEADBAND_M,
  DOF_FOCUS_PLANE_FAR_RAMP_M,
  DOF_FOCUS_PLANE_RAMP_M,
  DOF_SENSOR_HEIGHT_MM,
  DOF_SOFT_COC_MM,
  SENSOR_BOKEH_CAP_PX,
  SENSOR_CLIP_FAR,
  metersPerSceneUnit,
  sensorExposureGrade,
  thinLensFarMaskStrength,
} from './thinLensDofShared';
import {
  FOCUS_SLIDER_FAR_METERS,
  MIN_FOCUS_METERS,
  clamp,
  playgroundLookDirection,
  metersToScene,
  sceneToMeters,
  sensorVerticalFovDegrees,
  type ThinLensCameraView,
  type ThinLensTreeView,
} from './thinLensSceneShared';
import type { ForestTreePose } from './thinLensTreeModels';

const _lookDir = new Vector3();
const _frontLocal = new Vector3();
const _aimQuat = new Quaternion();
const _bankQuat = new Quaternion();
const _negX = new Vector3(-1, 0, 0);

/** Must stay in sync with postprocessing `length(viewPosition)` + `focusDistance`. */
const THIN_LENS_COC_MARKER = 'thinLensCocPhysicsV6FarRamp';
/** Far mix fades over {@link DOF_COVERAGE_FULL_PX} instead of saturating at 1 px. */
const THIN_LENS_DOF_FAR_COVERAGE_MARKER = 'thinLensDofFarCoverageV1';
/** Stock BokehMaterial tap counts (`kernel64` / `kernel16`). */
const BOKEH_BASE_SAMPLES = 64;
const BOKEH_FILL_SAMPLES = 16;
const BOKEH_IRIS_BLADES = 6;
const BOKEH_CIRCLE_F_NUMBER = 1.4;
const BOKEH_HEX_F_NUMBER = 5.6;
const BOKEH_IRIS_ROTATION = Math.PI / 12;

const dofBokehUpgraded = new WeakSet<DepthOfFieldEffect>();
const dofBokehIrisMorph = new WeakMap<DepthOfFieldEffect, number>();

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function bokehIrisMorph(fNumber: number): number {
  return smoothstep01(
    BOKEH_CIRCLE_F_NUMBER,
    BOKEH_HEX_F_NUMBER,
    Math.max(fNumber, BOKEH_CIRCLE_F_NUMBER),
  );
}

function irisBoundaryRadius(
  theta: number,
  blades: number,
  morph: number,
): number {
  if (morph <= 1e-4) return 1;
  const sector = (Math.PI * 2) / blades;
  const local = ((theta % sector) + sector) % sector - sector * 0.5;
  const polygon = 1 / Math.max(Math.cos(local), 1e-4);
  return 1 + morph * (polygon - 1);
}

function makeIrisBokehKernel(
  count: number,
  morph: number,
  blades = BOKEH_IRIS_BLADES,
): Float32Array {
  const pairs = Math.ceil(count / 2);
  const data = new Float32Array(pairs * 4);
  const golden = 2.39996323;
  const sqrtN = Math.sqrt(count);
  for (let i = 0; i < count; i += 1) {
    const theta = i * golden + BOKEH_IRIS_ROTATION;
    const r = (Math.sqrt(i) / sqrtN) * irisBoundaryRadius(theta, blades, morph);
    const u = r * Math.cos(theta);
    const v = r * Math.sin(theta);
    const slot = Math.floor(i / 2) * 4;
    if (i % 2 === 0) {
      data[slot] = u;
      data[slot + 1] = v;
    } else {
      data[slot + 2] = u;
      data[slot + 3] = v;
    }
  }
  return data;
}

type DofBokehMaterial = {
  uniforms: Record<string, { value: unknown }>;
};

type DofPasses = DepthOfFieldEffect & {
  fragmentShader: string;
  bokehNearBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehNearFillPass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarFillPass: { fullscreenMaterial: DofBokehMaterial };
  maskPass: { fullscreenMaterial: { strength: number } };
  setChanged?: () => void;
};

/**
 * Stock far mix is `min(coc * scale, 1)`, which is fully covered at ~1 px.
 * Near mix stays stock. MASK 1/2 keep far weight on the blurred mask alpha.
 */
const THIN_LENS_DOF_COMPOSITE = `#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D nearColorBuffer;uniform mediump sampler2D farColorBuffer;
#else
uniform lowp sampler2D nearColorBuffer;uniform lowp sampler2D farColorBuffer;
#endif
#if MASK_FUNCTION != 1 && MASK_FUNCTION != 2
uniform lowp sampler2D farCoCBuffer;
#endif
uniform lowp sampler2D nearCoCBuffer;uniform float scale;void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
// ${THIN_LENS_DOF_FAR_COVERAGE_MARKER}
vec4 colorNear=texture2D(nearColorBuffer,uv);vec4 colorFar=texture2D(farColorBuffer,uv);
float nearCoc=texture2D(nearCoCBuffer,uv).r;
#if MASK_FUNCTION == 1 || MASK_FUNCTION == 2
vec2 cocNearFar=vec2(min(nearCoc*scale,1.0),colorFar.a);
#else
float farCoc=texture2D(farCoCBuffer,uv).g;
float farCoverage=smoothstep(0.0,${DOF_COVERAGE_FULL_PX.toFixed(1)},farCoc*scale);
vec2 cocNearFar=vec2(min(nearCoc*scale,1.0),farCoverage);colorFar.a*=cocNearFar.y;
#endif
vec4 result=inputColor*(1.0-cocNearFar.y)+colorFar;result=mix(result,colorNear,cocNearFar.x);outputColor=result;}`;

function applyIrisKernels(effect: DepthOfFieldEffect, morph: number) {
  const dof = effect as DofPasses;
  const kernelBase = makeIrisBokehKernel(BOKEH_BASE_SAMPLES, morph);
  const kernelFill = makeIrisBokehKernel(BOKEH_FILL_SAMPLES, morph);
  for (const pass of [dof.bokehNearBasePass, dof.bokehFarBasePass]) {
    pass.fullscreenMaterial.uniforms.kernel64.value = kernelBase;
  }
  for (const pass of [dof.bokehNearFillPass, dof.bokehFarFillPass]) {
    pass.fullscreenMaterial.uniforms.kernel16.value = kernelFill;
  }
  dofBokehIrisMorph.set(effect, morph);
}

function resolveSensorFocusSceneDistance(focusDistance: number | null): number {
  if (focusDistance !== null && Number.isFinite(focusDistance)) {
    return focusDistance;
  }
  return metersToScene(500);
}

function ensureThinLensCocMaterial(
  mat: ShaderMaterial,
  {
    focalLength,
    fNumber,
    viewportHeight,
  }: {
    focalLength: number;
    fNumber: number;
    viewportHeight: number;
  },
) {
  if (!mat.fragmentShader.includes(THIN_LENS_COC_MARKER)) {
    mat.fragmentShader = THIN_LENS_COC_FRAGMENT;
    mat.needsUpdate = true;
  }
  if (!mat.uniforms.focalLengthMm) {
    mat.uniforms.focalLengthMm = { value: focalLength };
    mat.uniforms.apertureN = { value: fNumber };
    mat.uniforms.metersPerScene = { value: metersPerSceneUnit() };
    mat.uniforms.sensorHeightMm = { value: DOF_SENSOR_HEIGHT_MM };
    mat.uniforms.viewportHeight = { value: viewportHeight };
    mat.uniforms.cocSoftMm = { value: DOF_SOFT_COC_MM };
    mat.uniforms.cocMagnitudeCap = { value: DOF_COC_MAGNITUDE_CAP };
    mat.needsUpdate = true;
  }
}

function upgradeDofBokehQuality(effect: DepthOfFieldEffect, fNumber: number) {
  const morph = bokehIrisMorph(fNumber);
  if (dofBokehUpgraded.has(effect)) {
    const prev = dofBokehIrisMorph.get(effect);
    if (prev === undefined || Math.abs(prev - morph) > 1e-4) {
      applyIrisKernels(effect, morph);
    }
    return;
  }
  dofBokehUpgraded.add(effect);
  /** Dilate near-field CoC so OOF foreground feathers over sharp background. */
  effect.blurPass.kernelSize = KernelSize.LARGE;
  applyIrisKernels(effect, morph);
}

function applyFarFieldCoverage(effect: DepthOfFieldEffect) {
  const dof = effect as DofPasses;
  if (!dof.fragmentShader.includes(THIN_LENS_DOF_FAR_COVERAGE_MARKER)) {
    dof.fragmentShader = THIN_LENS_DOF_COMPOSITE;
    dof.setChanged?.();
  }
  /** `bokehScale` writes mask strength; keep the far knee after that setter. */
  dof.maskPass.fullscreenMaterial.strength = thinLensFarMaskStrength(
    effect.bokehScale,
  );
}

const THIN_LENS_COC_FRAGMENT = `#include <common>
#include <packing>
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
uniform mat4 projectionMatrix;
uniform mat4 projectionMatrixInverse;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDistance;
uniform float focusRange;
uniform float focalLengthMm;
uniform float apertureN;
uniform float metersPerScene;
uniform float sensorHeightMm;
uniform float viewportHeight;
uniform float cocSoftMm;
uniform float cocMagnitudeCap;
varying vec2 vUv;
float readDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
float depth=unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
float depth=texture2D(depthBuffer,uv).r;
#endif
#if defined(USE_LOGARITHMIC_DEPTH_BUFFER) || defined(LOG_DEPTH)
float d=pow(2.0,depth*log2(cameraFar+1.0))-1.0;float a=cameraFar/(cameraFar-cameraNear);float b=cameraFar*cameraNear/(cameraNear-cameraFar);depth=a+b/d;
#elif defined(USE_REVERSED_DEPTH_BUFFER)
depth=1.0-depth;
#endif
return depth;}
#ifdef PERSPECTIVE_CAMERA
#define getViewZ(depth) perspectiveDepthToViewZ(depth, cameraNear, cameraFar)
#else
#define getViewZ(depth) orthographicDepthToViewZ(depth, cameraNear, cameraFar)
#endif
vec3 getViewPosition(const in vec2 screenPosition,const in float depth,const in float viewZ){vec4 clipPosition=vec4(vec3(screenPosition,depth)*2.0-1.0,1.0);float clipW=projectionMatrix[2][3]*viewZ+projectionMatrix[3][3];clipPosition*=clipW;return(projectionMatrixInverse*clipPosition).xyz;}
vec3 getViewPosition(const in vec2 screenPosition,const in float depth){return getViewPosition(screenPosition,depth,getViewZ(depth));}
void main(){
float depth=readDepth(vUv);
vec3 viewPosition=getViewPosition(vUv,depth);
float distanceM=length(viewPosition)*metersPerScene;
float ${THIN_LENS_COC_MARKER}=1.0;
float f=max(focalLengthMm,1.0)*0.001;
float N=max(apertureN,1.2);
float s=max(distanceM,f*1.01);
float sf=max(focusDistance*metersPerScene,f*1.01);
float cocMm=((f*f)/N)*(abs(s-sf)/(s*max(sf-f,1.0e-6)))*1000.0;
float soft=max(cocSoftMm,1.0e-4);
float raw=cocMm/(cocMm+soft);
float magnitude=min(raw,cocMagnitudeCap);
float signedDistance=s-sf;
float axisM=abs(signedDistance);
float deadband=${DOF_FOCUS_PLANE_DEADBAND_M};
float nearRampEnd=deadband+${DOF_FOCUS_PLANE_RAMP_M};
float farRampEnd=deadband+${DOF_FOCUS_PLANE_FAR_RAMP_M.toFixed(1)};
float rampEnd=signedDistance>0.0?farRampEnd:nearRampEnd;
float ramp=smoothstep(deadband,rampEnd,axisM);
ramp=ramp*ramp*(3.0-2.0*ramp);
magnitude*=ramp;
float nearSide=signedDistance<0.0?1.0:0.0;
float farSide=signedDistance>0.0?1.0:0.0;
gl_FragColor.rg=magnitude*vec2(nearSide,farSide);
}`;

function SensorCameraRig({
  cameraView,
  focalLength,
}: {
  cameraView: ThinLensCameraView;
  focalLength: number;
}) {
  useFrame(({ camera, size, gl }) => {
    if (!(camera instanceof ThreePerspectiveCamera)) return;
    gl.setClearColor('#51697c', 1);
    playgroundLookDirection(cameraView.yaw, cameraView.pitch, _lookDir);
    _aimQuat.setFromUnitVectors(_negX, _lookDir);
    if (cameraView.roll !== 0) {
      _aimQuat.premultiply(_bankQuat.setFromAxisAngle(_lookDir, cameraView.roll));
    }
    // Front glass in barrel-local space, then into world via the same aim.
    _frontLocal
      .set(cameraView.frontLensX - cameraView.barrelFrontX, 0, 0)
      .applyQuaternion(_aimQuat);
    camera.position.set(
      cameraView.barrelFrontX + _frontLocal.x,
      cameraView.worldY + _frontLocal.y,
      cameraView.lateralZ + _frontLocal.z,
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(
      camera.position.x + _lookDir.x * 200,
      camera.position.y + _lookDir.y * 200,
      camera.position.z + _lookDir.z * 200,
    );
    if (cameraView.roll !== 0) {
      camera.rotateOnWorldAxis(_lookDir, cameraView.roll);
    }
    camera.fov = sensorVerticalFovDegrees(focalLength);
    camera.aspect = size.width / Math.max(size.height, 1);
    camera.near = 2;
    camera.far = SENSOR_CLIP_FAR;
    camera.updateProjectionMatrix();
  });
  return null;
}

const SensorEffects = memo(function SensorEffects({
  focusDistance,
  focalLength,
  fNumber,
  brightness,
  isoNoiseOpacity,
  isoNoiseChroma,
}: {
  focusDistance: number | null;
  focalLength: number;
  fNumber: number;
  brightness: number;
  isoNoiseOpacity: number;
  isoNoiseChroma: number;
}) {
  const { size, gl, invalidate } = useThree();
  const dofRef = useRef<DepthOfFieldEffect>(null);
  const isoNoiseRef = useRef<ThinLensIsoNoiseEffect>(null);

  const worldFocusDistance = resolveSensorFocusSceneDistance(focusDistance);
  const focusSceneRef = useRef(worldFocusDistance);
  focusSceneRef.current = worldFocusDistance;
  const opticsRef = useRef({
    focalLength,
    fNumber,
    viewportHeight: size.height,
  });
  opticsRef.current = { focalLength, fNumber, viewportHeight: size.height };
  const prevFocusSceneRef = useRef(worldFocusDistance);
  if (prevFocusSceneRef.current !== worldFocusDistance) {
    prevFocusSceneRef.current = worldFocusDistance;
    invalidate();
  }

  useFrame(() => {
    const noise = isoNoiseRef.current;
    if (noise) {
      noise.grainOpacity = isoNoiseOpacity;
      noise.grainChroma = isoNoiseChroma;
      noise.setResolution(gl.domElement.width, gl.domElement.height);
    }

    const effect = dofRef.current;
    if (!effect) return;
    upgradeDofBokehQuality(effect, fNumber);
    applyFarFieldCoverage(effect);

    const mat = effect.circleOfConfusionMaterial;
    if (!mat?.fragmentShader) return;

    const optics = opticsRef.current;
    ensureThinLensCocMaterial(mat, optics);

    const focusScene = focusSceneRef.current;
    mat.focusDistance = focusScene;

    const uniforms = mat.uniforms;
    uniforms.focalLengthMm.value = optics.focalLength;
    uniforms.apertureN.value = optics.fNumber;
    uniforms.focusDistance.value = focusScene;
    uniforms.metersPerScene.value = metersPerSceneUnit();
    uniforms.sensorHeightMm.value = DOF_SENSOR_HEIGHT_MM;
    uniforms.viewportHeight.value = optics.viewportHeight;
    uniforms.cocSoftMm.value = DOF_SOFT_COC_MM;
    uniforms.cocMagnitudeCap.value = DOF_COC_MAGNITUDE_CAP;
  }, 1);

  const { brightnessOffset, contrast } = sensorExposureGrade(brightness);

  return (
    <>
      <ThinLensLensFlareDrive
        fNumber={fNumber}
        focalLength={focalLength}
      />
      {/* MSAA off so depth matches grass silhouettes for thin-lens CoC. */}
      <EffectComposer
        mergeMode="none"
        multisampling={0}
        enableNormalPass={false}
      >
        <ThinLensAtmosphericFogPass
          bench={false}
        />
        <DepthOfField
          ref={dofRef}
          blendFunction={BlendFunction.SRC}
          focusDistance={worldFocusDistance}
          focusRange={0}
          bokehScale={SENSOR_BOKEH_CAP_PX}
          resolutionScale={0.75}
        />
        <BrightnessContrast
          brightness={brightnessOffset}
          contrast={contrast}
        />
        <ThinLensShutterDim />
        {/* Composer disables renderer ACES; restore it after the linear stack. */}
        <ToneMapping
          mode={ToneMappingMode.ACES_FILMIC}
        />
        {/* SMAA on display-referred data — on HDR it colored the sun disk edge. */}
        <SMAA />
        {/* Display-referred add so ghosts survive ACES highlight compression. */}
        <ThinLensComposerLensFlare />
        {/* After ACES so grain is colored pixels on the viewed image, not HDR linear. */}
        <ThinLensIsoNoise
          ref={isoNoiseRef}
        />
      </EffectComposer>
    </>
  );
});

export type ThinLensSensorCanvasProps = {
  trees: readonly ThinLensTreeView[];
  forestPoses?: readonly ForestTreePose[];
  cameraView: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
  /** When set, overrides aperture-only brightness for exposure triangle grading. */
  exposureBrightness?: number;
  /** Disable pointer events (e.g. third-person picture-in-picture). */
  pointerEvents?: 'auto' | 'none';
  className?: string;
  /** Tap / click the live view to focus at that subject distance. */
  onAutoFocusMeters?: (meters: number | null) => void;
  /** Viewfinder overlay placement for the AF square (0–1 of the live view). */
  onAutoFocusPick?: (pick: { x: number; y: number; locked: boolean }) => void;
  /** Left button is reserved for manual focus drag on the viewfinder wrapper. */
  disableLeftButtonAutoFocus?: boolean;
  /** Registers center crosshair AF for short left-click (no drag). */
  registerCenterAutoFocus?: (pickCenter: () => void) => void;
  /** Left-click shutter — increment to flash dim briefly. */
  shutterSignal?: number;
  /** ISO grain opacity for the live-view Noise pass. */
  isoNoiseOpacity?: number;
  /** RGB chroma mix for live-view grain (0 = luma only). */
  isoNoiseChroma?: number;
  /** Fired after world + post shaders have compiled and a finished frame is drawn. */
  onReady?: () => void;
  onLoadProgress?: (progress: number, label: string) => void;
};

const _focusNdc = new Vector2();
const _focusRaycaster = new Raycaster();
const TOUCH_FOCUS_TAP_PX = 12;

function objectSkipsFocusPick(object: {
  userData?: Record<string, unknown>;
  parent: unknown;
} | null): boolean {
  let obj = object;
  while (obj) {
    if (obj.userData?.skipFocusPick) return true;
    obj = obj.parent as typeof obj;
  }
  return false;
}

function SensorFocusPicker({
  enabled,
  onAutoFocusMeters,
  onAutoFocusPick,
  disableLeftButtonAutoFocus = false,
  registerCenterAutoFocus,
}: {
  enabled: boolean;
  onAutoFocusMeters: (meters: number | null) => void;
  onAutoFocusPick?: (pick: { x: number; y: number; locked: boolean }) => void;
  disableLeftButtonAutoFocus?: boolean;
  registerCenterAutoFocus?: (pickCenter: () => void) => void;
}) {
  const { camera, scene, gl } = useThree();
  const onPickRef = useRef(onAutoFocusMeters);
  onPickRef.current = onAutoFocusMeters;
  const onPickOverlayRef = useRef(onAutoFocusPick);
  onPickOverlayRef.current = onAutoFocusPick;
  const touchTapRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    leftHalf: boolean;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = gl.domElement;

    const reportPick = (ndcX: number, ndcY: number, locked: boolean) => {
      onPickOverlayRef.current?.({
        x: (ndcX + 1) / 2,
        y: (1 - ndcY) / 2,
        locked,
      });
    };

    const pickAtNdc = (ndcX: number, ndcY: number) => {
      camera.updateMatrixWorld();
      _focusNdc.set(ndcX, ndcY);
      _focusRaycaster.setFromCamera(_focusNdc, camera);
      const hits = _focusRaycaster.intersectObjects(scene.children, true);
      const hit = hits.find((entry) => !objectSkipsFocusPick(entry.object));
      if (!hit) {
        /** Sky dome is the only skipFocusPick mesh — treat it as an infinity subject. */
        const sky = hits.some((entry) => objectSkipsFocusPick(entry.object));
        onPickRef.current(null);
        reportPick(ndcX, ndcY, sky);
        return;
      }
      /** Same metric as CoC `length(viewPosition)` and `cocMaterial.focusDistance`. */
      const meters = sceneToMeters(hit.distance);
      if (!Number.isFinite(meters) || meters >= FOCUS_SLIDER_FAR_METERS) {
        onPickRef.current(null);
        reportPick(ndcX, ndcY, false);
        return;
      }
      onPickRef.current(Math.max(MIN_FOCUS_METERS, meters));
      reportPick(ndcX, ndcY, true);
    };

    const pickAtClient = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pickAtNdc(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
    };

    const lockOwnsCanvas = () => {
      const locked = document.pointerLockElement;
      if (!locked) return false;
      return locked === el || locked.contains(el);
    };

    const onCanvasPointerDown = (event: PointerEvent) => {
      // Locked: pointer-locked AF/look is handled on the viewfinder wrapper.
      if (lockOwnsCanvas()) return;

      if (event.pointerType === 'mouse') {
        if (disableLeftButtonAutoFocus) {
          if (event.button !== 2) return;
          pickAtClient(event.clientX, event.clientY);
          return;
        }
        if (event.button === 2) {
          event.preventDefault();
          pickAtNdc(0, 0);
          return;
        }
        if (event.button !== 0) return;
        pickAtClient(event.clientX, event.clientY);
        return;
      }
      if (event.button !== 0) return;

      const rect = el.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      touchTapRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        leftHalf: localX < rect.width * 0.5,
      };
    };

    const onDocPointerDown = (event: PointerEvent) => {
      if (disableLeftButtonAutoFocus || event.button !== 0) return;
      if (!lockOwnsCanvas()) return;
      event.preventDefault();
      // Cursor is hidden while locked — refocus at viewfinder center.
      pickAtNdc(0, 0);
    };

    registerCenterAutoFocus?.(() => {
      pickAtNdc(0, 0);
    });

    const onPointerUp = (event: PointerEvent) => {
      const tap = touchTapRef.current;
      if (!tap || tap.pointerId !== event.pointerId) return;
      touchTapRef.current = null;
      if (tap.leftHalf) return;
      const moved = Math.hypot(event.clientX - tap.x, event.clientY - tap.y);
      if (moved > TOUCH_FOCUS_TAP_PX) return;
      pickAtClient(event.clientX, event.clientY);
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (touchTapRef.current?.pointerId === event.pointerId) {
        touchTapRef.current = null;
      }
    };

    el.addEventListener('pointerdown', onCanvasPointerDown);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerCancel);
    // Capture so wrapper stopPropagation cannot swallow locked clicks.
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target;
      const onCanvas = target instanceof Node && (target === el || el.contains(target));
      if (!lockOwnsCanvas() && !onCanvas) return;
      event.preventDefault();
    };

    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      el.removeEventListener('pointerdown', onCanvasPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [camera, disableLeftButtonAutoFocus, enabled, gl, registerCenterAutoFocus, scene]);

  return null;
}

/**
 * Draw the meadow once before mounting DoF, SSAO, and SMAA.
 * Those shaders compile on first use and used to hold the viewfinder blank.
 */
/**
 * `@react-three/postprocessing` reuses one module-level size vector. A second
 * canvas composer (the third-person bench) can stamp the bench size onto this
 * renderer when the sensor stack mounts, which clips the live-view PIP.
 */
function SensorRendererSizeGuard() {
  const { gl, size } = useThree();
  const scratch = useRef(new Vector2());

  useFrame(() => {
    if (getFieldCameraCaptureRequest()) return;
    const current = gl.getSize(scratch.current);
    if (
      Math.abs(current.x - size.width) > 0.5
      || Math.abs(current.y - size.height) > 0.5
    ) {
      gl.setSize(size.width, size.height, true);
    }
  }, 0);

  return null;
}

const SensorWarmup = memo(function SensorWarmup({
  worldReady,
  onReady,
  onLoadProgress,
  ...effectProps
}: {
  worldReady: boolean;
  onReady?: () => void;
  onLoadProgress?: (progress: number, label: string) => void;
  focusDistance: number | null;
  focalLength: number;
  fNumber: number;
  brightness: number;
  isoNoiseOpacity: number;
  isoNoiseChroma: number;
}) {
  const { gl, scene, camera } = useThree();
  const [effectsOn, setEffectsOn] = useState(false);
  const onReadyRef = useRef(onReady);
  const onProgressRef = useRef(onLoadProgress);
  useEffect(() => {
    onReadyRef.current = onReady;
    onProgressRef.current = onLoadProgress;
  }, [onLoadProgress, onReady]);

  useEffect(() => {
    if (!worldReady) return;
    let cancelled = false;
    const run = async () => {
      onProgressRef.current?.(0.72, 'Compiling shaders');
      try {
        await gl.compileAsync(scene, camera);
      } catch {
        // First draw still compiles anything compileAsync skipped.
      }
      if (cancelled) return;
      setEffectsOn(true);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [camera, gl, scene, worldReady]);

  useEffect(() => {
    if (!effectsOn) return;
    let cancelled = false;
    const run = async () => {
      onProgressRef.current?.(0.86, 'Compiling shaders');
      await waitAnimationFrames(1);
      if (cancelled) return;
      try {
        await gl.compileAsync(scene, camera);
      } catch {
        // Composer passes compile on the following frames.
      }
      await waitAnimationFrames(2);
      if (cancelled) return;
      onProgressRef.current?.(1, 'Ready');
      onReadyRef.current?.();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [camera, effectsOn, gl, scene]);

  if (!effectsOn) return null;
  return (
    <SensorEffects
      {...effectProps}
    />
  );
});

function SensorScene({
  trees,
  forestPoses,
  cameraView,
  focalLength,
  fNumber,
  focusDistance,
  exposureBrightness,
  onAutoFocusMeters,
  onAutoFocusPick,
  disableLeftButtonAutoFocus = false,
  registerCenterAutoFocus,
  shutterSignal = 0,
  isoNoiseOpacity = 0.08,
  isoNoiseChroma = 0.9,
  onReady,
  onLoadProgress,
}: ThinLensSensorCanvasProps) {
  const postExposure = exposureBrightness ?? apertureBrightnessMultiplier(fNumber);
  const sceneLightScale = fieldCameraSceneLightScale(postExposure);
  const [worldReady, setWorldReady] = useState(false);
  const onWorldReady = useCallback(() => {
    onLoadProgress?.(0.68, 'Building scene');
    setWorldReady(true);
  }, [onLoadProgress]);
  return (
    <>
      <SensorCameraRig
        cameraView={cameraView}
        focalLength={focalLength}
      />
      <color
        attach="background"
        args={['#51697c']}
      />
      <Suspense
        fallback={null}
      >
        <ThinLensWorld
          mode="sensor"
          trees={trees}
          forestPoses={forestPoses}
          camera={cameraView}
          focalLength={focalLength}
          fNumber={fNumber}
          focusDistance={focusDistance}
          exposureBrightness={sceneLightScale}
          onContentReady={onWorldReady}
        />
      </Suspense>
      {onAutoFocusMeters ? (
        <SensorFocusPicker
          enabled
          onAutoFocusMeters={onAutoFocusMeters}
          onAutoFocusPick={onAutoFocusPick}
          disableLeftButtonAutoFocus={disableLeftButtonAutoFocus}
          registerCenterAutoFocus={registerCenterAutoFocus}
        />
      ) : null}
      <FieldCameraSensorInvalidateBridge />
      <FieldCameraCaptureDriver />
      <SensorRendererSizeGuard />
      <SensorWarmup
        worldReady={worldReady}
        onReady={onReady}
        onLoadProgress={onLoadProgress}
        focusDistance={focusDistance}
        focalLength={focalLength}
        fNumber={fNumber}
        brightness={postExposure}
        isoNoiseOpacity={isoNoiseOpacity}
        isoNoiseChroma={isoNoiseChroma}
      />
    </>
  );
}

export default function ThinLensSensorCanvas(props: ThinLensSensorCanvasProps) {
  const { pointerEvents = 'auto', className, ...sceneProps } = props;
  const [captureDprOverride, setCaptureDprOverride] = useState<number | null>(null);
  useEffect(() => {
    fieldCameraSensorRuntime.applyCaptureDpr = setCaptureDprOverride;
    return () => {
      fieldCameraSensorRuntime.applyCaptureDpr = null;
    };
  }, []);
  const canvasDpr: number | [number, number] =
    captureDprOverride ?? [1, 1.25];

  return (
    <Canvas
      className={className}
      shadows
      dpr={canvasDpr}
      gl={THIN_LENS_SENSOR_GL_PROPS}
      camera={{ fov: 40, near: 2, far: SENSOR_CLIP_FAR, position: [0, 0, 5] }}
      style={{ width: '100%', height: '100%', pointerEvents }}
      onCreated={({ gl }) => {
        gl.setClearColor('#51697c', 1);
        gl.toneMapping = ACESFilmicToneMapping;
        // ACES sits in the composer; 1.0 crushed the meadow that used to
        // reach the canvas as untonemapped linear + sRGB encode.
        gl.toneMappingExposure = 2.05;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = PCFShadowMap;
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
    >
      <SensorScene
        {...sceneProps}
      />
    </Canvas>
  );
}
